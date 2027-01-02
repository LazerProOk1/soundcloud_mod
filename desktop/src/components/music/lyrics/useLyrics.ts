import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getCurrentTime } from '../../../lib/audio';
import { readLocalLrc } from '../../../lib/lyric-timing';
import type { LyricsFit, LyricsResult, LyricsSource } from '../../../lib/lyrics';
import { fetchLyricsForTrack, lyricsQueryKey, useLyricsSearch } from '../../../lib/lyrics-fetch';
import { useFittedLyrics } from '../../../lib/lyrics-fit';
import {
  addTap,
  isRichest,
  lineToMark,
  placedAfter,
  sameWords,
  type Tap,
  throughTaps,
} from '../../../lib/lyrics-pick';
import { type FoundSong, wordsOf } from '../../../lib/lyrics-search';
import { placeByTaps } from '../../../lib/lyrics-tune';
import { useVoicedLyrics } from '../../../lib/lyrics-voice';
import { forgetLyrics, noteLyrics, rememberLyrics } from '../../../lib/offline-index';
import { getSong } from '../../../lib/track-display';
import type { Track } from '../../../stores/player';
import { useTrackOverridesStore } from '../../../stores/track-overrides';

/** What the listener changed for one track; the next track starts clean. */
interface Mine {
  urn: string;
  searching: boolean;
  /** The panel that puts the text where the voice is is open. */
  tuning: boolean;
  /**
   * Given while the listener shows which lines are being sung: those already marked, and the own
   * time of the one to wait for.
   */
  marks: { taps: Tap[]; next: number | undefined } | null;
  /** The text goes through the lines the listener has marked. */
  marked: boolean;
  /** How the text stood before each change made in that panel, the last one at the end. */
  history: Stood[];
}

interface Stood {
  text: LyricsResult;
  /** Undefined where the app decides. */
  place: LyricsFit | undefined;
  /** Many small steps of one kind are taken back at once. */
  small: boolean;
}

/** From hearing a line begin to pressing it. */
const REACTION_SECS = 0.2;

export function useLyrics(track: Track) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { urn } = track;
  const clean: Mine = {
    urn,
    searching: false,
    tuning: false,
    marks: null,
    marked: false,
    history: [],
  };
  const [state, setState] = useState<Mine>(clean);
  const mine = state.urn === urn ? state : clean;
  const change = (next: Partial<Mine>) =>
    setState((prev) => ({ ...(prev.urn === urn ? prev : clean), ...next }));

  const override = useTrackOverridesStore((s) => s.getOverride(urn));
  const setOverride = useTrackOverridesStore((s) => s.setOverride);
  // A file read for the track before must not land on this one.
  const reading = useRef(0);
  // The same for the voice that is listened to after a mark.
  const marking = useRef(0);
  /** The text a file took the place of: closing the file brings it back without the network. */
  const before = useRef<{ urn: string; text: LyricsResult } | null>(null);
  const current = useRef(urn);
  current.current = urn;

  const improving = useLyricsSearch((s) => s.urns.has(urn));
  const { data: found, isLoading } = useQuery({
    queryKey: lyricsQueryKey(track),
    queryFn: () => fetchLyricsForTrack(track),
    staleTime: Number.POSITIVE_INFINITY,
    retry: 1,
  });

  const { text: data, listening, still } = useVoicedLyrics(track, found);
  const { lines, shift, pace, ...fitted } = useFittedLyrics(track, data);
  // Whoever opens the panel wants to see the lines move, to put them right.
  const lost = fitted.lost && !mine.tuning;
  const synced = lost ? null : lines;
  const source: LyricsSource = data?.source ?? 'none';
  const setPlace = (place: LyricsFit | undefined) => {
    const round = (value: number, steps: number) => Math.round(value * steps) / steps;
    setOverride(urn, {
      lyricsOffset: place && round(place.shift, 100),
      lyricsPace: place && round(place.pace, 10_000),
    });
    // Aligned by the listener: this text and its place are kept for good.
    void noteLyrics(urn, { chosen: !!place || source === 'local' });
  };
  /** Shows another text in place of this one. */
  const show = (text: LyricsResult) => {
    void rememberLyrics(urn, text);
    qc.setQueryData(lyricsQueryKey(track), text);
  };
  /**
   * Shows the text of a song the listener has picked. What was there can be brought back: by the
   * panel, or by a message where the panel is not open.
   */
  const take = async (song: FoundSong) => {
    reading.current++;
    // A guess is left to the app, which puts a new text where it can.
    const heard = song.place && song.place.trust !== 'guess' ? song.place : undefined;
    const text = { ...song.text, chosen: true };
    remember();
    setPlace(heard);
    show(text);
    change({ searching: false, marks: null, marked: false });
    if (data && !data.wordless && !mine.tuning) {
      toast(t('track.find.taken'), {
        action: {
          label: t('common.bringBack'),
          onClick: () => {
            setPlace(place);
            show(data);
          },
        },
      });
    }
    const stands = () => [
      qc.getQueryData(lyricsQueryKey(track)),
      useTrackOverridesStore.getState().getOverride(urn),
    ];
    const [shown, marked] = stands();
    const better = isRichest(text) ? null : await wordsOf(song);
    if (!better || !sameWords(text, better.text)) return;
    // Meanwhile the listener may have taken another text or moved this one.
    const now = stands();
    if (now[0] !== shown || now[1] !== marked) return;
    setPlace(heard && (placedAfter({ text, place: heard }, better.text) ?? undefined));
    show({ ...better.text, chosen: true });
  };
  const plain = lost ? lines?.map((line) => line.text).join('\n') : (data?.plain ?? null);
  const { marks, history } = mine;
  /** The place the listener gave the text; undefined while the app decides. */
  const place: LyricsFit | undefined =
    override?.lyricsOffset === undefined ? undefined : { shift, pace };
  /** To be called before a change that can be taken back. */
  const remember = (small = false) => {
    if (!data || (small && history[history.length - 1]?.small)) return;
    change({ history: [...history, { text: data, place, small }] });
  };
  const differs = (was: Stood) =>
    was.text.synced !== data?.synced ||
    was.text.plain !== data?.plain ||
    was.place?.shift !== place?.shift ||
    was.place?.pace !== place?.pace;
  /** A change that changed nothing is not a step back. */
  const last = history.map(differs).lastIndexOf(true);
  const marksAfter = (taps: Tap[], place: LyricsFit) => ({
    taps,
    next: lineToMark(data?.synced ?? [], place, getCurrentTime(), taps),
  });
  /** `marked`: what was marked so far is enough. */
  const stopMarking = (marked = false) => {
    marking.current++;
    change({ marks: null, marked });
  };
  /** The line of this own time is being sung now. */
  const mark = async (line: number) => {
    if (!marks || !data) return;
    const id = ++marking.current;
    const taps = addTap(marks.taps, [line, getCurrentTime() - REACTION_SECS]);
    const through = throughTaps(taps, pace);
    setPlace(through);
    change({ marks: marksAfter(taps, through) });
    // Next to a marked line the voice tells the speed and corrects the finger.
    const heard = await placeByTaps(track, data, taps).catch(() => null);
    if (id !== marking.current || current.current !== urn) return;
    if (heard) setPlace(heard);
    if (heard || taps.length > 1) change({ marks: null, marked: true });
  };

  return {
    /** Nothing is here yet; without a text the voice may still tell which song it is. */
    loading: isLoading || (!data && (still || listening)),
    /** A text with better times is still being looked for. */
    improving: improving || listening,
    /** Where the lines belong is not known yet, but will be in a moment. */
    still: still || fitted.still,
    /** The text is of another version, and nobody can tell where its lines are sung. */
    lost,
    synced,
    plain,
    source,
    /** The source gives the time of every word, not only of the lines. */
    timedWords: !!synced?.some((line) => line.words?.length),
    text: synced ? synced.map((line) => line.text).join('\n') : plain,
    /** Nobody sings here: there is nothing to look for. */
    wordless: !!data?.wordless,

    /** The text as it was found, before it was moved. */
    found: data ?? null,
    shift,
    pace,
    place,
    setPlace,
    show,
    remember,
    /** Null when there is nothing to take back. */
    undo:
      last < 0
        ? null
        : () => {
            const was = history[last];
            setPlace(was.place);
            show({ ...was.text, chosen: was.text.chosen || !!was.place });
            change({ history: history.slice(0, last), marks: null, marked: false });
          },
    tuning: mine.tuning,
    startTuning: () => change({ tuning: true }),
    stopTuning: () => {
      stopMarking();
      change({ tuning: false });
    },
    marks,
    marked: mine.marked,
    /** Also asks for another line when the one to wait for has passed. */
    startMarking: () =>
      change({ marks: marksAfter(marks?.taps ?? [], { shift, pace }), marked: false }),
    stopMarking,
    markNext: () => marks?.next !== undefined && void mark(marks.next),
    /** The line shown at `time` is being sung now. */
    markShown: (time: number) => void mark((time - shift) / pace),
    /** When the line to wait for comes, as the text stands now. */
    nextAt: marks?.next === undefined ? undefined : marks.next * pace + shift,

    fromFile: source === 'local',
    openFile: async (file: File) => {
      const id = ++reading.current;
      const lines = await readLocalLrc(file).catch(() => null);
      if (id !== reading.current || current.current !== urn) return;
      if (!lines) {
        toast.error(t('track.lyricsFileError'));
        return;
      }
      // Kept like any other text: the file is there again when the track is played next time.
      const text: LyricsResult = {
        synced: lines,
        plain: null,
        source: 'local',
        language: null,
        chosen: true,
      };
      if (data && source !== 'local') before.current = { urn, text: data };
      setOverride(urn, { lyricsOffset: undefined, lyricsPace: undefined });
      show(text);
    },
    closeFile: () => {
      reading.current++;
      setOverride(urn, { lyricsOffset: undefined, lyricsPace: undefined });
      const old = before.current?.urn === urn ? before.current.text : null;
      before.current = null;
      if (old) {
        show(old);
      } else {
        void forgetLyrics(urn).then(() => qc.resetQueries({ queryKey: lyricsQueryKey(track) }));
      }
    },

    renamed: !!override?.artist || !!override?.title,
    searching: mine.searching,
    startSearch: () => change({ searching: true }),
    stopSearch: () => change({ searching: false }),
    /** What the song is called, as far as the app knows. */
    guess: override?.title || getSong(track).title,
    take,
  };
}

export type LyricsState = ReturnType<typeof useLyrics>;
