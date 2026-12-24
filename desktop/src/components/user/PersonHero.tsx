import type React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { art, fc } from '../../lib/formatters';
import { Check } from '../../lib/icons';
import './person-hero.css';

export interface Fact {
  /** Left out when there is nothing to count. */
  value: number | null | undefined;
  label: string;
}

/**
 * The top of an artist's or a listener's page: the photo has no frame and melts into the light of
 * the window, the name stands over it. Without a photo the sound rings of the name's letter take
 * its place.
 */
export function PersonHero({
  name,
  under,
  photo,
  verified,
  facts,
  notes,
  about,
  children,
}: {
  name: string;
  under?: string | null;
  photo?: string | null;
  /** Why the check mark is there. */
  verified?: string | null;
  facts: Fact[];
  /** Plain words after the counts: a country, a date. */
  notes?: Array<string | null | undefined>;
  about?: string | null;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [whole, setWhole] = useState(false);
  const url = art(photo, 't500x500');
  const long = !!about && (about.length > 170 || about.includes('\n'));
  const letter = name.match(/[\p{L}\p{N}]/u)?.[0] ?? '♪';

  return (
    <header className="person">
      <div className="person-photo" data-blank={url ? undefined : ''} aria-hidden="true">
        {url ? <img src={url} alt="" /> : <span>{letter}</span>}
      </div>
      <div className="person-words">
        <h1 title={name.length > 34 ? name : undefined}>
          {name}
          {verified && (
            <span className="person-check" title={verified}>
              <Check size={18} />
            </span>
          )}
        </h1>
        {under && <p className="mt-2 text-[16px] text-white/75">{under}</p>}
        <p className="person-facts">
          {facts.map(
            ({ value, label }) =>
              !!value && (
                <span key={label}>
                  <b>{fc(value)}</b> {label}
                </span>
              ),
          )}
          {notes?.map((note) => note && <span key={note}>{note}</span>)}
        </p>
        {about && (
          <div className="mt-4 max-w-[560px] text-[14px] leading-relaxed text-white/75">
            <p className={`whitespace-pre-line ${long && !whole ? 'line-clamp-2' : ''}`}>{about}</p>
            {long && (
              <button
                type="button"
                onClick={() => setWhole((v) => !v)}
                className="mt-1 cursor-pointer font-semibold text-white hover:underline"
              >
                {t(whole ? 'common.collapse' : 'common.expand')}
              </button>
            )}
          </div>
        )}
        {children && <div className="mt-6 flex flex-wrap items-center gap-2.5">{children}</div>}
      </div>
    </header>
  );
}
