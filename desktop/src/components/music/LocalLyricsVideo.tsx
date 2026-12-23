import { type CSSProperties, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readLyricsVideoClock, subscribe } from '../../lib/audio';
import {
  attachLyricsVideo,
  changeLyricsVideoTiming,
  clipKey,
  DEFAULT_VIDEO_PREFS,
  detachLyricsVideo,
  type LyricsVideo,
  LyricsVideoError,
  type LyricsVideoFailure,
  MAX_VIDEO_DARKNESS,
  MIN_VIDEO_DARKNESS,
  persistVideoPrefs,
  readLyricsVideo,
  readVideoPrefs,
} from '../../lib/local-lyrics-video';
import { useAuthStore } from '../../stores/auth';
import { usePlayerStore } from '../../stores/player';
import './local-lyrics-video.css';

type Binding = {
  key: string;
  clip: LyricsVideo | null;
  busy: boolean;
  failure: LyricsVideoFailure | null;
};

/** User opt-in does not depend on a clip, the active lyric state, or transport. */
export function useLocalLyricsVideo(urn: string | null) {
  const profile = useAuthStore((s) => s.ownerUrn ?? (s.sessionId ? null : 'local'));
  const key = profile && urn ? clipKey(profile, urn) : null;
  const [prefsState, setPrefsState] = useState<{
    profile: string;
    value: typeof DEFAULT_VIDEO_PREFS;
  } | null>(null);
  const [binding, setBinding] = useState<Binding | null>(null);
  const lifetime = useRef<AbortController>(null);
  const [rejectedMedia, rejectMedia] = useState<Blob | null>(null);
  const prefs =
    prefsState?.profile === profile
      ? (prefsState?.value ?? DEFAULT_VIDEO_PREFS)
      : DEFAULT_VIDEO_PREFS;

  useLayoutEffect(() => {
    if (profile) setPrefsState({ profile, value: readVideoPrefs(profile) });
  }, [profile]);

  useLayoutEffect(() => {
    rejectMedia(null);
    if (!key) {
      // The stored copy stays on disk, but the closed view need not hold a Blob.
      setBinding(null);
      return;
    }
    const local = new AbortController();
    lifetime.current = local;
    const { signal } = local;
    setBinding({ key, clip: null, busy: true, failure: null });
    void readLyricsVideo(key, signal).then(
      (clip) => {
        if (!signal.aborted) setBinding({ key, clip, busy: false, failure: null });
      },
      () => {
        if (!signal.aborted) setBinding({ key, clip: null, busy: false, failure: 'storage' });
      },
    );
    return () => {
      local.abort();
      lifetime.current = null;
    };
  }, [key]);

  const current = binding?.key === key ? binding : null;
  const fail = (failure: LyricsVideoFailure | null) =>
    setBinding((old) => (old && old.key === key ? { ...old, failure } : old));

  async function change(action: (id: string, signal: AbortSignal) => Promise<LyricsVideo | null>) {
    const signal = lifetime.current?.signal;
    if (!key || !current || current.busy || !signal || signal.aborted) return;
    setBinding({ ...current, busy: true, failure: null });
    try {
      const clip = await action(key, signal);
      if (!signal.aborted) {
        rejectMedia(null);
        setBinding({ key, clip, busy: false, failure: null });
      }
    } catch (error) {
      if (!signal.aborted)
        setBinding({
          ...current,
          busy: false,
          failure: error instanceof LyricsVideoError ? error.reason : 'storage',
        });
    }
  }

  return {
    key,
    prefs,
    clip: current?.clip ?? null,
    busy: current?.busy ?? true,
    failure: current?.failure ?? null,
    decodeBlocked: Boolean(current?.clip && current.clip.media === rejectedMedia),
    setPrefs(update: Partial<typeof DEFAULT_VIDEO_PREFS>) {
      if (!profile) return;
      const next = { ...prefs, ...update };
      try {
        persistVideoPrefs(profile, next);
        setPrefsState({ profile, value: next });
        if (update.enabled) {
          rejectMedia(null);
          if (current?.failure === 'decode') fail(null);
        }
      } catch {
        fail('storage');
      }
    },
    attach: (file: File) =>
      change((id, signal) => attachLyricsVideo(id, file, current?.clip?.timing ?? 'clip', signal)),
    timing: (timing: LyricsVideo['timing']) =>
      change((id, signal) => changeLyricsVideoTiming(id, timing, signal)),
    detach: () => change(detachLyricsVideo),
    unavailable: () => {
      rejectMedia(current?.clip?.media ?? null);
      fail('decode');
    },
  };
}

export function useVideoPresentationAllowed(watch: boolean) {
  const [allowed, setAllowed] = useState(false);
  useLayoutEffect(() => {
    if (!watch) {
      setAllowed(false);
      return;
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setAllowed(document.visibilityState === 'visible' && !motion.matches);
    const hide = () => setAllowed(false);
    update();
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', update);
    motion.addEventListener('change', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', update);
      motion.removeEventListener('change', update);
    };
  }, [watch]);
  return watch && allowed;
}

export function LocalLyricsVideoControls({
  video,
}: {
  video: ReturnType<typeof useLocalLyricsVideo>;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { t } = useTranslation();
  if (!video.key) return null;
  return (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="local-lyrics-video__control ui-track"
      >
        {t('track.videoBackground')}
      </button>
      {open && (
        <fieldset id={id} className="local-lyrics-video__menu">
          <legend className="sr-only">{t('track.videoBackground')}</legend>
          <label className="local-lyrics-video__row">
            <input
              type="checkbox"
              checked={video.prefs.enabled}
              onChange={(e) => video.setPrefs({ enabled: e.currentTarget.checked })}
            />
            {t('track.videoEnable')}
          </label>
          <p className="local-lyrics-video__hint">{t('track.videoPrivate')}</p>
          <label className="local-lyrics-video__control local-lyrics-video__file ui-track">
            {t('track.videoChoose')}
            <input
              type="file"
              className="sr-only"
              accept=".mp4,.webm,video/mp4,video/webm"
              disabled={video.busy}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (file) void video.attach(file);
              }}
            />
          </label>
          {video.clip && (
            <>
              <p className="local-lyrics-video__hint">{t('track.videoAttached')}</p>
              <label className="local-lyrics-video__row">
                {t('track.videoTiming')}
                <select
                  value={video.clip.timing}
                  disabled={video.busy}
                  onChange={(e) =>
                    void video.timing(e.currentTarget.value === 'loop' ? 'loop' : 'clip')
                  }
                >
                  <option value="clip">{t('track.videoClip')}</option>
                  <option value="loop">{t('track.videoLoop')}</option>
                </select>
              </label>
              <button
                type="button"
                className="local-lyrics-video__control ui-track"
                disabled={video.busy}
                onClick={() => void video.detach()}
              >
                {t('track.videoDetach')}
              </button>
            </>
          )}
          <label className="local-lyrics-video__slider">
            <span className="local-lyrics-video__row">
              {t('track.videoDarkness')}
              <span className="local-lyrics-video__hint" aria-hidden="true">
                {video.prefs.darkness}%
              </span>
            </span>
            <input
              type="range"
              min={MIN_VIDEO_DARKNESS}
              max={MAX_VIDEO_DARKNESS}
              value={video.prefs.darkness}
              onChange={(e) => video.setPrefs({ darkness: e.currentTarget.valueAsNumber })}
            />
          </label>
          {video.failure && <p role="status">{t(`track.videoFailure.${video.failure}`)}</p>}
        </fieldset>
      )}
    </div>
  );
}

const MAX_DECODE_AXIS = 1920;
const MAX_DECODE_PIXELS = 1920 * 1080;
const MAX_DURATION = 15 * 60;

/** One object URL; the audio clock is the only playback master. */
export function LocalLyricsVideo({
  clip,
  urn,
  darkness,
  onDecodeFailure,
  onPresented,
}: {
  clip: LyricsVideo;
  urn: string;
  darkness: number;
  onDecodeFailure: () => void;
  onPresented: (value: LyricsVideo | null) => void;
}) {
  const element = useRef<HTMLVideoElement>(null);
  const failRef = useRef(onDecodeFailure);
  failRef.current = onDecodeFailure;
  const [visible, setVisible] = useState(false);

  useLayoutEffect(() => {
    onPresented(visible ? clip : null);
    return () => {
      if (visible) onPresented(null);
    };
  }, [clip, visible, onPresented]);

  useLayoutEffect(() => {
    const mounted = element.current;
    if (!mounted) return;
    const video = mounted;
    let disposed = false;
    let playRequested = false;
    setVisible(false);
    const lockMute = () => {
      if (!video.muted) video.muted = true;
      if (video.volume !== 0) video.volume = 0;
    };
    video.defaultMuted = true;
    lockMute();
    const url = URL.createObjectURL(clip.media);

    function dispose() {
      if (disposed) return;
      disposed = true;
      stopClock();
      stopPlayer();
      for (const [event, listener] of listeners) video.removeEventListener(event, listener);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }

    function fail() {
      if (disposed) return;
      setVisible(false);
      dispose();
      failRef.current();
    }

    function sync() {
      if (disposed) return;
      try {
        syncFrame();
      } catch {
        fail();
      }
    }

    function syncFrame() {
      const clock = readLyricsVideoClock(urn);
      const duration = video.duration;
      if (
        !clock ||
        document.visibilityState !== 'visible' ||
        !Number.isFinite(duration) ||
        duration <= 0 ||
        (clip.timing === 'clip' && clock.seconds >= duration)
      ) {
        if (!video.paused) video.pause();
        setVisible(false);
        return;
      }
      const target = Math.min(
        duration - 0.01,
        clip.timing === 'loop' ? clock.seconds % duration : clock.seconds,
      );
      if (!video.seeking && Math.abs(video.currentTime - target) > (clock.playing ? 0.35 : 0.08)) {
        setVisible(false);
        video.currentTime = Math.max(0, target);
      }
      if (!clock.playing) video.pause();
      else if (video.paused && !playRequested && video.readyState >= 2 && !video.seeking) {
        video.playbackRate = clock.rate;
        playRequested = true;
        void video.play().then(
          () => {
            playRequested = false;
            if (!disposed) sync();
          },
          () => {
            playRequested = false;
            if (!disposed && readLyricsVideoClock(urn)?.playing) fail();
          },
        );
      } else if (video.playbackRate !== clock.rate) video.playbackRate = clock.rate;
      setVisible(video.readyState >= 2 && !video.seeking && !video.ended);
    }

    const validate = () => {
      if (
        !Number.isFinite(video.duration) ||
        video.duration <= 0 ||
        video.duration > MAX_DURATION ||
        video.videoWidth <= 0 ||
        video.videoHeight <= 0 ||
        Math.max(video.videoWidth, video.videoHeight) > MAX_DECODE_AXIS ||
        video.videoWidth * video.videoHeight > MAX_DECODE_PIXELS
      )
        fail();
      else sync();
    };
    const hide = () => setVisible(false);
    const listeners = [
      ['loadedmetadata', validate],
      ['loadeddata', sync],
      ['canplay', sync],
      ['playing', sync],
      ['seeked', sync],
      ['ended', sync],
      ['waiting', hide],
      ['error', fail],
      ['volumechange', lockMute],
    ] as const;
    for (const [event, listener] of listeners) video.addEventListener(event, listener);
    const stopClock = subscribe(sync);
    const stopPlayer = usePlayerStore.subscribe((next, old) => {
      if (
        next.isPlaying !== old.isPlaying ||
        next.isBuffering !== old.isBuffering ||
        next.currentTrack?.urn !== old.currentTrack?.urn ||
        next.playbackRate !== old.playbackRate ||
        next.pitchControlMode !== old.pitchControlMode ||
        next.pitchSemitones !== old.pitchSemitones
      )
        sync();
    });
    video.src = url;
    return dispose;
  }, [clip, urn]);

  return (
    <div
      className="local-lyrics-video"
      data-visible={visible}
      aria-hidden="true"
      style={{ '--lyrics-video-darkness': darkness / 100 } as CSSProperties}
    >
      <video
        ref={element}
        muted
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        preload="auto"
        loop={clip.timing === 'loop'}
        tabIndex={-1}
      />
      <div className="local-lyrics-video__shade" />
    </div>
  );
}
