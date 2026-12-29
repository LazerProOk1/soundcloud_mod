"""Regression for background radio work on the production Home route, without a real account.

CHROMIUM_EXECUTABLE=/path/to/chromium python desktop/tests/soundwave/check-radio-budget.py desktop/dist
Requires Python Playwright. No requests leave localhost; both the library and Tauri IPC are fixtures.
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
        if self.path == "/home":
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, *_):
        pass


FIXTURE = r"""
localStorage.setItem('__sc_store_sc-auth', JSON.stringify({
  state:{sessionId:'fixture-only',ownerUrn:'soundcloud:users:42'},version:0,
}));
const owner={urn:'soundcloud:users:42',username:'Fixture artist',public_favorites_count:10000};
const total=owner.public_favorites_count, pending=new Map(), read=new Set();
let nextRid=0;
window.probe={bulk:[],radio:[],releaseLast:null};
window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener(){}};
window.__TAURI_INTERNALS__={
  metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},
  transformCallback:()=>1,unregisterCallback(){},
  invoke:async (cmd,input,options)=>{
    if(cmd==='get_server_ports')return [3081,3080,'k1'];
    if(cmd==='plugin:fs|exists')return false;
    if(cmd==='plugin:window|scale_factor')return 1;
    if(cmd==='plugin:event|listen')return 42;
    if(cmd==='track_list_cached'||cmd==='audio_list_devices')return [];
    if(cmd==='wave_ytm_radio'){probe.radio.push(input.query);return []}
    if(cmd==='plugin:http|fetch'){
      const url=new URL(JSON.parse(decodeURIComponent(options.headers['client-config'])).url),page=Number(url.searchParams.get('page')),
        limit=Number(url.searchParams.get('limit'));
      let body={collection:[],page,has_more:false},bulk=false;
      if(url.pathname==='/me')body=owner;
      if(url.pathname==='/me/likes/tracks'){
        bulk=limit===200;
        if(bulk)probe.bulk.push(page);
        body={page,has_more:(page+1)*limit<total,collection:Array.from(
          {length:Math.min(limit,total-page*limit)},(_,i)=>{
            const id=page*limit+i+1;
            return {id,urn:'soundcloud:tracks:'+id,title:'Fixture '+id,duration:180000,user:owner,
              publisher_metadata:{artist:'Fixture artist'},artwork_url:null};
          })};
      }
      const rid=++nextRid;
      pending.set(rid,{url:url.href,body,last:bulk&&!body.has_more,bulk});return rid;
    }
    if(cmd==='plugin:http|fetch_send'){
      const q=pending.get(input.rid);
      if(q.bulk)await new Promise(r=>setTimeout(r,15));
      if(q.last)await new Promise(r=>{probe.releaseLast=r});
      return {rid:input.rid,url:q.url,status:200,statusText:'OK',headers:[['content-type','application/json']]};
    }
    if(cmd==='plugin:http|fetch_read_body'){
      if(read.has(input.rid))return [1];
      read.add(input.rid);return [...new TextEncoder().encode(JSON.stringify(pending.get(input.rid).body)),0];
    }
    return null;
  },
};
"""


def run(root):
    with http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Frontend, directory=root)
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE"))
        try:
            tab = browser.new_page(viewport={"width": 1200, "height": 800}, locale="en-US")
            tab.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin+"/") else r.abort())
            tab.add_init_script(FIXTURE)
            tab.goto(origin+"/home")
            expect(tab.locator('a[href="/liked"]').first).to_be_visible()
            tab.wait_for_function("typeof probe.releaseLast==='function'", timeout=30000)
            early = tab.evaluate("probe.radio.slice()")
            print("Radio calls before library completion:",len(early),flush=True)
            assert len(early) == 5, "Start one radio batch early, not one for each partial library"
            tab.evaluate("probe.releaseLast()")
            tab.wait_for_function("probe.radio.length > 5",timeout=10000)
            response = tab.evaluate("({radio:probe.radio,bulk:probe.bulk})")
            assert len(response["radio"]) == 10, "One final radio batch must use the whole library"
            assert response["bulk"] == list(range(50)), "Full libraries still load all pages"
            assert response["radio"][:5] != response["radio"][5:], "Final seeds must reflect later pages"
            print(json.dumps({"pages":len(response["bulk"]),"early":len(early),"total":len(response["radio"])}))
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    run(str(pathlib.Path(sys.argv[1]).resolve()))
