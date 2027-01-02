/**
 * Every icon of the app, by the name the components use. The drawings and their motion come from the
 * kit (`src/ice`), the one it lacks from `ice-extra.ts`: an icon moves when its button is pointed at.
 */
import { memo } from 'react';
import { siInstagram, siX, siYoutube } from 'simple-icons';
import { IceIcon } from '../components/ui/IceIcon';
import type { IconName } from '../ice/index.js';

interface IconProps {
  size?: number;
  className?: string;
  /** Anything but `none` draws the icon solid. */
  fill?: string;
  style?: React.CSSProperties;
}

const ice = (name: IconName) =>
  memo(function Icon({ size = 24, className, fill, style }: IconProps) {
    return (
      <IceIcon
        name={name}
        size={size}
        solid={!!fill && fill !== 'none'}
        className={className}
        style={style}
      />
    );
  });

const brand = (icon: { path: string }) =>
  memo(function BrandIcon({ size = 24, className }: { size?: number; className?: string }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
        <path d={icon.path} />
      </svg>
    );
  });

export const Activity = ice('activity');
export const AlertCircle = ice('circle-alert');
export const ArrowDownToLine = ice('to-bottom');
export const ArrowLeft = ice('arrow-left');
export const ArrowUpToLine = ice('to-top');
export const AudioLines = ice('wave');
export const Calendar = ice('calendar');
export const Check = ice('check');
export const CheckCircle2 = ice('circle-check');
export const ChevronDown = ice('chevron');
export const ChevronLeft = ice('chevron-left');
export const ChevronRight = ice('chevron-right');
export const ChevronUp = ice('chevron-up');
export const ClipboardCopy = ice('copy');
export const Clock = ice('clock');
export const Cloud = ice('cloud');
export const Command = ice('command');
export const Compass = ice('compass');
export const CornerDownLeft = ice('enter');
export const Disc3 = ice('disc');
export const Download = ice('download');
export const Ellipsis = ice('ellipsis');
export const ExternalLink = ice('external');
export const Eye = ice('eye');
export const Folder = ice('folder');
export const Fullscreen = ice('expand');
export const Globe = ice('globe');
export const GripVertical = ice('grip');
export const Hash = ice('hash');
export const Headphones = ice('headphones');
export const Heart = ice('heart');
export const Home = ice('home');
export const Import = ice('import');
export const Info = ice('circle-info');
export const LayoutGrid = ice('grid');
export const Library = ice('library');
export const Link = ice('link-horizontal');
export const LinkIcon = ice('link');
export const List = ice('rows');
export const ListEnd = ice('list-end');
export const ListMusic = ice('queue');
export const ListPlus = ice('list-plus');
export const ListStart = ice('list-start');
export const ListX = ice('list-x');
export const Loader2 = ice('loader');
export const Lock = ice('lock');
export const MessageCircle = ice('message');
export const MicVocal = ice('lyrics');
export const Minus = ice('minus');
export const Moon = ice('moon');
export const Music = ice('music');
export const Palette = ice('palette');
export const PanelLeftClose = ice('sidebar');
export const PanelRight = ice('panel');
export const Pause = ice('pause');
export const Pencil = ice('edit');
export const PictureInPicture2 = ice('pip');
export const Pipette = ice('pipette');
export const Play = ice('play');
export const Plus = ice('plus');
export const Power = ice('power');
export const RefreshCw = ice('refresh');
export const Repeat = ice('repeat');
export const Repeat2 = ice('repost');
export const RotateCcw = ice('reset');
export const Search = ice('search');
export const Send = ice('send');
export const Settings = ice('settings');
export const Dices = ice('dice');
export const Shuffle = ice('shuffle');
export const SkipBack = ice('prev');
export const SkipForward = ice('next');
export const SlidersHorizontal = ice('tuning');
export const Smartphone = ice('phone2');
export const Sparkles = ice('sparkles');
export const Square = ice('square');
export const Star = ice('star');
export const ThumbsDown = ice('thumb-down');
export const ThumbsUp = ice('thumb');
export const Trash2 = ice('trash');
export const Upload = ice('upload');
export const User = ice('user');
export const UserX = ice('user-x');
export const Users = ice('users');
export const Video = ice('video-clip');
export const Volume2 = ice('volume');
export const Wifi = ice('wifi');
export const WifiOff = ice('wifi-off');
export const X = ice('x');
export const Zap = ice('zap');

export const Instagram = brand(siInstagram);
export const Twitter = brand(siX);
export const Youtube = brand(siYoutube);

// Ready elements for the places that render often. One component for all of them, so play flows
// into pause instead of being replaced by it.
export const playBlack11 = <IceIcon name="play" size={11} className="text-black" />;
export const pauseBlack11 = <IceIcon name="pause" size={11} className="text-black" />;
export const playBlack14 = <IceIcon name="play" size={14} className="text-black" />;
export const pauseBlack14 = <IceIcon name="pause" size={14} className="text-black" />;
export const playBlack22 = <IceIcon name="play" size={22} className="text-black" />;
export const pauseBlack22 = <IceIcon name="pause" size={22} className="text-black" />;
export const playWhite14 = <IceIcon name="play" size={14} />;
export const pauseWhite14 = <IceIcon name="pause" size={14} />;
export const musicIcon14 = <IceIcon name="music" size={14} className="text-white/55" />;
export const slidersHorizontal16 = <IceIcon name="tuning" size={16} />;
