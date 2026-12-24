export type DiscordRpcMode = 'track' | 'artist' | 'activity';
export type DiscordRpcStatus = 'app' | 'artist' | 'track';

export interface DiscordCardChoice {
  mode: DiscordRpcMode;
  status: DiscordRpcStatus;
  cover: boolean;
  time: boolean;
  button: boolean;
  hidePaused: boolean;
}

export interface DiscordCard {
  /** The bold line; empty when nothing about the track is told. */
  details: string;
  /** The line under it. */
  state: string;
  cover: string | null;
  time: boolean;
  button: string | null;
  /** Which line stands beside the name in the member list. */
  status: DiscordRpcStatus;
}

/** What Discord shows for a track, or null for nothing at all. The settings draw the same card. */
export function discordCard(
  track: { title: string; artist: string; cover: string | null; url: string | null },
  playing: boolean,
  choice: DiscordCardChoice,
  paused: string,
): DiscordCard | null {
  if (!playing && choice.hidePaused) return null;
  const { mode } = choice;
  const details = mode === 'track' ? track.title : mode === 'artist' ? track.artist : '';
  const state = mode === 'track' ? track.artist : '';
  const status =
    mode === 'activity' || (mode === 'artist' && choice.status === 'track') ? 'app' : choice.status;
  return {
    details: details || (playing ? '' : paused),
    state: playing ? state : details ? paused : '',
    cover: choice.cover ? track.cover : null,
    time: choice.time && playing,
    button: choice.button ? track.url : null,
    // While paused the second line says so, and that is no name to stand in the member list.
    status: !playing && status === 'artist' ? 'app' : status,
  };
}
