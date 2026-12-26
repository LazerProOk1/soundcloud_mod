interface Item {
  urn: string;
}

export interface KnownList<T> {
  /** What the server gave so far. It hears of changes made on the site late and may not have all. */
  server: T[];
  /** The server gave its last page. */
  whole: boolean;
  /** The whole list as SoundCloud itself shows it, or null where the site does not open. */
  site: T[] | null;
  /** The list as this device last showed it. */
  kept: T[];
  /** Items of `kept` that came from the site and that the server did not have. */
  onlySite: string[];
}

/** The server gives no more of a list than this. */
const SERVER_MOST = 1000;

/**
 * The site without what the server knew and has no more. An unlike in the app may never reach
 * SoundCloud, so an old song that only the site has, among others the server knows, was taken back.
 * News are above everything the server has seen; below it is what did not fit into its answer.
 */
function withoutForgotten<T extends Item>(site: T[], known: T[]): T[] {
  const urns = new Set(known.map((item) => item.urn));
  const shared = site.map((item) => urns.has(item.urn));
  const first = shared.indexOf(true);
  if (first < 0) return site;
  const last = shared.lastIndexOf(true);
  const cut = known.length + (site.length - 1 - last) > SERVER_MOST;
  return site.filter((_, i) => shared[i] || i < first || (i > last && cut));
}

/** The order of `base`; what only `other` has goes in front of the item it stands before there. */
function weave<T extends Item>(base: T[], other: T[]): T[] {
  const known = new Set(base.map((item) => item.urn));
  const before = new Map<string, T[]>();
  let waiting: T[] = [];
  for (const item of other) {
    if (!known.has(item.urn)) {
      waiting.push(item);
    } else if (waiting.length > 0) {
      before.set(item.urn, waiting);
      waiting = [];
    }
  }
  return [...base.flatMap((item) => [...(before.get(item.urn) ?? []), item]), ...waiting];
}

/**
 * A list of the listener's own from everything that is known about it. An item that only the server
 * has stays even when the site opens: a like made in the app reaches the site late, a private song
 * never does.
 */
export function joinOwnList<T extends Item>({ server, whole, site, kept, onlySite }: KnownList<T>) {
  const given = new Map<string, T>();
  for (const item of server) if (!given.has(item.urn)) given.set(item.urn, item);
  const known = [...given.values()];
  // The server is done, so what it once had and has no more was removed on another device.
  // What it never had says nothing of the kind.
  const own = new Set(onlySite);
  const stays = kept.filter((item) => !whole || given.has(item.urn) || own.has(item.urn));
  const old = stays.filter((item) => !given.has(item.urn) && !own.has(item.urn));
  const listed = weave([...known, ...old], stays);

  const sure = whole ? known : listed;
  const items = site ? weave(withoutForgotten(site, sure), sure) : listed;
  return {
    items: items.map((item) => given.get(item.urn) ?? item),
    onlySite: whole
      ? items.filter((item) => !given.has(item.urn)).map((item) => item.urn)
      : onlySite,
  };
}

/** A like as the profile page of SoundCloud shows it. */
export interface SiteLike<T> {
  likedAt: string;
  track: T;
}

/** A like that was taken back in the app; SoundCloud hears of it later. */
export interface TakenBack {
  urn: string;
  at: number;
}

/**
 * The likes of the site without those the listener has taken back in the app since. `left` are the
 * ones SoundCloud still has to forget.
 */
export function withoutTakenBack<T extends Item>(likes: SiteLike<T>[], takenBack: TakenBack[]) {
  const at = new Map(takenBack.map((it) => [it.urn, it.at]));
  const isStale = ({ likedAt, track }: SiteLike<T>) => {
    const takenAt = at.get(track.urn);
    return takenAt !== undefined && Date.parse(likedAt) <= takenAt;
  };
  const stale = new Set(likes.filter(isStale).map((like) => like.track.urn));
  return {
    tracks: likes.map((like) => like.track).filter((track) => !stale.has(track.urn)),
    left: takenBack.filter((it) => stale.has(it.urn)),
  };
}
