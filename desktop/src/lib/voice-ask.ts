/** Asks the model that hears the voice about the texts of one song, see `voice/commands.rs`. */
import { Channel, invoke } from '@tauri-apps/api/core';
import type { SungLine, VoicePlace } from './voice-lines';

/** What is known before the whole song was heard. */
export type Early =
  /** A place and how many seconds of the song were heard by then. */
  | { place: [number, VoicePlace] }
  /** What to look the song up by: it has no text, or that of another one. */
  | { phrases: string[] };

export interface VoiceAnswer {
  place: VoicePlace | null;
  /** Other words are sung than those of the only text. */
  other: boolean;
  /** Nobody sings in the song. */
  silent: boolean;
  /** What is heard best; empty when the place is known. */
  phrases: string[];
}

interface Way {
  /** The song does not play yet. */
  ahead?: boolean;
  early?: (told: Early) => void;
}

/** Which of the texts is sung in this file and where. Without texts: only what is heard. */
export const askVoice = (path: string, texts: SungLine[][], { ahead = false, early }: Way = {}) =>
  invoke<VoiceAnswer>('voice_place_lyrics', {
    path,
    ahead,
    texts: texts.map((lines) => lines.map(({ text, time }) => ({ text, time }))),
    early: new Channel(early),
  });
