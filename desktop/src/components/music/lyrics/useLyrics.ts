import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getCurrentTime } from '../../../lib/audio';
import { lrclibGet, lrclibSearch } from '../../../lib/lrclib';
import { readLocalLrc } from '../../../lib/lyric-timing';
import {
  type LyricsFit,
  type LyricsResult,
  type LyricsSource,
  searchLyricsManual,
} from '../../../lib/lyrics';
import {
  fetchLyricsForTrack,
  firstSynced,
  lyricsQueryKey,
  searchNames,
  useLyricsSearch,
} from '../../../lib/lyrics-fetch';
import { useFittedLyrics } from '../../../lib/lyrics-fit';
import { addTap, lineToMark, type Tap, throughTaps } from '../../../lib/lyrics-pick';
import { placeByTaps } from '../../../lib/lyrics-tune';
import { findWordLyrics } from '../../../lib/lyricsplus';
import { forgetLyrics, noteLyrics, rememberLyrics } from '../../../lib/offline-index';
import { getArtistDisplay, getSong } from '../../../lib/track-display';
import { isRepaced } from '../../../lib/track-variants';
import { useCachedUrnsStore } from '../../../stores/cached-urns';
import type { Track } from '../../../stores/player';
import { useTrackOverridesStore } from '../../../stores/track-overrides';

interface Words {
  artist: string;
  title: string;
}

/** Lyrics of the words typed by hand; what is found replaces the stored ones. */
async function searchByHand(track: Track, words: Words): Promise<LyricsResult | null> {
  // The text of a sped up song was made for a longer one.
  const { duration } = isRepaced(track) ? { duration: 0 } : track;
  const seconds = duration > 0 ? duration / 1000 : undefined;
  // The names were typed by hand: they are what the song is called.
  const wordsP = findWordLyrics({ ...words, seconds, sure: !!words.artist });
  // The listener looks for a text, whatever is known of the song.
  const sung = (text: LyricsResult | null) => (text?.wordless ? null : text);
  const lrcP = lrclibGet(words.artist, words.title, seconds).then(sung);
  const backendP = searchLyricsManual(words.artist, words.title, duration);
  const timed = await wordsP.catch(() => null);
  let found = timed?.synced ? timed : await firstSynced([lrcP, backendP]);
  if (!found) {
    const [lrc, backend] = await Promise.all([lrcP.catch(() => null), backendP.catch(() => null)]);
    found = lrc?.plain ? lrc : backend?.plain ? backend : timed;
  }
  if (!found) {
    const { searchArtist, cleanTitle, sure } = searchNames(track);
    found = sung(await lrclibSearch({ artist: searchArtist, title: cleanTitle, seconds, sure }));
  }
  if (found) void rememberLyrics(track.urn, { ...found, chosen: true });
  return found;
}

/** What the listener changed for one track; the next track starts clean. */
interface Mine {
  urn: string;
  words: Words | null;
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
    words: null,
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
  // A downloaded track keeps the corrected name (local rename); others search once.
  const onDisk = useCachedUrnsStore((s) => s.urns.has(urn));
  // A file read for the track before must not land on this one.
  const reading = useRef(0);
  // The same for the voice that is listened to after a mark.
  const marking = useRef(0);
  /** The text a file took the place of: closing the file brings it back without the network. */
  const before = useRef<{ urn: string; text: LyricsResult } | null>(null);
  const current = useRef(urn);
  current.current = urn;

  const { words } = mine;
  const improving = useLyricsSearch((s) => s.urns.has(urn));
  const { data, isLoading } = useQuery({
    queryKey: words
      ? ['lyrics', 'search', words.artist, words.title, track.duration]
      : lyricsQueryKey(track),
    queryFn: () => (words ? searchByHand(track, words) : fetchLyricsForTrack(track)),
    staleTime: Number.POSITIVE_INFINITY,
    retry: 1,
  });

  const { lines: synced, shift, pace } = useFittedLyrics(track, data);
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
    change({ words: null });
  };
  const plain = data?.plain ?? null;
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
    loading: isLoading,
    /** A text with better times is still being looked for. */
    improving,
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
    guess: {
      artist: words?.artist || override?.artist || getArtistDisplay(track).primary,
      title: words?.title || override?.title || getSong(track).title,
    },
    search: (next: Words) => {
      reading.current++;
      // The stored text is the wrong one, or nobody would search.
      void forgetLyrics(urn);
      if (onDisk) {
        setOverride(urn, { title: next.title || undefined, artist: next.artist || undefined });
        void qc.invalidateQueries({ queryKey: ['lyrics', 'track', urn] });
      }
      change({ words: next, searching: false });
    },
  };
}

export type LyricsState = ReturnType<typeof useLyrics>;
