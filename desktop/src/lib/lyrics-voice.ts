/**
 * Asks the model the listener has downloaded where every word of a text is sung in this very
 * recording. A text that is not of this song is exchanged for the one that is.
 */
import { useQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { useMemo } from 'react';
import { useCachedUrnsStore } from '../stores/cached-urns';
import type { Track } from '../stores/player';
import { useSettingsStore } from '../stores/settings';
import { useTrackOverridesStore } from '../stores/track-overrides';
import { getCacheInfo } from './cache';
import type { LyricsResult } from './lyrics';
import { askByTitle, askEverywhere, lyricsQueryKey } from './lyrics-fetch';
import { HEARING } from './lyrics-fit';
import { SEARCH } from './lyrics-pick';
import { MOST_NAMESAKES, soon } from './lyrics-tune';
import { noteLyrics, rememberLyrics } from './offline-index';
import { queryClient } from './query-client';
import { useVoiceFiles } from './voice-files';
import { agrees, heardLines, type SungLine, sungLines, type VoicePlace } from './voice-lines';

/** What another model or another way of listening gave is asked for once more. */
const VOICE = 1;
/** A mix has no text, and listening to it takes long. */
const LONGEST_MS = 15 * 60 * 1000;

/** The place of a text the listener has chosen and aligned; undefined where the app decides. */
function markOf(urn: string, text: LyricsResult) {
  const { lyricsOffset, lyricsPace = 1 } = useTrackOverridesStore.getState().overrides[urn] ?? {};
  if (lyricsOffset !== undefined) return { shift: lyricsOffset, pace: lyricsPace };
  return text.source === 'local' ? { shift: 0, pace: 1 } : undefined;
}

type Ask = (texts: SungLine[][]) => Promise<VoicePlace | null>;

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
  const place = texts.length ? await ask(texts.map(({ sung }) => sung)) : null;
  if (!place) return null;
  const { text, sung } = texts[place.text];
  return { ...text, voice: { by: VOICE, lines: heardLines(sung, place, text) } };
}

/** Keeps what the voice says about the shown text, or shows another one in its place. */
async function listen(track: Track, shown: LyricsResult | null): Promise<null> {
  const { urn } = track;
  const file = await getCacheInfo(urn);
  if (!file) return null;
  const ask: Ask = (texts) =>
    invoke('voice_place_lyrics', {
      path: file.path,
      texts: texts.map((lines) => lines.map(({ text, time }) => ({ text, time }))),
    });
  const sung = shown ? sungLines(shown) : [];
  const here = sung.length ? await ask([sung]) : null;
  const stays = here || (shown && (shown.chosen || markOf(urn, shown)));
  const other = stays ? null : await otherText(track, ask);

  const key = lyricsQueryKey(track);
  // Another text came meanwhile: it is listened to on its own.
  if ((queryClient.getQueryData(key) ?? null) !== shown) return null;
  const mark = shown && markOf(urn, shown);
  if (other && !mark) {
    const text: LyricsResult = { ...other, search: SEARCH, askedAt: Date.now() };
    void rememberLyrics(urn, text);
    queryClient.setQueryData(key, text);
  } else if (shown) {
    const lines =
      here && (!mark || agrees(sung, here, mark)) ? heardLines(sung, here, shown) : null;
    // The heard lines are in their place already.
    if (mark && lines) {
      const { setOverride } = useTrackOverridesStore.getState();
      setOverride(urn, { lyricsOffset: undefined, lyricsPace: undefined });
    }
    const voice = { by: VOICE, lines };
    void noteLyrics(urn, { voice });
    queryClient.setQueryData(key, { ...shown, voice });
  }
  return null;
}

/**
 * The text with its lines where the voice was heard; the text itself while nothing was heard, or
 * when the listener does not want this. `lyrics` is undefined while it is still being searched for.
 */
export function useVoicedLyrics(track: Track, lyrics: LyricsResult | null | undefined) {
  const on = useSettingsStore((s) => s.voiceLyrics);
  const ready = useVoiceFiles()?.state === 'ready';
  // The whole file is needed; it is there soon after a track starts.
  const onDisk = useCachedUrnsStore((s) => s.urns.has(track.urn));
  const wanted =
    lyrics !== undefined &&
    !lyrics?.wordless &&
    lyrics?.voice?.by !== VOICE &&
    track.duration <= LONGEST_MS;
  const { isFetching: listening } = useQuery({
    queryKey: [
      'lyrics',
      'voice',
      track.urn,
      lyrics?.synced?.map((line) => line.time) ?? lyrics?.plain,
    ],
    queryFn: () => listen(track, lyrics ?? null),
    enabled: on && ready && onDisk && wanted,
    staleTime: Number.POSITIVE_INFINITY,
    // A song without a text is not listened to again at every play.
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const lines = on ? lyrics?.voice?.lines : null;
  const text = useMemo(
    () => (lyrics && lines ? { ...lyrics, synced: lines, fit: null, hearing: HEARING } : lyrics),
    [lyrics, lines],
  );
  return { text, listening };
}
