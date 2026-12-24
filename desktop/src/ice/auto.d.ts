// import './ice/auto.js' mounts the page and leaves the calls in the global `Ice`.
declare global {
  var Ice: typeof import('./index.js')
}
export {}
