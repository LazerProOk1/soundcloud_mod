/** The heart and "not this": what is shown has to be what the server has, whatever comes between. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { after, before, beforeEach } from 'node:test';
import { fileURLToPath } from 'node:url';
import { QueryClient } from '@tanstack/react-query';
import type { Track } from '../../stores/player.ts';
import { type Asked, app, later, Refusal, settled as settle, startApp } from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';

/** What the server has of the account that asks. */
const cloud = { likes: new Set<string>(), dislikes: new Set<string>() };
/** Called before an answer to a change; it may refuse or wait. */
let meanwhile: (asked: Asked) => unknown = () => undefined;

let running: Awaited<ReturnType<typeof startApp>>;
let toggle: typeof import('../like-toggle.ts');
let likes: typeof import('../likes.ts');
let dislikes: typeof import('../dislikes.ts');
let player: typeof import('../../stores/player.ts').usePlayerStore;
let auth: typeof import('../../stores/auth.ts').useAuthStore;
let qc: QueryClient;
let songs = 0;

/** A song nobody has heard of yet: the hearts of the whole app live as long as the app does. */
const song = (more: Partial<Track> = {}) => {
  const id = ++songs;
  return { id, urn: `soundcloud:tracks:${id}`, title: `Song ${id}`, user: {}, ...more } as Track;
};
const settled = () => settle(3);
const shown = (track: Track) => ({
  liked: likes.isUrnLiked(track.urn),
  disliked: dislikes.isUrnDisliked(track.urn),
});
const real = (track: Track) => ({
  liked: cloud.likes.has(track.urn),
  disliked: cloud.dislikes.has(track.urn),
});

before(async () => {
  running = await startApp();
  toggle = await running.load('/src/lib/like-toggle.ts');
  likes = await running.load('/src/lib/likes.ts');
  dislikes = await running.load('/src/lib/dislikes.ts');
  ({ usePlayerStore: player } =
    await running.load<typeof import('../../stores/player.ts')>('/src/stores/player.ts'));
  ({ useAuthStore: auth } =
    await running.load<typeof import('../../stores/auth.ts')>('/src/stores/auth.ts'));
});
after(async () => {
  await running?.close();
});
beforeEach(async () => {
  cloud.likes.clear();
  cloud.dislikes.clear();
  meanwhile = () => undefined;
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await running.signIn('anna');
  app.answer = async (asked) => {
    if (asked.method === 'GET') return {};
    await meanwhile(asked);
    const [, list, ...rest] = asked.path.split('/').map(decodeURIComponent);
    const set = list === 'likes' ? cloud.likes : cloud.dislikes;
    const urn = rest.at(-1) ?? '';
    if (asked.method === 'DELETE') set.delete(urn);
    else set.add(urn);
    return {};
  };
});

const check = withKnownBugs({
  'setTrackLiked undoes its own change without looking whether a newer one came': [
    'three quick presses, the first one refused late: the heart is as the server has it',
  ],
  'setTrackLiked undoes a change of the old account in the hearts of the new one': [
    'a like that is on its way when the account changes does not touch the new account',
  ],
  'setTrackDisliked asks the song it was given and not the hearts of the app': [
    'a dislike takes the like back, also when the song does not say that it is liked',
  ],
  'setTrackLiked leaves the dislike; only the heart in the bar takes it back': [
    'a like takes the dislike back',
  ],
  'NowPlayingBar, LikeButton, TrackHero and the shortcut send likes by themselves': [
    'a like is sent from one place only',
  ],
  'SoundWavePage calls toggleDislike, which leaves the like': [
    'a dislike is given from one place only',
  ],
});

check('a like and an unlike are seen at once and reach the server', async () => {
  const track = song();
  const count = () => auth.getState().user?.public_favorites_count;
  const before = count() ?? 0;
  const gate = later();
  meanwhile = () => gate.promise;
  const liking = toggle.setTrackLiked(qc, track, true);
  assert.deepEqual(shown(track), { liked: true, disliked: false });
  assert.equal(count(), before + 1);
  gate.resolve(undefined);
  assert.equal(await liking, true);
  assert.deepEqual(real(track), { liked: true, disliked: false });
  assert.equal(await toggle.setTrackLiked(qc, track, false), true);
  assert.deepEqual(shown(track), { liked: false, disliked: false });
  assert.deepEqual(real(track), { liked: false, disliked: false });
  assert.equal(count(), before);
});

check('a like the server will not have is undone, and can be tried again', async () => {
  const track = song();
  const before = auth.getState().user?.public_favorites_count;
  meanwhile = () => {
    throw new Refusal(404);
  };
  assert.equal(await toggle.setTrackLiked(qc, track, true), false);
  assert.deepEqual(shown(track), { liked: false, disliked: false });
  assert.equal(auth.getState().user?.public_favorites_count, before);
  meanwhile = () => undefined;
  assert.equal(await toggle.setTrackLiked(qc, track, true), true);
  assert.deepEqual(shown(track), real(track));
});

for (const presses of [2, 3, 4, 5])
  check(`${presses} quick presses: the heart is as the server has it`, async () => {
    for (const was of [false, true]) {
      const track = song();
      if (was) await toggle.setTrackLiked(qc, track, true);
      const all = Array.from({ length: presses }, (_, i) =>
        toggle.setTrackLiked(qc, track, i % 2 === 0 ? !was : was),
      );
      await Promise.all(all);
      await settled();
      assert.equal(shown(track).liked, presses % 2 === 0 ? was : !was);
      assert.deepEqual(shown(track), real(track));
    }
  });

check(
  'three quick presses, the first one refused late: the heart is as the server has it',
  async () => {
    const track = song();
    const gate = later();
    let writes = 0;
    meanwhile = () => (writes++ === 0 ? gate.promise : undefined);
    const all = [true, false, true].map((on) => toggle.setTrackLiked(qc, track, on));
    await settled();
    gate.reject(new Refusal(404));
    await Promise.all(all);
    await settled();
    assert.deepEqual(shown(track), real(track));
  },
);

check(
  'a like that is on its way when the account changes does not touch the new account',
  async () => {
    const track = song();
    const gate = later();
    meanwhile = () => gate.promise;
    void toggle.setTrackLiked(qc, track, true);
    await settled();
    await running.signIn('boris');
    likes.initLikedUrns([track]);
    const before = auth.getState().user?.public_favorites_count;
    gate.reject(new Error('Timeout'));
    await settled();
    assert.equal(likes.isUrnLiked(track.urn), true);
    assert.equal(auth.getState().user?.public_favorites_count, before);
  },
);

check('the hearts of one account are not there for another', async () => {
  const track = song();
  await toggle.setTrackLiked(qc, track, true);
  await running.signIn('boris');
  assert.equal(likes.isUrnLiked(track.urn), false);
  await running.signIn(null);
  assert.equal(likes.isUrnLiked(track.urn), false);
});

check('a whole list of likes takes away the hearts that are not in it, a part does not', () => {
  const [a, b, c] = [song(), song(), song()];
  likes.initLikedUrns([a, b]);
  likes.initLikedUrns([c]);
  assert.deepEqual(
    [a, b, c].map((it) => likes.isUrnLiked(it.urn)),
    [true, true, true],
  );
  likes.initLikedUrns([c], true);
  assert.deepEqual(
    [a, b, c].map((it) => likes.isUrnLiked(it.urn)),
    [false, false, true],
  );
});

check('a dislike takes the like back, and the next song plays', async () => {
  const [track, next] = [song({ user_favorite: true }), song()];
  await toggle.setTrackLiked(qc, track, true);
  player.getState().play(track, [track, next]);
  await toggle.setTrackDisliked(qc, track, true);
  await settled();
  assert.deepEqual(shown(track), { liked: false, disliked: true });
  assert.deepEqual(real(track), { liked: false, disliked: true });
  assert.equal(player.getState().currentTrack?.urn, next.urn);
  // Taken back, it does not give the like back, and nothing is skipped.
  await toggle.setTrackDisliked(qc, track, false);
  assert.deepEqual(shown(track), { liked: false, disliked: false });
  assert.deepEqual(real(track), { liked: false, disliked: false });
  assert.equal(player.getState().currentTrack?.urn, next.urn);
});

check('a song that does not play is disliked without skipping the one that does', async () => {
  const [playing, next, other] = [song(), song(), song()];
  player.getState().play(playing, [playing, next]);
  await toggle.setTrackDisliked(qc, other, true);
  assert.equal(player.getState().currentTrack?.urn, playing.urn);
});

check(
  'a dislike takes the like back, also when the song does not say that it is liked',
  async () => {
    // Liked a moment ago: the object in the queue was read before that.
    const track = song();
    await toggle.setTrackLiked(qc, track, true);
    await toggle.setTrackDisliked(qc, track, true);
    await settled();
    assert.deepEqual(real(track), { liked: false, disliked: true });
    assert.deepEqual(shown(track), { liked: false, disliked: true });
  },
);

check('a like takes the dislike back', async () => {
  const track = song();
  await toggle.setTrackDisliked(qc, track, true);
  await toggle.setTrackLiked(qc, track, true);
  await settled();
  assert.deepEqual(real(track), { liked: true, disliked: false });
  assert.deepEqual(shown(track), { liked: true, disliked: false });
});

/** The code of the app without its tests, by the name of the file. */
function sources(): [name: string, code: string][] {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => /\.tsx?$/.test(name) && !name.includes('__tests__'))
    .map((name) => [name, readFileSync(root + name, 'utf8')]);
}
const HOME = 'lib/like-toggle.ts';

check('a like is sent from one place only', () => {
  // Another way to send it would not keep it on the device, nor undo it in time.
  const senders = sources().filter(([, code]) =>
    /api(<[^>]*>)?\(\s*`\/likes\/tracks\/[^`]*`,\s*\{\s*method/.test(code),
  );
  assert.deepEqual(
    senders.map(([name]) => name),
    [HOME],
  );
});

check('a dislike is given from one place only', () => {
  // Taking one back is fine anywhere; giving one has to take the like back.
  const givers = sources().filter(([, code]) => /toggleDislike\([^)]*, true\)/.test(code));
  assert.deepEqual(
    givers.map(([name]) => name),
    [],
  );
  assert.match(
    readFileSync(new URL('../like-toggle.ts', import.meta.url), 'utf8'),
    /toggleDislike/,
  );
});

check.done();
