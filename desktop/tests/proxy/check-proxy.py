"""With the listener's proxy on, nothing leaves the window past it.

Requires a built desktop/dist, Python Playwright and Chromium:
  CHROMIUM_EXECUTABLE=/path/to/chromium python desktop/tests/proxy/check-proxy.py desktop/dist
All network other than the local static server is blocked.
"""
import functools
import importlib.util
import json
import os
import pathlib
import sys
import threading
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

LISTS = pathlib.Path(__file__).parents[1] / "lists" / "check-list-actions.py"
spec = importlib.util.spec_from_file_location("lists", LISTS)
lists = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lists)

START = "invoke: async (cmd, input, options) => {"
SPY = """
    if (cmd === 'set_proxy') window.told.push(input.url);
    if (cmd === 'track_ensure_cached' || cmd === 'track_preload') window.fetched.push(window.told.at(-1));
    if (cmd === 'audio_set_metadata') window.covers.push(input.coverUrl);
    if (cmd === 'plugin:http|fetch') window.asked.push(JSON.parse(
      decodeURIComponent(options.headers['client-config'])).proxy?.all ?? null);"""
assert START in lists.FIXTURE
SONG = "state: {currentTrack: songs[0],"
assert SONG in lists.FIXTURE
COVER = "https://i1.sndcdn.com/artworks-saved-large.jpg"
FIXTURE = "window.told = []; window.asked = []; window.fetched = []; window.covers = [];" + (
    lists.FIXTURE.replace(START, START + SPY).replace(SONG, SONG.replace("songs[0]", f"{{...songs[0], artwork_url: '{COVER}'}}"))
)
LABEL = "currentWindow: {label: 'main'}"
assert LABEL in lists.FIXTURE
SIGNED_OUT = FIXTURE + "localStorage.removeItem('__sc_store_sc-auth');"
DEFAULT = "socks5h://127.0.0.1:7897"


def open_app(browser, origin, path, fixture=FIXTURE):
    lists.FIXTURE = fixture
    outside = []
    page = lists.App(browser, origin, None, path=path, playing=True).page
    page.on("request", lambda r: is_outside(r.url) and outside.append(r.url))
    return page, outside


def is_outside(url):
    at = urlparse(url)
    return at.scheme.startswith("http") and not (at.hostname == "127.0.0.1" or at.hostname.endswith("localhost"))


def go(page, path):
    """Another page of the app without loading it anew: the settings stay as they are."""
    page.evaluate("(path) => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate')); }", path)


PAGES = {
    "/liked": "Liked Tracks",
    "/home": "My Wave",
    "/discover": "Discover",
    "/library": "My library",
    "/search": None,
    "/playlist/soundcloud%3Aplaylists%3A9": "List 9",
}


def told(page):
    return page.evaluate("window.told.at(-1)")


def check_window(browser, origin):
    page, outside = open_app(browser, origin, "/liked")
    expect(page.locator(".likes-ring-cover")).to_have_count(18)
    page.wait_for_timeout(500)
    assert outside, "without a proxy the window loads the covers itself: the check sees nothing"

    go(page, "/settings")
    page.get_by_role("switch", name="Use a proxy").click()
    expect(page.get_by_text("Connected: everything goes through the proxy")).to_be_visible()
    assert told(page) == DEFAULT, told(page)
    outside.clear()
    page.evaluate("window.asked = []")
    main = page.locator('[data-ui="main"]')
    for path, title in PAGES.items():
        go(page, path)
        expect(main.get_by_role("heading", name=title, level=1) if title else main.get_by_role("textbox")).to_be_visible()
        page.wait_for_timeout(700)
    asked = page.evaluate("window.asked")
    assert asked and set(asked) == {DEFAULT}, f"requests past the proxy: {asked}"
    assert not outside, f"the window went outside itself: {outside[:5]}"
    print(f"PASS: with a proxy {len(asked)} requests go through it and the window makes none.")

    # The saved player asks for its song, covers and lyrics before the page is there.
    page.evaluate("window.covers = []")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("window.fetched.length && window.covers.length")
    page.wait_for_timeout(1000)
    for what in ("asked", "fetched"):
        by = page.evaluate(f"window.{what}")
        assert by and set(by) == {DEFAULT}, f"{what} past the proxy at the start: {by}"
    covers = page.evaluate("window.covers")
    assert all(cover.startswith("http://127.0.0.1:") for cover in covers), f"covers for the system: {covers}"
    assert not outside, f"the window went outside itself: {outside[:5]}"
    print("PASS: after a restart the first request already goes through the proxy.")

    saved = page.evaluate("localStorage.getItem('__sc_store_sc-settings')")
    kept = f"localStorage.setItem('__sc_store_sc-settings', {json.dumps(saved)});"
    tray, outside = open_app(browser, origin, "/", FIXTURE.replace(LABEL, LABEL.replace("main", "tray-menu")) + kept)
    tray.wait_for_timeout(1500)
    asked = tray.evaluate("[...window.asked, ...window.fetched, ...window.covers]")
    assert not asked and not outside, f"the window of the tray menu went outside: {asked + outside}"
    print("PASS: the window of the tray menu asks for nothing by itself.")


def check_fields(browser, origin):
    page, _ = open_app(browser, origin, "/settings")
    page.get_by_role("switch", name="Use a proxy").click()
    address = page.get_by_role("textbox", name="Proxy address")
    port = page.get_by_role("textbox", name="Port", exact=True)
    address.fill("192.168.1.300")
    address.press("Enter")
    expect(page.get_by_role("alert")).to_be_visible()
    port.fill("0")
    port.press("Enter")
    address.fill("socks5://localhost:1080")
    address.press("Enter")
    expect(page.get_by_role("alert")).to_have_count(0)
    expect(address).to_have_value("localhost")
    expect(port).to_have_value("1080")
    assert told(page) == "socks5h://localhost:1080", told(page)
    port.fill("99999")
    port.press("Enter")
    expect(page.get_by_role("alert")).to_have_text("A number from 1 to 65535")
    assert told(page) == "socks5h://localhost:1080", "a port that cannot be is not taken"
    page.get_by_role("button", name="HTTPS").click()
    page.wait_for_function("window.told.at(-1) === 'http://localhost:1080'")
    page.get_by_role("switch", name="Use a proxy").click()
    page.wait_for_function("window.told.at(-1) === null")
    print("PASS: the address, the port and the mode are taken at once, nonsense is not.")


def check_sign_in(browser, origin):
    page, _ = open_app(browser, origin, "/home", SIGNED_OUT)
    page.get_by_role("button", name="Proxy").click()
    page.get_by_role("dialog").get_by_role("switch", name="Use a proxy").click()
    page.wait_for_function(f"window.told.at(-1) === '{DEFAULT}'")
    print("PASS: the proxy can be set before the sign-in.")


def main():
    dist = pathlib.Path(sys.argv[1]).resolve()
    handler = functools.partial(lists.Frontend, directory=str(dist))
    with lists.Server(("127.0.0.1", 0), handler) as server, sync_playwright() as play:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = play.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"))
        failed = 0
        for check in (check_window, check_fields, check_sign_in):
            try:
                check(browser, origin)
            except Exception as error:
                failed += 1
                print(f"FAIL: {check.__name__}: {error}"[:600], flush=True)
        browser.close()
        server.shutdown()
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
