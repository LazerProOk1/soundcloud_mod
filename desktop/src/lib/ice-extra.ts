/**
 * The one icon the kit does not have: a video in its frame. The kit's own `clip` is a paper clip, and
 * its `video`, a camera, is lower than the other icons and looks squashed beside them.
 * Shapes: Lucide (ISC), like the kit's.
 */
import { addIcons } from '../ice/index.js';

declare global {
  interface IceIcons {
    'video-clip': true;
  }
}

addIcons({
  'video-clip': [
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z" fill="currentColor" data-m="play"/>',
    { play: { scale: [1, 0.7, 1.14, 1], time: 0.5 } },
  ],
});
