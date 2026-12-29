"""Mounted Add to playlist check. Build desktop/dist first; use Python Playwright.

CHROMIUM_EXECUTABLE=/path/to/chromium python scripts/check-playlist-append.py desktop/dist
All network other than the local static server is blocked. PUTs are captured in memory only.
"""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import threading
from playwright.sync_api import expect, sync_playwright


class Frontend(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/liked":
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *_):
        pass


INIT = r"""
const owner={id:42,urn:'soundcloud:users:42',username:'Fixture owner',public_favorites_count:1};
const cover='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
function track(id){
  return {id,urn:'soundcloud:tracks:'+id,title:id===999?'Append fixture track':'Existing '+id,
    user:owner,duration:123456,artwork_url:cover,access:'playable',publisher_metadata:{artist:'Fixture'}};
}
const count=['empty','neverRead'].includes(MODE)?0:205;
const existing=Array.from({length:count},(_,index)=>track(index+1));
if(MODE==='alreadyPresent') existing[204]=track(999);
const playlist={id:8,urn:'soundcloud:playlists:8',user:MODE==='foreign'?{...owner,urn:'soundcloud:users:8'}:owner,
  title:'Fixture target',track_count:count,tracks:MODE==='embedded'?existing.slice(0,50):[],
  last_modified:'2026-12-01T10:00:00Z',sharing:'private',artwork_url:cover};
const state=window.playlistFixture={writes:[],pages:[],details:0};
localStorage.setItem('__sc_store_sc-auth',JSON.stringify({state:{sessionId:'fixture-only',ownerUrn:owner.urn},version:0}));
const requests=new Map(),read=new Set();let nextRid=1;
window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener(){}};
window.__TAURI_INTERNALS__={
  metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},
  transformCallback:()=>1,unregisterCallback:()=>{},
  invoke:async(cmd,input,options)=>{
    if(cmd==='get_server_ports') return [3081,3080,'k1'];
    if(cmd==='plugin:fs|exists') return false;
    if(cmd==='plugin:window|scale_factor') return 1;
    if(cmd==='plugin:event|listen') return 42;
    if(cmd==='track_list_cached'||cmd==='audio_list_devices') return [];
    if(cmd==='plugin:http|fetch'){
      const cfg=JSON.parse(decodeURIComponent(options.headers['client-config'])),
        url=new URL(cfg.url),path=decodeURIComponent(url.pathname);
      const rid=nextRid++,page=Number(url.searchParams.get('page')),limit=Number(url.searchParams.get('limit'));
      let status=200,body={collection:[],page,has_more:false};
      if(path==='/me') body=owner;
      if(path==='/me/likes/tracks') body={collection:[track(999)],page,has_more:false};
      if(path==='/me/playlists') body={collection:[playlist],page,has_more:false};
      if(path==='/playlists/'+playlist.urn){
        if(cfg.method==='PUT'){
          state.writes.push(JSON.parse(new TextDecoder().decode(input)).playlist.tracks.map(t=>t.urn));
          body=playlist;
        }else{
          state.details++;body={...playlist};
          if(MODE==='changed'&&state.details>1) body.last_modified='2026-12-01T10:02:00Z';
        }
      }
      if(path==='/playlists/'+playlist.urn+'/tracks'){
        state.pages.push(page);
        body={collection:existing.slice(page*limit,(page+1)*limit),page,has_more:(page+1)*limit<count};
        if((MODE==='pageError'&&page===1)||MODE==='firstPageError') status=503;
        if(MODE==='truncated'&&page===0) body.has_more=false;
        if(MODE==='missingFlag') delete body.has_more;
        if(MODE==='neverRead') body.sync={status:'refreshing',lastCompletedAt:null};
      }
      requests.set(rid,{rid,url:url.href,status,body});
      return rid;
    }
    if(cmd==='plugin:http|fetch_send'){
      const {rid,url,status}=requests.get(input.rid);
      return {rid,url,status,statusText:'',headers:[['content-type','application/json']]};
    }
    if(cmd==='plugin:http|fetch_read_body'){
      if(read.has(input.rid)) return [1];
      read.add(input.rid);
      return [...new TextEncoder().encode(JSON.stringify(requests.get(input.rid).body)),0];
    }
    return null;
  },
};
"""


def run(root):
    cases = ["embedded", "paged", "pageError", "firstPageError", "truncated",
             "missingFlag", "neverRead", "empty", "alreadyPresent", "foreign", "changed"]
    failures = []
    with ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Frontend, directory=root)) as srv, sync_playwright() as pw:
        origin = f"http://127.0.0.1:{srv.server_port}"
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"))
        try:
            for case in cases:
                page = browser.new_page(locale="en-US", viewport={"width": 1400, "height": 900})
                page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort())
                page.add_init_script("const MODE=" + json.dumps(case) + ";" + INIT)
                try:
                    page.goto(origin + "/liked", wait_until="domcontentloaded")
                    row = page.get_by_text("Append fixture track", exact=True)
                    expect(row).to_be_visible(timeout=10000)
                    row.click(button="right")
                    page.get_by_role("menuitem", name="Add to playlist", exact=True).click()
                    dialog = page.get_by_role("dialog", name="Add to playlist")
                    dialog.get_by_role("button", name="Fixture target", exact=False).click()
                    page.wait_for_function(
                        "() => window.playlistFixture.writes.length || "
                        "[...document.querySelectorAll('[data-sonner-toast]')].some(n => "
                        "/complete playlist|already in playlist/i.test(n.textContent))", timeout=6000
                    )
                    state = page.evaluate("window.playlistFixture")
                    lens = [len(body) for body in state["writes"]]
                    print(f"{case}: collected pages={state['pages']}, captured PUT lengths={lens}", flush=True)
                    if case in ("embedded", "paged", "empty"):
                        expected = [f"soundcloud:tracks:{i}" for i in range(1, 206)] if case != "empty" else []
                        assert state["writes"] == [expected + ["soundcloud:tracks:999"]], "must append to the complete ordered list"
                        assert state["pages"] == ([0] if case == "empty" else [0, 1])
                    else:
                        assert state["writes"] == [], "an unverified snapshot or existing track cannot trigger PUT"
                except Exception as error:
                    failures.append(f"{case}: {error}")
                finally:
                    page.close()
        finally:
            browser.close()
            srv.shutdown()
    if failures:
        raise AssertionError("\n".join(failures))


if __name__ == "__main__":
    run(str(Path(sys.argv[1]).resolve()))
