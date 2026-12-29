import { useQuery } from '@tanstack/react-query';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, subscribe } from '../../../lib/audio';
import { layOutLyrics } from '../../../lib/lyric-lines';
import { fetchLyricsForTrack, lyricsQueryKey } from '../../../lib/lyrics-fetch';
import { useFittedLyrics } from '../../../lib/lyrics-fit';
import { useVoicedLyrics } from '../../../lib/lyrics-voice';
import { useLyricsStore } from '../../../stores/lyrics';
import type { Track } from '../../../stores/player';

/**
 * The line that is being sung, under the title; a press opens the whole text. Shown only for lyrics
 * that are timed and already here: AppShell fetches them for every track that starts.
 */
export const LyricNow = React.memo(function LyricNow({ track }: { track: Track }) {
  const { t } = useTranslation();
  const openPanel = useLyricsStore((s) => s.openPanel);
  const { data } = useQuery({
    queryKey: lyricsQueryKey(track),
    queryFn: () => fetchLyricsForTrack(track),
    staleTime: Number.POSITIVE_INFINITY,
    enabled: false,
  });
  const { text, still } = useVoicedLyrics(track, data);
  const fitted = useFittedLyrics(track, text);
  const lines = still || fitted.still || fitted.lost ? null : fitted.lines;
  const items = useMemo(() => (lines ? layOutLyrics(lines, false) : []), [lines]);
  const [line, setLine] = useState('');

  useEffect(() => {
    if (!items.length) {
      setLine('');
      return;
    }
    const read = () => {
      const now = getCurrentTime() + 0.15;
      let text = '';
      for (const item of items) {
        if (item.time > now) break;
        text = item.lead.text;
      }
      setLine(text);
    };
    read();
    return subscribe(read);
  }, [items]);

  if (!items.length) return null;
  return (
    <button
      type="button"
      onClick={() => openPanel({ tab: 'lyrics', rightPanelOpen: true })}
      title={t('kb.lyrics')}
      className="flex h-7 max-w-full items-center justify-center cursor-pointer"
    >
      <span key={line} className="lyric-now truncate text-[17px] font-medium">
        {line || '♪'}
      </span>
    </button>
  );
});
