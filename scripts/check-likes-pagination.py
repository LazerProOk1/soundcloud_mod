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
const fixture = { requested: [], recover: false };
window.paginationFixture = fixture;
localStorage.setItem('__sc_store_sc-auth', JSON.stringify({
  state: {sessionId: 'fixture-only', ownerUrn: 'soundcloud:users:42'}, version: 0,
}));
const requests = new Map(), read = new Set();
const owner = {urn: 'soundcloud:users:42', username: 'Synthetic account', public_favorites_count: 2};
const track = page => ({
  id: page+1, urn: 'soundcloud:tracks:'+(page+1),
  title: page === 0 ? 'Fixture first track' : 'Fixture second track',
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
    if (cmd === 'track_list_cached' || cmd === 'audio_list_devices') return [];
    if (cmd === 'plugin:http|fetch') {
      const url = new URL(JSON.parse(decodeURIComponent(options.headers['client-config'])).url);
      const page = Number(url.searchParams.get('page'));
      const bulkLikes = url.pathname === '/me/likes/tracks' && url.searchParams.get('limit') === '200';
      const rid = nextRid++;
      let status = 200;
      let body = {collection: [], page, has_more: false};
      if (url.pathname === '/me') body = owner;
      if (bulkLikes) {
        fixture.requested.push(page);
        if (page === 1 && !fixture.recover) status = 404;
        else body = {collection: [track(page)], page, has_more: page === 0};
      }
      requests.set(rid, {rid, url: url.href, status, statusText: '', body});
      return rid;
    }
    if (cmd === 'plugin:http|fetch_send') {
      const {rid, url, status, statusText} = requests.get(input.rid);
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
            page = browser.new_page(locale="en-US", viewport={"width": 1400, "height": 920})
            page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort())
            page.add_init_script(FIXTURE)
            page.goto(origin + "/home", wait_until="domcontentloaded")
            likes = page.locator('a[href="/liked"]').first
            expect(likes).to_be_visible(timeout=10000)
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
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    run(str(pathlib.Path(sys.argv[1]).resolve()))
