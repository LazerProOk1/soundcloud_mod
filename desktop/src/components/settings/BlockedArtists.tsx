import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { allowArtist } from '../../lib/block-artist';
import { pageOfArtist } from '../../lib/blocked-artists';
import { art } from '../../lib/formatters';
import { useLibraryLocalStore } from '../../stores/library-local';
import { Button } from '../ui/Button';
import { LetterAvatar } from '../ui/LetterAvatar';
import { SettingRow } from './SettingsKit';

/** Everyone who is not played unasked, with a way back for each. */
export function BlockedArtists() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const blocked = useLibraryLocalStore((s) => s.blockedArtists);
  return (
    <SettingRow title={t('blocked.title')} desc={t('blocked.desc')} stacked={blocked.length > 0}>
      {blocked.length > 0 && (
        <ul className="blocked-artists">
          {blocked.map(({ ids, name, avatar }) => (
            <li key={ids[0]}>
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                onClick={() => navigate(pageOfArtist(ids[0]))}
              >
                <LetterAvatar src={art(avatar, 't200x200')} name={name} className="h-10 w-10" />
                <span className="truncate text-[14px] font-medium text-white">{name}</span>
              </button>
              <Button onClick={() => allowArtist(ids, name)}>{t('blocked.allowShort')}</Button>
            </li>
          ))}
        </ul>
      )}
    </SettingRow>
  );
}
