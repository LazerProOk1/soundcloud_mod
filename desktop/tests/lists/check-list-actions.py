"""Lists do what the listener points at: the search, the copy that was clicked, the arrow keys, the ring of covers.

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


class Server(http.server.ThreadingHTTPServer):
    # Of the usual five waiting connections some are refused, and the page stays on its loading screen.
    request_queue_size = 128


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
// The ring of covers at the top of the likes.
const likes = Array.from({length: 9}, (_, i) => (
  {...track(20 + i, 'Liked '+i), artwork_url: 'https://i1.sndcdn.com/artworks-'+i+'-large.jpg'}));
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
      if (path === '/me/likes/tracks') body.collection = likes;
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
    def __init__(self, browser, origin, playlist, playing=False, path=None):
        self.page = page = browser.new_page(locale="en-US", viewport={"width": 1400, "height": 920})
        page.set_default_timeout(8000)
        page.route(
            "**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort()
        )
        page.add_init_script(f"window.fixture = {json.dumps({'playing': playing})};")
        page.add_init_script(FIXTURE)
        path = path or f"/playlist/soundcloud%3Aplaylists%3A{playlist}"
        page.goto(origin + path, wait_until="domcontentloaded")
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


# The covers of the ring that are whole in the view and in front of the viewer, from left to right.
COVERS = """() => {
  const view = document.querySelector('.likes-ring-view').getBoundingClientRect();
  const place3d = (selector) => new DOMMatrix(getComputedStyle(document.querySelector(selector)).transform);
  const turned = place3d('.likes-ring-hand').multiply(place3d('.likes-ring'));
  return [...document.querySelectorAll('.likes-ring-cover')].map((cover, place) => {
    const box = cover.getBoundingClientRect();
    // Behind the viewer stands a cover with the same box as the one in front.
    const behind = turned.multiply(new DOMMatrix(getComputedStyle(cover).transform)).m43 > 0;
    return {place, behind, x: box.x + box.width / 2, y: Math.max(box.y, 70) + 50, box, title: cover.innerText.split('\\n')[0]};
  }).filter(({box, behind}) => !behind && box.width > 200 && box.width < 500 && box.left > view.left + 40 && box.right < view.right - 40)
    .sort((a, b) => a.x - b.x);
}"""


# A cover at the side is drawn slanted: points in a corner of the box around it, but not on the cover.
BESIDE = """() => {
  const boxes = [], drawn = [];
  for (const cover of document.querySelectorAll('.likes-ring-cover')) {
    const box = cover.getBoundingClientRect();
    if (box.width < 100 || box.width > 700) continue;
    boxes.push(box);
    drawn.push([[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => {
      const dot = document.createElement('i');
      dot.style = `position: absolute; left: ${x * 100}%; top: ${y * 100}%`;
      cover.append(dot);
      const at = dot.getBoundingClientRect();
      dot.remove();
      return at;
    }));
  }
  const side = (p, a, b) => ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
  const off = (p) => drawn.every((ends) => Math.min(...ends.map((end, i) => side(p, end, ends[(i + 1) % 4]))) < -8);
  return boxes.flatMap(({left, right, top, bottom}) =>
    [left + 20, right - 20].flatMap((x) => [top + 3, bottom - 3].map((y) => ({x, y}))))
    .filter((p) => p.y > 70 && p.x > 330 && p.x < innerWidth - 40 && off(p));
}"""


# A drag lets go of the ring with a swing.
SWUNG = """async () => {
  const at = () => document.querySelector('.likes-ring-hand').style.getPropertyValue('--hand');
  for (let before = null; before !== at(); ) {
    before = at();
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}"""


def check_ring(browser, origin):
    app = App(browser, origin, None, path="/liked")
    page = app.page
    expect(page.locator(".likes-ring-cover")).to_have_count(18)
    pointed = page.locator(".likes-ring-cover[data-pointed]")
    clicked = beside = 0
    # Chromium finds some covers of the ring and not others, depending on how far it has turned.
    for _ in range(5):
        for place in [cover["place"] for cover in page.evaluate(COVERS)]:
            # The first song that plays opens its panel, and the ring makes room for it.
            cover = next((c for c in page.evaluate(COVERS) if c["place"] == place), None)
            if not cover:
                continue
            page.mouse.move(cover["x"], cover["y"])
            expect(pointed).to_contain_text(cover["title"])
            page.mouse.click(cover["x"], cover["y"])
            expect(app.bar.get_by_text(cover["title"])).to_be_visible()
            clicked += 1
            playing = cover["title"]
        for corner in page.evaluate(BESIDE):
            page.mouse.move(corner["x"], corner["y"])
            expect(pointed).to_have_count(0)
            beside += 1
        page.mouse.move(900, 200)
        page.mouse.down()
        page.mouse.move(500, 200, steps=8)
        page.mouse.up()
        page.evaluate(SWUNG)
        expect(app.bar.get_by_text(playing)).to_be_visible()
    assert clicked >= 9 and beside, f"only {clicked} covers and {beside} corners were seen"
    cover = page.evaluate(COVERS)[0]
    page.mouse.click(cover["x"], cover["y"], button="right")
    expect(page.get_by_role("menu")).to_contain_text(cover["title"])
    print(f"PASS: {clicked} covers of the ring play when they are clicked, and a drag only turns it.")


def run(root):
    server = Server(("127.0.0.1", 0), functools.partial(Frontend, directory=root))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    with server, sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_EXECUTABLE"), args=["--no-sandbox"]
        )
        failed = []
        try:
            for check in (check_search, check_copy, check_queue_title, check_arrows, check_ring):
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
