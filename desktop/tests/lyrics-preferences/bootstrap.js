// Test entry only. Install the real Tauri mock boundary before audio.ts registers handlers.
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';
mockWindows('main');
mockIPC((cmd) => {
  if (cmd === 'track_get_cache_info') return { path: '/synthetic/track', quality: 'sq', source: 'storage' };
  if (cmd === 'audio_load_file') return { duration_secs: 30 };
  if (cmd === 'track_list_cached') return [];
  if (cmd === 'audio_place_lyrics') return window.testPlaces ?? [];
  if (cmd === 'audio_seek') window.testSeekCount = (window.testSeekCount || 0) + 1;
  return null;
}, { shouldMockEvents: true });
await import('./fixture.jsx');
