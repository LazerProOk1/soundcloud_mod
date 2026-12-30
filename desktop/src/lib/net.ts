import { type ClientOptions, fetch as httpFetch } from '@tauri-apps/plugin-http';
import { proxyInUse, proxyUnread } from './proxy';

function send(url: string, options?: RequestInit & ClientOptions): Promise<Response> {
  const proxy = proxyInUse();
  return httpFetch(url, proxy ? { ...options, proxy: { all: proxy } } : options);
}

/** Every request to the outside world is made here, or it would go past the listener's proxy. */
export function fetch(url: string, options?: RequestInit & ClientOptions): Promise<Response> {
  return proxyUnread()?.then(() => send(url, options)) ?? send(url, options);
}
