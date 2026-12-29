/**
 * The search for a text by its title, for a song that got the wrong one or none. Every song found
 * shows the line it has for this very moment, so the right one is known by ear.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from '../../../lib/icons';
import { sameWords } from '../../../lib/lyrics-pick';
import { type FoundSong, searchSongs } from '../../../lib/lyrics-search';
import type { Track } from '../../../stores/player';
import { Button } from '../../ui/Button';
import { SongList } from './SongList';
import type { LyricsState } from './useLyrics';

/** The servers are asked when the typing has stopped for this long. */
const TYPING_MS = 350;

interface Answer {
  /** The words it answers. */
  to: string;
  songs: FoundSong[];
}

/** What the servers have under the typed words; `answer` stays until the next one comes. */
function useSongs(track: Track, title: string, artist: string) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [state, setState] = useState<'asking' | 'done' | 'failed'>('asking');
  const [round, setRound] = useState(0);
  const first = useRef(true);
  const to = `${title}\n${artist}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` asks once more
  useEffect(() => {
    if (!title) {
      setAnswer(null);
      return;
    }
    setState('asking');
    const job = new AbortController();
    const ask = () =>
      searchSongs(track, { title, artist }, (songs) => setAnswer({ to, songs }), job.signal)
        .then(() => setState('done'))
        .catch(() => !job.signal.aborted && setState('failed'));
    // The words the screen opens with were not typed: nothing to wait for.
    const timer = window.setTimeout(ask, first.current ? 0 : TYPING_MS);
    return () => {
      first.current = false;
      window.clearTimeout(timer);
      job.abort();
    };
  }, [track, title, artist, to, round]);

  return { answer, state, to, again: () => setRound((n) => n + 1) };
}

export function TextSearch({ track, lyrics }: { track: Track; lyrics: LyricsState }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(lyrics.guess);
  const [artist, setArtist] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const typed = { title: title.trim(), artist: artist.trim() };
  const { answer, state, to, again } = useSongs(track, typed.title, typed.artist);

  const all = answer?.songs ?? [];
  const own = typed.artist ? all.filter((song) => song.own) : all;
  const songs = own.length ? own : all;
  const at = Math.max(
    0,
    songs.findIndex(({ id }) => id === picked),
  );
  const step = (way: -1 | 1) => {
    const next = songs[(at + way + songs.length) % songs.length];
    if (!next) return;
    setPicked(next.id);
    document.getElementById(`find-${next.id}`)?.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') lyrics.stopSearch();
    else if (event.key === 'ArrowDown') step(1);
    else if (event.key === 'ArrowUp') step(-1);
    // What is on screen may still be the answer to the words before.
    else if (event.key === 'Enter' && answer?.to === to && songs[at]) void lyrics.take(songs[at]);
    else return;
    event.preventDefault();
  };
  const type = (set: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => {
    set(event.currentTarget.value);
    setPicked(null);
  };

  return (
    <section className="find" onKeyDown={onKeyDown} aria-label={t('track.lyricsOther')}>
      <div className="find-field">
        <input
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          value={title}
          onChange={type(setTitle)}
          placeholder={t('track.find.title')}
          aria-label={t('track.find.title')}
          role="combobox"
          aria-expanded={songs.length > 0}
          aria-controls="find-songs"
          aria-activedescendant={songs[at] && `find-${songs[at].id}`}
          spellCheck={false}
          autoComplete="off"
          className="find-title"
        />
        <div className="flex items-center gap-3">
          <input
            value={artist}
            onChange={type(setArtist)}
            placeholder={t('track.find.artist')}
            aria-label={t('track.find.artist')}
            spellCheck={false}
            autoComplete="off"
            className="find-artist"
          />
          <Button kind="quiet" onClick={lyrics.stopSearch} className="-mr-3 px-3 text-white/70">
            {t('common.cancel')}
          </Button>
        </div>
        <i className="find-bar" data-busy={(typed.title && state === 'asking') || undefined} />
      </div>
      {!typed.title ? (
        <p className="find-says">{t('track.find.hint')}</p>
      ) : songs.length > 0 ? (
        <div className="find-scroll">
          {typed.artist && !own.length && (
            <p className="px-[14px] pb-3 text-[14px] text-white/70">{t('track.find.elsewhere')}</p>
          )}
          <SongList
            songs={songs}
            picked={songs[at]?.id}
            isShown={(song) => !!lyrics.found && sameWords(song.text, lyrics.found)}
            length={track.duration / 1000}
            onPick={setPicked}
            onTake={lyrics.take}
          />
        </div>
      ) : state === 'asking' ? (
        <div className="find-wait" role="status" aria-label={t('track.lyricsLoading')}>
          {[72, 58, 66].map((width, i) => (
            <div
              key={width}
              className="skeleton-shimmer"
              style={{ width: `${width}%`, '--turn': i } as React.CSSProperties}
            />
          ))}
        </div>
      ) : (
        <div className="find-says" role="status">
          <p className="text-[20px] font-semibold tracking-[-0.02em] text-white">
            {t(state === 'failed' ? 'track.find.failed' : 'track.find.none')}
          </p>
          {state === 'failed' ? (
            <Button onClick={again} icon={<RotateCcw size={17} />} className="mt-4 px-5">
              {t('common.retry')}
            </Button>
          ) : (
            <p className="mt-1.5">{t('track.find.noneHint')}</p>
          )}
        </div>
      )}
    </section>
  );
}
