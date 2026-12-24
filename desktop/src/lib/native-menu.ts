/**
 * The web view has a menu of its own ("Back", "Reload", "Inspect Element") that has no place in an app.
 * Text fields keep it for copy and paste; Shift + right click still opens it for developers.
 */
export function keepAppMenus() {
  document.addEventListener('contextmenu', (event) => {
    const el = event.target instanceof Element ? event.target : null;
    if (event.shiftKey || el?.closest('input, textarea, [contenteditable="true"]')) return;
    if (window.getSelection()?.toString()) return;
    event.preventDefault();
  });
}
