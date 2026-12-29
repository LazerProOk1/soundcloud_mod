// Test entry only. Install the real Tauri mock boundary before audio.ts registers handlers.
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';
mockWindows('main');

// The only server that answers is the open lyrics base, and it knows one song.
const SONG = [{ id: 1, trackName: 'Replacement', artistName: 'Someone Else', duration: 30,
  syncedLyrics: '[00:00.00]<00:00.00>Replacement <00:01.00>verse' }];
const answers = [];
const http = {
  fetch: ({ url }) => {
    const known = /lrclib.*\/search\?/.test(url) && url.includes('Replacement');
    // What a suite wants a server to answer: the first pair whose words are all in the address.
    // One whose answer is null stays silent.
    const asked = decodeURIComponent(url.replace(/\+/g, ' '));
    const own = window.testServers?.find(([words]) => words.every((word) => asked.includes(word)));
    return answers.push({ url, body: JSON.stringify(own ? own[1] : known ? SONG : []) }) - 1;
  },
  fetch_send: ({ rid }) => answers[rid].body === 'null' ? new Promise(() => {}) : { rid,
    url: answers[rid].url, status: 200, statusText: '', headers: [['content-type', 'application/json']] },
  fetch_read_body: ({ rid }) => {
    const { body } = answers[rid];
    answers[rid].body = null;
    return body ? [...new TextEncoder().encode(body), 0] : [1];
  },
};
mockIPC((cmd, args) => {
  if (cmd.startsWith('plugin:http|')) return http[cmd.split('|')[1]]?.(args) ?? null;
  if (cmd === 'track_get_cache_info') return { path: '/synthetic/track', quality: 'sq', source: 'storage' };
  if (cmd === 'audio_load_file') return { duration_secs: 30 };
  if (cmd === 'track_list_cached') return [];
  if (cmd === 'audio_place_lyrics') return window.testPlaces ?? [];
  if (cmd === 'audio_fit_lyrics')
    return new Promise((resolve) => setTimeout(resolve, 600, window.testFit ?? null));
  if (cmd === 'voice_files' && window.testVoice) return { state: 'ready', progress: 1, reason: null };
  if (cmd === 'voice_hear' || cmd === 'voice_place_lyrics') (window.testHeard ??= []).push([cmd, args.ahead]);
  if (cmd === 'voice_place_lyrics' && window.testEarly) args.early.onmessage?.(window.testEarly);
  if (cmd === 'voice_place_lyrics') {
    // `testSung`: words that only the right text has.
    const right = !window.testSung || args.texts.findIndex((lines) => lines.some(({ text }) => text.includes(window.testSung)));
    const { place, ...said } = window.testVoice;
    const found = right === -1 ? null : place && { ...place, text: right === true ? place.text : right };
    return new Promise((resolve) => setTimeout(resolve, 1500, { phrases: [], ...said, place: found }));
  }
  if (cmd === 'audio_seek') window.testSeekCount = (window.testSeekCount || 0) + 1;
  return null;
}, { shouldMockEvents: true });
// The mock drops the headers of a call, and the address of a request is in one of them.
const { invoke } = window.__TAURI_INTERNALS__;
window.__TAURI_INTERNALS__.invoke = (cmd, args, options) => {
  const request = options?.headers?.['client-config'];
  return invoke(cmd, request ? JSON.parse(decodeURIComponent(request)) : args);
};
await import('./fixture.jsx');
