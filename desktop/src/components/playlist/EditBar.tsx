import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, ArrowUpToLine, ListPlus, RotateCcw, Trash2, X } from '../../lib/icons';
import type { PlaylistChanges } from '../../lib/playlist-list';
import { AddToPlaylistDialog } from '../music/AddToPlaylistDialog';
import { Button } from '../ui/Button';

/** What waits to be saved, in words: "3 added, 1 removed, new cover". */
function useSummary(changes: PlaylistChanges | null): string {
  const { t } = useTranslation();
  if (!changes) return t('playlist.noChanges');
  const parts = [
    changes.added && t('playlist.changes.added', { count: changes.added }),
    changes.removed && t('playlist.changes.removed', { count: changes.removed }),
    changes.moved && t('playlist.changes.moved'),
    ...changes.fields.map((field) => t(`playlist.changes.${field}`)),
  ].filter((part) => !!part);
  const line = parts.join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Stays at the bottom of the page: what is changed, or what to do with the picked songs. */
export function EditBar({
  changes,
  saving,
  ready,
  canUndo,
  picked,
  onUndo,
  onLeave,
  onSave,
  onDelete,
  onUnpick,
  onRemovePicked,
  onMovePicked,
}: {
  changes: PlaylistChanges | null;
  saving: boolean;
  ready: boolean;
  canUndo: boolean;
  picked: string[];
  onUndo: () => void;
  onLeave: () => void;
  onSave: () => void;
  onDelete: () => void;
  onUnpick: () => void;
  onRemovePicked: () => void;
  onMovePicked: (to: 'top' | 'bottom') => void;
}) {
  const { t } = useTranslation();
  const summary = useSummary(changes);
  if (picked.length > 0 && !saving) {
    return (
      <div className="pl-bar app-surface" key="picked">
        <p className="pl-bar-text">{t('playlist.picked', { count: picked.length })}</p>
        <Button
          kind="quiet"
          icon={<ArrowUpToLine size={18} />}
          title={t('playlist.toTop')}
          aria-label={t('playlist.toTop')}
          onClick={() => onMovePicked('top')}
        />
        <Button
          kind="quiet"
          icon={<ArrowDownToLine size={18} />}
          title={t('playlist.toBottom')}
          aria-label={t('playlist.toBottom')}
          onClick={() => onMovePicked('bottom')}
        />
        <AddToPlaylistDialog trackUrns={picked}>
          <Button
            kind="quiet"
            icon={<ListPlus size={18} />}
            title={t('playlist.toOther')}
            aria-label={t('playlist.toOther')}
          />
        </AddToPlaylistDialog>
        <Button className="px-4" icon={<Trash2 size={17} />} onClick={onRemovePicked}>
          {t('playlist.drop')}
        </Button>
        <Button
          kind="quiet"
          icon={<X size={18} />}
          title={t('playlist.unpick')}
          aria-label={t('playlist.unpick')}
          onClick={onUnpick}
        />
      </div>
    );
  }
  return (
    <div className="pl-bar app-surface" key="save">
      {!changes && (
        <Button
          kind="quiet"
          icon={<Trash2 size={18} />}
          title={t('playlist.delete')}
          aria-label={t('playlist.delete')}
          onClick={onDelete}
        />
      )}
      <p className="pl-bar-text" role="status">
        {saving ? t('playlist.saving') : summary}
      </p>
      {canUndo && !saving && (
        <Button
          kind="quiet"
          icon={<RotateCcw size={18} />}
          title={t('playlist.undo')}
          aria-label={t('playlist.undo')}
          onClick={onUndo}
        />
      )}
      {changes && !saving && (
        <Button kind="quiet" className="px-3.5" onClick={onLeave}>
          {t('playlist.discard')}
        </Button>
      )}
      <Button kind="main" className="px-5" disabled={saving || !ready} onClick={onSave}>
        {t(changes ? 'playlist.saveTo' : 'playlist.done')}
      </Button>
    </div>
  );
}
