/** Two buttons of one kind, each with its own code: "follow" and the heart of a playlist. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, mock } from 'node:test';
import { QueryClient, QueryClientContext } from '@tanstack/react-query';
import {
  type Asked,
  accountUrn,
  app,
  later,
  Refusal,
  settled as settle,
  startApp,
} from './fixtures/app.ts';
import { withKnownBugs } from './fixtures/known-bugs.ts';
import { mount } from './fixtures/mount.ts';

/** What SoundCloud knows: the things that are on. */
let cloud = new Set<string>();
/** Called before an answer; it may refuse or wait. */
let meanwhile: (asked: Asked) => unknown = () => undefined;
/** The server hears of a change late: until then it answers as before. */
let lagging = false;

let running: Awaited<ReturnType<typeof startApp>>;
let marks: typeof import('../marks.ts');
let unsent: typeof import('../../stores/unsent-likes.ts').unsentMarks;
let qc: QueryClient;
let mounted: ReturnType<typeof mount>[] = [];
const components: Record<string, unknown> = {};

/** The two buttons, and how one can tell that they are on. */
const BUTTONS = {
  follow: {
    of: (name: string) => accountUrn(name),
    make: (name: string) => ({ userUrn: accountUrn(name) }),
    isOn: (it: ReturnType<typeof mount>) => it.text === 'user.followingBtn',
    status: (asked: Asked) => /^\/users\/.+\/followings\//.test(asked.path),
    say: (on: boolean): unknown => on,
    writes: ['PUT /me/followings/', 'DELETE /me/followings/'],
  },
  heart: {
    of: (name: string) => `soundcloud:playlists:${name.length}${name.charCodeAt(0)}`,
    make: (name: string) => ({ playlistUrn: BUTTONS.heart.of(name), count: 10 }),
    isOn: (it: ReturnType<typeof mount>) => it.button['aria-pressed'] === true,
    status: (asked: Asked) => asked.path.startsWith('/likes/playlists/'),
    say: (on: boolean): unknown => ({ liked: on }),
    writes: ['POST /likes/playlists/', 'DELETE /likes/playlists/'],
  },
};
type Kind = keyof typeof BUTTONS;
const isOnHeart = BUTTONS.heart.isOn;

const target = (path: string) => decodeURIComponent(path.split('/').at(-1) ?? '');
const answer = async (asked: Asked) => {
  const known = new Set(cloud);
  await meanwhile(asked);
  if (asked.method === 'GET') {
    const kind = Object.values(BUTTONS).find((it) => it.status(asked));
    return kind ? kind.say((lagging ? known : cloud).has(target(asked.path))) : {};
  }
  if (lagging) return {};
  if (asked.method === 'DELETE') cloud.delete(target(asked.path));
  else cloud.add(target(asked.path));
  return {};
};

before(async () => {
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), {
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    }),
  });
  running = await startApp({
    'react-i18next': 'export const useTranslation=()=>({t:(key)=>key})',
  });
  const { FollowBtn } = await running.load<typeof import('../../components/user/FollowBtn.tsx')>(
    '/src/components/user/FollowBtn.tsx',
  );
  components.follow = FollowBtn;
  const { PlaylistLikeBtn } = await running.load<{ PlaylistLikeBtn: unknown }>(
    '/src/pages/PlaylistPage.tsx?part=PlaylistLikeBtn',
  );
  components.heart = PlaylistLikeBtn;
  marks = await running.load('/src/lib/marks.ts');
  ({ unsentMarks: unsent } = await running.load<typeof import('../../stores/unsent-likes.ts')>(
    '/src/stores/unsent-likes.ts',
  ));
});
after(async () => {
  await running?.close();
});
beforeEach(async () => {
  for (const it of mounted) it.leave();
  mounted = [];
  cloud = new Set();
  lagging = false;
  meanwhile = () => undefined;
  unsent.useStore.setState({ likes: [] });
  app.toasts = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await running.signIn('anna');
  app.answer = answer;
});

async function open(kind: Kind, name: string) {
  const it = mount(components[kind], BUTTONS[kind].make(name), new Map([[QueryClientContext, qc]]));
  mounted.push(it);
  await settled();
  return it;
}
/** React Query tells its news by a timer. */
const settled = () => settle(4);
const sent = () => app.writes().map((it) => it.replace(/\/[^/]+$/, '/'));

const check = withKnownBugs({});

for (const kind of ['follow', 'heart'] as const) {
  const { of, isOn, writes, status } = BUTTONS[kind];
  const [on, off] = writes;

  check(`${kind}: shows what the server knows`, async () => {
    cloud.add(of('boris'));
    assert.equal(isOn(await open(kind, 'boris')), true);
    assert.equal(isOn(await open(kind, 'clara')), false);
    assert.deepEqual(sent(), []);
  });

  check(`${kind}: a press is seen at once and reaches the server, there and back`, async () => {
    const it = await open(kind, 'boris');
    const gate = later();
    meanwhile = ({ method }) => (method === 'GET' ? undefined : gate.promise);
    assert.ok(it.press());
    assert.deepEqual(sent(), [on]);
    assert.equal(isOn(it), true);
    gate.resolve(undefined);
    await settled();
    assert.equal(isOn(it), true);
    assert.ok(cloud.has(of('boris')));
    assert.ok(it.press());
    await settled();
    assert.deepEqual(sent(), [on, off]);
    assert.equal(isOn(it), false);
    assert.equal(cloud.size, 0);
  });

  check(`${kind}: a refusal puts it back and says so`, async () => {
    for (const was of [false, true]) {
      cloud = new Set(was ? [of('boris')] : []);
      qc.clear();
      const it = await open(kind, 'boris');
      meanwhile = ({ method }) => {
        if (method !== 'GET') throw new Refusal(403);
      };
      app.toasts = [];
      it.press();
      await settled();
      assert.equal(isOn(it), was);
      assert.deepEqual(app.toasts, ['error: errors.request']);
      if (kind === 'heart') assert.equal(it.text, '10');
      meanwhile = () => undefined;
      // And it can be pressed again.
      assert.ok(it.press());
      await settled();
      assert.equal(isOn(it), !was);
      assert.equal(cloud.has(of('boris')), !was);
      it.leave();
    }
  });

  check(`${kind}: without an answer it stays and goes to the server later`, async () => {
    for (const failure of [new Refusal(500), new Refusal(503), new Error('Timeout')]) {
      for (const was of [false, true]) {
        cloud = new Set(was ? [of('boris')] : []);
        qc.clear();
        const it = await open(kind, 'boris');
        meanwhile = ({ method }) => {
          if (method !== 'GET') throw failure;
        };
        it.press();
        await settled();
        assert.equal(isOn(it), !was, `${failure.message}, was ${was}`);
        it.leave();
        // Opened anew, it does not ask the server what it has just heard from the listener.
        const again = await open(kind, 'boris');
        assert.equal(isOn(again), !was);
        meanwhile = () => undefined;
        await marks.sendUnsentMarks(qc);
        await settled();
        assert.equal(isOn(again), !was);
        assert.equal(cloud.has(of('boris')), !was);
        assert.deepEqual(unsent.all(), []);
        again.leave();
      }
    }
    assert.deepEqual(app.toasts, []);
  });

  check(`${kind}: what waits belongs to the account that pressed`, async () => {
    const it = await open(kind, 'boris');
    meanwhile = ({ method }) => {
      if (method !== 'GET') throw new Error('Timeout');
    };
    it.press();
    await settled();
    it.leave();
    meanwhile = () => undefined;
    await running.signIn('clara');
    assert.equal(isOn(await open(kind, 'boris')), false);
    await marks.sendUnsentMarks(qc);
    assert.deepEqual(sent(), []);
    await running.signIn('anna');
    await marks.sendUnsentMarks(qc);
    assert.deepEqual(sent(), [on]);
  });

  check(`${kind}: when the server does not say what is on, it can be switched on`, async () => {
    meanwhile = (asked) => {
      if (status(asked) && asked.method === 'GET') throw new Error('Timeout');
    };
    const it = await open(kind, 'boris');
    assert.equal(isOn(it), false);
    assert.ok(it.press());
    await settled();
    assert.deepEqual(sent(), [on]);
    assert.equal(isOn(it), true);
  });

  check(`${kind}: pressed twice in a row, it shows what the server has in the end`, async () => {
    for (const was of [false, true]) {
      cloud = new Set(was ? [of('boris')] : []);
      qc.clear();
      const it = await open(kind, 'boris');
      it.press();
      it.press();
      await settled();
      assert.equal(isOn(it), cloud.has(of('boris')));
      it.leave();
    }
  });

  check(`${kind}: pressed before the first press was answered, it ends as the server`, async () => {
    // The first write fails after the second one has been taken.
    const it = await open(kind, 'boris');
    const gates = [later(), later()];
    let writes = 0;
    meanwhile = ({ method }) => (method === 'GET' ? undefined : gates[writes++].promise);
    it.press();
    it.press();
    gates[1].resolve(undefined);
    await settled();
    gates[0].reject(new Error('Timeout'));
    await settled();
    assert.equal(isOn(it), cloud.has(of('boris')));
    if (kind === 'heart') assert.equal(it.text, '10');
  });

  check(`${kind}: a server that hears late does not take the press back`, async () => {
    const it = await open(kind, 'boris');
    lagging = true;
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      it.press();
      await settled();
      mock.timers.tick(10_000);
      await settled();
      assert.equal(isOn(it), true);
    } finally {
      mock.timers.reset();
    }
  });
}

check('follow: nothing can be pressed until the server has said what is on', async () => {
  const gate = later();
  meanwhile = () => gate.promise;
  const it = await open('follow', 'boris');
  assert.equal(it.press(), false);
  gate.resolve(undefined);
  await settled();
  assert.ok(it.press());
});

check('heart: an answer that was asked for before the press does not take it back', async () => {
  const gate = later();
  meanwhile = ({ method }) => (method === 'GET' ? gate.promise : undefined);
  lagging = true;
  const it = await open('heart', 'boris');
  assert.ok(it.press());
  await settled();
  assert.deepEqual(unsent.all(), []);
  gate.resolve(undefined);
  await settled();
  assert.equal(isOnHeart(it), true);
});

check('heart: the number of likes goes with the heart', async () => {
  const it = await open('heart', 'boris');
  assert.equal(it.text, '10');
  it.press();
  assert.equal(it.text, '11');
  await settled();
  assert.equal(it.text, '11');
  it.press();
  await settled();
  assert.equal(it.text, '10');
  it.show({ ...BUTTONS.heart.make('boris'), count: 0 } as never);
  // Nobody likes it: no number at all.
  assert.equal(it.text, '');
});

check.done();
