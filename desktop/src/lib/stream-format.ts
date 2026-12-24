/** What is really playing, read from the file and not from a promise about it. */
export interface StreamFormat {
  /** "AAC", "MP3"…; null when the file does not tell. */
  codec: string | null;
  kbps: number | null;
  source: string | null;
}

const USUAL = [64, 96, 128, 160, 192, 256, 320];

/** Bitrate of a file; the wrapping of its segments adds a little, so it snaps to a usual one. */
export function bitrateOf(bytes: number, seconds: number): number | null {
  if (!(bytes > 0) || !(seconds > 1)) return null;
  const kbps = (bytes * 8) / 1000 / seconds;
  return USUAL.find((usual) => Math.abs(kbps / usual - 1) < 0.03) ?? Math.round(kbps);
}
