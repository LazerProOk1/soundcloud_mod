import { useQuery } from '@tanstack/react-query';
import React, {
  type CSSProperties,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { api } from '../../../lib/api';
import { videoUrl } from '../../../lib/asset-url';
import { getCurrentTime, readLyricsVideoClock, subscribe } from '../../../lib/audio';
import { STORAGE_HOSTS } from '../../../lib/constants';
import type { LyricsVideo } from '../../../lib/local-lyrics-video';
import { driveVideo } from '../../../lib/video-drive';
import { pickVideo, type TrackVideo as ServerVideo, videoSources } from '../../../lib/video-pick';
import type { PlaybackClock } from '../../../lib/video-sync';
import { type Track, usePlayerStore } from '../../../stores/player';
import { useSettingsStore } from '../../../stores/settings';
import { useTrackVideoStore, videoFailed } from '../../../stores/track-video';
import './track-video.css';

export const VIDEO_FILES = '.mp4,.webm,video/mp4,video/webm';
const FRESH_MS = 30 * 60_000;
const NO_VIDEOS: ServerVideo[] = [];
const NONE: readonly string[] = [];

const MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
const onMotion = (fn: () => void) => {
  MOTION.addEventListener('change', fn);
  return () => MOTION.removeEventListener('change', fn);
};

let h264: boolean | undefined;
/** Linux builds of the web view may come without the codec; reduced motion keeps the cover. */
export function useCanShowVideo(): boolean {
  const reduced = useSyncExternalStore(onMotion, () => MOTION.matches);
  h264 ??= document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"') !== '';
  return h264 && !reduced;
}

/** The server's videos of a track; undefined while it is being asked. */
function useServerVideos(track: Track, can: boolean): ServerVideo[] | undefined {
  const { data, isError } = useQuery({
    queryKey: ['track', track.urn],
    queryFn: () => api<Track>(`/tracks/${encodeURIComponent(track.urn)}`),
    enabled: can && track.videos === undefined,
    staleTime: FRESH_MS,
  });
  return track.videos ?? (data ? (data.videos ?? NO_VIDEOS) : isError ? NO_VIDEOS : undefined);
}

/**
 * What there is to play, asked also while the video is switched off: the switch says whether there
 * is anything to switch on. The own file goes before what the server has.
 */
function useSource(track: Track, own: LyricsVideo | null) {
  const can = useCanShowVideo();
  const on = useSettingsStore((s) => s.videoEnabled) && can;
  const videos = useServerVideos(track, can);
  const failed = useTrackVideoStore((s) => s.failed[track.urn] ?? NONE);
  const file = can && own && !failed.includes('own') ? own : null;
  const picked = can && !file ? pickVideo(videos, failed) : null;
  return { on, videos, failed, file, picked };
}

function trackClock(urn: string): () => PlaybackClock {
  let last: PlaybackClock = { pos: 0, at: 0, rate: 1, playing: false };
  return () => {
    const now = readLyricsVideoClock(urn);
    // No clock while the sound is held for bytes: the picture waits where it is.
    last = now
      ? { pos: now.seconds, at: performance.now(), rate: now.rate, playing: now.playing }
      : { ...last, playing: false };
    return last;
  };
}

function onPlayback(changed: () => void): () => void {
  let at = getCurrentTime();
  const offTime = subscribe(() => {
    const now = getCurrentTime();
    const jumped = Math.abs(now - at) > 0.8;
    at = now;
    if (jumped) changed();
  });
  const offPlayer = usePlayerStore.subscribe((s, prev) => {
    if (s.isPlaying !== prev.isPlaying || s.isBuffering !== prev.isBuffering) changed();
  });
  return () => {
    offTime();
    offPlayer();
  };
}

/**
 * The video of a track, in step with its sound and always mute. Fills its parent; nothing is there
 * until the first picture has come. Give it the track's urn as `key`.
 */
export const TrackVideo = React.memo(function TrackVideo({
  track,
  own = null,
  place,
}: {
  track: Track;
  own?: LyricsVideo | null;
  place: 'background' | 'cover';
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(false);
  const darkness = useSettingsStore((s) => s.videoDarkness);
  const { on, file, picked } = useSource(track, own);
  const { urn } = track;
  const kind = !on ? undefined : file ? 'own' : picked?.kind;
  const url = picked?.url;
  const loop = file ? file.timing === 'loop' : !!picked?.loop;
  const offsetMs = picked?.offsetMs ?? 0;

  useEffect(() => {
    const element = video.current;
    if (!element || !kind) return;
    const blob = file ? URL.createObjectURL(file.media) : null;
    element.volume = 0;
    const stop = driveVideo({
      video: element,
      sources: blob ? [blob] : videoSources(url ?? '', STORAGE_HOSTS).map(videoUrl),
      loop,
      offsetMs,
      clock: trackClock(urn),
      onChange: onPlayback,
      onShow: (visible, loading) => {
        setShown(visible);
        if (useTrackVideoStore.getState().loading !== loading)
          useTrackVideoStore.setState({ loading });
      },
      onFail: () => videoFailed(urn, kind),
    });
    return () => {
      stop();
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [urn, kind, file, url, loop, offsetMs]);

  if (!kind) return null;
  return (
    <div
      aria-hidden="true"
      className="track-video"
      data-place={place}
      data-shown={shown}
      style={{ '--darkness': darkness / 100 } as CSSProperties}
    >
      <video ref={video} muted playsInline disablePictureInPicture disableRemotePlayback />
    </div>
  );
});

/** Whether the track has a video and what became of it. */
export type VideoStatus = 'asking' | 'none' | 'failed' | 'off' | 'loading' | 'on';

export function useVideoStatus(track: Track, own: LyricsVideo | null): VideoStatus {
  const { on, videos, failed, file, picked } = useSource(track, own);
  const loading = useTrackVideoStore((s) => s.loading);
  if (file || picked) return !on ? 'off' : loading ? 'loading' : 'on';
  if (failed.length > 0) return 'failed';
  return videos === undefined ? 'asking' : 'none';
}
