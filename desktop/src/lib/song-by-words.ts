/**
 * Finds a song by the words that are heard in it, for one whose name leads to the text of another
 * song or to none. The servers know what is sung in a song, but give no texts themselves.
 */
import { fetchWithTimeout } from './api-client';
import { lrclibSearch } from './lrclib';
import type { LyricsResult } from './lyrics';
import { richness } from './lyrics-pick';
import { findWordLyrics } from './lyricsplus';
import { mostNamed, type SongNames } from './same-song';
import { soon } from './soon';

const WAIT_MS = 4_000;
const TEXT_MS = 2_500;
/** The song is among the first answers or not there at all. */
const MOST_HITS = 5;
const MOST_SONGS = 3;

/**
 * These servers know apps, not web pages: Yandex Music refuses a request that names the page it
 * comes from, and NetEase finds nothing for one that brings back the cookie it has set itself.
 */
const AS_APP = { Origin: '', Cookie: '' };

async function ask<T>(url: string): Promise<T> {
  const options = { connectTimeout: WAIT_MS, headers: AS_APP };
  const res = await fetchWithTimeout(url, options, WAIT_MS);
  if (!res.ok) throw new Error(`the search by words answered ${res.status}`);
  return (await res.json()) as T;
}

type Hit = SongNames & { artist: string };

const joined = (artists: { name: string }[]) => artists.map(({ name }) => name).join(', ');

async function askYandex(words: string): Promise<Hit[]> {
  const query = new URLSearchParams({ type: 'track', page: '0', text: words });
  const { result } = await ask<{
    result: {
      tracks?: {
        results: { title: string; artists: { name: string }[]; durationMs?: number }[];
      };
    };
  }>(`https://api.music.yandex.net/search?${query}`);
  return (result.tracks?.results ?? []).map(({ title, artists, durationMs = 0 }) => ({
    title,
    artist: joined(artists),
    seconds: durationMs / 1000 || undefined,
  }));
}

/** Knows more English songs, and hardly any Russian ones. */
async function askNetEase(words: string): Promise<Hit[]> {
  const query = new URLSearchParams({ type: '1006', limit: String(MOST_HITS), s: words });
  const { result } = await ask<{
    result?: { songs?: { name: string; artists: { name: string }[]; duration: number }[] };
  }>(`https://music.163.com/api/search/get?${query}`);
  return (result?.songs ?? []).map(({ name, artists, duration }) => ({
    title: name,
    artist: joined(artists),
    seconds: duration / 1000 || undefined,
  }));
}

export interface HeardSong extends Hit {
  text: LyricsResult;
}

/** The texts of the songs these words are from, as far as anybody knows; the likeliest first. */
export async function songsByWords(phrases: string[]): Promise<HeardSong[]> {
  const asked = phrases.flatMap((words) => [
    askYandex(words),
    ...(/[a-z]/.test(words) ? [askNetEase(words)] : []),
  ]);
  const answers = await Promise.all(asked.map((answer) => answer.catch(() => [])));
  const songs = mostNamed(answers.map((hits) => hits.slice(0, MOST_HITS))).slice(0, MOST_SONGS);
  const texts = songs.map(async (song) => {
    const names = { ...song, sure: true };
    const found = await Promise.all([
      soon(findWordLyrics(names), null, TEXT_MS).catch(() => null),
      soon(lrclibSearch(names), null, TEXT_MS).catch(() => null),
    ]);
    return found.flatMap((text) => (text && richness(text) ? [{ ...song, text }] : []));
  });
  return (await Promise.all(texts)).flat();
}
