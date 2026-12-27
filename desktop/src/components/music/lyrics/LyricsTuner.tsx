/**
 * The panel for a text that is out of step with the song or belongs to another one: all texts there
 * are for it, and where the chosen one stands. The voice decides that, or the listener does, and
 * every change can be taken back.
 */
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, subscribe } from '../../../lib/audio';
import { MicVocal, Minus, Plus, RotateCcw, Search, X } from '../../../lib/icons';
import type { LyricsFit } from '../../../lib/lyrics';
import { hasWords, sameText, sameWords } from '../../../lib/lyrics-pick';
import { type FoundSong, searchSongs } from '../../../lib/lyrics-search';
import { type Heard, tuneLyrics } from '../../../lib/lyrics-tune';
import { useCachedUrnsStore } from '../../../stores/cached-urns';
import type { Track } from '../../../stores/player';
import { Button } from '../../ui/Button';
import { SongList } from './SongList';
import type { LyricsState } from './useLyrics';

/** Lines closer than this to where the voice puts them are left alone. */
const SAME_SECS = 0.25;
/** A line is waited for this long after its time, and no longer than this before it. */
const LATE_SECS = 10;
const EARLY_SECS = 60;
/** One press moves the text by so many seconds, or changes its speed by so much. */
const SHIFT_STEP = 0.1;
const SPEED_STEP = 0.005;
const SPEED_RANGE = [0.5, 2];
/** A button that is held repeats its step. */
const HOLD_MS = 400;
const REPEAT_MS = 90;

interface Outcome {
  says: string;
  n?: number;
  of?: number;
}

/** What the voice said about the text on the screen, for the next press of the button. */
interface Tried extends Heard {
  at: number;
  /** Where the text stood after that press: moved since then, it is listened to anew. */
  stood: LyricsFit;
}

/** Whether every line of a text stands at the same moment in both places. */
const samePlace = (lines: { time: number }[], a: LyricsFit, b: LyricsFit) =>
  [lines[0], lines[lines.length - 1]].every(
    (line) => !line || Math.abs(line.time * (a.pace - b.pace) + a.shift - b.shift) < SAME_SECS,
  );

/** A number with a button on each side of it. A press is one step, a held button repeats it. */
function Stepper({
  label,
  value,
  less,
  more,
  onBegin,
  onStep,
}: {
  label: string;
  value: ReactNode;
  less: string;
  more: string;
  onBegin: () => void;
  onStep: (way: -1 | 1) => void;
}) {
  const step = useRef(onStep);
  step.current = onStep;
  const timer = useRef<number>(undefined);
  const release = () => window.clearTimeout(timer.current);
  useEffect(() => release, []);

  const button = (way: -1 | 1, name: string, icon: ReactNode) => (
    <Button
      kind="quiet"
      title={name}
      aria-label={name}
      icon={icon}
      className="size-8 text-white/80"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        onBegin();
        step.current(way);
        const again = () => {
          step.current(way);
          timer.current = window.setTimeout(again, REPEAT_MS);
        };
        release();
        timer.current = window.setTimeout(again, HOLD_MS);
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onClick={(event) => {
        // The pointer has made its step already, a key has not.
        if (event.detail !== 0) return;
        onBegin();
        onStep(way);
      }}
    />
  );
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      <span className="mr-1 text-[13px] text-white/60">{label}</span>
      {button(-1, less, <Minus size={15} />)}
      <span className="min-w-[52px] text-center text-[14px] tabular-nums text-white">{value}</span>
      {button(1, more, <Plus size={15} />)}
    </div>
  );
}

/** More songs than this are not looked through. */
const MOST_SONGS = 12;

/** Every text there is for the track, the one the panel was opened with among them. */
function useTexts(track: Track, lyrics: LyricsState) {
  const [songs, setSongs] = useState<FoundSong[]>([]);
  const [asking, setAsking] = useState(true);
  const [first] = useState<FoundSong | null>(() => {
    const { found, guess: title, shift, pace } = lyrics;
    const place = { shift, pace, score: 0, trust: 'likely' as const };
    const moved = shift !== 0 || pace !== 1;
    return (
      found && {
        id: 'first',
        title,
        artist: '',
        seconds: found.duration,
        text: found,
        own: true,
        place: moved ? place : undefined,
      }
    );
  });
  const title = useRef(lyrics.guess).current;
  useEffect(() => {
    const job = new AbortController();
    searchSongs(track, { title, artist: '' }, setSongs, job.signal, true)
      .catch(() => {})
      .finally(() => !job.signal.aborted && setAsking(false));
    return () => job.abort();
  }, [track, title]);

  const texts = useMemo(() => {
    const own = songs.some(({ text }) => first && sameText(text, first.text));
    const all = first && !own ? [first, ...songs] : songs;
    return all
      .filter(({ text }, i) => !all.slice(0, i).some((song) => sameText(song.text, text)))
      .slice(0, MOST_SONGS);
  }, [songs, first]);
  const { found } = lyrics;
  const shown = useMemo(() => {
    const like = (same: typeof sameText) => texts.find(({ text }) => found && same(text, found));
    return like(sameText) ?? like(sameWords);
  }, [texts, found]);
  return { texts, shown, asking };
}

export function LyricsTuner({ track, lyrics }: { track: Track; lyrics: LyricsState }) {
  const { t, i18n } = useTranslation();
  const onDisk = useCachedUrnsStore((s) => s.urns.has(track.urn));
  const { texts, shown, asking } = useTexts(track, lyrics);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState<'listening' | 'searching' | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const live = useRef(lyrics);
  live.current = lyrics;
  const tried = useRef<Tried | null>(null);
  const job = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    job.current?.abort();
    setBusy(null);
    setOutcome(null);
  }, []);
  /** Ends what is going on; the signal of the new work ends when the next one begins. */
  const begin = useCallback(
    (what: 'listening' | 'searching') => {
      stop();
      live.current.stopMarking();
      const mine = new AbortController();
      job.current = mine;
      setBusy(what);
      return mine.signal;
    },
    [stop],
  );

  /** `asked`: by the button. The panel itself moves nothing on a mere guess. */
  const run = useCallback(
    (asked: boolean) => {
      let onScreen = live.current.found;
      if (!onScreen) return;
      const signal = begin('listening');
      let remembered = false;
      const change = (heard: Heard, at: number) => {
        const { show, setPlace, remember } = live.current;
        const place = heard.places[at];
        if (!remembered) remember();
        remembered = true;
        if (heard.text !== onScreen) show({ ...heard.text, chosen: true });
        onScreen = heard.text;
        setPlace(place);
        tried.current = { ...heard, at, stood: place };
      };
      const found = (heard: Heard) => {
        setBusy('searching');
        const { text, place, places } = heard;
        const { shift, pace } = live.current;
        const other = text !== onScreen;
        if (!place) return setOutcome({ says: text.synced ? 'none' : 'untimed' });
        const says =
          place.trust === 'guess' ? 'variant' : other ? (hasWords(text) ? 'words' : 'other') : null;
        if (!other) {
          const stands = { shift, pace };
          const same = samePlace(text.synced ?? [], stands, place);
          if (place.trust === 'guess' && !asked) {
            tried.current = { ...heard, at: same ? 0 : -1, stood: stands };
            return setOutcome({ says: 'guess' });
          }
          if (same && place.trust !== 'guess') {
            tried.current = { ...heard, at: 0, stood: stands };
            return setOutcome({ says: 'same' });
          }
        }
        change(heard, 0);
        setOutcome({ says: says ?? place.trust, n: 1, of: places.length });
      };
      tuneLyrics(track, onScreen, found, signal)
        .catch(() => !signal.aborted && setOutcome((was) => was ?? { says: 'failed' }))
        .finally(() => !signal.aborted && setBusy(null));
    },
    [track, begin],
  );

  useEffect(() => {
    // A place the listener has set is not moved by a look at the panel, nor are the words that were
    // heard one by one.
    if (!live.current.place && !live.current.found?.voice?.lines) run(false);
    return () => job.current?.abort();
  }, [run]);

  /** The next place of a text that was heard already, or everything from the beginning. */
  const auto = () => {
    if (lyrics.found?.voice?.lines) {
      stop();
      if (lyrics.place) {
        lyrics.remember();
        lyrics.setPlace(undefined);
      }
      return setOutcome({ says: 'same' });
    }
    const was = tried.current;
    const lines = was?.text.synced ?? [];
    const stands = { shift: lyrics.shift, pace: lyrics.pace };
    if (
      !was ||
      was.places.length < 2 ||
      lyrics.found?.synced !== was.text.synced ||
      !samePlace(lines, stands, was.stood)
    )
      return run(true);
    const all = was.places.length;
    let at = (was.at + 1) % all;
    if (samePlace(lines, stands, was.places[at])) at = (at + 1) % all;
    stop();
    lyrics.remember();
    lyrics.setPlace(was.places[at]);
    tried.current = { ...was, at, stood: was.places[at] };
    setOutcome({ says: 'variant', n: at + 1, of: all });
  };

  const take = (song: FoundSong) => {
    if (song === shown) return;
    stop();
    void lyrics.take(song);
  };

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
    lyrics.remember();
    lyrics.startMarking();
  };
  const beginSteps = () => {
    stop();
    lyrics.remember(true);
  };
  const stepShift = (way: -1 | 1) => {
    const { shift, pace, setPlace } = live.current;
    setPlace({ shift: (Math.round(shift / SHIFT_STEP) + way) * SHIFT_STEP, pace });
  };
  /** The line that is sung now stays where it is: the speed is judged by those that follow. */
  const stepSpeed = (way: -1 | 1) => {
    const { shift, pace, setPlace } = live.current;
    const [least, most] = SPEED_RANGE;
    const speed = (Math.round(1 / pace / SPEED_STEP) + way) * SPEED_STEP;
    const next = 1 / Math.min(most, Math.max(least, speed));
    const now = getCurrentTime();
    setPlace({ shift: now - ((now - shift) / pace) * next, pace: next });
  };

  const number = (value: number, digits: number, least = 0) =>
    value.toLocaleString(i18n.language, {
      minimumFractionDigits: least,
      maximumFractionDigits: digits,
    });
  const others = texts.length > 1;
  const rest = lyrics.marked
    ? 'marked'
    : others
      ? lyrics.synced
        ? 'hint'
        : 'hintPlain'
      : 'noOther';
  const says = marks
    ? t(marks.taps.length ? 'track.tune.markMore' : 'track.tune.mark')
    : busy === 'listening'
      ? t(onDisk ? 'track.tune.listening' : 'track.tune.waiting')
      : (busy || (asking && !others)) && !outcome
        ? t('track.tune.searching')
        : t(`track.tune.${outcome?.says ?? rest}`, { ...outcome });
  return (
    <section className="lyrics-tuner app-surface" aria-label={t('track.lyricsTune')}>
      <div className="flex items-start gap-3">
        <p role="status" className="min-w-0 flex-1 pt-1.5 text-[14px] leading-snug text-white/90">
          {says}
          {(busy === 'searching' || asking) && (outcome || others) && (
            <span className="ml-2 text-white/60">{t('track.tune.searching')}</span>
          )}
        </p>
        {lyrics.undo && (
          <Button
            kind="quiet"
            onClick={() => {
              stop();
              lyrics.undo?.();
            }}
            icon={<RotateCcw size={16} />}
            className="-mt-1 px-3 text-white/80"
          >
            {t('track.tune.undo')}
          </Button>
        )}
        <Button
          kind="quiet"
          onClick={lyrics.startSearch}
          title={t('track.lyricsOther')}
          aria-label={t('track.lyricsOther')}
          className="-mt-1 text-white/60"
          icon={<Search size={18} />}
        />
        <Button
          kind="quiet"
          onClick={lyrics.stopTuning}
          title={t('common.close')}
          aria-label={t('common.close')}
          className="-mt-1 -mr-1 text-white/60"
          icon={<X size={18} />}
        />
      </div>
      <div className="find-scroll">
        <SongList
          songs={texts}
          picked={picked ?? shown?.id}
          isShown={(song) => song === shown}
          length={track.duration / 1000}
          onPick={setPicked}
          onTake={take}
          byKeys
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {lyrics.synced && (
          <>
            <Stepper
              label={t('track.lyricsOffset')}
              value={`${lyrics.shift > 0.05 ? '+' : ''}${number(Math.round(lyrics.shift * 10) / 10 || 0, 1, 1)}${t('track.secondsShort')}`}
              less={t('track.tune.earlier')}
              more={t('track.tune.later')}
              onBegin={beginSteps}
              onStep={stepShift}
            />
            <Stepper
              label={t('track.lyricsSpeed')}
              value={`×${number(1 / lyrics.pace, 3, 2)}`}
              less={t('track.tune.slower')}
              more={t('track.tune.faster')}
              onBegin={beginSteps}
              onStep={stepSpeed}
            />
          </>
        )}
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
              {lyrics.synced && <Button onClick={startMarking}>{t('track.tune.byHand')}</Button>}
              <Button onClick={auto} disabled={busy === 'listening'} icon={<MicVocal size={17} />}>
                {t('track.tune.auto')}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
