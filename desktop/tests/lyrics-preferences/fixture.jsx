import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClientProvider} from '@tanstack/react-query';
import {emit} from '@tauri-apps/api/event';
import {changeAppLanguage} from '../../src/i18n';
import {LyricsPanel} from '../../src/components/music/LyricsPanel';
import {NowPlayingBar} from '../../src/components/layout/NowPlayingBar';
import {usePlayerStore} from '../../src/stores/player';
import {useSettingsStore} from '../../src/stores/settings';
import {useTrackOverridesStore} from '../../src/stores/track-overrides';
import {queryClient} from '../../src/lib/query-client';
import {lyricsQueryKey} from '../../src/lib/lyrics-fetch';
import {parseLRC} from '../../src/lib/lyric-timing';
import {getCurrentTime} from '../../src/lib/audio';
import '../../src/index.css';

// Isolate only the network and native boundary. The panel, buttons, queue, native event
// listener, lyric parser, persisted settings, hydration and per-track query keys are production.
await Promise.all([usePlayerStore.persist.rehydrate(), useSettingsStore.persist.rehydrate()]);
await changeAppLanguage(new URLSearchParams(location.search).get('lang') || 'ru');
// The client of the app: what the voice says about a text comes through it.
const q = queryClient;
q.setDefaultOptions({queries:{retry:false, staleTime:Infinity}});
const titles = ['Line A', 'Line B', 'Instrumental', 'Plain', 'Enhanced', 'Line C'];
const tracks = titles.map((title,i)=>({
  id:i+1, urn:'soundcloud:tracks:'+ (i+1), title, duration:30000, artwork_url:null,
  publisher_metadata:{artist:'Fixture Artist'},
  user:{id:99,urn:'soundcloud:users:99',username:'Fixture Artist',avatar_url:'',permalink_url:''}
}));
for (const [i,t] of tracks.entries()) {
  const lines = i === 4 ? '[00:00.00]<00:00.00>One <00:01.00>two\n[00:04.00]<00:04.00>Three' :
    '[00:00.00]<00:00.00>First <00:01.00>line\n[00:04.00]<00:04.00>Second <00:05.00>line';
  q.setQueryData(lyricsQueryKey(t), i===2 ? null : i===3 ? {source:'lrclib',plain:'Plain lyrics',synced:null}
    : {source:'lrclib',plain:null,synced:parseLRC(lines)});
}
if (window.testPlace) useTrackOverridesStore.getState().setOverride(tracks[0].urn, window.testPlace);
if (window.testVoice) useSettingsStore.setState({voiceLyrics:true});
if (window.testText) q.setQueryData(lyricsQueryKey(tracks[0]), window.testText);
// Null: the text still has to be found.
if (window.testText === null) q.removeQueries({queryKey: lyricsQueryKey(tracks[0])});
usePlayerStore.getState().setQueue(tracks);
usePlayerStore.getState().playFromQueue(0);
window.testNativeEnded = async () => {
  // A native ended immediately after a seek is intentionally ignored by the real
  // audio engine. Model the remaining playback time, then deliver its true final tick.
  const duration = usePlayerStore.getState().currentTrack.duration / 1000;
  await new Promise(resolve => setTimeout(resolve, (duration - getCurrentTime()) * 1000 + 100));
  await emit('audio:tick', duration);
  await emit('audio:ended');
};
createRoot(document.querySelector('#root')).render(<MemoryRouter><QueryClientProvider client={q}>
  <NowPlayingBar onQueueToggle={()=>{}} queueOpen={false}/><LyricsPanel/>
</QueryClientProvider></MemoryRouter>);
