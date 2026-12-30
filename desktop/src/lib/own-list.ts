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
  /**
   * The server hears of every change made in the app, and SoundCloud may never: the order is the
   * server's, and an old item that only the site has was removed in the app.
   */
  serverLeads?: boolean;
}

/** The server gives no more of a list than this. */
const SERVER_MOST = 1000;

/** Where the end of a list begins that did not fit into the answer of the server. */
function cutFrom(list: Item[], known: Map<string, unknown>): number {
  const last = list.reduce((at, item, i) => (known.has(item.urn) ? i : at), -1);
  const end = list.length - 1 - last;
  return last >= 0 && known.size + end > SERVER_MOST ? last + 1 : list.length;
}

/**
 * The site without what the server knew and has no more. An unlike in the app may never reach
 * SoundCloud, so an old song that only the site has, among others the server knows, was taken back.
 * News are above everything the server has seen; below it is what did not fit into its answer.
 */
function withoutForgotten<T extends Item>(site: T[], known: Map<string, T>): T[] {
  const first = site.findIndex((item) => known.has(item.urn));
  const cut = cutFrom(site, known);
  return site.filter((item, i) => known.has(item.urn) || i < first || i >= cut || first < 0);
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
export function joinOwnList<T extends Item>({
  server,
  whole,
  site,
  kept,
  onlySite,
  serverLeads,
}: KnownList<T>) {
  const given = new Map<string, T>();
  for (const item of server) if (!given.has(item.urn)) given.set(item.urn, item);
  const known = [...given.values()];
  // The server is done, so what it once had and has no more was removed on another device.
  // What it never had says nothing of the kind, nor does what new songs have pushed out of its answer.
  const own = new Set(onlySite);
  for (const item of kept.slice(cutFrom(kept, given))) own.add(item.urn);
  const stays = kept.filter((item) => !whole || given.has(item.urn) || own.has(item.urn));
  const old = stays.filter((item) => !given.has(item.urn) && !own.has(item.urn));
  const listed = weave([...known, ...old], stays);

  const sure = whole ? known : listed;
  let items = listed;
  if (site && serverLeads) {
    const shown = withoutForgotten(site, new Map(sure.map((item) => [item.urn, item])));
    const onSite = new Set(shown.map((item) => item.urn));
    const base = whole ? listed.filter(({ urn }) => given.has(urn) || onSite.has(urn)) : listed;
    const met = new Set(base.map((item) => item.urn));
    const first = shown.findIndex((item) => met.has(item.urn));
    const news = first < 0 ? shown : shown.slice(0, first);
    items = [...news, ...weave(base, shown.slice(news.length))];
  } else if (site) {
    items = weave(site, sure);
  }
  // Until the server is done, what the copy had from it is still its own.
  const its = new Set(whole ? [] : old.map((item) => item.urn));
  return {
    items: items.map((item) => given.get(item.urn) ?? item),
    onlySite: items
      .filter((item) => !given.has(item.urn) && !its.has(item.urn))
      .map((item) => item.urn),
  };
}

/** An item as the profile page of SoundCloud shows it. */
export interface SiteEntry<T> {
  /** When it got into the list, if SoundCloud tells it. */
  at: string | null;
  item: T;
}

/** What was removed in the app; SoundCloud hears of it later. */
export interface TakenBack {
  urn: string;
  at: number;
  /** The page of a song, where its like can be taken back. */
  address?: string;
}

/**
 * The list of the site without what the listener has removed in the app since. `left` is what
 * SoundCloud still has to forget.
 */
export function withoutTakenBack<T extends Item>(entries: SiteEntry<T>[], takenBack: TakenBack[]) {
  const removed = new Map(takenBack.map((it) => [it.urn, it.at]));
  const isStale = ({ at, item }: SiteEntry<T>) => {
    const removedAt = removed.get(item.urn);
    return removedAt !== undefined && (!at || Date.parse(at) <= removedAt);
  };
  const stale = new Set(entries.filter(isStale).map(({ item }) => item.urn));
  return {
    items: entries.map(({ item }) => item).filter((item) => !stale.has(item.urn)),
    left: takenBack.filter((it) => stale.has(it.urn)),
  };
}
