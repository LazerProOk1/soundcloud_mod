import { fetch } from '@tauri-apps/plugin-http';
import { useSettingsStore } from '../stores/settings';
import type { LyricsResult } from './lyrics';
import { timedLines } from './lyrics-pick';
import { isSameSong, type SongNames } from './same-song';
import { readWordLyrics, type WordLyricsAnswer } from './word-lines';

/**
 * Lyrics+, an open community server (github.com/ibratabian17/lyricsplus): the one place that gives
 * the time of every word for most songs. It runs on donations, so it is asked once per track that
 * is played and never for a whole library.
 */
const URL = 'https://lyricsplus.binimum.org/v2/lyrics/get';

/** The text, or null when the server knows none. Rejects when the server gives no answer. */
export async function findWordLyrics(
  asked: SongNames & { artist: string },
): Promise<LyricsResult | null> {
  const { artist, title, seconds } = asked;
  if (!useSettingsStore.getState().lyricsFindWords || !title) return null;
  const query = new URLSearchParams({ title, artist });
  if (seconds) query.set('duration', String(Math.round(seconds)));
  const res = await fetch(`${URL}?${query}`, { method: 'GET', connectTimeout: 5000 });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Lyrics+ answered ${res.status}`);
  const answer = (await res.json()) as WordLyricsAnswer;
  const found = answer.processingTime?.selectedSongMetadata;
  const names = {
    title: found?.title ?? answer.metadata?.title ?? '',
    artist: found?.artist ?? answer.metadata?.artist,
    seconds: found?.duration,
  };
  if (!isSameSong(asked, names)) return null;
  const lines = readWordLyrics(answer);
  if (!lines.length) return null;
  const synced = timedLines(lines);
  return {
    synced,
    plain: synced ? null : lines.map((line) => line.text).join('\n'),
    source: 'lyricsplus',
    language: answer.metadata?.language ?? null,
    duration: found?.duration,
  };
}
