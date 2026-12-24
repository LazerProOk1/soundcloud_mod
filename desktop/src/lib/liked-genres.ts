interface Liked {
  genre?: string;
  artwork_url: string | null;
}

export interface LikedGenre {
  name: string;
  count: number;
  /** Covers of its tracks, each once, the latest likes first. */
  covers: string[];
}

/** The genres the listener likes most. Uploaders write one genre in many ways: "Rap", "rap ". */
export function likedGenres(tracks: Liked[], limit: number): LikedGenre[] {
  const found = new Map<string, LikedGenre>();
  for (const { genre, artwork_url } of tracks) {
    const name = genre?.trim();
    // Longer ones are whole sentences.
    if (!name || name.length > 22) continue;
    const id = name.toLowerCase();
    const one = found.get(id) ?? { name, count: 0, covers: [] };
    one.count++;
    if (artwork_url && !one.covers.includes(artwork_url)) one.covers.push(artwork_url);
    found.set(id, one);
  }
  return [...found.values()]
    .filter(({ count }) => count > 1)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}
