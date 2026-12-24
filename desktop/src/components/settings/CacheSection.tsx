import { listen } from '@tauri-apps/api/event';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  cancelCacheLikes,
  clearCache,
  clearImageCache,
  clearLikedCache,
  getCacheSize,
  getImageCacheSize,
  getLikedCacheSize,
  isCacheLikesRunning,
} from '../../lib/cache';
import { formatBytes } from '../../lib/formatters';
import { ALL_LIKES_PAGE_SIZE, useLikedTracks } from '../../lib/hooks';
import { Download, Loader2, Trash2, X } from '../../lib/icons';
import { downloadTracksForOffline } from '../../lib/offline-download';
import { hasCachedTrack, useCachedUrnsStore } from '../../stores/cached-urns';
import { CACHE_LIMIT_GB, useSettingsStore } from '../../stores/settings';
import { PILL_BTN } from '../ui/buttonClass';
import { Segmented } from '../ui/Segmented';
import { Skeleton } from '../ui/Skeleton';
import { SettingRow, SettingsGroup, SettingsSection, SwitchRow } from './SettingsKit';

/** What takes the disk: the whole as one number and one line, then each part with its button. */
function Disk({
  total,
  parts,
  action,
}: {
  /** Null while it is still being counted. */
  total: number | null;
  parts: {
    label: string;
    color: string;
    size: number | null;
    clearing: boolean;
    onClear: () => void;
  }[];
  action: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [number, unit] = formatBytes(total ?? 0).split(' ');
  return (
    <div className="p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="text-[56px] font-bold leading-none tracking-[-0.05em] tabular-nums text-white">
          {total === null ? <Skeleton className="h-[52px] w-[150px]" /> : number}
          {total !== null && (
            <span className="ml-2 text-[22px] font-semibold tracking-[-0.02em] text-white/70">
              {unit}
            </span>
          )}
        </div>
        {action}
      </div>
      <div aria-hidden="true" className="mt-6 flex h-4 gap-1">
        {parts.map(({ size, color }) => (
          <span
            key={color}
            className="min-w-1.5 rounded-[5px] transition-[flex-grow] duration-500"
            style={{ flexGrow: total ? (size ?? 0) : 1, background: color }}
          />
        ))}
      </div>
      <ul className="mt-6 grid gap-x-6 gap-y-4 @xl:grid-cols-3">
        {parts.map(({ label, color, size, clearing, onClear }) => (
          <li key={label} className="min-w-0">
            <span className="flex items-center gap-2 text-[13px] text-white/70">
              <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />
              <span className="truncate">{label}</span>
            </span>
            <span className="mt-1 flex items-center gap-3">
              <span className="text-[17px] font-semibold tabular-nums text-white">
                {size === null ? <Skeleton className="h-4 w-16" /> : formatBytes(size)}
              </span>
              <button
                type="button"
                onClick={onClear}
                disabled={clearing || !size}
                title={t('settings.clearCache')}
                aria-label={`${t('settings.clearCache')}: ${label}`}
                className="ui-icon -my-1 flex h-8 w-8 items-center justify-center rounded-full text-white/65 hover:text-white cursor-pointer disabled:invisible"
              >
                {clearing ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const AUDIO_COLOR = '#ffffff';
const IMAGES_COLOR = '#8f8f9a';
const LIKED_COLOR = 'var(--color-accent)';

type Progress = { done: number; total: number; failed: number; skipped: number };

/** Downloads every like into the protected folder, with live progress from the engine. */
function CacheLikesRow({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  // How many likes are already on disk (either cache counts: both play offline).
  const cachedUrns = useCachedUrnsStore((s) => s.urns);
  // Same list as the likes page (shared query). Previews count too: playback gets them in full
  // from the mirror or the fallback sources, and so does saving.
  const likedUrns = useLikedTracks(ALL_LIKES_PAGE_SIZE, true).tracks.map((tr) => tr.urn);
  const onDisk = likedUrns.filter((u) => hasCachedTrack(cachedUrns, u)).length;

  useEffect(() => {
    void isCacheLikesRunning().then((r) => {
      if (r) setRunning(true);
    });
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void listen<Progress & { phase: 'start' | 'progress' | 'done' | 'cancelled' }>(
      'track:cache-likes-progress',
      (event) => {
        const p = event.payload;
        if (p.phase === 'start') {
          setRunning(true);
          setProgress({ done: 0, total: p.total, failed: 0, skipped: 0 });
        } else if (p.phase === 'progress') {
          setProgress({ done: p.done, total: p.total, failed: p.failed, skipped: p.skipped });
        } else {
          setRunning(false);
          setProgress(null);
          onDone();
          if (p.phase === 'done') {
            toast.success(
              t('settings.cacheLikesDone', { done: p.done - p.failed, total: p.total }),
            );
          }
        }
      },
    ).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [onDone, t]);

  const start = useCallback(async () => {
    setRunning(true);
    try {
      const { fetchAllLikedTracks } = await import('../../lib/hooks');
      const tracks = await fetchAllLikedTracks(200);
      if (tracks.length === 0) {
        setRunning(false);
        toast(t('settings.cacheLikesEmpty'));
        return;
      }
      // Same path as the list buttons: protected folder, then fallback sources for tracks
      // SoundCloud no longer serves. Progress comes back through the engine events.
      await downloadTracksForOffline(tracks);
    } catch (err) {
      setRunning(false);
      setProgress(null);
      toast.error(String(err));
    }
  }, [t]);

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  return (
    <SettingRow title={t('settings.cacheLikes')} desc={t('settings.cacheLikesDesc')} stacked>
      {running ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[12px] text-white/60">
            <span className="flex items-center gap-2">
              <Loader2 size={12} className="animate-spin" />
              {progress
                ? t('settings.cacheLikesProgress', { done: progress.done, total: progress.total })
                : t('settings.cacheLikesStarting')}
            </span>
            {progress && progress.failed > 0 && (
              <span className="tabular-nums text-red-400/80">
                {t('settings.cacheLikesFailed', { count: progress.failed })}
              </span>
            )}
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full bg-[var(--color-accent)] transition-[width] duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <button type="button" onClick={() => void cancelCacheLikes()} className={PILL_BTN}>
            <X size={12} />
            {t('common.cancel')}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void start()} className={PILL_BTN}>
            <Download size={12} />
            {t('settings.cacheLikes')}
          </button>
          {likedUrns.length > 0 && (
            <span className="text-[12px] tabular-nums text-white/62">
              {t('settings.cacheLikesOnDisk', { done: onDisk, total: likedUrns.length })}
            </span>
          )}
        </div>
      )}
    </SettingRow>
  );
}

/** Wraps a clear action: spinner flag, success toast, error toast. */
function useClear(action: () => Promise<unknown>, after: () => void, okKey: string) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => {
    setBusy(true);
    try {
      await action();
      after();
      toast.success(t(okKey));
    } catch {
      toast.error(t('common.error'));
    } finally {
      setBusy(false);
    }
  }, [action, after, okKey, t]);
  return [busy, run] as const;
}

export const CacheSection = React.memo(function CacheSection() {
  const { t } = useTranslation();
  const audioCacheLimitMB = useSettingsStore((s) => s.audioCacheLimitMB);
  const setAudioCacheLimitMB = useSettingsStore((s) => s.setAudioCacheLimitMB);
  const cacheListenedTracks = useSettingsStore((s) => s.cacheListenedTracks);
  const setCacheListenedTracks = useSettingsStore((s) => s.setCacheListenedTracks);
  const [audioSize, setAudioSize] = useState<number | null>(null);
  const [imagesSize, setImagesSize] = useState<number | null>(null);
  const [likedSize, setLikedSize] = useState<number | null>(null);

  const refreshLikedSize = useCallback(() => {
    void getLikedCacheSize().then(setLikedSize);
  }, []);

  useEffect(() => {
    void getCacheSize().then(setAudioSize);
    void getImageCacheSize().then(setImagesSize);
    refreshLikedSize();
  }, [refreshLikedSize]);

  const [clearingAudio, clearAudio] = useClear(
    clearCache,
    useCallback(() => setAudioSize(0), []),
    'settings.cacheCleared',
  );
  const [clearingImages, clearImages] = useClear(
    clearImageCache,
    useCallback(() => setImagesSize(0), []),
    'settings.cacheCleared',
  );
  const [clearingLiked, clearLiked] = useClear(
    clearLikedCache,
    useCallback(() => setLikedSize(0), []),
    'settings.cacheCleared',
  );
  const [clearingTemp, clearTemp] = useClear(
    useCallback(() => Promise.all([clearCache(), clearImageCache()]), []),
    useCallback(() => {
      setAudioSize(0);
      setImagesSize(0);
    }, []),
    'settings.tempCacheCleared',
  );

  const loaded = audioSize !== null && imagesSize !== null && likedSize !== null;
  const tempSize = (audioSize ?? 0) + (imagesSize ?? 0);

  return (
    <SettingsSection
      id="cache"
      title={t('settings.cache')}
      desc={t('settings.cacheDesc')}
      stage={
        <Disk
          total={loaded ? tempSize + (likedSize ?? 0) : null}
          parts={[
            {
              label: t('settings.likedCacheSize'),
              color: LIKED_COLOR,
              size: likedSize,
              clearing: clearingLiked,
              onClear: () => void clearLiked(),
            },
            {
              label: t('settings.audioCacheSize'),
              color: AUDIO_COLOR,
              size: audioSize,
              clearing: clearingAudio,
              onClear: () => void clearAudio(),
            },
            {
              label: t('settings.assetsCacheSize'),
              color: IMAGES_COLOR,
              size: imagesSize,
              clearing: clearingImages,
              onClear: () => void clearImages(),
            },
          ]}
          action={
            tempSize > 0 && (
              <button
                type="button"
                onClick={() => void clearTemp()}
                disabled={clearingTemp || clearingAudio || clearingImages}
                className={PILL_BTN}
              >
                {clearingTemp ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Trash2 size={16} />
                )}
                {t('settings.clearTempCache')}
              </button>
            )
          }
        />
      }
    >
      <SettingsGroup>
        <CacheLikesRow onDone={refreshLikedSize} />
        <SettingRow title={t('settings.audioCacheLimit')} desc={t('settings.audioCacheLimitDesc')}>
          <Segmented
            value={String(audioCacheLimitMB)}
            options={CACHE_LIMIT_GB.map((gb) => ({
              id: String(gb * 1024),
              label: gb === 0 ? t('settings.unlimited') : `${gb} GB`,
            }))}
            onChange={(mb) => setAudioCacheLimitMB(Number(mb))}
          />
        </SettingRow>
        <SwitchRow
          title={t('settings.cacheListenedTracks')}
          desc={t('settings.cacheListenedTracksDesc')}
          checked={cacheListenedTracks}
          onChange={setCacheListenedTracks}
        />
      </SettingsGroup>
    </SettingsSection>
  );
});
