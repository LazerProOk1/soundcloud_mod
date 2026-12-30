import { api } from './api';
import { type LyricLine, parseLRC } from './lyric-timing';
import { timedLines, withoutPreface } from './lyrics-pick';

export { type LyricLine, parseLRC } from './lyric-timing';

export type LyricsSource =
  | 'lyricsplus'
  | 'lrclib'
  | 'musixmatch'
  | 'genius'
  | 'netease'
  | 'self_gen'
  /** A file of the listener's own. */
  | 'local'
  | 'none';

/** `time * pace + shift` is when a line of a text sounds in the recording that plays. */
export interface LyricsFit {
  shift: number;
  pace: number;
  /** How clearly the voice speaks for the place; 0 when only the lengths do. */
  score?: number;
  /** Nobody can tell where the lines are sung: the place is a mere guess. */
  lost?: boolean;
  /** Lines timed wrong in the text, by number, and their right times in it. */
  slips?: [number, number][];
}

export interface LyricsResult {
  plain: string | null;
  synced: LyricLine[] | null;
  source: LyricsSource;
  language: string | null;
  /** Length in seconds of the recording the text was timed to, where the source tells it. */
  duration?: number;
  /** What the sound of this recording said about the text; null when it said nothing. */
  fit?: LyricsFit | null;
  /** Which way of listening gave `fit`, see `HEARING`. */
  hearing?: number;
  /**
   * What the model that hears the voice said, see `VOICE`; no lines when it was not sure. `other`:
   * other words are sung in this recording.
   */
  voice?: { by: number; lines: LyricLine[] | null; other?: boolean };
  /** Chosen or aligned by the listener: never exchanged for another text. */
  chosen?: boolean;
  /** When a better text was last searched for. */
  askedAt?: number;
  /** Which search found it, see `SEARCH`. */
  search?: number;
  /** Nobody sings in this song: there is no text, and none is missing. */
  wordless?: boolean;
}

/** What is kept of a song without words. */
export const WORDLESS: LyricsResult = {
  plain: null,
  synced: null,
  source: 'none',
  language: null,
  wordless: true,
};

interface BackendLyricsResponse {
  scTrackId: string;
  syncedLrc: string | null;
  plainText: string | null;
  source: LyricsSource;
  language: string | null;
  languageConfidence: number | null;
}

function toResult(data: BackendLyricsResponse | null): LyricsResult | null {
  if (!data) return null;
  return withoutPreface({
    plain: data.plainText,
    synced: data.syncedLrc ? timedLines(parseLRC(data.syncedLrc)) : null,
    source: data.source,
    language: data.language,
  });
}

/** Load lyrics by track URN/id. Backend resolves artist/title itself and writes to cache. */
export async function getLyricsByTrack(scTrackId: string): Promise<LyricsResult | null> {
  const data = await api<BackendLyricsResponse>(
    `/lyrics/${encodeURIComponent(scTrackId)}`,
    undefined,
    7_000,
  ).catch(() => null);
  return toResult(data);
}

/** Manual search — preview only. Backend does NOT read or write cache. */
export async function searchLyricsManual(
  artist: string,
  title: string,
  durationMs?: number,
): Promise<LyricsResult | null> {
  const params = new URLSearchParams({ artist, title });
  if (durationMs && Number.isFinite(durationMs) && durationMs > 0) {
    params.set('duration', String(Math.round(durationMs)));
  }
  const data = await api<BackendLyricsResponse>(`/lyrics/search?${params}`, undefined, 7_000).catch(
    () => null,
  );
  return toResult(data);
}
