import { useMemo } from 'react';
import { useCachedUrnsStore } from '../stores/cached-urns';
import type { EnrichmentArtist, Track, TrackAvailability } from '../stores/player';
import { type TrackOverride, useTrackOverridesStore } from '../stores/track-overrides';
import { readSong, type SongName, severalSing } from './song-name';

/**
 * The user's own title / artist for a track, applied only while the track is downloaded
 * (renaming is a local fix for files on disk, edited from the player bar).
 */
function useLocalOverride(urn: string | undefined): TrackOverride | undefined {
  const override = useTrackOverridesStore((s) => (urn ? s.overrides[urn] : undefined));
  const onDisk = useCachedUrnsStore((s) => s.urns.has(urn ?? ''));
  return onDisk ? override : undefined;
}

/** Artist name from SoundCloud's own publisher_metadata, if present and non-empty. */
function publisherArtist(track: Pick<Track, 'publisher_metadata'>): string | null {
  const name = track.publisher_metadata?.artist;
  return name && name.trim() ? name.trim() : null;
}

export interface ArtistDisplay {
  primary: string;
  uploader: string | null;
  isEnriched: boolean;
  verified: boolean;
  confidence: number | null;
  pending: boolean;
  uploadKind: string | null;
  availability: TrackAvailability;
}

type Named = Pick<Track, 'user' | 'enrichment' | 'publisher_metadata'> & { title?: string };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether the label or the server names the artist. */
function isArtistNoted(track: Named): boolean {
  const found = track.enrichment?.primary_artist?.name?.trim();
  // The server often takes the uploader for the artist: that proves nothing.
  return !!publisherArtist(track) || (!!found && !same(found, track.user?.username ?? ''));
}

/** Whether the artist is known, not merely whoever uploaded the track. */
export const isArtistKnown = (track: Named) => isArtistNoted(track) || !!getSong(track).artist;

/** The song and its performers as the title of the upload tells them. */
function songOf(track: Named): SongName {
  const names = [
    track.enrichment?.primary_artist?.name?.trim(),
    publisherArtist(track),
    track.user?.username,
  ].filter((name) => !!name) as string[];
  return readSong(track.title ?? '', names, isArtistNoted(track));
}

/** Lists of the same tracks are drawn again and again; a track object does not change. */
const songs = new WeakMap<object, SongName>();
export function getSong(track: Named): SongName {
  const known = songs.get(track);
  if (known) return known;
  const song = songOf(track);
  songs.set(track, song);
  return song;
}

/** The title names more performers than the server does, or knows how the name is really spelled. */
function byTitle(name: string, track: Named): string {
  const { artist } = track.title ? getSong(track) : { artist: null };
  if (!artist) return name;
  return !name || severalSing(artist) || /\p{L}[$!@]|[$!@]\p{L}/u.test(artist) ? artist : name;
}

export function getArtistDisplay(track: Named): ArtistDisplay {
  const enrichment = track.enrichment;
  const real = enrichment?.primary_artist;
  const uploader = track.user?.username ?? '';
  const availability = (enrichment?.availability ?? 'indexed') as TrackAvailability;
  const pending = enrichment?.state === 'pending' || (!enrichment && availability === 'indexed');
  const uploadKind =
    enrichment?.upload_kind && enrichment.upload_kind !== 'unknown' ? enrichment.upload_kind : null;

  // Priority: enrichment.primary_artist → publisher_metadata.artist → uploader
  const realName = real?.name?.trim() || null;
  if (realName) {
    const sameAsUploader = realName.toLowerCase() === uploader.trim().toLowerCase();
    return {
      primary: byTitle(realName, track),
      uploader: sameAsUploader || availability !== 'indexed' ? null : uploader || null,
      isEnriched: true,
      verified: real!.verified === true,
      confidence: real!.confidence ?? null,
      pending: false,
      uploadKind,
      availability,
    };
  }

  const pubArtist = publisherArtist(track);
  if (pubArtist) {
    const sameAsUploader = pubArtist.toLowerCase() === uploader.trim().toLowerCase();
    return {
      primary: byTitle(pubArtist, track),
      uploader: sameAsUploader ? null : uploader || null,
      isEnriched: true,
      verified: false,
      confidence: null,
      pending: false,
      uploadKind,
      availability,
    };
  }

  const { artist } = track.title ? getSong(track) : { artist: null };
  return {
    primary: artist ?? uploader,
    uploader: artist && !same(artist, uploader) ? uploader : null,
    isEnriched: false,
    verified: false,
    confidence: null,
    pending,
    uploadKind,
    availability,
  };
}

export const getDisplayTitle = (
  track: Pick<Track, 'title' | 'enrichment' | 'publisher_metadata'> & {
    user?: Pick<NonNullable<Track['user']>, 'username'> | null;
  },
): string => getSong(track as Named).title;

export function useArtistDisplay(track: Named & { urn?: string }): ArtistDisplay {
  const localArtist = useLocalOverride(track.urn)?.artist;
  return useMemo(
    () => {
      const display = getArtistDisplay(track);
      return localArtist ? { ...display, primary: localArtist, uploader: null } : display;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      localArtist,
      track.title,
      track.user?.username,
      track.publisher_metadata?.artist,
      track.enrichment?.primary_artist?.name,
      track.enrichment?.primary_artist?.verified,
      track.enrichment?.upload_kind,
      track.enrichment?.availability,
      track.enrichment?.state,
    ],
  );
}

export function getArtistTarget(
  track: Pick<Track, 'user' | 'enrichment' | 'publisher_metadata'>,
): string | null {
  const real = track.enrichment?.primary_artist;
  // Prefer verified enrichment artist; fall back to unverified if it has an id
  if (real?.id) {
    return `/artist/${encodeURIComponent(real.id)}`;
  }
  // If publisher_metadata has an artist name different from the uploader,
  // the track belongs to a real artist — link to the uploader profile as best we can
  if (track.user?.urn) {
    return `/user/${encodeURIComponent(track.user.urn)}`;
  }
  return null;
}

export function useDisplayTitle(
  track: Pick<Track, 'title' | 'enrichment' | 'publisher_metadata'> & {
    user?: Pick<NonNullable<Track['user']>, 'username'> | null;
    urn?: string;
  },
): string {
  const localTitle = useLocalOverride(track.urn)?.title;
  return useMemo(
    () => localTitle || getDisplayTitle(track),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      localTitle,
      track.title,
      track.publisher_metadata?.artist,
      track.enrichment?.primary_artist?.name,
      track.enrichment?.primary_artist?.verified,
      track.enrichment?.album?.title,
      track.user?.username,
    ],
  );
}

export interface ParticipantsBreakdown {
  featured: EnrichmentArtist[];
  remixers: EnrichmentArtist[];
}

export function getParticipants(
  track: Pick<Track, 'enrichment'>,
  roles: ReadonlyArray<string> = ['featured', 'remixer'],
): ParticipantsBreakdown | null {
  const items = track.enrichment?.participants?.filter((p) => roles.includes(p.role)) ?? [];
  if (items.length === 0) return null;
  const featured = items.filter((p) => p.role === 'featured').map((p) => p.artist);
  const remixers = items.filter((p) => p.role === 'remixer').map((p) => p.artist);
  if (featured.length === 0 && remixers.length === 0) return null;
  return { featured, remixers };
}
