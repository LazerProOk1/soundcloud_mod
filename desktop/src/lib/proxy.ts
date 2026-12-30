/** The listener's own proxy: whatever the app asks the outside world for goes through it. */
export type ProxyKind = 'socks5' | 'socks4' | 'http';

export interface ProxyChoice {
  on: boolean;
  kind: ProxyKind;
  host: string;
  port: number;
}

/** With "h" and "a" the names of sites are looked up behind the proxy, not by the provider. */
const SCHEMES: Record<ProxyKind, string> = { socks5: 'socks5h', socks4: 'socks4a', http: 'http' };

export function proxyUrl({ on, kind, host, port }: ProxyChoice): string | null {
  return on ? `${SCHEMES[kind]}://${host}:${port}` : null;
}

const ADDRESS = /^(?:(\w+):\/\/)?([\w-]+(?:\.[\w-]+)*|\[[\da-f:.]+\])(?::(\d+))?\/?$/i;

const KINDS: Record<string, ProxyKind> = {
  socks5: 'socks5',
  socks5h: 'socks5',
  socks4: 'socks4',
  socks4a: 'socks4',
  http: 'http',
  https: 'http',
};

/** What was typed or pasted as an address: "127.0.0.1", "127.0.0.1:7897", "socks5://host:1080". */
export function readProxyAddress(text: string): Partial<ProxyChoice> | null {
  const [, scheme, host, digits] = ADDRESS.exec(text.trim()) ?? [];
  if (!host) return null;
  try {
    // Neither side can make a client for what is not a host, such as 192.168.1.300.
    new URL(`http://${host}`);
  } catch {
    return null;
  }
  const port = digits ? readProxyPort(digits) : undefined;
  if (port === null) return null;
  const kind = KINDS[scheme?.toLowerCase()];
  return { host, ...(port && { port }), ...(kind && { kind }) };
}

export function readProxyPort(text: string): number | null {
  const port = /^\d{1,5}$/.test(text.trim()) ? Number(text) : 0;
  return port >= 1 && port <= 65535 ? port : null;
}

let inUse: string | null = null;
let open = () => {};
let unread: Promise<void> | null = new Promise((resolve) => {
  open = resolve;
});

/**
 * Null once both sides know the saved choice. The saved player is read before that and at once wants
 * its song and cover, so whoever asks the outside world for something has to wait.
 */
export function proxyUnread(): Promise<void> | null {
  return unread;
}

export function proxyKnown() {
  unread = null;
  open();
}

/** The address everything goes through now, or null. */
export function proxyInUse(): string | null {
  return inUse;
}

export function setProxyInUse(url: string | null) {
  inUse = url;
}

const followers = new Set<() => void>();

/** For addresses of covers that were given away: with another proxy they are different ones. */
export function onProxyChange(follow: () => void) {
  followers.add(follow);
}

export function proxyChanged() {
  for (const follow of followers) follow();
}
