"""Lists do what the listener points at: the search, the copy that was clicked, the arrow keys.

Requires a built desktop/dist, Python Playwright and Chromium:
  CHROMIUM_EXECUTABLE=/path/to/chromium python desktop/tests/lists/check-list-actions.py desktop/dist
All network other than the local static server is blocked; writes are captured in memory only.
"""
import functools
import http.server
import json
import os
import pathlib
import sys
import threading

from playwright.sync_api import expect, sync_playwright


class Frontend(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if "." not in self.path.rsplit("/", 1)[-1]:
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *_):
        pass


FIXTURE = r"""
const me = {id: 42, urn: 'soundcloud:users:42', username: 'Synthetic account', avatar_url: null,
  public_favorites_count: 1};
const other = {id: 7, urn: 'soundcloud:users:7', username: 'Somebody', avatar_url: null};
const track = (id, title) => ({
  id, urn: 'soundcloud:tracks:'+id, title, duration: 180000, artwork_url: null, user: other,
  access: 'playable', publisher_metadata: {artist: 'Земфира'},
});
const songs = [track(1, 'Земфира - Ёлка (Official Video)'), track(2, 'Песня 2'), track(3, 'Песня 3'),
  track(4, 'Песня 4'), track(5, 'Песня 5')];
// The song 1 stands in the foreign list twice.
const lists = {8: {user: me, tracks: songs}, 9: {user: other, tracks: [songs[0], songs[1], {...songs[0]}, songs[2]]}};
const writes = window.writes = [];
localStorage.setItem('__sc_store_sc-auth', JSON.stringify({
  state: {sessionId: 'fixture-only', ownerUrn: me.urn}, version: 0,
}));
if (window.fixture.playing) localStorage.setItem('__sc_store_sc-player', JSON.stringify({
  state: {currentTrack: songs[0], queue: songs, queueIndex: 0, volume: 50}, version: 3,
}));
const requests = new Map(), read = new Set();
let nextRid = 1;
window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener(){}};
window.__TAURI_INTERNALS__ = {
  metadata: {currentWindow: {label: 'main'}, currentWebview: {label: 'main'}},
  transformCallback: () => 1, unregisterCallback: () => {},
  invoke: async (cmd, input, options) => {
    if (cmd === 'get_server_ports') return [3081,3080,'k1'];
    if (cmd === 'plugin:fs|exists') return false;
    if (cmd === 'plugin:window|scale_factor') return 1;
    if (cmd === 'plugin:event|listen') return 42;
    if (cmd === 'track_ensure_cached') return {path: '/fixture/song.m4a', quality: 'hq'};
    if (cmd === 'audio_load_file') return {duration_secs: 180};
    if (cmd === 'site_list') throw 'soundcloud.com does not answer';
    if (cmd === 'track_list_cached' || cmd === 'audio_list_devices') return [];
    if (cmd === 'plugin:http|fetch') {
      const cfg = JSON.parse(decodeURIComponent(options.headers['client-config']));
      const url = new URL(cfg.url), path = decodeURIComponent(url.pathname);
      const page = Number(url.searchParams.get('page'));
      const rid = nextRid++;
      let body = {collection: [], page, has_more: false};
      if (path === '/me') body = me;
      const [, id, part] = path.match(/^\/playlists\/soundcloud:playlists:(\d+)(\/tracks)?$/) ?? [];
      if (id && cfg.method === 'PUT')
        writes.push(JSON.parse(new TextDecoder().decode(input)).playlist.tracks.map((t) => t.urn));
      if (id && !part) body = {
        id: Number(id), urn: 'soundcloud:playlists:'+id, title: 'List '+id, user: lists[id].user, artwork_url: null,
        track_count: lists[id].tracks.length, tracks: [], sharing: 'public', last_modified: '2026-12-01T10:00:00Z',
      };
      if (part) body.collection = lists[id].tracks;
      requests.set(rid, {rid, url: url.href, status: 200, statusText: '', body});
      return rid;
    }
    if (cmd === 'plugin:http|fetch_send') {
      const {rid, url, status, statusText} = requests.get(input.rid);
      return {rid, url, status, statusText, headers: [['content-type','application/json']]};
    }
    if (cmd === 'plugin:http|fetch_read_body') {
      if (read.has(input.rid)) return [1];
      read.add(input.rid);
      return [...new TextEncoder().encode(JSON.stringify(requests.get(input.rid).body)), 0];
    }
    return null;
  },
};
"""


class App:
    def __init__(self, browser, origin, playlist, playing=False):
        self.page = page = browser.new_page(locale="en-US", viewport={"width": 1400, "height": 920})
        page.set_default_timeout(8000)
        page.route(
            "**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort()
        )
        page.add_init_script(f"window.fixture = {json.dumps({'playing': playing})};")
        page.add_init_script(FIXTURE)
        page.goto(f"{origin}/playlist/soundcloud%3Aplaylists%3A{playlist}", wait_until="domcontentloaded")
        self.main = page.locator('[data-ui="main"]')
        self.bar = page.locator('[data-ui="player-bar"]')
        self.rows = self.main.locator(".group.grid")

    def state(self):
        text = self.page.evaluate("localStorage.getItem('__sc_store_sc-player')")
        return json.loads(text)["state"]


def check_search(browser, origin):
    app = App(browser, origin, 9)
    expect(app.rows).to_have_count(4)
    app.main.get_by_role("button", name="Search").first.click()
    field = app.main.get_by_role("textbox")
    for query, count in (("елка", 2), ("земфира елка", 2), ("песня 3", 1), ("нет такой", 0), ("", 4)):
        field.fill(query)
        expect(app.rows).to_have_count(count)
    print("PASS: the search finds a song however it is typed.")


def check_copy(browser, origin):
    app = App(browser, origin, 9)
    expect(app.rows).to_have_count(4)
    app.rows.nth(2).dblclick()
    expect(app.bar.get_by_text("Ёлка")).to_be_visible()
    app.bar.get_by_role("button", name="Next track").click()
    expect(app.bar.get_by_text("Песня 3")).to_be_visible()
    print("PASS: the second copy of a song starts from its own place.")


def check_queue_title(browser, origin):
    app = App(browser, origin, 8, playing=True)
    app.bar.get_by_role("button", name="Toggle queue").click()
    drawer = app.page.get_by_role("dialog", name="Queue")
    expect(drawer.locator(".now-row p").first).to_have_text("Ёлка")
    print("PASS: the song that plays has the same name in the queue.")


def check_arrows(browser, origin):
    app = App(browser, origin, 8, playing=True)
    expect(app.rows).to_have_count(5)
    page = app.page
    app.rows.nth(1).locator("button").first.focus()
    page.keyboard.press("Space")
    for _ in range(2):
        page.wait_for_timeout(300)
        page.keyboard.press("ArrowDown")
    page.wait_for_timeout(300)
    page.keyboard.press("Space")
    page.wait_for_function("() => window.writes.length > 0")
    order = [int(urn.rsplit(":", 1)[1]) for urn in page.evaluate("window.writes[0]")]
    assert order == [1, 3, 4, 2, 5], f"two presses gave the order {order}"
    assert app.state()["volume"] == 50, "the arrows changed the volume too"
    slider = app.bar.locator('[role="slider"][aria-valuemax="200"]')
    slider.focus()
    page.keyboard.press("ArrowDown")
    expect(slider).to_have_attribute("aria-valuenow", "49")
    # Enter still presses the buttons of a row.
    app.rows.nth(1).locator("button").first.focus()
    page.keyboard.press("Enter")
    expect(app.bar.get_by_text("Песня 3")).to_be_visible()
    print("PASS: an arrow key moves a song by one row and does nothing else.")


def run(root):
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Frontend, directory=root)
    )
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    with server, sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_EXECUTABLE"), args=["--no-sandbox"]
        )
        failed = []
        try:
            for check in (check_search, check_copy, check_queue_title, check_arrows):
                try:
                    check(browser, origin)
                except Exception as error:
                    failed.append(check.__name__)
                    print(f"FAIL: {check.__name__}: {error}"[:600], flush=True)
        finally:
            browser.close()
            server.shutdown()
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    run(str(pathlib.Path(sys.argv[1]).resolve()))
