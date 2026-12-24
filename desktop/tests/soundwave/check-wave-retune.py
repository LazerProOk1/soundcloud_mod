"""Test playback intent while changing the vibe on the built Home page.

Usage: python3 desktop/tests/soundwave/check-wave-retune.py desktop/dist
Reuses the original gesture fixture without modifying its assertions.
"""
import os
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import runpy
import sys
import threading

from playwright.sync_api import expect, sync_playwright


FIXTURES = runpy.run_path(str(Path(__file__).with_name("check-wave-start.py")))
FIXTURE = FIXTURES["FIXTURE"].replace(
    "window.loadedWaveTracks = [];",
    "window.loadedWaveTracks = []; window.audioEvents = [];",
).replace(
    "if(cmd==='get_server_ports')",
    "if(cmd==='audio_play'||cmd==='audio_pause'||cmd==='audio_resume') window.audioEvents.push(cmd);"
    " if(cmd==='get_server_ports')",
).replace(
    "let id = 100;",
    """const focus = { ...track, id:92, urn:'soundcloud:tracks:92',
      title:'Fixture focus track', genre:'ambient piano', duration:185000 };
    let id = 100;""",
).replace(
    "a.urn===track.urn",
    "(a.urn===track.urn||a.urn===focus.urn)",
).replace(
    "track_ids:['91']",
    "track_ids:['91','92']",
).replace(
    "u.searchParams.get('ids')===track.urn) result.collection=[track]",
    "u.searchParams.get('ids')===track.urn+','+focus.urn) result.collection=[track,focus]",
)


def scenario(browser, origin, mode):
    context = browser.new_context(
        locale="en-US",
        viewport={"width": 1400, "height": 940},
        user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    )
    page = context.new_page()
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
    page.add_init_script(FIXTURE)
    page.goto(origin + "/home", wait_until="domcontentloaded")
    start = page.get_by_role("button", name="Start wave", exact=True)
    expect(start).to_be_visible(timeout=12000)
    page.wait_for_function("window.waitingRecommendations === 1", timeout=7000)
    start.click()
    page.evaluate("window.finishWave(true)")
    wave_play = page.get_by_role("button", name="Play / Pause", exact=True).first
    expect(wave_play).to_be_visible(timeout=5000)
    page.wait_for_function(
        "window.loadedWaveTracks[0] === 'soundcloud:tracks:91' && window.audioEvents.includes('audio_play')",
        timeout=4000,
    )
    focus = page.get_by_role("button", name="Focus", exact=True)

    def pause():
        wave_play.focus()
        page.keyboard.press("Enter")
        page.wait_for_function("window.audioEvents.includes('audio_pause')", timeout=4000)

    def playback():
        return page.evaluate(
            """() => ({
              loaded:[...window.loadedWaveTracks],
              resume:window.audioEvents.filter(x => x==='audio_play'||x==='audio_resume').length
            })"""
        )

    if mode == "paused":
        pause()
    elif mode == "paused-while-waiting":
        page.get_by_role("button", name="Update wave", exact=True).click()
        page.wait_for_function("window.waitingRecommendations === 2", timeout=7000)
        focus.click()
        pause()

    before = playback()
    if mode == "paused-while-waiting":
        page.evaluate("window.finishWave(true)")
        # The new query has settled and the focus result is now shown next in the wave.
        expect(page.get_by_text("Fixture focus track", exact=True).first).to_be_visible(timeout=5000)
    else:
        focus.click()
    expect(focus).to_have_attribute("aria-pressed", "true")

    if mode == "playing":
        page.wait_for_function("window.loadedWaveTracks.includes('soundcloud:tracks:92')", timeout=5000)
        assert playback()["loaded"] == ["soundcloud:tracks:91", "soundcloud:tracks:92"]
    else:
        # The script above proves the user choice reached the UI. Allow the audio IPC
        # listener to run, then assert that the existing track remained paused and loaded.
        page.wait_for_timeout(650)
        after = playback()
        print(mode, "before", before, "after", after, flush=True)
        assert before == after, f"{mode}: changing a vibe must not resume or load audio after a pause"
    print("PASS", mode, flush=True)
    context.close()


def main():
    directory = Path(sys.argv[1]).resolve(strict=True)
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(FIXTURES["BundleServer"], directory=str(directory))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
        for mode in sys.argv[2:] or ("paused", "playing", "paused-while-waiting"):
            scenario(browser, origin, mode)
        browser.close()


if __name__ == "__main__":
    main()
