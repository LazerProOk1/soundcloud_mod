"""A panel that breaks must not take the window with it.

Requires a built desktop/dist, Python Playwright and Chromium:
  CHROMIUM_EXECUTABLE=/path/to/chromium python desktop/tests/panels/check-broken-panel.py desktop/dist
The panels are broken by data they cannot draw, or by a file that does not load.
"""
import functools
import http.server
import json
import os
import pathlib
import sys
import threading

from playwright.sync_api import expect, sync_playwright

BROKE = "This panel stopped working"


class Frontend(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path in ("/home", "/liked"):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *_):
        pass


FIXTURE = r"""
const user = {id: 42, urn: 'soundcloud:users:42', username: 'Synthetic account', avatar_url: null};
const track = (id, more) => ({
  id, urn: 'soundcloud:tracks:'+id, title: 'Song '+id, duration: 180000, artwork_url: null, user,
  publisher_metadata: {artist: 'Synthetic artist'}, ...more,
});
// A name that is no text: whoever writes the artist breaks on it.
const bad = track(1, {publisher_metadata: {artist: 5}});
const queue = {
  good: [track(1), track(2), track(3)], next: [track(1), track(2, {title: {}}), track(3)], track: [bad, track(2), track(3)],
}[window.fixture.queue];
localStorage.setItem('__sc_store_sc-auth', JSON.stringify({
  state: {sessionId: 'fixture-only', ownerUrn: user.urn}, version: 0,
}));
localStorage.setItem('__sc_store_sc-settings', JSON.stringify({
  state: {nowPlayingPanel: true}, version: 27,
}));
localStorage.setItem('__sc_store_sc-player', JSON.stringify({
  state: {currentTrack: queue[0], queue, queueIndex: 0, volume: 50}, version: 3,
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
      const url = new URL(JSON.parse(decodeURIComponent(options.headers['client-config'])).url);
      const rid = nextRid++;
      let body = {collection: [], page: 0, has_more: false};
      if (url.pathname === '/me') body = user;
      if (url.pathname === '/me/playlists' && window.fixture.playlist)
        body.collection = [{id: 6, urn: 'soundcloud:playlists:6', title: {}, track_count: 3, user}];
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
    def __init__(self, browser, origin, path="/home", missing=None, **fixture):
        self.page = page = browser.new_page(locale="en-US", viewport={"width": 1400, "height": 920})
        page.set_default_timeout(8000)
        page.route(
            "**/*",
            lambda r: r.continue_()
            if r.request.url.startswith(origin + "/") and not (missing and missing in r.request.url)
            else r.abort(),
        )
        page.add_init_script(f"window.fixture = {json.dumps({'queue': 'good', **fixture})};")
        page.add_init_script(FIXTURE)
        page.goto(origin + path, wait_until="domcontentloaded")
        self.main = page.locator('[data-ui="main"]')
        self.sidebar = page.locator('[data-ui="sidebar"]')
        self.bar = page.locator('[data-ui="player-bar"]')
        self.message = page.locator("[data-sonner-toast]", has_text=BROKE)

    def stands(self, *parts):
        expect(self.page.get_by_text("Something went wrong")).to_have_count(0)
        for part in parts:
            expect(part).to_be_visible()


def check_queue(browser, origin):
    app = App(browser, origin, queue="next")
    button = app.bar.get_by_role("button", name="Toggle queue")
    drawer = app.page.get_by_role("dialog", name="Queue")
    button.click()
    expect(app.message).to_be_visible()
    app.stands(app.main, app.sidebar, app.bar)
    expect(drawer).to_have_count(0)
    # Past the song it cannot draw one click opens it.
    app.bar.get_by_role("button", name="Next track").click()
    app.bar.get_by_role("button", name="Next track").click()
    button.click()
    expect(drawer).to_be_visible()
    print("PASS: a broken queue closes with a message and opens again.")


def check_lyrics(browser, origin):
    app = App(browser, origin, missing="/LyricsPanel-")
    app.bar.get_by_role("button", name="Toggle lyrics").click()
    expect(app.message).to_be_visible()
    expect(app.message).to_have_count(1)
    app.stands(app.main, app.sidebar, app.bar)
    print("PASS: lyrics that do not load leave the window alone.")


def check_track(browser, origin):
    app = App(browser, origin, path="/liked", queue="track")
    side = app.page.locator('[data-ui="now-playing"]')
    expect(app.bar.get_by_text(BROKE)).to_be_visible()
    expect(side.get_by_text(BROKE)).to_be_visible()
    app.stands(app.main, app.sidebar)
    app.bar.get_by_role("button", name="Next track").click()
    expect(app.bar.get_by_text("Song 2")).to_be_visible()
    expect(side.get_by_text("Song 2")).to_be_visible()
    expect(app.page.get_by_text(BROKE)).to_have_count(0)
    print("PASS: a track the player cannot draw is left with the button for the next one.")


def check_sidebar(browser, origin):
    app = App(browser, origin, playlist=True)
    expect(app.sidebar.get_by_text(BROKE)).to_be_visible()
    app.stands(app.main, app.bar)
    app.sidebar.get_by_role("button", name="Retry").click()
    app.stands(app.main, app.bar, app.sidebar.get_by_text(BROKE))
    print("PASS: a broken sidebar leaves the page and the player.")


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
            for check in (check_queue, check_lyrics, check_track, check_sidebar):
                try:
                    check(browser, origin)
                except AssertionError as error:
                    failed.append(check.__name__)
                    print(f"FAIL: {check.__name__}: {error}".split("\n")[0], flush=True)
        finally:
            browser.close()
            server.shutdown()
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    run(str(pathlib.Path(sys.argv[1]).resolve()))
