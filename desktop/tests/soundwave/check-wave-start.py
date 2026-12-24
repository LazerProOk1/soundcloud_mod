"""From repo root: pnpm --dir desktop build; python3 desktop/tests/soundwave/check-wave-start.py desktop/dist.

Requires Python Playwright and its Chromium (or set CHROMIUM_EXECUTABLE).
Uses the packaged Home UI, synthetic IPC and in-memory HTTP fixtures, never a
real SoundCloud account, backend or audio output.
"""
import os
from pathlib import Path
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright


class BundleServer(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?", 1)[0] in ("/home", "/settings"):
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *_):
        pass


FIXTURE = r"""
const pending = [];
const requests = new Map(), reading = new Set();
const user = { urn:'soundcloud:users:42', username:'Fixture author', public_favorites_count:0 };
const track = { id:91, urn:'soundcloud:tracks:91', title:'Synthetic wave track', duration:120000,
  artwork_url:null, user, playback_count:40000, user_favorite:false, streamable:true, permalink_url:'',
  publisher_metadata:{artist:'Fixture author'} };
let id = 100;
window.waitingRecommendations = 0;
window.loadedWaveTracks = [];
window.finishWave = (haveTrack) => pending.splice(0).forEach(resolve => resolve(haveTrack));
localStorage.setItem('__sc_store_sc-auth',JSON.stringify({state:{
  sessionId:'fixture-only', ownerUrn:user.urn
},version:0}));
localStorage.setItem('__sc_store_sc-settings',JSON.stringify({state:{
  language:'en', soundwaveYtm:false
},version:22}));
window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener(){}};
window.__TAURI_INTERNALS__ = {
  metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},
  transformCallback:()=>++id, unregisterCallback:()=>{}, invoke:async (cmd, a) => {
    if(cmd==='get_server_ports') return [3081,3080];
    if(cmd==='plugin:fs|exists') return false;
    if(cmd==='plugin:window|scale_factor') return 1;
    if(cmd==='plugin:event|listen') return 42;
    if(cmd==='track_list_cached'||cmd==='audio_list_devices') return [];
    if(cmd==='track_get_cache_infos') return {};
    if(cmd==='track_get_cache_info'&&a.urn===track.urn)
      return {path:'/fixture/wave.wav',quality:'high',source:'soundcloud'};
    if(cmd==='audio_get_state') return {position_secs:0,duration_secs:120,is_playing:true};
    if(cmd==='audio_load_file') {
      window.loadedWaveTracks.push(a.cacheKey);
      return {duration_secs:120};
    }
    if(cmd==='plugin:http|fetch') { const rid=id++;requests.set(rid,a.clientConfig.url);return rid; }
    if(cmd==='plugin:http|fetch_send')
      return {status:200,statusText:'OK',url:requests.get(a.rid),headers:[['content-type','application/json']],rid:a.rid};
    if(cmd==='plugin:http|fetch_read_body') {
      if(reading.has(a.rid)) return [1];
      reading.add(a.rid);
      const u = new URL(requests.get(a.rid));
      let result={collection:[],has_more:false,page:0,page_size:30};
      if(u.pathname==='/me') result=user;
      if(u.pathname==='/recommendations') {
        window.waitingRecommendations++;
        const haveTrack = await new Promise(resolve => pending.push(resolve));
        result={clusters:haveTrack?[{id:'wave',track_ids:['91']}]:[]};
      }
      if(u.pathname==='/tracks'&&u.searchParams.get('ids')==='91') result=[track];
      if(u.pathname.startsWith('/tracks/')&&decodeURIComponent(u.pathname).endsWith(track.urn)) result=track;
      if(u.pathname.startsWith('/recommendations/wave/')) result={tracks:[],cursor:''};
      return [...new TextEncoder().encode(JSON.stringify(result)),0];
    }
    return null;
  }
};
"""


def scenario(browser, origin, mode, check_feedback=True):
    context = browser.new_context(
        locale="en-US",
        viewport={"width": 1400, "height": 940},
        user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
    )
    page = context.new_page()
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
    page.add_init_script(FIXTURE)
    page.clock.install()
    page.goto(origin + "/home", wait_until="domcontentloaded")
    start = page.get_by_role("button", name="Start wave", exact=True)
    expect(start).to_be_visible(timeout=12000)
    page.wait_for_function("window.waitingRecommendations >= 1", timeout=7000)
    assert page.evaluate("window.loadedWaveTracks") == []

    if mode == "keyboard":
        start.focus()
        page.keyboard.press("Enter")
    else:
        start.click()
    cancel = page.get_by_role("button", name="Cancel starting the wave", exact=True)
    if check_feedback:
        expect(cancel).to_be_visible(timeout=3000)
        expect(page.get_by_text("Getting your wave ready…", exact=True)).to_be_visible()
    if mode == "cancel":
        cancel.click()
    elif mode == "navigate":
        # A same-document route change exercises React unmount, not a browser reload.
        # The wave arrives in the same moment, on a slow computer: the router still shows the old page.
        context.new_cdp_session(page).send("Emulation.setCPUThrottlingRate", {"rate": 10})
        page.get_by_role("button", name="Settings", exact=True).first.evaluate(
            "button => { button.click(); window.finishWave(true); }"
        )
        expect(page).to_have_url(origin + "/settings")
    elif mode == "retune":
        page.get_by_role("button", name="Focus", exact=True).click()
        expect(cancel).to_have_count(0)
    elif mode == "timeout":
        page.clock.fast_forward(8500)
        expect(page.get_by_text("Wave start timed out.", exact=True)).to_be_visible(timeout=3000)
    page.evaluate("(mode) => window.finishWave(mode!=='empty')", mode)
    if mode in ("click", "keyboard"):
        expect(page.get_by_role("button", name="Play / Pause", exact=True).first).to_be_visible(timeout=4000)
        page.wait_for_function("window.loadedWaveTracks.length > 0", timeout=4000)
        assert page.evaluate("window.loadedWaveTracks") == ["soundcloud:tracks:91"]
    elif mode == "empty":
        expect(cancel).to_have_count(0, timeout=5000)
        expect(start).to_be_disabled()
    elif mode not in ("navigate", "retune"):
        expect(page.get_by_text("Synthetic wave track", exact=True).first).to_be_visible(timeout=5000)
        expect(cancel).to_have_count(0)
    # Flush timer/effects to catch delayed playback or duplicate start.
    page.clock.fast_forward(750)
    assert page.evaluate("window.loadedWaveTracks") == (
        ["soundcloud:tracks:91"] if mode in ("click", "keyboard") else []
    )
    print("PASS", mode, flush=True)
    context.close()


def main():
    directory = Path(sys.argv[1]).resolve(strict=True)
    if not (directory / "index.html").is_file():
        raise ValueError(f"No built index.html in {directory}")
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(BundleServer, directory=str(directory))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
            if "--baseline" in sys.argv:
                scenario(browser, origin, "click", check_feedback=False)
            else:
                for mode in ("click", "keyboard", "cancel", "empty", "navigate", "retune", "timeout"):
                    scenario(browser, origin, mode)
            browser.close()


if __name__ == "__main__":
    main()
