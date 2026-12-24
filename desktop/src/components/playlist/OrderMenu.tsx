import * as Popover from '@radix-ui/react-popover';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDownToLine,
  Calendar,
  Clock,
  Repeat2,
  Shuffle,
  SlidersHorizontal,
  User,
} from '../../lib/icons';
import { type Place, type PlaylistOrder, reorder } from '../../lib/playlist-list';
import type { Track } from '../../stores/player';
import { Button } from '../ui/Button';
import { MenuItem } from '../ui/MenuItem';

const ORDERS: { id: PlaylistOrder; icon: React.ReactNode }[] = [
  { id: 'title', icon: <ArrowDownToLine size={17} /> },
  { id: 'artist', icon: <User size={17} /> },
  { id: 'newest', icon: <Calendar size={17} /> },
  { id: 'shortest', icon: <Clock size={17} /> },
  { id: 'reverse', icon: <Repeat2 size={17} /> },
  { id: 'shuffle', icon: <Shuffle size={17} /> },
];

/** Puts the whole list in another order at once. */
export function OrderMenu({
  places,
  artistOf,
  onChange,
}: {
  places: Place[];
  artistOf: (track: Track) => string;
  onChange: (places: Place[]) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button className="px-4" icon={<SlidersHorizontal size={17} />}>
          {t('playlist.order')}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="z-[70] w-[240px] rounded-[18px] app-surface p-1.5 outline-none"
        >
          {ORDERS.map(({ id, icon }) => (
            <MenuItem
              key={id}
              icon={icon}
              onClick={() => {
                setOpen(false);
                onChange(reorder(places, id, artistOf));
              }}
            >
              {t(`playlist.orders.${id}`)}
            </MenuItem>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
