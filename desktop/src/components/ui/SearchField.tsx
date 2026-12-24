import { useTranslation } from 'react-i18next';
import { Search, X } from '../../lib/icons';

/** Search inside a page: narrows what is already on it. */
export function SearchField({
  value,
  onChange,
  placeholder,
  autoFocus,
  onBlur,
  wide,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  onBlur?: () => void;
  /** Takes all the width it is given. */
  wide?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className={`relative max-w-full ${wide ? 'w-full' : 'w-[250px]'}`}>
      <Search
        size={16}
        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60 pointer-events-none"
      />
      <input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full rounded-full bar-control pl-10 pr-9 text-[14px] text-white outline-none placeholder:text-white/55 focus:outline focus:outline-white/25"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          title={t('common.clear')}
          aria-label={t('common.clear')}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-white cursor-pointer"
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}
