/**
 * The panel for a text that is out of step with the song. The voice decides where it belongs, or
 * the listener marks a line while it is sung. Everything it does can be taken back.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, subscribe } from '../../../lib/audio';
import { MicVocal, RotateCcw, X } from '../../../lib/icons';
import type { LyricsResult } from '../../../lib/lyrics';
import { hasWords, type Placed } from '../../../lib/lyrics-pick';
import { tuneLyrics } from '../../../lib/lyrics-tune';
import { useCachedUrnsStore } from '../../../stores/cached-urns';
import type { Track } from '../../../stores/player';
import { Button } from '../../ui/Button';
import type { LyricsState } from './useLyrics';

/** Lines closer than this to where the voice puts them are left alone. */
const SAME_SECS = 0.25;
/** A line is waited for this long after its time, and no longer than this before it. */
const LATE_SECS = 10;
const EARLY_SECS = 60;

type Outcome = 'sure' | 'likely' | 'same' | 'none' | 'words' | 'other' | 'failed';

export function LyricsTuner({ track, lyrics }: { track: Track; lyrics: LyricsState }) {
  const { t, i18n } = useTranslation();
  const onDisk = useCachedUrnsStore((s) => s.urns.has(track.urn));
  const [busy, setBusy] = useState<'listening' | 'searching' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const live = useRef(lyrics);
  live.current = lyrics;
  /** How the text stood when the panel was opened. */
  const [before] = useState({ text: lyrics.found, place: lyrics.place });
  const job = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    job.current?.abort();
    setBusy(null);
    setOutcome(null);
  }, []);

  const run = useCallback(() => {
    let onScreen = live.current.found;
    if (!onScreen) return;
    stop();
    live.current.stopMarking();
    const mine = new AbortController();
    job.current = mine;
    setBusy('listening');
    const found = ({ text, place }: Placed<LyricsResult>) => {
      setBusy('searching');
      const { shift, pace, show, setPlace } = live.current;
      const other = text !== onScreen;
      onScreen = text;
      if (!place) return setOutcome('none');
      const near = (line?: { time: number }) =>
        !line || Math.abs(line.time * (place.pace - pace) + place.shift - shift) < SAME_SECS;
      const lines = text.synced ?? [];
      if (!other && near(lines[0]) && near(lines[lines.length - 1])) return setOutcome('same');
      if (other) show({ ...text, chosen: true });
      setPlace(place);
      setOutcome(other ? (hasWords(text) ? 'words' : 'other') : place.sure ? 'sure' : 'likely');
    };
    tuneLyrics(track, onScreen, found, mine.signal)
      .catch(() => !mine.signal.aborted && setOutcome((was) => was ?? 'failed'))
      .finally(() => !mine.signal.aborted && setBusy(null));
  }, [track, stop]);

  useEffect(() => {
    // A place the listener has set is not moved by a look at the panel.
    if (!live.current.place) run();
    return () => job.current?.abort();
  }, [run]);

  const { marks, nextAt } = lyrics;
  const marking = !!marks;
  // The line that is waited for was missed, or the song was wound to another place.
  useEffect(() => {
    if (!marking) return;
    return subscribe(() => {
      const away = getCurrentTime() - (nextAt ?? Number.POSITIVE_INFINITY);
      if (away > LATE_SECS || (away < -EARLY_SECS && nextAt !== undefined))
        live.current.startMarking();
    });
  }, [marking, nextAt]);

  const startMarking = () => {
    stop();
    lyrics.startMarking();
  };
  const undo = () => {
    stop();
    lyrics.stopMarking();
    lyrics.setPlace(before.place);
    if (before.text) {
      lyrics.show({ ...before.text, chosen: before.text.chosen || !!before.place });
    }
  };

  const touched =
    lyrics.found?.synced !== before.text?.synced ||
    lyrics.place?.shift !== before.place?.shift ||
    lyrics.place?.pace !== before.place?.pace;
  const says = marks
    ? t(marks.taps.length ? 'track.tune.markMore' : 'track.tune.mark')
    : busy === 'listening'
      ? t(onDisk ? 'track.tune.listening' : 'track.tune.waiting')
      : t(`track.tune.${outcome ?? (lyrics.marked ? 'marked' : 'hint')}`);
  const number = (value: number, digits: number) =>
    value.toLocaleString(i18n.language, { maximumFractionDigits: digits });
  return (
    <section className="lyrics-tuner app-surface" aria-label={t('track.lyricsTune')}>
      <div className="flex items-start gap-3">
        <p role="status" className="min-w-0 flex-1 pt-1.5 text-[14px] leading-snug text-white/90">
          {says}
          {busy === 'searching' && (
            <span className="ml-2 text-white/60">{t('track.tune.searching')}</span>
          )}
        </p>
        {touched && (
          <Button
            kind="quiet"
            onClick={undo}
            icon={<RotateCcw size={16} />}
            className="-mt-1 px-3 text-white/80"
          >
            {t('track.tune.undo')}
          </Button>
        )}
        <Button
          kind="quiet"
          onClick={lyrics.stopTuning}
          title={t('common.close')}
          aria-label={t('common.close')}
          className="-mt-1 -mr-1 text-white/60"
          icon={<X size={18} />}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <span className="text-[13px] tabular-nums text-white/60">
          {t('track.lyricsOffset')} {lyrics.shift > 0.05 ? '+' : ''}
          {number(Math.round(lyrics.shift * 10) / 10 || 0, 1)}
          {t('track.secondsShort')}
        </span>
        <span className="text-[13px] tabular-nums text-white/60">
          {t('track.lyricsSpeed')} ×{number(1 / lyrics.pace, 2)}
        </span>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {marks ? (
            <>
              <Button onClick={() => lyrics.stopMarking(marks.taps.length > 0)}>
                {t(marks.taps.length ? 'track.tune.enough' : 'common.cancel')}
              </Button>
              <Button kind="main" onClick={lyrics.markNext} disabled={nextAt === undefined}>
                {t('track.tune.now')}
              </Button>
            </>
          ) : (
            <>
              <Button onClick={startMarking}>{t('track.tune.byHand')}</Button>
              <Button kind="main" onClick={run} disabled={!!busy} icon={<MicVocal size={17} />}>
                {t('track.tune.auto')}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
