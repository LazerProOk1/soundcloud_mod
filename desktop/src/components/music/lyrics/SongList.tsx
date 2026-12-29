/** Songs that were found for a track, each with the line it has for this very moment. */
import { memo, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, subscribe } from '../../../lib/audio';
import { formatTime } from '../../../lib/formatters';
import { MicVocal } from '../../../lib/icons';
import { plainVerses, richness } from '../../../lib/lyrics-pick';
import type { FoundSong } from '../../../lib/lyrics-search';
import { useGlide } from '../../ui/useGlide';
import { useHighlight } from '../../ui/useHighlight';
import './text-search.css';

/** A line lights up a little early, like on the lyrics screen. */
const LEAD_SECS = 0.15;
/** A text of the same recording is about as long as the track. */
const SAME_LENGTH_SECS = 3;

/** Two lines of the text: the one that is sung right now and the one after it. */
const LiveLines = memo(function LiveLines({ song }: { song: FoundSong }) {
  const { shift, pace } = song.place && song.place.trust !== 'guess' ? song.place : AS_IT_IS;
  const lines = song.text.synced?.filter((line) => line.text.trim());
  const at = useSyncExternalStore(subscribe, () => {
    const now = getCurrentTime() + LEAD_SECS;
    const next = lines?.findIndex((line) => line.time * pace + shift > now) ?? 0;
    return next < 0 ? (lines?.length ?? 0) - 1 : next - 1;
  });
  const words = lines?.map((line) => line.text) ?? plainVerses(song.text.plain ?? '').split(/\n+/);
  const shown = Math.max(0, at);
  return (
    <span className="find-live" data-sung={at >= 0 || undefined}>
      <span key={shown} className={shown ? 'find-roll' : undefined}>
        {[shown - 1, shown, shown + 1].map((i) => (
          <span key={i}>{words[i] ?? '\u00a0'}</span>
        ))}
      </span>
    </span>
  );
});
const AS_IT_IS = { shift: 0, pace: 1 };

const SongRow = memo(function SongRow({
  song,
  place,
  picked,
  onScreen,
  sameLength,
  onPick,
  onTake,
  byKeys,
}: {
  song: FoundSong;
  place: number;
  picked: boolean;
  onScreen: boolean;
  sameLength: boolean;
  onPick: (id: string) => void;
  onTake: (song: FoundSong) => void;
  byKeys: boolean;
}) {
  const { t } = useTranslation();
  const row = useRef<HTMLButtonElement>(null);
  useGlide(row, place);
  const kind = (['plain', 'plain', 'lines', 'words'] as const)[richness(song.text)];
  return (
    <button
      ref={row}
      id={`find-${song.id}`}
      type="button"
      role="option"
      aria-selected={picked}
      tabIndex={byKeys ? 0 : -1}
      onFocus={() => byKeys && onPick(song.id)}
      onPointerMove={() => picked || onPick(song.id)}
      onClick={() => onTake(song)}
      className="find-song"
      style={{ '--turn': Math.min(place, 8) } as React.CSSProperties}
    >
      <span className="find-names">
        <span className="shrink truncate font-semibold text-white">{song.title}</span>
        <span className="min-w-[4em] shrink-[2] truncate text-white/65">{song.artist}</span>
        {song.place?.trust === 'sure' && (
          <span className="find-voice" title={t('track.find.voice')}>
            <MicVocal size={14} />
            <span>{t('track.find.voice')}</span>
          </span>
        )}
      </span>
      <span className={`find-aside ${sameLength ? 'text-white' : 'text-white/60'}`}>
        {song.seconds ? formatTime(song.seconds) : ''}
      </span>
      <LiveLines song={song} />
      <span className="find-aside text-white/60">
        {t(onScreen ? 'track.find.now' : `track.find.${kind}`)}
      </span>
    </button>
  );
});

/** The plate under the picked song glides after the choice; it needs the list to be there. */
export function SongList({
  songs,
  picked,
  isShown,
  length,
  onPick,
  onTake,
  byKeys = false,
}: {
  songs: FoundSong[];
  /** The song the plate is under. */
  picked: string | undefined;
  /** Whether the text of a song is the one on the screen. */
  isShown: (song: FoundSong) => boolean;
  /** Seconds the track lasts. */
  length: number;
  onPick: (id: string) => void;
  onTake: (song: FoundSong) => void;
  /** Every song is a stop on the way of the Tab key; otherwise the keys work from another field. */
  byKeys?: boolean;
}) {
  const { t } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  useHighlight(list);
  return (
    <div
      ref={list}
      id="find-songs"
      role="listbox"
      aria-label={t('track.find.list')}
      className="find-list"
    >
      {songs.map((song, i) => (
        <SongRow
          key={song.id}
          song={song}
          place={i}
          picked={song.id === picked}
          onScreen={isShown(song)}
          sameLength={Math.abs((song.seconds ?? 0) - length) < SAME_LENGTH_SECS}
          onPick={onPick}
          onTake={onTake}
          byKeys={byKeys}
        />
      ))}
    </div>
  );
}
