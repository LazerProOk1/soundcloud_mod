//! AAC comes in blocks of 1024 frames. The encoder begins with silence and fills the last block up
//! with it. Alone nobody hears that; between two songs of an album it is a hole of 50 ms.

use std::collections::VecDeque;
use std::time::Duration;

use rodio::source::SeekError;
use rodio::Source;

use crate::audio::types::{ChannelCount, SampleRate};

const BLOCK: usize = 1024;
/// What the encoder of SoundCloud puts before the music; its files do not tell. Measured on 70 of
/// them: no song begins earlier, and those that begin at once do so here.
const UNTOLD_START: usize = 2048;
/// Longer than any encoder needs: such a place in the file was chosen by a person.
const LONGEST_START: usize = 4096;
/// Padding is quieter than this, but for the last moments before a loud beginning.
const QUIET: f32 = 0.003;
const FOREBODING: usize = 256;

/// Frames of silence around the music of a file.
#[derive(Debug, Default, PartialEq)]
pub struct Padding {
    pub start: usize,
    pub end: usize,
}

/// The boxes of an MP4 file that lie side by side in `data`: name and contents.
fn boxes(mut data: &[u8]) -> impl Iterator<Item = (&[u8], &[u8])> {
    std::iter::from_fn(move || {
        let size = number(data, 0)?;
        let found = (data.get(4..8)?, data.get(8..size)?);
        data = &data[size..];
        Some(found)
    })
}

fn find<'a>(data: &'a [u8], path: &[&[u8; 4]]) -> Option<&'a [u8]> {
    path.iter().try_fold(data, |data, name| {
        boxes(data).find(|(kind, _)| kind == name).map(|(_, body)| body)
    })
}

fn number(data: &[u8], at: usize) -> Option<usize> {
    let bytes = data.get(at..at + 4)?.try_into().ok()?;
    usize::try_from(u32::from_be_bytes(bytes)).ok()
}

/// The place in the sound where the music begins, as the file tells it.
fn told_start(movie: &[u8]) -> Option<usize> {
    let edits = find(movie, &[b"trak", b"edts", b"elst"])?;
    // The times take eight bytes in version 1. Only small numbers matter, so the lower half will do.
    number(edits, if *edits.first()? == 1 { 20 } else { 12 })
}

/// The length of the last block, as the last piece of the file tells it.
fn last_block(piece: &[u8]) -> Option<usize> {
    const EACH_HAS_A_LENGTH: usize = 0x100;
    let (_, run) = boxes(find(piece, &[b"traf"])?).filter(|(kind, _)| kind == b"trun").last()?;
    let flags = number(run, 0)?;
    if flags & EACH_HAS_A_LENGTH == 0 {
        return None;
    }
    let row = 4 * (flags & 0xf00).count_ones() as usize;
    number(run, run.len().checked_sub(row)?)
}

pub fn padding(file: &[u8]) -> Padding {
    let Some(movie) = find(file, &[b"moov"]) else {
        return Padding::default();
    };
    let last_piece = boxes(file).filter(|(kind, _)| kind == b"moof").last();
    let start = match told_start(movie) {
        Some(told) if told > 0 => told,
        _ if last_piece.is_some() => UNTOLD_START,
        _ => 0,
    };
    let last = match last_piece {
        Some((_, piece)) => last_block(piece),
        None => find(movie, &[b"trak", b"mdia", b"minf", b"stbl", b"stts"])
            .and_then(|table| number(table, table.len().checked_sub(4)?)),
    };
    Padding {
        start: if start <= LONGEST_START { start } else { 0 },
        end: last.filter(|last| (1..BLOCK).contains(last)).map_or(0, |last| BLOCK - last),
    }
}

/// A song without the silence that fills its last block up.
pub struct Trimmed<S> {
    source: S,
    /// Always this many samples ahead: those left at the end are the padding.
    ahead: VecDeque<f32>,
    end: usize,
}

impl<S: Source> Trimmed<S> {
    pub fn new(source: S, end_frames: usize) -> Self {
        let end = end_frames * usize::from(source.channels().get());
        Self {
            source,
            ahead: VecDeque::with_capacity(end + 1),
            end,
        }
    }

    /// Leaves the silence before the music out; false when music is there after all.
    pub fn skip_start(&mut self, frames: usize) -> bool {
        let channels = usize::from(self.source.channels().get());
        self.ahead.extend(self.source.by_ref().take(frames * channels));
        let surely_silent = frames.saturating_sub(FOREBODING) * channels;
        let silent = self.ahead.iter().take(surely_silent).all(|sample| sample.abs() < QUIET);
        if silent {
            self.ahead.clear();
        }
        silent
    }
}

impl<S: Source> Iterator for Trimmed<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        while self.ahead.len() <= self.end {
            self.ahead.push_back(self.source.next()?);
        }
        self.ahead.pop_front()
    }
}

impl<S: Source> Source for Trimmed<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.source.current_span_len()
    }

    fn channels(&self) -> ChannelCount {
        self.source.channels()
    }

    fn sample_rate(&self) -> SampleRate {
        self.source.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.source.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.source.try_seek(pos)?;
        self.ahead.clear();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;

    fn atom(name: &[u8; 4], body: &[&[u8]]) -> Vec<u8> {
        let body = body.concat();
        [&(body.len() as u32 + 8).to_be_bytes()[..], name, &body].concat()
    }

    fn words(numbers: &[u32]) -> Vec<u8> {
        numbers.iter().flat_map(|n| n.to_be_bytes()).collect()
    }

    fn movie(start: u32, last: u32) -> Vec<u8> {
        let edits = atom(b"edts", &[&atom(b"elst", &[&words(&[0, 1, 9_000, start, 1 << 16])])]);
        let times = atom(b"stts", &[&words(&[0, 2, 5_000, 1024, 1, last])]);
        let table = atom(b"minf", &[&atom(b"stbl", &[&times])]);
        let track = atom(b"trak", &[&edits, &atom(b"mdia", &[&table])]);
        atom(b"moov", &[&atom(b"mvhd", &[&[0; 100]]), &track])
    }

    /// A length and a size for every block.
    fn piece(last: u32) -> Vec<u8> {
        let run = atom(b"trun", &[&words(&[0x301, 2, 0, 1024, 300, last, 200])]);
        atom(b"moof", &[&atom(b"traf", &[&atom(b"tfhd", &[&words(&[0, 1])]), &run])])
    }

    #[test]
    fn a_file_tells_what_is_not_music() {
        let whole = [atom(b"ftyp", &[b"M4A "]), movie(1024, 700)].concat();
        assert_eq!(padding(&whole), Padding { start: 1024, end: 324 });
        let pieces = [movie(0, 0), piece(1024), atom(b"mdat", &[&[7; 50]]), piece(512)].concat();
        assert_eq!(padding(&pieces), Padding { start: UNTOLD_START, end: 512 });
        // Full to the last frame; and a beginning that somebody has cut away.
        assert_eq!(padding(&movie(90_000, 1024)), Padding::default());
        assert_eq!(padding(b"ID3 not an MP4 at all"), Padding::default());
        assert_eq!(padding(&pieces[..pieces.len() - 3]), Padding { start: UNTOLD_START, end: 0 });
    }

    fn stereo(samples: Vec<f32>) -> SamplesBuffer {
        SamplesBuffer::new(ChannelCount::new(2).unwrap(), SampleRate::new(48_000).unwrap(), samples)
    }

    #[test]
    fn only_the_music_is_left() {
        let song = [vec![0.001; 2 * 500], vec![0.5; 2 * 1_000], vec![0.0; 2 * 300]].concat();
        let mut trimmed = Trimmed::new(stereo(song), 300);
        assert!(trimmed.skip_start(500));
        assert_eq!(trimmed.collect::<Vec<_>>(), vec![0.5; 2 * 1_000]);
    }

    #[test]
    fn music_in_the_place_of_the_silence_stays() {
        let song: Vec<f32> = (0..4_000).map(|n| n as f32 / 4_000.0).collect();
        let mut trimmed = Trimmed::new(stereo(song.clone()), 0);
        assert!(!trimmed.skip_start(1_000));
        assert_eq!(trimmed.collect::<Vec<_>>(), song);
    }

    #[test]
    fn a_jump_goes_to_its_place_and_the_end_is_still_left_out() {
        let song: Vec<f32> = (0..96_000).map(|n| n as f32).collect();
        let mut trimmed = Trimmed::new(stereo(song), 100);
        assert_eq!(trimmed.next(), Some(0.0));
        trimmed.next();
        trimmed.try_seek(Duration::from_millis(500)).unwrap();
        assert_eq!(trimmed.next(), Some(48_000.0));
        assert_eq!(trimmed.last(), Some(95_799.0));
    }
}
