"""Test the production Home and Liked routes with no external network.

Requires a built desktop/dist, Python Playwright and Chromium:
  CHROMIUM_EXECUTABLE=/path/to/chromium python scripts/check-likes-pagination.py desktop/dist
If CHROMIUM_EXECUTABLE is unset, use Playwright's installed Chromium.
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
        if self.path in ("/home", "/liked"):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *_):
        pass


FIXTURE = r"""
// `site`: what SoundCloud itself answers; null where it does not open.
const fixture = { requested: [], recover: false, pages: 2, site: null, siteAsked: 0, sync: null, reading: 0, probes: 0, hold: false, saved: [], ...window.fixtureOptions };
window.paginationFixture = fixture;
localStorage.setItem('__sc_store_sc-auth', JSON.stringify({
  state: {sessionId: 'fixture-only', ownerUrn: 'soundcloud:users:42'}, version: 0,
}));
const requests = new Map(), read = new Set();
const owner = {urn: 'soundcloud:users:42', username: 'Synthetic account', public_favorites_count: 2};
const track = page => ({
  id: page+1, urn: 'soundcloud:tracks:'+(page+1),
  title: ['Fixture first track', 'Fixture second track'][page] ?? 'Fixture track '+(page+1),
  duration: 180000, artwork_url: null, user: owner, publisher_metadata: {artist: 'Synthetic artist'},
});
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
    if (cmd === 'site_list') {
      if (input.list === 'likes') fixture.siteAsked++;
      if (!fixture.site) throw 'soundcloud.com does not answer';
      const at = i => new Date(Date.now() - i * 60000).toISOString();
      if (input.list === 'likes') {
        return fixture.site.map((id, i) => ({at: at(i), item: {...track(id - 1), title: 'Site track '+id}}));
      }
      if (input.list !== 'playlists') return [];
      return [{at: at(0), item: {
        id: 5, urn: 'soundcloud:playlists:5', title: 'Playlist of the site', description: null, duration: 1000,
        artwork_url: null, genre: '', tag_list: '', track_count: 1, likes_count: 0, playlist_type: '',
        created_at: at(0), last_modified: at(0), sharing: 'public', user: {...owner, id: 42},
      }}];
    }
    if (cmd === 'track_cache_likes') fixture.saved.push(input.entries.length);
    if (cmd === 'track_list_cached' || cmd === 'audio_list_devices') return [];
    if (cmd === 'plugin:http|fetch') {
      const url = new URL(JSON.parse(decodeURIComponent(options.headers['client-config'])).url);
      const page = Number(url.searchParams.get('page'));
      const bulkLikes = url.pathname === '/me/likes/tracks' && url.searchParams.get('limit') === '200';
      const rid = nextRid++;
      let status = 200;
      let body = {collection: [], page, has_more: false};
      if (url.pathname === '/me') body = owner;
      if (url.pathname === '/me/sync' && fixture.sync) body = fixture.sync;
      // `reading`: how many times the server says that it is still reading the playlists.
      if (url.pathname === '/me/playlists' && fixture.reading > 0) {
        if (url.searchParams.get('limit') === '1') fixture.probes++;
        const ready = fixture.probes >= fixture.reading;
        body.sync = {status: ready ? 'ready' : 'refreshing', lastCompletedAt: null, retryAfterSeconds: 5};
        if (ready) body.collection = [{
          id: 6, urn: 'soundcloud:playlists:6', title: 'Private playlist', description: null, duration: 1000,
          artwork_url: null, track_count: 3, sharing: 'private', user: {...owner, id: 42},
        }];
      }
      if (bulkLikes) {
        fixture.requested.push(page);
        if (page === 1 && !fixture.recover) status = 404;
        else body = {collection: [track(page)], page, has_more: page < fixture.pages - 1};
      }
      requests.set(rid, {rid, url: url.href, status, statusText: '', body});
      return rid;
    }
    if (cmd === 'plugin:http|fetch_send') {
      const {rid, url, status, statusText} = requests.get(input.rid);
      // `hold`: the second page of the likes does not come until it is let go.
      while (fixture.hold && url.includes('limit=200&page=1')) await new Promise(resolve => setTimeout(resolve, 50));
      // Allow React to commit the in-progress state before an asynchronous response.
      if (new URL(url).pathname === '/me/likes/tracks') await new Promise(resolve => setTimeout(resolve, 120));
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


def open_app(browser, origin, options=None, clock=False):
    page = browser.new_page(locale="en-US", viewport={"width": 1400, "height": 920})
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort())
    if clock:
        page.clock.install()
    page.add_init_script(f"window.fixtureOptions = {json.dumps(options or {})};")
    page.add_init_script(FIXTURE)
    page.goto(origin + "/home", wait_until="domcontentloaded")
    likes = page.locator('a[href="/liked"]').first
    expect(likes).to_be_visible(timeout=10000)
    return page, likes


def check_failed_page(browser, origin):
    page, likes = open_app(browser, origin)
    page.wait_for_function(
        "() => window.paginationFixture.requested.filter(p => p === 1).length >= 2",
        timeout=10000,
    )
    # Leave enough time for a second logical fetch cycle to start. Record
    # the already-read requests too so a burst before navigation cannot escape.
    page.wait_for_timeout(8000)
    pages = page.evaluate("window.paginationFixture.requested")
    print("Bulk likes from Home:", json.dumps(pages), flush=True)
    assert pages == [0, 1, 1], "after its configured retry, the failed page must stop"
    likes.click()
    expect(page).to_have_url(origin + "/liked")
    expect(page.get_by_text("Fixture first track", exact=True)).to_have_count(1)
    retry = page.get_by_role("button", name="Retry loading more tracks", exact=True)
    expect(retry).to_be_visible()
    assert page.evaluate("window.paginationFixture.requested") == pages
    page.evaluate("window.paginationFixture.recover = true")
    retry.click()
    expect(page.get_by_text("Fixture second track", exact=True)).to_have_count(1)
    expect(page.get_by_text("Fixture first track", exact=True)).to_have_count(1)
    expect(retry).to_have_count(0)
    assert page.evaluate("window.paginationFixture.requested") == [0, 1, 1, 1]
    print("PASS: preserved page 0, explicit retry appended page 1 exactly once.")


def check_window_focus(browser, origin):
    """Coming back to the window re-reads old likes once, however often it happens meanwhile."""
    whole = [0, 1, 2, 3, 4]
    page, _ = open_app(browser, origin, {"pages": 5, "recover": True}, clock=True)
    loaded = "n => window.paginationFixture.requested.length >= n"
    page.wait_for_function(loaded, arg=5, timeout=10000)
    page.wait_for_timeout(500)
    assert page.evaluate("window.paginationFixture.requested") == whole
    page.clock.fast_forward(3 * 60 * 1000)
    for _ in range(3):
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        page.wait_for_timeout(150)
    page.wait_for_function(loaded, arg=10, timeout=10000)
    page.wait_for_timeout(1000)
    pages = page.evaluate("window.paginationFixture.requested")
    print("Likes after three returns to the window:", json.dumps(pages), flush=True)
    assert pages == whole + whole, "a load that has begun must go on, not start anew"
    print("PASS: returning to the window does not restart the load.")


def check_site(browser, origin):
    """New likes of the site are shown; where it is closed, the page says so."""
    late = "SoundCloud does not open directly: new likes from the site will show up later."
    page, likes = open_app(browser, origin, {"recover": True, "site": [9, 1, 8, 2]})
    likes.click()
    rows = page.locator("text=/^(Site|Fixture) .*track/")
    expect(page.get_by_text("Site track 9", exact=True).first).to_be_visible()
    expect(page.get_by_text("Fixture second track", exact=True).first).to_be_visible()
    # The server knows the songs around track 8: it was unliked in the app.
    wanted = ["Site track 9", "Fixture first track", "Fixture second track"]
    # Home has the same songs, and on a slow computer it may still be on its way out.
    for _ in range(50):
        titles = list(dict.fromkeys(rows.all_text_contents()))
        if titles == wanted:
            break
        page.wait_for_timeout(200)
    print("Likes of the server and the site:", json.dumps(titles), flush=True)
    assert titles == wanted
    expect(page.get_by_text(late, exact=True)).to_have_count(0)
    expect(page.get_by_text("Playlist of the site", exact=True).first).to_be_visible()

    waiting = {"pendingCount": 133, "delayedCount": 0, "failedCount": 0, "deadCount": 0}
    sync = {**waiting, "needsRelogin": False, "actions": [{**waiting, "kind": "likes"}]}
    page, likes = open_app(browser, origin, {"recover": True, "sync": sync})
    likes.click()
    expect(page.get_by_text(late)).to_be_visible()
    expect(page.get_by_text("133 changes in likes have not reached SoundCloud yet.")).to_be_visible()
    expect(page.get_by_text("Fixture second track", exact=True)).to_have_count(1)
    assert page.evaluate("window.paginationFixture.siteAsked") == 1, "a closed site is not asked by every page"
    print("PASS: likes and playlists of the site are added, and a closed site is asked once.")


def check_wait(browser, origin):
    """A list that the server is still reading is asked for again until it comes."""
    page, _ = open_app(browser, origin, {"recover": True, "reading": 2}, clock=True)
    page.clock.run_for(3000)
    expect(page.get_by_text("Private playlist", exact=True)).to_have_count(0)
    for _ in range(12):
        page.clock.run_for(3000)
        page.wait_for_timeout(60)
    expect(page.get_by_text("Private playlist", exact=True).first).to_be_visible()
    page.clock.run_for(120000)
    probes = page.evaluate("window.paginationFixture.probes")
    print("Asked while the server was reading:", probes, flush=True)
    assert probes == 2, "a list that has come is not asked for again"
    print("PASS: a list the server is still reading comes by itself.")


def check_download(browser, origin):
    """A click on "Download" while the list loads saves the whole list, not its beginning."""
    saved = "window.paginationFixture.saved"
    for leaves in (False, True):
        page, likes = open_app(browser, origin, {"pages": 6, "recover": True, "hold": True})
        likes.click()
        page.get_by_role("button", name="Download for offline", exact=True).click()
        expect(page.get_by_role("button", name="Waiting for the rest of the list")).to_be_visible()
        page.wait_for_timeout(500)
        assert page.evaluate(saved) == [], "the rest of the list is waited for"
        if leaves:
            page.locator('a[href="/home"]').first.click()
        else:
            page.evaluate("window.paginationFixture.hold = false")
        page.wait_for_function(f"() => {saved}.length > 0", timeout=10000)
        page.wait_for_timeout(500)
        runs = page.evaluate(saved)
        print("Saved after leaving the page:" if leaves else "Saved:", json.dumps(runs), flush=True)
        assert runs == ([1] if leaves else [6])
        page.close()
    print("PASS: the download takes the whole list.")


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
        try:
            check_failed_page(browser, origin)
            check_window_focus(browser, origin)
            check_site(browser, origin)
            check_wait(browser, origin)
            check_download(browser, origin)
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    run(str(pathlib.Path(sys.argv[1]).resolve()))
