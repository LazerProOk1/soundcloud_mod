import * as Popover from '@radix-ui/react-popover';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { art } from '../../lib/formatters';
import type { Playlist } from '../../lib/hooks';
import { Globe, LayoutGrid, Loader2, Lock, RotateCcw, Upload } from '../../lib/icons';
import { collage } from '../../lib/playlist-cover';
import type { PlaylistDraft } from '../../lib/playlist-list';
import { MenuItem } from '../ui/MenuItem';
import { PageLight } from '../ui/PageLight';
import { Segmented } from '../ui/Segmented';
import { Sleeve } from '../ui/Sleeve';
import { CoverCrop } from './CoverCrop';

type Change = (patch: Partial<PlaylistDraft>, by?: string) => void;

function CoverButton({
  playlist,
  draft,
  change,
}: {
  playlist: Playlist;
  draft: PlaylistDraft;
  change: Change;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [building, setBuilding] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const covers = [
    ...new Set(draft.places.map((p) => art(p.track.artwork_url)).filter((c) => c !== null)),
  ];
  const cover = draft.cover ?? art(playlist.artwork_url) ?? covers[0];

  const build = async () => {
    setOpen(false);
    setBuilding(true);
    const made = await collage(covers);
    setBuilding(false);
    if (made) change({ cover: made });
    else toast.error(t('playlist.coverUnreadable'));
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="pl-cover cover-shadow" aria-label={t('playlist.coverChange')}>
        {cover ? <img src={cover} alt="" /> : <Sleeve name={draft.title} />}
        <span className="pl-cover-hint">
          {building ? <Loader2 size={24} className="animate-spin" /> : <Upload size={24} />}
          {t('playlist.coverChange')}
        </span>
      </Popover.Trigger>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          setFile(e.currentTarget.files?.[0] ?? null);
          e.currentTarget.value = '';
        }}
      />
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className="z-[70] w-[268px] rounded-[18px] app-surface p-1.5 outline-none"
        >
          <MenuItem
            icon={<Upload size={17} />}
            onClick={() => {
              setOpen(false);
              input.current?.click();
            }}
          >
            {t('playlist.coverUpload')}
          </MenuItem>
          {covers.length >= 4 && (
            <MenuItem icon={<LayoutGrid size={17} />} onClick={() => void build()}>
              {t('playlist.coverCollage')}
            </MenuItem>
          )}
          {draft.cover && (
            <MenuItem
              icon={<RotateCcw size={17} />}
              onClick={() => {
                setOpen(false);
                change({ cover: null });
              }}
            >
              {t('playlist.coverBack')}
            </MenuItem>
          )}
        </Popover.Content>
      </Popover.Portal>
      {file && (
        <CoverCrop
          file={file}
          onClose={() => setFile(null)}
          onDone={(made) => {
            setFile(null);
            change({ cover: made });
          }}
        />
      )}
    </Popover.Root>
  );
}

/** The header of the page itself, only its cover and its words can be changed in place. */
export function EditHeader({
  playlist,
  draft,
  change,
}: {
  playlist: Playlist;
  draft: PlaylistDraft;
  change: Change;
}) {
  const { t } = useTranslation();
  return (
    <header className="pl-head">
      <PageLight
        cover={
          draft.cover ?? art(playlist.artwork_url ?? draft.places[0]?.track.artwork_url, 't300x300')
        }
      />
      <CoverButton playlist={playlist} draft={draft} change={change} />
      <div className="pl-words">
        {/* The copy behind the field gives it the height of its text. */}
        <label className="pl-field pl-title" data-text={`${draft.title} `}>
          <textarea
            value={draft.title}
            rows={1}
            maxLength={100}
            aria-label={t('playlist.playlistName')}
            placeholder={t('playlist.playlistName')}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              e.currentTarget.blur();
            }}
            onChange={(e) => change({ title: e.target.value.replace(/\n/g, ' ') }, 'title')}
          />
        </label>
        <label className="pl-field pl-about" data-text={`${draft.description} `}>
          <textarea
            value={draft.description}
            rows={1}
            maxLength={4000}
            aria-label={t('playlist.description')}
            placeholder={t('playlist.descriptionHint')}
            onChange={(e) => change({ description: e.target.value }, 'description')}
          />
        </label>
        <Segmented
          value={draft.sharing}
          options={[
            { id: 'public', label: t('playlist.public'), icon: <Globe size={15} /> },
            { id: 'private', label: t('playlist.private'), icon: <Lock size={15} /> },
          ]}
          onChange={(sharing) => change({ sharing })}
        />
      </div>
    </header>
  );
}
