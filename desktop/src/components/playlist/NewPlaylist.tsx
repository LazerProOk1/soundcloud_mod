import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useCreatePlaylist } from '../../lib/hooks';
import { Globe, Lock } from '../../lib/icons';
import { PLAYLIST_LIMIT } from '../../lib/playlist-append';
import { usePlaylistDraftStore } from '../../stores/playlist-draft';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import { Sheet } from '../ui/Sheet';

/**
 * Names a playlist and makes it on SoundCloud. An empty one opens for its first songs; one made of
 * `trackUrns` is ready, so the listener stays where they are.
 */
export function NewPlaylist({
  children,
  trackUrns,
}: {
  children: ReactNode;
  trackUrns?: string[];
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [sharing, setSharing] = useState<'public' | 'private'>('public');
  const create = useCreatePlaylist();

  // SoundCloud takes a song once, and no more than its limit.
  const songs = [...new Set(trackUrns)].slice(0, PLAYLIST_LIMIT);

  const make = () => {
    const name = title.trim();
    if (!name || create.isPending) return;
    create.mutate(
      { title: name, sharing, trackUrns: songs },
      {
        onSuccess: (made) => {
          setOpen(false);
          setTitle('');
          if (!made?.urn) {
            // SoundCloud has taken it in its queue: it comes to the list by itself.
            toast.success(t('playlist.createdSoon'));
            return;
          }
          const page = `/playlist/${encodeURIComponent(made.urn)}`;
          if (songs.length > 0) {
            toast.success(t('playlist.created'), {
              action: { label: t('playlist.open'), onClick: () => navigate(page) },
            });
            return;
          }
          usePlaylistDraftStore.getState().edit(made.urn);
          navigate(page);
        },
      },
    );
  };

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t('playlist.newPlaylist')}
      desc={
        songs.length > 0
          ? t('playlist.fromQueueHint', { count: songs.length })
          : t('playlist.newPlaylistHint')
      }
      width={460}
      trigger={children}
      footer={
        <>
          <Segmented
            value={sharing}
            options={[
              { id: 'public', label: t('playlist.public'), icon: <Globe size={15} /> },
              { id: 'private', label: t('playlist.private'), icon: <Lock size={15} /> },
            ]}
            onChange={setSharing}
          />
          <Button
            kind="main"
            className="px-5"
            disabled={!title.trim() || create.isPending}
            onClick={make}
          >
            {t(create.isPending ? 'playlist.creating' : 'playlist.create')}
          </Button>
        </>
      }
    >
      <input
        value={title}
        maxLength={100}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && make()}
        placeholder={t('playlist.playlistName')}
        aria-label={t('playlist.playlistName')}
        className="sheet-input w-full"
      />
    </Sheet>
  );
}
