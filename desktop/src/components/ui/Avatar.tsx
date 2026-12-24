import { art } from '../../lib/formatters';
import { Sleeve } from './Sleeve';

interface AvatarProps {
  src?: string | null;
  alt?: string;
  /** Whose picture it is, when the name already stands beside it and `alt` is empty. */
  name?: string;
  size?: number;
  className?: string;
}

export function Avatar({ src, alt = '', name = alt, size = 32, className = '' }: AvatarProps) {
  const style = { width: size, height: size, minWidth: size };
  const url = art(src, 't200x200');

  if (!url) {
    return (
      <div className={`overflow-hidden rounded-full ${className}`} style={style}>
        <Sleeve name={name} round />
      </div>
    );
  }
  return (
    <img src={url} alt={alt} className={`rounded-full object-cover ${className}`} style={style} />
  );
}
