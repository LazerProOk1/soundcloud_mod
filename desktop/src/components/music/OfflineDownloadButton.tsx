import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { cancelCacheLikes, isCacheLikesRunning } from '../../lib/cache';
import {
  type CacheLikesProgress,
  countNotProtected,
  getLastRunFailed,
  isRunOver,
  useCacheKindsVersion,
} from '../../lib/cache-kind';
import { CheckCircle2, Download, X } from '../../lib/icons';
import { downloadTracksForOffline } from '../../lib/offline-download';
import type { Track } from '../../stores/player';

/**
 * What of the list is still to come. soon: its next pages, in seconds. later: what the server or an
 * import has not found yet, which can take minutes.
 */
export type ListRest = 'soon' | 'later';

/**
 * "Save for offline" for a list. States: something to download, downloading (progress ring;
 * a click cancels) and done. "Done" means every track is saved with the likes, previews
 * included (SoundCloud often streams them in full, and the run falls back to other sources).
 * Tracks the last run could not fetch keep the download button (its tooltip says how many),
 * and a click tries them again.
 *
 * The whole list is saved, not the part that is here at the click: pages on their way are waited
 * for, and a list that fills slowly is saved now and once more when it is whole.
 */
export function OfflineDownloadButton({ tracks, rest }: { tracks: Track[]; rest?: ListRest }) {
  const { t } = useTranslation();
  const kindsVersion = useCacheKindsVersion();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [missing, setMissing] = useState<number | null>(null);
  /** A click asked for the whole list, and it is not here yet. */
  const [wanted, setWanted] = useState(false);
  /** Length of the list at the last run for this click. */
  const saved = useRef(0);
  const [saving, setSaving] = useState(false);
  const running = progress !== null;

  useEffect(() => {
    void isCacheLikesRunning()
      .then((r) => r && setProgress({ done: 0, total: 0 }))
      .catch(() => {});
    const off = listen<CacheLikesProgress>('track:cache-likes-progress', ({ payload: p }) => {
      if (isRunOver(p)) {
        setProgress(null);
        if (p.phase !== 'done') setWanted(false);
      } else setProgress({ done: p.done, total: p.total });
    });
    return () => {
      void off.then((fn) => fn());
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recount when files land
  useEffect(() => {
    let alive = true;
    void countNotProtected(tracks.map((tr) => tr.urn)).then((n) => {
      if (alive) setMissing(n);
    });
    return () => {
      alive = false;
    };
  }, [tracks, kindsVersion]);

  const save = async () => {
    saved.current = tracks.length;
    setSaving(true);
    setProgress({ done: 0, total: 0 });
    try {
      const count = await countNotProtected(tracks.map((tr) => tr.urn));
      if (count > 0) {
        toast.success(t('trackList.downloadQueued', { count }));
        await downloadTracksForOffline(tracks);
      } else setProgress(null);
    } catch (e) {
      setProgress(null);
      toast.error(String(e));
    }
    setSaving(false);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `save` is new at every render
  useEffect(() => {
    if (!wanted || running || saving || rest === 'soon') return;
    if (!rest) setWanted(false);
    // Nothing found yet: the first track starts the run.
    if (rest && (saved.current > 0 || tracks.length === 0)) return;
    if (saved.current !== tracks.length) void save();
  }, [wanted, running, saving, rest, tracks]);

  // Leaving before the list is whole: what has come by then is saved.
  const leave = useRef(() => {});
  leave.current = () => {
    if (wanted && saved.current === 0) void save();
  };
  useEffect(() => () => leave.current(), []);

  const waiting = wanted && !running;
  const lastFailed = getLastRunFailed();
  // Another list may still be on its way: what is here needs nothing more.
  const done = !wanted && rest !== 'soon' && missing === 0 && tracks.length > 0;
  const partly = !running && !!missing && lastFailed > 0 && missing <= lastFailed;
  const start = () => {
    if (running) void cancelCacheLikes().catch(() => {});
    if (running || waiting) {
      setWanted(false);
      return;
    }
    saved.current = 0;
    setWanted(true);
  };

  const label = done
    ? t(tracks.length === 1 ? 'track.saved' : 'trackList.downloaded')
    : running
      ? t('trackList.cancelDownload')
      : waiting
        ? t('trackList.downloadWaits')
        : partly
          ? t('trackList.downloadedExcept', { count: missing })
          : t('trackList.download');
  const pct = progress && progress.total > 0 ? progress.done / progress.total : 0;

  return (
    <button
      type="button"
      onClick={start}
      disabled={done}
      title={label}
      aria-label={label}
      className={`group ui-icon press relative flex h-10 w-10 items-center justify-center rounded-full cursor-pointer disabled:cursor-default ${
        done
          ? 'text-emerald-400'
          : running || waiting
            ? 'text-white'
            : 'text-white/60 hover:text-white'
      }`}
    >
      {done ? (
        <CheckCircle2 size={24} />
      ) : running || waiting ? (
        // Progress ring: a faint track and an accent arc that fills as tracks land.
        <>
          <X size={14} className="absolute opacity-0 group-hover:opacity-100 transition-opacity" />
          <svg width="28" height="28" viewBox="0 0 28 28" className="-rotate-90" aria-hidden>
            <circle
              cx="14"
              cy="14"
              r="11"
              fill="none"
              stroke="rgba(255,255,255,0.15)"
              strokeWidth="3"
            />
            <circle
              cx="14"
              cy="14"
              r="11"
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 11}
              strokeDashoffset={2 * Math.PI * 11 * (1 - Math.max(pct, 0.06))}
              className={
                pct === 0
                  ? 'origin-center animate-spin'
                  : 'transition-[stroke-dashoffset] duration-300'
              }
            />
          </svg>
        </>
      ) : (
        <Download size={24} />
      )}
    </button>
  );
}
