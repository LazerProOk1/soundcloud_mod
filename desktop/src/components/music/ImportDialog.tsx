import { invoke } from '@tauri-apps/api/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Cloud, LinkIcon, ListMusic, Loader2 } from '../../lib/icons';
import { parseTextList } from '../../lib/import-match';
import { fetchLinkList, type ImportItem, runImport } from '../../lib/link-import';
import { useImportsStore } from '../../stores/imports';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import { Sheet } from '../ui/Sheet';

type Tab = 'link' | 'yandex' | 'text';

const SOURCES = [
  { label: 'Яндекс Музыка', dot: '#facc15' },
  { label: 'Spotify', dot: '#22c55e' },
  { label: 'SoundCloud', dot: '#ff5500' },
];

/** Move music in: by link (Yandex / Spotify / SoundCloud), Yandex Music likes, or a text list. */
export function ImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [list, setList] = useState<{ title: string; tracks: ImportItem[] } | null>(null);
  const [token, setToken] = useState('');

  const load = async () => {
    const yandex = tab === 'yandex';
    if (yandex ? !token.trim() : !url.trim()) return;
    setLoading(true);
    setList(null);
    try {
      const res = yandex
        ? await invoke<{ title: string; tracks: ImportItem[] }>('import_fetch_yandex_likes', {
            token: token.trim(),
          })
        : await fetchLinkList(url.trim());
      setList({
        title: yandex ? t('import.ymLikes') : res.title || t('import.untitled'),
        tracks: res.tracks,
      });
    } catch (e) {
      toast.error(t('import.loadFailed'), { description: String(e) });
    } finally {
      setLoading(false);
    }
  };

  const items: ImportItem[] = tab === 'text' ? parseTextList(text) : (list?.tracks ?? []);
  const title = tab === 'text' ? t('import.textPlaylist') : (list?.title ?? '');

  // The playlist shows up at once with every song name; SoundCloud is searched in the background.
  const run = () => {
    if (items.length === 0) return;
    const id = useImportsStore.getState().add(title, items);
    void runImport(id);
    onOpenChange(false);
    setList(null);
    setText('');
    navigate(`/import/${id}`);
  };

  const loadButton = (ready: boolean) => (
    <Button
      kind="main"
      className="shrink-0 px-5"
      onClick={() => void load()}
      disabled={loading || !ready}
    >
      {loading ? <Loader2 size={18} className="animate-spin" /> : t('import.load')}
    </Button>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('import.title')}
      width={640}
      footer={
        <>
          <Button kind="quiet" className="-ml-3 px-3" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button kind="main" className="px-6" onClick={run} disabled={items.length === 0}>
            {t('import.run')}
          </Button>
        </>
      }
    >
      <div className="mb-6">
        <Segmented
          value={tab}
          options={[
            { id: 'link', label: t('import.byLink'), icon: <LinkIcon size={16} /> },
            { id: 'yandex', label: 'Яндекс Музыка', icon: <Cloud size={16} /> },
            { id: 'text', label: t('import.byText'), icon: <ListMusic size={16} /> },
          ]}
          onChange={(id: Tab) => {
            setTab(id);
            setList(null);
          }}
        />
      </div>

      {tab === 'yandex' ? (
        <div className="space-y-4">
          <p className="text-[15px] font-semibold text-white">{t('import.ymToken')}</p>
          <div className="flex gap-3">
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void load()}
              placeholder={t('ym.tokenPlaceholder')}
              autoComplete="off"
              className="sheet-input min-w-0 flex-1"
            />
            {loadButton(!!token.trim())}
          </div>
          {list ? (
            <ListPreview title={list.title} tracks={list.tracks} />
          ) : (
            <ol className="text-[13px] text-white/60 space-y-1 list-decimal pl-5">
              <li>{t('ym.step1')}</li>
              <li>{t('ym.step2')}</li>
              <li>{t('ym.step3')}</li>
            </ol>
          )}
        </div>
      ) : tab === 'link' ? (
        <div className="space-y-4">
          <p className="text-[15px] font-semibold text-white">{t('import.link')}</p>
          <div className="flex gap-3">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void load()}
              placeholder="https://music.yandex.ru/users/…/playlists/…"
              className="sheet-input min-w-0 flex-1"
            />
            {loadButton(!!url.trim())}
          </div>
          {list ? (
            <ListPreview title={list.title} tracks={list.tracks} />
          ) : (
            <>
              <p className="text-[14px] text-white/60">{t('import.linkHint')}</p>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {SOURCES.map((s) => (
                  <span key={s.label} className="flex items-center gap-2 text-[14px] text-white/80">
                    <span className="w-2 h-2 rounded-full" style={{ background: s.dot }} />
                    {s.label}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[15px] font-semibold text-white">{t('import.textLabel')}</p>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={'kizaru - Bandana\nМонеточка - гори гори гори'}
            className="sheet-input h-auto w-full resize-none py-3"
          />
          <p className="text-[13px] text-white/62">
            {t('import.textHint', { count: items.length })}
          </p>
        </div>
      )}
    </Sheet>
  );
}

/** What was found at the link: shown right away, before searching SoundCloud. */
function ListPreview({ title, tracks }: { title: string; tracks: ImportItem[] }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <p className="text-[14px] text-white/80">
        <span className="font-semibold text-white">{title}</span>
        <span className="ml-3">{t('import.tracksCount', { count: tracks.length })}</span>
      </p>
      <div className="ui-card max-h-56 overflow-y-auto rounded-[14px] divide-y divide-white/[0.05]">
        {tracks.slice(0, 200).map((tr, i) => (
          <div key={`${i}-${tr.title}`} className="flex gap-3 px-3 py-1.5 text-[13px]">
            <span className="w-6 text-right tabular-nums text-white/55">{i + 1}</span>
            <span className="truncate text-white">{tr.title}</span>
            <span className="truncate text-white/62">{tr.artist}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
