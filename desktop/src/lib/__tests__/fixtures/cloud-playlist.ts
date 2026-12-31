/** SoundCloud with one playlist: it drops every track that a write does not name. */
import assert from 'node:assert/strict';
import { type Asked, accountUrn } from './app.ts';

export const LIST = 'soundcloud:playlists:8';
export const urn = (id: number) => `soundcloud:tracks:${id}`;
export const range = (n: number) => Array.from({ length: n }, (_, i) => urn(i + 1));

/** The playlist as SoundCloud has it. */
export const cloud = {
  owner: accountUrn('anna'),
  /** Its name and the rest that a write may change. */
  about: { title: 'Mine' } as Record<string, unknown>,
  tracks: [] as string[],
  /** Tracks that are closed in this country: a request has to ask for them by name. */
  closed: new Set<string>(),
  /** The server has read only so many of them, and says so. */
  known: null as number | null,
  version: 1,
  /** Called before an answer; it may change the playlist, refuse or wait. */
  meanwhile: (_asked: Asked): unknown => undefined,
  /** The part of an answer that is spoiled. */
  spoil: {} as { header?: object; page?: object },
  answer: async (asked: Asked) => {
    await cloud.meanwhile(asked);
    const { pathname, searchParams } = new URL(asked.path, 'https://cloud.invalid');
    const [, kind, id, part] = pathname.split('/').map(decodeURIComponent);
    assert.deepEqual([kind, id], ['playlists', LIST]);
    if (asked.method === 'PUT') {
      const body = asked.body as Record<string, unknown>;
      const { tracks, ...about } = part
        ? { ...body, tracks: undefined }
        : (body.playlist as { tracks?: { urn: string }[] });
      if (tracks) cloud.tracks = tracks.map((track) => track.urn);
      Object.assign(cloud.about, about);
      cloud.version++;
      return {};
    }
    const listed = cloud.tracks.slice(0, cloud.known ?? cloud.tracks.length);
    if (!part)
      return {
        urn: LIST,
        title: cloud.about.title,
        user: { urn: cloud.owner },
        track_count: listed.length,
        last_modified: `version ${cloud.version}`,
        ...cloud.spoil.header,
      };
    const all = searchParams.get('access')?.includes('blocked');
    const shown = listed.filter((it) => all || !cloud.closed.has(it));
    const [page, limit] = [Number(searchParams.get('page')), Number(searchParams.get('limit'))];
    return {
      collection: shown.slice(page * limit, (page + 1) * limit).map((it) => ({ urn: it })),
      page,
      page_size: limit,
      has_more: (page + 1) * limit < shown.length,
      sync: cloud.known === null ? null : { status: 'refreshing', lastCompletedAt: null },
      ...cloud.spoil.page,
    };
  },
  /** As it is at first: empty, and nobody interferes. */
  reset: () =>
    Object.assign(cloud, {
      owner: accountUrn('anna'),
      about: { title: 'Mine' },
      tracks: [],
      closed: new Set(),
      known: null,
      version: 1,
      meanwhile: () => undefined,
      spoil: {},
    }),
};
