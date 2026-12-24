import { useState } from 'react';
import { Sleeve } from './Sleeve';

/** Round avatar; the first letter of the name when there is no picture or it fails to load. */
export function LetterAvatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string | null;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`${className} rounded-full overflow-hidden`}>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          className="w-full h-full object-cover transition-transform duration-700 ease-[var(--ease-apple)] group-hover:scale-[1.05]"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <Sleeve name={name} round />
      )}
    </div>
  );
}
