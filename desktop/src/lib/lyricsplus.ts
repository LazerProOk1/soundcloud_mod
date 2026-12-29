import { useSettingsStore } from '../stores/settings';
import { fetchWithTimeout } from './api-client';
import type { LyricsResult } from './lyrics';
import { timedLines, withoutCredits } from './lyrics-pick';
import { isSameSong, type SongNames } from './same-song';
import { readWordLyrics, type WordLyricsAnswer } from './word-lines';

/**
 * Lyrics+, an open community server (github.com/ibratabian17/lyricsplus): the one place that gives
 * the time of every word for most songs. It runs on donations, so it is asked once per track that
 * is played and never for a whole library.
 */
const URL = 'https://lyricsplus.binimum.org/v2/lyrics/get';
/** On a bad day it thinks for half a minute, and on a worse one it never answers. */
const WAIT_MS = 30_000;
/**
 * A server that has left a question without an answer is left alone for a while. One that only
 * thinks for long does so about one song, and knows the next one at once.
 */
const SILENT_MS = 5_000;
const PAUSE_MS = 20_000;
let pausedTill = 0;

export const isPaused = () => Date.now() < pausedTill;

async function request(query: URLSearchParams): Promise<Response> {
  if (isPaused()) throw new Error('Lyrics+ is silent');
  const asked = Date.now();
  try {
    const res = await fetchWithTimeout(`${URL}?${query}`, { connectTimeout: 5000 }, WAIT_MS);
    pausedTill = 0;
    return res;
  } catch (error) {
    if (Date.now() - asked >= SILENT_MS) pausedTill = Date.now() + PAUSE_MS;
    throw error;
  }
}

/** The text, or null when the server knows none. Rejects when the server gives no answer. */
export async function findWordLyrics(
  asked: SongNames & { artist: string },
): Promise<LyricsResult | null> {
  const { artist, title, seconds } = asked;
  if (!useSettingsStore.getState().lyricsFindWords || !title) return null;
  const query = new URLSearchParams({ title, artist });
  if (seconds) query.set('duration', String(Math.round(seconds)));
  const res = await request(query);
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
  const lines = withoutCredits(readWordLyrics(answer), title);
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
