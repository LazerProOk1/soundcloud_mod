"""Account-free Chromium smoke for the built frontend. Run from repository root:

    pnpm --dir desktop build
    python3 desktop/tests/interface/check-studio-shell.py desktop/dist

Requires Python Playwright and its Chromium (or set CHROMIUM_EXECUTABLE).
No remote requests, credentials, or real playback. Existing wave fixtures are unchanged.
"""

import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import runpy
import sys
import threading

from playwright.sync_api import expect, sync_playwright


class BundleServer(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.path.split("?", 1)[0]).suffix:
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *_):
        pass


wave_test = Path(__file__).resolve().parent.parent / "soundwave" / "check-wave-start.py"
fixture = runpy.run_path(str(wave_test))["FIXTURE"]
fixture = fixture.replace(
    """if(cmd==='plugin:http|fetch_send')
      return {status:200,statusText:'OK',url:requests.get(a.rid),headers:[['content-type','application/json']],rid:a.rid};""",
    """if(cmd==='plugin:http|fetch_send') {
      const url = requests.get(a.rid);
      const pathname = decodeURIComponent(new URL(url).pathname);
      const status = pathname.endsWith(':404') ? 404 : 200;
      return {status,statusText:status===404?'Not found':'OK',url,headers:[['content-type','application/json']],rid:a.rid};
    }""",
)


def test_shell(browser, origin, width, height):
    context = browser.new_context(
        locale="en-US", viewport={"width": width, "height": height}, reduced_motion="reduce"
    )
    page = context.new_page()
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin + "/") else route.abort())
    page.add_init_script(fixture)
    page.goto(origin + "/home", wait_until="domcontentloaded")
    main = page.get_by_role("main")
    rail = page.locator('[data-ui="sidebar"]')
    expect(main).to_be_visible(timeout=9000)
    rail_width = rail.evaluate("e => e.clientWidth")
    main_width = main.evaluate("e => e.clientWidth")
    if width == 800:
        assert rail_width <= 74 and main_width >= 710, (rail_width, main_width)
        liked = rail.locator('a[href="/liked"]')
        assert liked.get_attribute("aria-label") and liked.get_attribute("title")
        liked.focus()
        page.keyboard.press("Enter")
        expect(page).to_have_url(origin + "/liked")
        toggle = rail.get_by_role("button").first
        expect(toggle).to_have_attribute("aria-expanded", "false")
        toggle.focus()
        page.keyboard.press("Space")
        expect(toggle).to_have_attribute("aria-expanded", "true")
        page.keyboard.press("BracketLeft")
        expect(toggle).to_have_attribute("aria-expanded", "false")
        page.goto(origin + "/home")
    else:
        assert rail_width >= 160 and main_width >= width - 260, (rail_width, main_width)
    print(f"{width}×{height}: rail {rail_width}, main {main_width}", flush=True)

    page.wait_for_function("window.waitingRecommendations > 0")
    page.get_by_role("button", name="Start wave", exact=True).click()
    page.evaluate("window.finishWave(true)")
    dock = page.locator('[data-ui="player-bar"]')
    expect(dock.get_by_text("Synthetic wave track", exact=True)).to_be_visible(timeout=6000)
    assert dock.evaluate("e => e.scrollWidth === e.clientWidth")
    for title in ("Mute sound", "Equalizer", "Open fullscreen player"):
        expect(dock.get_by_role("button", name=title, exact=True)).to_be_visible()
    for control_selector, dialog_selector in (
        ('[data-ui="lyrics-toggle"]', ".studio-lyrics"),
        ('[data-ui="queue-toggle"]', ".studio-queue"),
        ('button.glass-artwork', ".studio-full-player"),
    ):
        control = dock.locator(control_selector)
        control.focus()
        page.keyboard.press("Enter")
        dialog = page.get_by_role("dialog").and_(page.locator(dialog_selector))
        expect(dialog).to_be_visible()
        for _ in range(12):
            page.keyboard.press("Tab")
            assert dialog.evaluate("e => e.contains(document.activeElement)"), dialog_selector
        page.keyboard.press("Escape")
        expect(dialog).not_to_be_visible()
        expect(control).to_be_focused()
        expect(dock.get_by_text("Synthetic wave track", exact=True)).to_be_visible()

    page.goto(origin + "/made-up-app-route")
    expect(main.get_by_role("link", name="Back to my wave")).to_be_visible(timeout=7000)
    page.goto(origin + "/user/soundcloud%3Ausers%3A404")
    expect(main.get_by_role("button", name="Retry")).to_be_visible(timeout=7000)
    page.goto(origin + "/track/soundcloud%3Atracks%3A404")
    expect(main.get_by_role("button", name="Retry")).to_be_visible(timeout=7000)
    context.close()


def main():
    directory = Path(sys.argv[1] if len(sys.argv) > 1 else "desktop/dist").resolve()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(BundleServer, directory=directory))
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"))
            for width, height in ((800, 470), (1200, 800), (1440, 900)):
                test_shell(browser, f"http://127.0.0.1:{server.server_port}", width, height)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
