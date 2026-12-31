import { createServer } from 'vite';

/**
 * The real modules of the app in Vite. Only its borders are made up: the network, the disk, the
 * commands of the native part and the messages on the screen. Every test file has an app of its own.
 */
export interface Asked {
  method: string;
  path: string;
  body: unknown;
}

/** A refusal of the server; anything else that is thrown by `answer` is a lost connection. */
export class Refusal extends Error {
  status: number;
  body: string;
  constructor(status: number, body = '') {
    super(`Refused: ${status}`);
    this.status = status;
    this.body = body;
  }
}

export const app = {
  /** Every request in the order it was sent. */
  asked: [] as Asked[],
  answer: (_asked: Asked): unknown => ({}),
  disk: new Map<string, string>(),
  invoke: async (_command: string, _args?: Record<string, unknown>): Promise<unknown> => null,
  toasts: [] as string[],
  /** The writes only: "POST /likes/tracks/…". */
  writes: () =>
    app.asked
      .filter((it) => it.method !== 'GET' && it.path !== '/events')
      .map((it) => `${it.method} ${decodeURIComponent(it.path)}`),
  async fetch(url: string, init: RequestInit = {}): Promise<Response> {
    const { pathname, search } = new URL(url);
    const asked = {
      method: (init.method ?? 'GET').toUpperCase(),
      path: pathname + search,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    app.asked.push(asked);
    try {
      const reply = asked.path === '/events' ? {} : await app.answer(asked);
      return Response.json(reply ?? null);
    } catch (error) {
      if (error instanceof Refusal) return new Response(error.body, { status: error.status });
      throw error;
    }
  },
};

const BORDERS: Record<string, string> = {
  sonner: `const say=(kind)=>(text)=>void t.toasts.push(kind+': '+text);
    export const toast=Object.assign(say('info'),{error:say('error'),success:say('success')});`,
  '../i18n': 'export default {t:(key)=>key}',
  '../../i18n': 'export default {t:(key)=>key}',
  './proxy': 'export const proxyInUse=()=>null,proxyUnread=()=>null',
  './diagnostics': `export const trackAsync=(_,p)=>p,logHttpError=()=>{},logHttpFailure=()=>{},
    trackedInvoke=(...args)=>t.invoke(...args);`,
  './auth-recovery': 'export const noteAuthGap=()=>{},noteRateLimit=()=>{},noteSuccess=()=>{}',
  '@tauri-apps/plugin-http': 'export const fetch=(...args)=>t.fetch(...args)',
  '@tauri-apps/api/core': `export const invoke=(...args)=>t.invoke(...args);
    export class Channel { onmessage=()=>{} }`,
  '@tauri-apps/plugin-fs': `export const BaseDirectory={AppData:1};
    export const exists=async(n)=>t.disk.has(n),mkdir=async()=>{},remove=async(n)=>{t.disk.delete(n)};
    export const readTextFile=async(n)=>t.disk.get(n);
    export const writeTextFile=async(n,text)=>{t.disk.set(n,text)};
    export const rename=async(a,b)=>{t.disk.set(b,t.disk.get(a));t.disk.delete(a)};`,
};

/** `borders`: more modules to replace; `t` in their text is `app` with everything put into it. */
export async function startApp(borders: Record<string, string> = {}) {
  const kept = new Map<string, string>();
  Object.assign(globalThis, {
    __app: app,
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  });
  const all = { ...BORDERS, ...borders };
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    define: { __APP_VERSION__: '"0.0.0"' },
    ssr: { noExternal: ['sonner', /^@tauri-apps/] },
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'app-borders',
        enforce: 'pre',
        resolveId: (id) => (Object.hasOwn(all, id) ? `\0border:${id}` : null),
        load: (id) =>
          id.startsWith('\0border:') ? `const t=globalThis.__app;\n${all[id.slice(8)]}` : null,
      },
    ],
  });
  const load = <T>(path: string) => server.ssrLoadModule(path) as Promise<T>;
  const { useAuthStore } =
    await load<typeof import('../../../stores/auth.ts')>('/src/stores/auth.ts');
  return {
    load,
    close: () => server.close(),
    /** Signs an account in the way the app does it, or out. */
    async signIn(name: string | null) {
      if (!name) return useAuthStore.getState().logout();
      const answer = app.answer;
      app.answer = () => ({ urn: accountUrn(name), username: name, public_favorites_count: 0 });
      useAuthStore.getState().setSession(`session of ${name}`);
      await useAuthStore.getState().fetchUser();
      app.answer = answer;
      app.asked = [];
    },
  };
}

export const accountUrn = (name: string) => `soundcloud:users:${name}`;

/** An answer that comes when the test says so. */
export function later<T = unknown>() {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  // It may be refused before anybody waits for it.
  promise.catch(() => {});
  return { promise, resolve, reject };
}

/** Lets everything run that does not wait for a timer. */
export const settled = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};
