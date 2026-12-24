/**
 * The panel that puts the text where the voice is: by itself, while the listener watches, and by
 * hand. Everything it does can be taken back.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime } from '../../../lib/audio';
import { MicVocal, RotateCcw, X } from '../../../lib/icons';
import type { LyricsFit, LyricsResult } from '../../../lib/lyrics';
import { hasWords, type Placed } from '../../../lib/lyrics-pick';
import { hearVoice, tuneLyrics } from '../../../lib/lyrics-tune';
import { useCachedUrnsStore } from '../../../stores/cached-urns';
import type { Track } from '../../../stores/player';
import { Button } from '../../ui/Button';
import type { LyricsState } from './useLyrics';
import { VoiceStrip } from './VoiceStrip';

/** Lines closer than this to where the voice puts them are left alone. */
const SAME_SECS = 0.25;
const SHIFT_STEP = 0.1;
/** A second over a song of three minutes. */
const SPEED_STEP = 0.005;

type Outcome = 'sure' | 'likely' | 'same' | 'none' | 'words' | 'other' | 'failed';

function Stepper({
  label,
  less,
  more,
  reset,
  onStep,
  onReset,
  children,
}: {
  label: string;
  less: string;
  more: string;
  reset: string;
  onStep: (by: 1 | -1) => void;
  onReset: () => void;
  children: ReactNode;
}) {
  const step = 'h-9 w-9 text-[17px] text-white/70 hover:text-white cursor-pointer';
  return (
    <div className="lyrics-tuner-step flex items-center gap-2.5">
      <span className="text-[13px] text-white/70">{label}</span>
      <div className="ui-track flex items-center rounded-[11px]">
        <button type="button" className={step} aria-label={less} onClick={() => onStep(-1)}>
          −
        </button>
        <button
          type="button"
          title={reset}
          onClick={onReset}
          className="h-9 min-w-12 text-center text-[13px] tabular-nums cursor-pointer"
        >
          {children}
        </button>
        <button type="button" className={step} aria-label={more} onClick={() => onStep(1)}>
          +
        </button>
      </div>
    </div>
  );
}

export function LyricsTuner({ track, lyrics }: { track: Track; lyrics: LyricsState }) {
  const { t } = useTranslation();
  const onDisk = useCachedUrnsStore((s) => s.urns.has(track.urn));
  const [voice, setVoice] = useState<number[] | null>(null);
  const [busy, setBusy] = useState<'listening' | 'searching' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const live = useRef(lyrics);
  live.current = lyrics;
  /** How the text stood when the panel was opened. */
  const [before] = useState({ text: lyrics.found, place: lyrics.place });
  const [changed, setChanged] = useState(false);
  const job = useRef<AbortController | null>(null);

  const run = useCallback(() => {
    let onScreen = live.current.found;
    if (!onScreen) return;
    job.current?.abort();
    const mine = new AbortController();
    job.current = mine;
    setBusy('listening');
    setOutcome(null);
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
      setChanged(true);
      setOutcome(other ? (hasWords(text) ? 'words' : 'other') : place.sure ? 'sure' : 'likely');
    };
    hearVoice(track, mine.signal).then(
      (heard) => !mine.signal.aborted && setVoice(heard),
      () => !mine.signal.aborted && setVoice([]),
    );
    tuneLyrics(track, onScreen, found, mine.signal)
      .catch(() => !mine.signal.aborted && setOutcome((was) => was ?? 'failed'))
      .finally(() => !mine.signal.aborted && setBusy(null));
  }, [track]);

  useEffect(() => {
    run();
    return () => job.current?.abort();
  }, [run]);

  /** The listener has taken over: nothing may move the text under their hands. */
  const byHand = (place: LyricsFit | undefined) => {
    job.current?.abort();
    setBusy(null);
    setOutcome(null);
    setChanged(true);
    lyrics.setPlace(place);
  };
  const { shift, pace } = lyrics;
  /** Another speed must not carry away the line that is being sung. */
  const setSpeed = (speed: number) => {
    const next = 1 / (Math.round(speed / SPEED_STEP) * SPEED_STEP);
    const at = (getCurrentTime() - shift) / pace;
    byHand({ shift: shift + at * (pace - next), pace: next });
  };
  const undo = () => {
    job.current?.abort();
    setBusy(null);
    setOutcome(null);
    setChanged(false);
    lyrics.setPlace(before.place);
    if (before.text) {
      lyrics.show({ ...before.text, chosen: before.text.chosen || !!before.place });
    }
  };

  const says = lyrics.picking
    ? t('track.lyricsPickHint')
    : busy === 'listening'
      ? t(onDisk ? 'track.tune.listening' : 'track.tune.waiting')
      : t(`track.tune.${outcome ?? 'hint'}`);
  return (
    <section className="lyrics-tuner app-surface" aria-label={t('track.lyricsTune')}>
      <div className="flex items-start gap-3">
        <p role="status" className="min-w-0 flex-1 pt-1.5 text-[14px] leading-snug text-white/90">
          {says}
          {busy === 'searching' && (
            <span className="ml-2 text-white/60">{t('track.tune.searching')}</span>
          )}
        </p>
        {changed && (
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
      <VoiceStrip
        voice={voice}
        lines={lyrics.found?.synced ?? []}
        place={{ shift, pace }}
        onMove={(secs) => byHand({ shift: shift + secs, pace })}
      />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Stepper
          label={t('track.lyricsOffset')}
          less={t('track.lyricsEarlier')}
          more={t('track.lyricsLater')}
          reset={t('track.lyricsOffsetReset')}
          onStep={(by) => byHand({ shift: shift + by * SHIFT_STEP, pace })}
          // Without a place of the listener's own the text is where the app puts it.
          onReset={() => byHand(undefined)}
        >
          {shift > 0 ? '+' : ''}
          {shift.toFixed(1)}
          {t('track.secondsShort')}
        </Stepper>
        <Stepper
          label={t('track.lyricsSpeed')}
          less={t('track.lyricsSlower')}
          more={t('track.lyricsFaster')}
          reset={t('track.lyricsSpeedReset')}
          onStep={(by) => setSpeed(1 / pace + by * SPEED_STEP)}
          onReset={() => setSpeed(1)}
        >
          ×{Number((1 / pace).toFixed(3))}
        </Stepper>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Button
            aria-pressed={lyrics.picking}
            onClick={lyrics.picking ? lyrics.stopPicking : lyrics.startPicking}
          >
            {t(lyrics.picking ? 'common.cancel' : 'track.lyricsPick')}
          </Button>
          <Button kind="main" onClick={run} disabled={!!busy} icon={<MicVocal size={17} />}>
            {t('track.tune.start')}
          </Button>
        </div>
      </div>
    </section>
  );
}
