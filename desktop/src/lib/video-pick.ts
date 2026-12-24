/**
 * Which video plays behind a track. The server lists what it has: a clip, a short loop, a generated
 * one. The video code (video-pick, video-sync, video-drive) is ported from SoundCloud-Desktop, MIT:
 * https://github.com/zxcloli666/SoundCloud-Desktop
 */
export interface TrackVideo {
  kind: string;
  url: string;
  offsetMs: number;
  loop: boolean;
}

/** Best first. A kind a newer server may add is left alone. */
const KINDS = ['clip', 'loop', 'generated'];

export function pickVideo(
  videos: TrackVideo[] | undefined,
  failed: readonly string[],
): TrackVideo | null {
  const usable = (videos ?? []).filter((v) => KINDS.includes(v.kind) && !failed.includes(v.kind));
  usable.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  return usable[0] ?? null;
}

/** Where to load a video from: the storage mirrors first, some networks cannot reach the original. */
export function videoSources(url: string, hosts: readonly string[]): string[] {
  const { pathname } = new URL(url);
  return [...new Set([...hosts.map((host) => host + pathname), url])];
}
