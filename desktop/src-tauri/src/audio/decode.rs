use std::io::Cursor;
use std::num::NonZero;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use rodio::source::SeekError;
use rodio::{Decoder, Source};
use sha2::{Digest, Sha256};

use crate::audio::analyser::{AnalyserBuffer, AnalyserSource};
use crate::audio::eq::{EqSource, GainSource};
use crate::audio::mixer::Mixer;
use crate::audio::player::Player;
use crate::audio::types::{
    ChannelCount, EqParams, SampleRate, NORMALIZATION_ANALYSIS_SAMPLES,
    NORMALIZATION_BLOCK_SAMPLES, NORMALIZATION_MAX_ATTENUATION_DB, NORMALIZATION_MAX_BOOST_DB,
    NORMALIZATION_TARGET_PEAK, NORMALIZATION_TARGET_RMS,
};

const NORMALIZATION_CACHE_VERSION: u8 = 2;
/// Opus always decodes at this rate, whatever the recording had.
const OPUS_RATE: u32 = 48_000;

pub fn is_ogg_opus(bytes: &[u8]) -> bool {
    // OpusHead appears at byte 28 in a standard OGG Opus header page
    bytes.len() >= 36
        && &bytes[0..4] == b"OggS"
        && bytes[..bytes.len().min(64)]
            .windows(8)
            .any(|w| w == b"OpusHead")
}

pub(crate) struct OpusSource<R: std::io::Read + std::io::Seek> {
    reader: ogg::reading::PacketReader<R>,
    decoder: opus::Decoder,
    channels: ChannelCount,
    buffer: Vec<f32>,
    buf_pos: usize,
    serial: u32,
    pre_skip: usize,
    samples_skipped: usize,
    /// Opus pre-skip from the header, in frames (granule positions include it).
    head_pre_skip: usize,
    /// Packets already read while locating a seek, decoded before reading further.
    queued: std::collections::VecDeque<Vec<u8>>,
}

impl OpusSource<Cursor<Arc<[u8]>>> {
    pub(crate) fn new(data: Arc<[u8]>) -> Result<Self, String> {
        Self::from_reader(Cursor::new(data))
    }
}

impl<R: std::io::Read + std::io::Seek> OpusSource<R> {
    fn from_reader(reader: R) -> Result<Self, String> {
        let mut reader = ogg::reading::PacketReader::new(reader);

        let head_pkt = reader
            .read_packet()
            .map_err(|e| format!("OGG read error: {}", e))?
            .ok_or("No OpusHead packet")?;

        let head = &head_pkt.data;
        if head.len() < 19 || &head[..8] != b"OpusHead" {
            return Err("Invalid OpusHead".into());
        }

        let serial = head_pkt.stream_serial();
        let ch_count = head[9];
        let pre_skip = u16::from_le_bytes([head[10], head[11]]) as usize;
        let opus_ch = if ch_count == 1 {
            opus::Channels::Mono
        } else {
            opus::Channels::Stereo
        };

        reader
            .read_packet()
            .map_err(|e| format!("OGG read error: {}", e))?;

        let decoder = opus::Decoder::new(OPUS_RATE, opus_ch)
            .map_err(|e| format!("Opus decoder error: {e}"))?;

        let channel_count = if ch_count == 1 { 1u16 } else { 2u16 };

        Ok(Self {
            reader,
            decoder,
            channels: NonZero::new(channel_count).unwrap(),
            buffer: Vec::new(),
            buf_pos: 0,
            serial,
            pre_skip: pre_skip * channel_count as usize,
            samples_skipped: 0,
            head_pre_skip: pre_skip,
            queued: std::collections::VecDeque::new(),
        })
    }

    fn decode_next_packet(&mut self) -> bool {
        loop {
            let data = match self.queued.pop_front() {
                Some(data) => data,
                None => match self.reader.read_packet() {
                    Ok(Some(pkt)) => pkt.data,
                    _ => return false,
                },
            };
            {
                {
                    if data.is_empty() {
                        continue;
                    }
                    let channels = self.channels.get() as usize;
                    let mut buf = vec![0f32; 5760 * channels];
                    match self.decoder.decode_float(&data, &mut buf, false) {
                        Ok(samples_per_ch) => {
                            let total = samples_per_ch * channels;
                            buf.truncate(total);

                            if self.samples_skipped < self.pre_skip {
                                let skip = (self.pre_skip - self.samples_skipped).min(total);
                                self.samples_skipped += skip;
                                if skip >= total {
                                    continue;
                                }
                                self.buffer = buf[skip..].to_vec();
                            } else {
                                self.buffer = buf;
                            }
                            self.buf_pos = 0;
                            return true;
                        }
                        Err(_) => continue,
                    }
                }
            }
        }
    }
}

impl<R: std::io::Read + std::io::Seek> Iterator for OpusSource<R> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        if self.buf_pos >= self.buffer.len() && !self.decode_next_packet() {
            return None;
        }
        let sample = self.buffer[self.buf_pos];
        self.buf_pos += 1;
        Some(sample)
    }
}

/// 100 ms of stereo; whole frames, and a whole number of them at 44.1 kHz as well.
const OPUS_SPAN_SAMPLES: usize = 9600;

impl<R: std::io::Read + std::io::Seek> Source for OpusSource<R> {
    /// The mixer reads the sample rate anew only at the end of a span, and the speed is a change of
    /// that rate. One endless span kept Opus tracks at 1x while the lyrics ran at the chosen speed.
    fn current_span_len(&self) -> Option<usize> {
        Some(OPUS_SPAN_SAMPLES)
    }

    fn channels(&self) -> ChannelCount {
        self.channels
    }

    fn sample_rate(&self) -> SampleRate {
        NonZero::new(48000).unwrap()
    }

    fn total_duration(&self) -> Option<Duration> {
        None
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        let target_gp = (pos.as_secs_f64() * 48000.0) as u64;

        match self.reader.seek_absgp(Some(self.serial), target_gp) {
            Ok(_) => {
                // The seek lands at the start of the Ogg page that contains the target, which
                // can be a second or more before it: audio then ran behind the reported
                // position (and the lyrics). Read that page, work out where it starts from
                // its end granule minus its packets' length, and skip up to the exact spot.
                self.queued.clear();
                let mut samples = 0u64;
                let mut end_gp = None;
                while let Ok(Some(pkt)) = self.reader.read_packet() {
                    if !pkt.data.is_empty() {
                        samples += opus::packet::get_nb_samples(&pkt.data, OPUS_RATE)
                            .unwrap_or(960) as u64;
                    }
                    let last = pkt.last_in_page();
                    let gp = pkt.absgp_page();
                    self.queued.push_back(pkt.data);
                    if last {
                        end_gp = Some(gp);
                        break;
                    }
                    if self.queued.len() > 512 {
                        break;
                    }
                }
                let skip_frames = end_gp
                    .map(|end| {
                        let page_start = end.saturating_sub(samples);
                        (target_gp + self.head_pre_skip as u64).saturating_sub(page_start)
                    })
                    .unwrap_or(0);
                let opus_ch = if self.channels.get() == 1 {
                    opus::Channels::Mono
                } else {
                    opus::Channels::Stereo
                };
                self.decoder = opus::Decoder::new(OPUS_RATE, opus_ch).map_err(|_| {
                    SeekError::NotSupported {
                        underlying_source: "opus decoder reinit failed",
                    }
                })?;
                self.buffer.clear();
                self.buf_pos = 0;
                self.pre_skip = skip_frames as usize * self.channels.get() as usize;
                self.samples_skipped = 0;
                Ok(())
            }
            Err(_) => Err(SeekError::NotSupported {
                underlying_source: "ogg seek failed",
            }),
        }
    }
}

fn normalization_cache_file(cache_dir: &Path, cache_key: &str, bytes_len: usize) -> PathBuf {
    let mut hasher = Sha256::new();
    hasher.update(cache_key.as_bytes());
    hasher.update(b":");
    hasher.update(bytes_len.to_le_bytes());
    let hash = hex::encode(hasher.finalize());
    cache_dir.join(format!("{hash}.gain"))
}

pub(crate) fn read_cached_normalization_gain(
    cache_dir: Option<&Path>,
    cache_key: Option<&str>,
    bytes_len: usize,
) -> Option<f32> {
    let path = normalization_cache_file(cache_dir?, cache_key?, bytes_len);
    let raw = std::fs::read_to_string(path).ok()?;
    let (version, value) = raw.trim().split_once(':')?;
    if version != NORMALIZATION_CACHE_VERSION.to_string() {
        return None;
    }
    value.parse::<f32>().ok()
}

fn write_cached_normalization_gain(
    cache_dir: Option<&Path>,
    cache_key: Option<&str>,
    bytes_len: usize,
    gain: f32,
) {
    let Some(cache_dir) = cache_dir else {
        return;
    };
    let Some(cache_key) = cache_key else {
        return;
    };

    if std::fs::create_dir_all(cache_dir).is_err() {
        return;
    }

    let path = normalization_cache_file(cache_dir, cache_key, bytes_len);
    let _ = std::fs::write(path, format!("{NORMALIZATION_CACHE_VERSION}:{gain:.6}"));
}

fn normalization_gain_from_samples<I>(samples: I) -> f32
where
    I: IntoIterator<Item = f32>,
{
    let mut peak = 0.0f64;
    let mut count = 0usize;
    let mut block_sum_sq = 0.0f64;
    let mut block_count = 0usize;
    let mut block_powers = Vec::new();

    for sample in samples.into_iter().take(NORMALIZATION_ANALYSIS_SAMPLES) {
        let value = sample as f64;
        let abs = value.abs();
        peak = peak.max(abs);
        block_sum_sq += value * value;
        block_count += 1;
        count += 1;

        if block_count >= NORMALIZATION_BLOCK_SAMPLES {
            block_powers.push(block_sum_sq / block_count as f64);
            block_sum_sq = 0.0;
            block_count = 0;
        }
    }

    if block_count > 0 {
        block_powers.push(block_sum_sq / block_count as f64);
    }

    if count == 0 {
        return 1.0;
    }

    if block_powers.is_empty() {
        return 1.0;
    }

    block_powers.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let keep_from = ((block_powers.len() as f64) * 0.4).floor() as usize;
    let kept = &block_powers[keep_from.min(block_powers.len().saturating_sub(1))..];
    let gated_power = kept.iter().copied().sum::<f64>() / kept.len() as f64;
    let rms = gated_power.sqrt().max(1e-6);
    let target_gain = NORMALIZATION_TARGET_RMS / rms;
    let peak_safe_gain = if peak > 0.0 {
        NORMALIZATION_TARGET_PEAK / peak
    } else {
        target_gain
    };

    let max_boost = 10f64.powf(NORMALIZATION_MAX_BOOST_DB / 20.0);
    let max_attenuation = 10f64.powf(NORMALIZATION_MAX_ATTENUATION_DB / 20.0);
    let gain = target_gain
        .min(peak_safe_gain)
        .clamp(max_attenuation, max_boost);

    if (gain - 1.0).abs() < 0.05 {
        1.0
    } else {
        gain as f32
    }
}

/// rodio 0.22's `Decoder::new` builds a non-seekable decoder without `byte_len`,
/// so `try_seek` fails and every seek restarts the track. Give it the length.
/// Some broken files make rodio panic while probing ("Seek errors should not occur during
/// initialization"); that is caught and reported as an unrecognized format instead.
pub(crate) fn seekable_decoder(
    bytes: &Arc<[u8]>,
) -> Result<Decoder<Cursor<Arc<[u8]>>>, rodio::decoder::DecoderError> {
    let builder = Decoder::builder()
        .with_data(Cursor::new(Arc::clone(bytes)))
        .with_byte_len(bytes.len() as u64)
        .with_seekable(true);
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| builder.build()))
        .unwrap_or(Err(rodio::decoder::DecoderError::UnrecognizedFormat))
}

pub fn resolve_normalization_gain(
    bytes: &Arc<[u8]>,
    cache_dir: Option<&Path>,
    cache_key: Option<&str>,
) -> Result<f32, String> {
    let bytes_len = bytes.len();
    if let Some(gain) = read_cached_normalization_gain(cache_dir, cache_key, bytes_len) {
        return Ok(gain);
    }

    let gain = if is_ogg_opus(bytes) {
        normalization_gain_from_samples(
            OpusSource::new(Arc::clone(bytes)).map_err(|e| format!("Failed to decode: {}", e))?,
        )
    } else if let Ok(source) = seekable_decoder(bytes) {
        normalization_gain_from_samples(source)
    } else {
        normalization_gain_from_samples(
            OpusSource::new(Arc::clone(bytes)).map_err(|e| format!("Failed to decode: {}", e))?,
        )
    };

    write_cached_normalization_gain(cache_dir, cache_key, bytes_len, gain);
    Ok(gain)
}

fn start(
    source: impl Source + Send + 'static,
    mixer: &Mixer,
    volume: f32,
    normalization_gain: f32,
    paused: bool,
    eq_params: Arc<RwLock<EqParams>>,
    analyser_buffer: Arc<AnalyserBuffer>,
) -> (Player, Option<f64>) {
    let duration = source.total_duration().map(|d| d.as_secs_f64());
    let song = AnalyserSource::new(
        EqSource::new(GainSource::new(source, normalization_gain), eq_params),
        analyser_buffer,
    );
    (mixer.play(song, volume, paused), duration)
}

/// A song that can only be played on. After a jump back in a file of unknown length the decoder
/// says that all is well and falls silent, so every jump is refused here: the engine takes the whole
/// file for it, once that is there.
struct Onward<S>(S);

impl<S: Iterator> Iterator for Onward<S> {
    type Item = S::Item;

    fn next(&mut self) -> Option<S::Item> {
        self.0.next()
    }
}

impl<S: Source> Source for Onward<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.0.current_span_len()
    }

    fn channels(&self) -> ChannelCount {
        self.0.channels()
    }

    fn sample_rate(&self) -> SampleRate {
        self.0.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.0.total_duration()
    }

    fn try_seek(&mut self, _: Duration) -> Result<(), SeekError> {
        Err(SeekError::NotSupported { underlying_source: "a file of unknown length" })
    }
}

/// Same chain as `create_player_from_bytes`, but over a reader (e.g. a file that is still
/// downloading). `byte_len` (0 = unknown) makes the decoder seekable.
pub fn create_player_from_reader<R>(
    reader: R,
    byte_len: u64,
    opus: bool,
    mixer: &Mixer,
    volume: f32,
    gain: f32,
    paused: bool,
    eq: Arc<RwLock<EqParams>>,
    analyser: Arc<AnalyserBuffer>,
) -> Result<(Player, Option<f64>), String>
where
    R: std::io::Read + std::io::Seek + Send + Sync + 'static,
{
    if opus {
        let source =
            OpusSource::from_reader(reader).map_err(|e| format!("Failed to decode: {e}"))?;
        return Ok(start(source, mixer, volume, gain, paused, eq, analyser));
    }
    let mut builder = Decoder::builder().with_data(reader);
    if byte_len > 0 {
        builder = builder.with_byte_len(byte_len);
    }
    // rodio panics ("Seek errors should not occur during initialization") when the
    // growing stream file fails mid-probe, e.g. the download dropped. Turn that into
    // a normal error so the caller falls back to the full download.
    let source = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| builder.build()))
        .map_err(|_| "Failed to decode: stream ended during probe".to_string())?
        .map_err(|e| format!("Failed to decode: {e}"))?;
    if byte_len == 0 {
        return Ok(start(Onward(source), mixer, volume, gain, paused, eq, analyser));
    }
    Ok(start(source, mixer, volume, gain, paused, eq, analyser))
}

pub fn create_player_from_bytes(
    bytes: &Arc<[u8]>,
    mixer: &Mixer,
    volume: f32,
    gain: f32,
    paused: bool,
    eq: Arc<RwLock<EqParams>>,
    analyser: Arc<AnalyserBuffer>,
) -> Result<(Player, Option<f64>), String> {
    let opus = || OpusSource::new(Arc::clone(bytes));
    if is_ogg_opus(bytes) {
        let source = opus().map_err(|e| format!("Failed to decode: {e}"))?;
        return Ok(start(source, mixer, volume, gain, paused, eq, analyser));
    }
    match seekable_decoder(bytes) {
        Ok(source) => Ok(start(source, mixer, volume, gain, paused, eq, analyser)),
        Err(error) => {
            let source = opus().map_err(|e| format!("Failed to decode: {error}; {e}"))?;
            Ok(start(source, mixer, volume, gain, paused, eq, analyser))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Two seconds of quiet noise as Ogg/Opus.
    fn opus_bytes() -> Arc<[u8]> {
        use opus::{Application, Channels, Encoder};
        use ogg::PacketWriteEndInfo::{EndPage, EndStream, NormalPacket};
        const PACKETS: u64 = 100;
        let mut encoder =
            Encoder::new(OPUS_RATE, Channels::Stereo, Application::Audio).expect("encoder");
        let mut out = Vec::new();
        let mut writer = ogg::PacketWriter::new(&mut out);
        let mut head = b"OpusHead\x01\x02".to_vec();
        head.extend([0; 9]);
        writer.write_packet(head, 1, EndPage, 0).unwrap();
        writer.write_packet(b"OpusTags".to_vec(), 1, EndPage, 0).unwrap();
        for n in 1..=PACKETS {
            let pcm: Vec<i16> = (0..1920).map(|i| (i % 37) * 20).collect();
            let mut packet = vec![0u8; 4000];
            let len = encoder.encode(&pcm, &mut packet).unwrap();
            packet.truncate(len);
            let end = match n {
                PACKETS => EndStream,
                _ if n % 25 == 0 => EndPage,
                _ => NormalPacket,
            };
            writer.write_packet(packet, 1, end, n * 960).unwrap();
        }
        drop(writer);
        out.into()
    }

    fn atom(name: &[u8; 4], body: &[&[u8]]) -> Vec<u8> {
        let body = body.concat();
        [&(body.len() as u32 + 8).to_be_bytes()[..], name, &body].concat()
    }

    /// Silence the way SoundCloud sends most songs: an MP4 file in pieces, without a length.
    fn pieces(count: u32) -> Vec<u8> {
        const FRAME: &[u8] = &[0x21, 0x00, 0x49, 0x90, 0x02, 0x19, 0x00, 0x23, 0x80];
        const FRAMES: u32 = 43;
        let word = |n: u32| n.to_be_bytes();
        let zeros = |n: usize| vec![0u8; n];
        let config = [
            &[0, 0, 0, 0, 3, 25, 0, 1, 0, 4, 17, 0x40, 0x15][..],
            &[0; 11],
            &[5, 2, 0x12, 0x10, 6, 1, 2],
        ];
        let esds = atom(b"esds", &config);
        let sound = [&[0; 6][..], &[0, 1], &[0; 8], &[0, 2, 0, 16, 0, 0, 0, 0], &word(44_100 << 16)];
        let mp4a = atom(b"mp4a", &[&sound.concat(), &esds]);
        let table = atom(
            b"stbl",
            &[
                &atom(b"stsd", &[&word(0), &word(1), &mp4a]),
                &atom(b"stts", &[&zeros(8)]),
                &atom(b"stsc", &[&zeros(8)]),
                &atom(b"stsz", &[&zeros(12)]),
                &atom(b"stco", &[&zeros(8)]),
            ],
        );
        let media = atom(
            b"mdia",
            &[
                &atom(b"mdhd", &[&zeros(12), &word(44_100), &zeros(8)]),
                &atom(b"hdlr", &[&zeros(8), b"soun", &zeros(13)]),
                &atom(b"minf", &[&atom(b"smhd", &[&zeros(8)]), &table]),
            ],
        );
        let track = atom(b"trak", &[&atom(b"tkhd", &[&zeros(12), &word(1), &zeros(68)]), &media]);
        let extends = atom(
            b"mvex",
            &[&atom(b"trex", &[&word(0), &word(1), &word(1), &word(1024), &word(9), &word(0)])],
        );
        let header = atom(b"mvhd", &[&zeros(12), &word(1000), &zeros(84)]);
        let mut file = atom(b"ftyp", &[b"iso5", &word(512), b"iso5iso6mp41"]);
        file.extend(atom(b"moov", &[&header, &track, &extends]));
        for n in 0..count {
            // The place of the sound is told from the beginning of the piece: 8 bytes after it.
            let head = atom(b"mfhd", &[&word(0), &word(n + 1)]);
            let about = atom(b"tfhd", &[&word(0x02_0000), &word(1)]);
            let time = atom(b"tfdt", &[&word(0), &word(n * FRAMES * 1024)]);
            let size = 8 + head.len() + 8 + about.len() + time.len() + 20;
            let run = atom(b"trun", &[&word(1), &word(FRAMES), &word(size as u32 + 8)]);
            file.extend(atom(b"moof", &[&head, &atom(b"traf", &[&about, &time, &run])]));
            file.extend(atom(b"mdat", &[&FRAME.repeat(FRAMES as usize)]));
        }
        file
    }

    /// A download that does not go on: whoever wants more than there is waits for ever.
    struct Unfinished(Cursor<Vec<u8>>);

    impl std::io::Read for Unfinished {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            match self.0.read(buf)? {
                0 => panic!("the song has to begin with what is there"),
                n => Ok(n),
            }
        }
    }

    impl std::io::Seek for Unfinished {
        fn seek(&mut self, to: std::io::SeekFrom) -> std::io::Result<u64> {
            self.0.seek(to)
        }
    }

    /// Three songs of four come like this, and none of them began before it was whole.
    #[test]
    fn a_song_in_pieces_begins_before_it_is_whole() {
        let (mixer, mut output) =
            crate::audio::mixer::mixer(NonZero::new(2).unwrap(), NonZero::new(44_100).unwrap());
        let (player, _) = create_player_from_reader(
            Unfinished(Cursor::new(pieces(200))),
            0,
            false,
            &mixer,
            1.0,
            1.0,
            false,
            Default::default(),
            AnalyserBuffer::new(),
        )
        .expect("a player");
        for _ in 0..44_100 * 2 * 3 {
            output.sample();
        }
        assert!(!player.empty());
    }

    #[test]
    fn a_song_of_unknown_length_refuses_to_jump() {
        let song = Decoder::builder().with_data(Cursor::new(pieces(20))).build().expect("a song");
        let mut song = Onward(song);
        let second = 44_100 * 2;
        assert_eq!(song.by_ref().take(second * 10).count(), second * 10);
        assert!(song.try_seek(Duration::from_secs(1)).is_err());
        assert_eq!(song.by_ref().take(second * 5).count(), second * 5);
    }

    /// Lyrics and the progress bar count the chosen speed, so the sound has to follow it.
    #[test]
    fn opus_follows_the_speed() {
        for (speed, seconds) in [(1.0, 2.0), (2.0, 1.0), (0.5, 4.0)] {
            let (mixer, mut output) =
                crate::audio::mixer::mixer(NonZero::new(2).unwrap(), NonZero::new(48000).unwrap());
            let (player, _) = create_player_from_bytes(
                &opus_bytes(),
                &mixer,
                1.0,
                1.0,
                false,
                Default::default(),
                AnalyserBuffer::new(),
            )
            .expect("player");
            player.set_speed(speed);
            let mut samples = 0u32;
            while !player.empty() && samples < 960_000 {
                output.sample();
                samples += 1;
            }
            let played = f64::from(samples) / 96_000.0;
            assert!((played - seconds).abs() < 0.2, "{speed}x took {played} s");
        }
    }
}
