import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProfileBackupPayload, parseProfileBackupPayload } from '../backup-schema.ts';

const payload = (settings: Record<string, unknown>) =>
  buildProfileBackupPayload({
    settings,
    libraryLocal: { disliked: [], likesTop: [], likesBottom: [], blockedArtists: [] },
    playerPreferences: {},
  });

// User-visible, non-sensitive settings. Both on and off must be transferable.
const preferences = {
  lyricsWordMode: false,
  videoEnabled: false,
  videoPlace: 'cover',
  videoDarkness: 70,
  lyricsVisualizer: false,
  soundwaveHideVariants: false,
  crossfadeCurve: 'scurve',
  crossfadeOnSkip: false,
  crossfadeKeepAlbums: false,
  sidebarLikedPlaylists: false,
};

test('JSON export/import keeps lyrics, discovery, crossfade and sidebar choices, not session data', () => {
  const result = parseProfileBackupPayload(
    JSON.parse(
      JSON.stringify(
        payload({
          ...preferences,
          privateFixtureOnly: 'DO-NOT-EXPORT',
          currentTrack: 'fake-track',
        }),
      ),
    ),
  );
  assert.deepEqual(result?.settings, preferences);
  assert.ok(!JSON.stringify(result).includes('DO-NOT-EXPORT'));
});

test('missing or malformed optional presentation settings do not reset existing choices', () => {
  const invalid = Object.fromEntries(Object.keys(preferences).map((key) => [key, 'invalid']));
  for (const settings of [{}, invalid]) {
    const restored = parseProfileBackupPayload({ ...payload({}), settings });
    assert.ok(restored);
    assert.deepEqual({ ...preferences, ...restored.settings }, preferences);
  }
});
