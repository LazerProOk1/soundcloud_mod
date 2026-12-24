/**
 * The kit's behaviour for the whole app: icons that move when their button is pointed at and the light
 * that runs along the edge of a button after the pointer. Both listen once on the page, so menus and
 * dialogs that open later have them too. The kit's own `mountIce` is not used: it rewrites the insides
 * of switches and radio buttons, and those belong to React here.
 */
import { mountIcons } from '../ice/icons.js';
import { mountGlare } from '../ice/index.js';
import './ice-extra';

const LIT = '.ice-button, button.bar-control, .ui-primary, .quick-tile';

export function setupIce() {
  // button.css and live.css look for the class; the edge light wants to know it lies on glass.
  document.documentElement.classList.add('ice-ui');
  document.body.dataset.iceSurface = 'glass';
  mountIcons(document.body);
  mountGlare(document.body, LIT);
}
