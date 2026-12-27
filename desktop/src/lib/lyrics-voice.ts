/**
 * Asks the model the listener has downloaded where every word of a text is sung in this very
 * recording. A text that is not of this song is exchanged for the one that is.
 */
import { skipToken, useQuery } from '@tanstack/react-query';
import { Channel, invoke } from '@tauri-apps/api/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCachedUrnsStore } from '../stores/cached-urns';
import { type Track, usePlayerStore } from '../stores/player';
import { useSettingsStore } from '../stores/settings';
import { forgetTextPlace, useTrackOverridesStore } from '../stores/track-overrides';
import { getCurrentTime } from './audio';
import { getCacheInfo, isOlderUpload } from './cache';
import type { LyricsResult } from './lyrics';
import { askByTitle, askEverywhere, lyricsQueryKey } from './lyrics-fetch';
import { HEARING } from './lyrics-fit';
import { SEARCH } from './lyrics-pick';
import { MOST_NAMESAKES, soon } from './lyrics-tune';
import { getOfflineLyrics, noteLyrics, rememberLyrics } from './offline-index';
import { queryClient } from './query-client';
import { useVoiceFiles } from './voice-files';
import { agrees, heardLines, type SungLine, sungLines, type VoicePlace } from './voice-lines';

/** What another model or another way of listening gave is asked for once more. */
const VOICE = 3;
/** A place told by the beginning of the song: shown, but not kept. */
const EARLY = 0;
/** A mix has no text, and listening to it takes long. */
const LONGEST_MS = 15 * 60 * 1000;
/** So often the file of the next song is looked for, till it is there. */
const AHEAD_MS = 4_000;
/** So long a text stands still for the voice; on a slow computer it then goes on without it. */
const STILL_MS = 10_000;
/** A text with timed words, made for a recording as long as this one, is nearly always in its place. */
const SAME_LENGTH_SECS = 1;

/** The place of a text the listener has chosen and aligned; undefined where the app decides. */
function markOf(urn: string, text: LyricsResult) {
  const { lyricsOffset, lyricsPace = 1 } = useTrackOverridesStore.getState().overrides[urn] ?? {};
  if (lyricsOffset !== undefined) return { shift: lyricsOffset, pace: lyricsPace };
  return text.source === 'local' ? { shift: 0, pace: 1 } : undefined;
}

/** A place and how many seconds of the song were heard by then. */
type Early = (told: [number, VoicePlace]) => void;
type Ask = (
  texts: SungLine[][],
  early?: Early,
) => Promise<{ place: VoicePlace | null; other: boolean }>;

/** The text of the song among all that the servers have for its title. */
async function otherText(track: Track, ask: Ask): Promise<LyricsResult | null> {
  const [byTitle, ...answers] = await Promise.all([
    soon(askByTitle(track), null),
    ...askEverywhere(track).map((answer) => soon(answer, [])),
  ]);
  // Asked again at the next play: silence says nothing about the song.
  if (!byTitle) throw new Error('the server gave no answer');
  const texts = [...answers.flat(), ...byTitle.own, ...byTitle.others.slice(0, MOST_NAMESAKES)].map(
    (text) => ({ text, sung: sungLines(text) }),
  );
  const place = texts.length ? (await ask(texts.map(({ sung }) => sung))).place : null;
  if (!place) return null;
  const { text, sung } = texts[place.text];
  return { ...text, voice: { by: VOICE, lines: heardLines(sung, place, text) } };
}

/** The file of a song; without the right one there is nothing to listen to yet. */
async function pathOf(track: Track): Promise<string> {
  const file = await getCacheInfo(track.urn);
  if (!file || isOlderUpload(track, file)) throw new Error('the file is still on its way');
  return file.path;
}

/**
 * Keeps what the voice says about the shown text, or shows another one in its place. `ahead`: the
 * song does not play yet, and the one that plays goes first.
 */
async function listen(track: Track, shown: LyricsResult | null, ahead: boolean): Promise<null> {
  const { urn } = track;
  const path = await pathOf(track);
  const ask: Ask = (texts, early) =>
    invoke('voice_place_lyrics', {
      path,
      ahead,
      texts: texts.map((lines) => lines.map(({ text, time }) => ({ text, time }))),
      early: new Channel(early),
    });
  const key = lyricsQueryKey(track);
  const onPage = () => queryClient.getQueryData<LyricsResult | null>(key) ?? null;
  // A file of the listener's own is moved only next to where it stands.
  const own = shown?.source === 'local';
  const sung = shown ? sungLines(shown) : [];
  let last = shown;
  const early: Early = ([secs, place]) => {
    const plays = usePlayerStore.getState().currentTrack?.urn === urn;
    // Told once, as soon as the part that plays was heard.
    if (!shown || own || last !== shown || onPage() !== shown) return;
    if (!plays || getCurrentTime() > secs) return;
    const voice = { by: EARLY, lines: heardLines(sung, place, shown) };
    queryClient.setQueryData(key, { ...shown, voice });
    last = onPage();
  };
  const { place: here, other: foreign } = sung.length
    ? await ask([sung], early)
    : { place: null, other: false };
  const stays = here || (shown && (shown.chosen || markOf(urn, shown)));
  const other = stays ? null : await otherText(track, ask);

  // Another text came meanwhile: it is listened to on its own.
  if (onPage() !== last) return null;
  const mark = shown && markOf(urn, shown);
  if (other) {
    const text: LyricsResult = { ...other, search: SEARCH, askedAt: Date.now() };
    void rememberLyrics(urn, text);
    queryClient.setQueryData(key, text);
  } else if (shown) {
    // The voice knows better than any place that was set before: by the loudness or by hand.
    const lines =
      here && !(own && mark && !agrees(sung, here, mark)) ? heardLines(sung, here, shown) : null;
    if (lines) forgetTextPlace(urn);
    const voice = { by: VOICE, lines, other: foreign && !mark && !shown.chosen };
    void noteLyrics(urn, { voice });
    queryClient.setQueryData(key, { ...shown, voice });
  }
  return null;
}

const isWanted = (track: Track, text: LyricsResult | null) =>
  !text?.wordless && text?.voice?.by !== VOICE && track.duration <= LONGEST_MS;

const useVoiceOn = () => {
  const on = useSettingsStore((s) => s.voiceLyrics);
  return useVoiceFiles()?.state === 'ready' && on;
};

/**
 * Whether the voice is being listened to, or will be when the file is here; what it says comes with
 * the text itself.
 */
function useListening(
  track: Track | undefined,
  text: LyricsResult | null | undefined,
  ahead = false,
) {
  const wanted = useVoiceOn() && !!track && text !== undefined && isWanted(track, text);
  // The whole file is needed; it is there soon after a track starts.
  const onDisk = useCachedUrnsStore((s) => !!track && s.urns.has(track.urn));
  const { isFetching, isPending } = useQuery({
    queryKey: [
      'lyrics',
      'voice',
      track?.urn,
      text?.synced?.map((line) => line.time) ?? text?.plain,
    ],
    queryFn: () => (track ? listen(track, text ?? null, ahead) : null),
    enabled: wanted && onDisk,
    // A text chosen once more has to be heard once more, but a song without one is not listened to
    // again at every play.
    staleTime: text ? 0 : Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  return { listening: isFetching, pending: wanted && (isPending || isFetching) };
}

/**
 * The text with its lines where the voice was heard; the text itself while nothing was heard, or
 * when the listener does not want this. `lyrics` is undefined while it is still being searched for.
 */
export function useVoicedLyrics(track: Track, lyrics: LyricsResult | null | undefined) {
  const { urn } = track;
  const on = useSettingsStore((s) => s.voiceLyrics);
  const { listening, pending } = useListening(track, lyrics);
  const voice = on ? lyrics?.voice : null;
  const placed = useMemo(() => {
    if (!lyrics || !voice) return null;
    if (voice.lines) return { ...lyrics, synced: voice.lines, fit: null, hearing: HEARING };
    if (!voice.other) return null;
    // Lines that light up while other words are sung are worse than a text that stands still.
    const plain = lyrics.synced?.map((line) => line.text).join('\n') ?? lyrics.plain;
    return { ...lyrics, synced: null, plain };
  }, [lyrics, voice]);
  // A better text has just come and is not in its place yet: the old one stays till then.
  const before = useRef({ urn, placed });
  if (placed || before.current.urn !== urn) before.current = { urn, placed };
  const text = placed ?? ((listening && before.current.placed) || lyrics);

  const [slow, setSlow] = useState('');
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(setSlow, STILL_MS, urn);
    return () => clearTimeout(timer);
  }, [pending, urn]);
  const still = pending && text === lyrics && slow !== urn && !(lyrics && isMadeFor(track, lyrics));
  return { text, listening, still };
}

const isMadeFor = ({ duration }: Track, text: LyricsResult) =>
  !!text.synced?.some((line) => line.words?.length) &&
  Math.abs((text.duration ?? 0) - duration / 1000) <= SAME_LENGTH_SECS;

/**
 * Listens to the song that plays as soon as its file is here, and then to the next one, so that the
 * words of both are ready before they are looked at. Mounted once in AppShell.
 */
export function useVoiceAhead() {
  const on = useVoiceOn();
  const current = usePlayerStore((s) => s.currentTrack) ?? undefined;
  const next = usePlayerStore((s) => (s.isPlaying ? s.queue[s.queueIndex + 1] : undefined));
  const onDisk = useCachedUrnsStore((s) => !!current && s.urns.has(current.urn));

  // biome-ignore lint/correctness/useExhaustiveDependencies: the same track may come as a new object
  useEffect(() => {
    if (on && onDisk && current) void hear(current, false);
  }, [on, onDisk, current?.urn]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the same track may come as a new object
  useEffect(() => {
    if (!on || !next) return;
    const timer = setInterval(async () => {
      if (await hear(next, true)) clearInterval(timer);
    }, AHEAD_MS);
    return () => clearInterval(timer);
  }, [on, current?.urn, next?.urn]);

  const { listening } = useListening(current, useFoundText(current));
  useListening(listening ? undefined : next, useFoundText(next), true);
}

/** Has the song heard before its text is here. False: its file is not here yet. */
async function hear(track: Track, ahead: boolean): Promise<boolean> {
  if (!isWanted(track, await getOfflineLyrics(track.urn))) return true;
  const path = await pathOf(track).catch(() => null);
  if (!path) return false;
  useCachedUrnsStore.getState().markCached(track.urn);
  // What fails here is asked again when the text comes.
  void invoke('voice_hear', { path, ahead }).catch(() => {});
  return true;
}

/** The text, once somebody has asked for it. */
const useFoundText = (track: Track | undefined) =>
  useQuery<LyricsResult | null>({
    queryKey: track ? lyricsQueryKey(track) : ['lyrics', 'track'],
    queryFn: skipToken,
  }).data;
