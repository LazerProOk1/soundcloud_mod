import { invoke } from '@tauri-apps/api/core';
import { check } from '@tauri-apps/plugin-updater';
import { APP_VERSION, GITHUB_OWNER, GITHUB_REPO } from './constants';
import { fetch } from './net';
import { proxyInUse } from './proxy';
import { isNewerVersion } from './semver';

export interface GithubRelease {
  tag_name: string;
  name: string;
  body: string;
  html_url: string;
  published_at: string;
}

export function stripLeadingV(version: string) {
  return version.replace(/^v/, '');
}

function safeFetch(url: string): Promise<Response> {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    return fetch(url);
  }
  return globalThis.fetch(url);
}

async function fetchRelease(): Promise<GithubRelease> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
  const response = await safeFetch(url);
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return response.json();
}

/** The newer release, or null if this is the latest one. Throws when that could not be found out. */
export async function checkForAppUpdate(): Promise<GithubRelease | null> {
  const release = await fetchRelease();
  const newer = isNewerVersion(stripLeadingV(release.tag_name), stripLeadingV(APP_VERSION));
  return newer ? release : null;
}

/** True when this install can update in place (NSIS install or AppImage). */
export function canSelfUpdate(): Promise<boolean> {
  return invoke<boolean>('can_self_update').catch(() => false);
}

/**
 * Downloads the signed update, installs it and restarts. Resolves false when the release has
 * no updater manifest, so the caller can fall back to the release page. So it does behind a SOCKS
 * proxy: the updater understands HTTP ones only, and would go past it.
 */
export async function installAppUpdate(onProgress: (fraction: number) => void): Promise<boolean> {
  const proxy = proxyInUse() ?? undefined;
  if (proxy?.startsWith('socks')) return false;
  const update = await check({ proxy });
  if (!update) return false;
  let total = 0;
  let received = 0;
  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') total = event.data.contentLength ?? 0;
    if (event.event === 'Progress' && total > 0) {
      received += event.data.chunkLength;
      onProgress(received / total);
    }
  });
  await invoke('restart_app');
  return true;
}
