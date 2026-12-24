import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { api } from '../../lib/api';
import { Globe, Lock, Pencil } from '../../lib/icons';
import type { Track } from '../../stores/player';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import { Sheet } from '../ui/Sheet';

const FIELDS = ['title', 'genre', 'tag_list', 'description'] as const;
type Words = Record<(typeof FIELDS)[number], string>;

function Form({ track, onDone }: { track: Track; onDone: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [words, setWords] = useState<Words>({
    title: track.title,
    genre: track.genre ?? '',
    tag_list: track.tag_list ?? '',
    description: track.description ?? '',
  });
  const [sharing, setSharing] = useState(track.sharing);
  const path = `/tracks/${encodeURIComponent(track.urn)}`;
  const put = (at: string, body: unknown) =>
    api(at, { method: 'PUT', silent: true, body: JSON.stringify(body) });

  const save = useMutation({
    retry: false,
    mutationFn: async () => {
      if (FIELDS.some((field) => words[field] !== (track[field] ?? ''))) {
        await put(path, { track: { ...words, title: words.title.trim() } });
      }
      if (sharing !== track.sharing) await put(`${path}/sharing`, { sharing });
    },
    onSuccess: () => {
      toast.success(t('playlist.saved'));
      void qc.invalidateQueries({ queryKey: ['track', track.urn], exact: true });
      onDone();
    },
    onError: () => toast.error(t('playlist.saveUnconfirmed')),
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {FIELDS.map((field) => (
        <label key={field} className="flex flex-col gap-1.5 text-[13px] text-white/70">
          {t(`track.own.${field}`)}
          {field === 'description' ? (
            <textarea
              rows={4}
              value={words[field]}
              onChange={(e) => setWords({ ...words, [field]: e.target.value })}
              className="sheet-input !h-auto resize-none py-3 leading-relaxed"
            />
          ) : (
            <input
              value={words[field]}
              onChange={(e) => setWords({ ...words, [field]: e.target.value })}
              className="sheet-input"
            />
          )}
        </label>
      ))}
      <div className="mt-2 flex items-center justify-between gap-4">
        {/* Without word from SoundCloud about who can hear it there is nothing honest to show. */}
        {sharing ? (
          <Segmented
            value={sharing}
            options={[
              { id: 'public', label: t('playlist.public'), icon: <Globe size={15} /> },
              { id: 'private', label: t('playlist.private'), icon: <Lock size={15} /> },
            ]}
            onChange={setSharing}
          />
        ) : (
          <span />
        )}
        <Button
          type="submit"
          kind="main"
          className="px-5"
          disabled={!words.title.trim() || save.isPending}
        >
          {t(save.isPending ? 'playlist.saving' : 'playlist.saveTo')}
        </Button>
      </div>
    </form>
  );
}

/** The words of an own upload, changed on SoundCloud itself. */
export function EditOwnTrack({ track }: { track: Track }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t('track.own.edit')}
      desc={t('track.own.hint')}
      width={560}
      trigger={
        <Button
          kind="quiet"
          title={t('track.own.edit')}
          aria-label={t('track.own.edit')}
          icon={<Pencil size={20} />}
        />
      }
    >
      <Form track={track} onDone={() => setOpen(false)} />
    </Sheet>
  );
}
