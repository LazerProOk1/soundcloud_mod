import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SHORTCUT_ACTIONS, type ShortcutAction } from '../../lib/global-playback-shortcuts';
import {
  setGlobalShortcut,
  setShortcutDestination,
  useGlobalShortcuts,
} from '../../lib/global-shortcut-runtime';
import { useMyPlaylists } from '../../lib/hooks';
import { useAuthStore } from '../../stores/auth';
import { SettingRow, SettingsGroup, SettingsSection } from './SettingsKit';

const controlStyle = 'bar-control rounded-lg px-3 py-1.5 text-[13px] text-white/85';
const errorKeys = [
  'invalid',
  'conflict',
  'duplicate',
  'unregister',
  'storage',
  'unavailable',
] as const;

function ShortcutRow({ action }: { action: ShortcutAction }) {
  const { t } = useTranslation();
  const saved = useGlobalShortcuts((s) => s.keys[action] ?? '');
  const active = useGlobalShortcuts((s) => s.active[action]);
  const restoreError = useGlobalShortcuts((s) => s.errors[action]);
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(saved), [saved]);
  async function save(next: string) {
    setSaving(true);
    setError(undefined);
    try {
      await setGlobalShortcut(action, next);
      setDraft(useGlobalShortcuts.getState().keys[action] ?? '');
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'unavailable';
      setError(errorKeys.find((key) => key === reason) ?? 'unavailable');
    } finally {
      setSaving(false);
    }
  }
  const status = error || restoreError;
  const inactive = saved && !active;
  const label = t(`shortcuts.actions.${action}`);
  return (
    <SettingRow title={label} stacked>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save(draft);
        }}
      >
        <input
          className={`${controlStyle} w-52 max-w-full`}
          aria-label={label}
          aria-invalid={Boolean(status)}
          aria-describedby={status ? `shortcut-${action}-error` : undefined}
          value={draft}
          spellCheck={false}
          placeholder={t('shortcuts.placeholder')}
          maxLength={80}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(undefined);
          }}
          disabled={saving}
        />
        <button
          type="submit"
          className={controlStyle}
          disabled={saving || (!inactive && draft === saved)}
        >
          {t('shortcuts.apply')}
        </button>
        {(draft || saved) && (
          <button
            type="button"
            className={controlStyle}
            disabled={saving}
            onClick={() => void save('')}
          >
            {t('shortcuts.clear')}
          </button>
        )}
      </form>
      {status && (
        <p role="status" id={`shortcut-${action}-error`} className="text-[12px] text-red-300">
          {t(`shortcuts.errors.${status}`)}
        </p>
      )}
      <p className="text-[12px] text-white/62">
        {t(active ? 'shortcuts.active' : 'shortcuts.inactive', { key: active })}
      </p>
    </SettingRow>
  );
}

function PlaylistDestination({ owner }: { owner: string }) {
  const { t } = useTranslation();
  const { playlists, isLoading, isError, hasNextPage, fetchNextPage } = useMyPlaylists();
  const choice = useGlobalShortcuts((s) => s.destination);
  const selected = choice?.ownerUrn === owner ? choice : null;
  const options = playlists.filter((playlist) => playlist.user?.urn === owner);
  return (
    <SettingRow title={t('shortcuts.destination')} desc={t('shortcuts.destinationDesc')} stacked>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t('shortcuts.destination')}
          className={`${controlStyle} max-w-full bg-black`}
          value={selected?.urn ?? ''}
          disabled={isLoading}
          onChange={(e) => {
            const urn = e.target.value;
            const playlist = options.find((p) => p.urn === urn);
            if (urn && !playlist) return;
            try {
              setShortcutDestination(playlist ?? null);
            } catch {
              toast.error(t('shortcuts.errors.storage'));
            }
          }}
        >
          <option value="">{t('shortcuts.noPlaylist')}</option>
          {selected && !options.some((p) => p.urn === selected.urn) && (
            <option value={selected.urn}>{selected.title}</option>
          )}
          {options.map((p) => (
            <option key={p.urn} value={p.urn}>
              {p.title}
            </option>
          ))}
        </select>
        {hasNextPage && (
          <button type="button" className={controlStyle} onClick={() => void fetchNextPage()}>
            {t('shortcuts.loadMore')}
          </button>
        )}
      </div>
      {isError && (
        <p role="status" className="text-[12px] text-white/62">
          {t('shortcuts.actionFailed')}
        </p>
      )}
    </SettingRow>
  );
}

export function ShortcutsSection() {
  const { t } = useTranslation();
  const status = useGlobalShortcuts((s) => s.status);
  const owner = useAuthStore((s) => s.user?.urn);
  return (
    <SettingsSection id="shortcuts" title={t('shortcuts.title')} desc={t('shortcuts.description')}>
      <SettingsGroup>
        {status === 'ready' ? (
          <>
            {SHORTCUT_ACTIONS.map((action) => (
              <ShortcutRow key={action} action={action} />
            ))}
            {owner ? (
              <PlaylistDestination owner={owner} />
            ) : (
              <p className="text-[12px] text-white/62">{t('shortcuts.signIn')}</p>
            )}
          </>
        ) : (
          <p role="status" className="text-[13px] text-white/60">
            {t(status === 'loading' ? 'shortcuts.loading' : 'shortcuts.errors.unavailable')}
          </p>
        )}
      </SettingsGroup>
    </SettingsSection>
  );
}
