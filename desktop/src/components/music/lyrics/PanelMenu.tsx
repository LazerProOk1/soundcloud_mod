import * as Popover from '@radix-ui/react-popover';
import React, { type ReactNode, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  ClipboardCopy,
  MicVocal,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  Video,
} from '../../../lib/icons';
import type { LyricsSource } from '../../../lib/lyrics';
import type { Track } from '../../../stores/player';
import { useSettingsStore } from '../../../stores/settings';
import { forgetVideoFails } from '../../../stores/track-video';
import { Button } from '../../ui/Button';
import { LiquidSwitch } from '../../ui/LiquidSwitch';
import { MenuItem } from '../../ui/MenuItem';
import { RANGE_CLS } from '../../ui/rangeClass';
import { Segmented } from '../../ui/Segmented';
import { useCanShowVideo, useVideoStatus, VIDEO_FILES } from './TrackVideo';
import type { LyricsState } from './useLyrics';
import type { useOwnVideo } from './useOwnVideo';

const SOURCE_LABELS: Record<LyricsSource, string> = {
  lyricsplus: 'Lyrics+',
  lrclib: 'LRCLib',
  musixmatch: 'Musixmatch',
  genius: 'Genius',
  netease: 'NetEase',
  local: 'LRC',
  self_gen: '',
  none: '',
};

const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="flex min-h-10 items-center justify-between gap-4 px-2.5 py-1">
    <span className="min-w-0 text-[14px] text-white/90">
      {label}
      {hint && <span className="block text-[12px] leading-snug text-white/55">{hint}</span>}
    </span>
    {children}
  </div>
);

/** Moves the text against the voice: re-uploads often run a few seconds longer. */
function Offset({
  value,
  onChange,
}: {
  value: number;
  /** Without a number the shift is left to the app again. */
  onChange: (seconds?: number) => void;
}) {
  const { t } = useTranslation();
  const step = 'h-8 w-8 rounded-[8px] text-[16px] text-white/70 hover:text-white cursor-pointer';
  return (
    <div className="ui-track flex items-center rounded-[10px]">
      <button
        type="button"
        className={step}
        aria-label={t('track.lyricsEarlier')}
        onClick={() => onChange(value - 0.5)}
      >
        −
      </button>
      <button
        type="button"
        aria-label={t('track.lyricsOffsetReset')}
        onClick={() => onChange()}
        className={`min-w-12 text-[13px] tabular-nums cursor-pointer ${value ? 'text-white' : 'text-white/60'}`}
      >
        {value > 0 ? '+' : ''}
        {value.toFixed(1)}
        {t('track.secondsShort')}
      </button>
      <button
        type="button"
        className={step}
        aria-label={t('track.lyricsLater')}
        onClick={() => onChange(value + 0.5)}
      >
        +
      </button>
    </div>
  );
}

function TextPart({ lyrics, onDone }: { lyrics: LyricsState; onDone: () => void }) {
  const { t } = useTranslation();
  const wordMode = useSettingsStore((s) => s.lyricsWordMode);
  const setWordMode = useSettingsStore((s) => s.setLyricsWordMode);
  const source =
    lyrics.source === 'self_gen' ? t('track.selfGenerated') : SOURCE_LABELS[lyrics.source];
  return (
    <>
      {lyrics.synced && (
        <>
          {lyrics.timedWords && (
            <Row label={t('track.lyricsWordMode')}>
              <LiquidSwitch
                checked={wordMode}
                onChange={setWordMode}
                label={t('track.lyricsWordMode')}
              />
            </Row>
          )}
          <Row
            label={t('track.lyricsOffset')}
            hint={lyrics.heard ? t('track.lyricsHeard') : undefined}
          >
            <Offset value={lyrics.shift} onChange={lyrics.setShift} />
          </Row>
          <MenuItem
            icon={<MicVocal size={17} />}
            onClick={() => {
              lyrics.startPicking();
              onDone();
            }}
          >
            {t('track.lyricsPick')}
          </MenuItem>
        </>
      )}
      <MenuItem
        icon={<Search size={17} />}
        onClick={() => {
          lyrics.startSearch();
          onDone();
        }}
      >
        {t('track.lyricsOther')}
      </MenuItem>
      <LrcPicker lyrics={lyrics} onDone={onDone} />
      {lyrics.fromFile && (
        <MenuItem icon={<RotateCcw size={17} />} onClick={lyrics.closeFile}>
          {t('track.lyricsFileClear')}
        </MenuItem>
      )}
      {lyrics.text && (
        <MenuItem
          icon={<ClipboardCopy size={17} />}
          onClick={() => {
            void navigator.clipboard
              .writeText(lyrics.text ?? '')
              .then(() => toast.success(t('track.lyricsCopied')));
            onDone();
          }}
        >
          {t('track.lyricsCopy')}
        </MenuItem>
      )}
      {lyrics.text && source && (
        <p className="px-2.5 pt-1 pb-1.5 text-[12px] text-white/55">
          {t('track.lyricsSource', { source })}
        </p>
      )}
    </>
  );
}

/** The input lies outside the menu's content: choosing a file may close the menu. */
function LrcPicker({ lyrics, onDone }: { lyrics: LyricsState; onDone: () => void }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".lrc"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          void lyrics.openFile(file);
          onDone();
        }}
      />
      <MenuItem
        icon={<Upload size={17} />}
        onClick={() => input.current?.click()}
        title={t('track.lyricsFileHint')}
      >
        {t('track.lyricsFileOpen')}
      </MenuItem>
    </>
  );
}

function VideoPart({ track, own }: { track: Track; own: ReturnType<typeof useOwnVideo> }) {
  const { t } = useTranslation();
  const status = useVideoStatus(track, own.clip);
  const input = useRef<HTMLInputElement>(null);
  const dim = useId();
  const enabled = useSettingsStore((s) => s.videoEnabled);
  const setEnabled = useSettingsStore((s) => s.setVideoEnabled);
  const place = useSettingsStore((s) => s.videoPlace);
  const setPlace = useSettingsStore((s) => s.setVideoPlace);
  const darkness = useSettingsStore((s) => s.videoDarkness);
  const setDarkness = useSettingsStore((s) => s.setVideoDarkness);
  return (
    <>
      <Row label={t('track.videoBackground')} hint={t(`track.videoStatus.${status}`)}>
        <LiquidSwitch checked={enabled} onChange={setEnabled} label={t('track.videoBackground')} />
      </Row>
      {enabled && (
        <>
          {status === 'failed' && (
            <MenuItem icon={<RotateCcw size={17} />} onClick={() => forgetVideoFails(track.urn)}>
              {t('track.videoRetry')}
            </MenuItem>
          )}
          <Row label={t('track.videoPlace')}>
            <Segmented
              value={place}
              options={[
                { id: 'background', label: t('track.videoPlaceBackground') },
                { id: 'cover', label: t('track.videoPlaceCover') },
              ]}
              onChange={setPlace}
            />
          </Row>
          {place === 'background' && (
            <div className="flex min-h-10 items-center gap-4 px-2.5">
              <label htmlFor={dim} className="shrink-0 text-[14px] text-white/90">
                {t('track.videoDarkness')}
              </label>
              <input
                id={dim}
                type="range"
                min={20}
                max={90}
                value={darkness}
                onChange={(e) => setDarkness(e.currentTarget.valueAsNumber)}
                className={RANGE_CLS}
              />
            </div>
          )}
          {own.clip && (
            <Row label={t('track.videoOwn')}>
              <Segmented
                value={own.clip.timing}
                options={[
                  { id: 'clip', label: t('track.videoClip') },
                  { id: 'loop', label: t('track.videoLoop') },
                ]}
                onChange={(timing) => void own.timing(timing)}
              />
            </Row>
          )}
          <input
            ref={input}
            type="file"
            aria-label={t('track.videoChoose')}
            hidden
            accept={VIDEO_FILES}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (file) void own.attach(file);
            }}
          />
          <MenuItem
            icon={<Video size={17} />}
            title={t('track.videoPrivate')}
            onClick={() => !own.busy && input.current?.click()}
          >
            {t(own.clip ? 'track.videoReplace' : 'track.videoChoose')}
          </MenuItem>
          {own.clip && (
            <MenuItem icon={<Trash2 size={17} />} onClick={() => void own.detach()}>
              {t('track.videoDetach')}
            </MenuItem>
          )}
          {own.failure && (
            <p role="status" className="px-2.5 py-1.5 text-[13px] leading-snug text-amber-300">
              {t(`track.videoFailure.${own.failure}`)}
            </p>
          )}
        </>
      )}
    </>
  );
}

/** Everything about the text and the video of the panel that is not needed on every track. */
export const PanelMenu = React.memo(function PanelMenu({
  track,
  lyrics,
  own,
}: {
  track: Track;
  /** Null while the text is not on screen. */
  lyrics: LyricsState | null;
  own: ReturnType<typeof useOwnVideo>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const video = useCanShowVideo();
  const title = t('track.lyricsSettings');
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          kind="quiet"
          title={title}
          aria-label={title}
          className="text-white/60"
          icon={<SlidersHorizontal size={20} />}
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={10}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          aria-label={title}
          className="app-surface z-[200] w-[340px] max-w-[95vw] origin-top-right rounded-[22px] p-2 outline-none"
        >
          <div className="scrollbar-hide max-h-[calc(var(--radix-popover-content-available-height)-16px)] overflow-y-auto">
            {lyrics && <TextPart lyrics={lyrics} onDone={() => setOpen(false)} />}
            {lyrics && video && <div className="mx-2.5 my-2 h-px bg-white/10" />}
            {video && <VideoPart track={track} own={own} />}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});
