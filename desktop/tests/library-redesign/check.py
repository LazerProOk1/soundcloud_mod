"""Browser acceptance for real Settings and Library routes, with synthetic IPC only.

Build with pnpm build in desktop, then from the repository root run:
CHROMIUM_EXECUTABLE=/path/to/chromium python desktop/tests/library-redesign/check.py desktop/dist
Use --screenshots /path to capture real app renders. Requires Python Playwright.
"""

import argparse
import base64
import json
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
from urllib.parse import unquote, urlparse

from playwright.sync_api import expect, sync_playwright


class Frontend(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(urlparse(self.path).path).suffix:
            self.path = '/index.html'
        super().do_GET()

    def log_message(self, *_):
        pass


FIXTURE = r"""
localStorage.setItem('__sc_store_sc-auth', JSON.stringify({
  state: {sessionId: 'fixture-only', ownerUrn: 'soundcloud:users:42'}, version: 0,
}));
localStorage.setItem('__sc_store_sc-settings', JSON.stringify({
  state: {language: LANG}, version: 0,
}));
const owner = {
  id: 42, urn:'soundcloud:users:42', username:'Demo Listener', followers_count:0,
  followings_count:0, playlist_count:18, track_count:0, public_favorites_count:3,
  permalink_url:'https://demo.invalid/listener', avatar_url:'https://demo.invalid/owner.svg',
};
const artist = {...owner,id:43,urn:'soundcloud:users:43',username:'Signal Coast'};
const tracks = ['Northern Lines','Dry Signal','Lights at Dusk'].map((title,i)=>({
  id: i + 1, urn:'soundcloud:tracks:'+(i+1), title, duration:184000+i*21000,
  artwork_url:'https://demo.invalid/cover'+i+'.svg', user:artist,
  permalink_url:'https://demo.invalid/t'+i, publisher_metadata:{artist:artist.username},
}));
const names = ['After Midnight','Low Water','Tape Studies','Neon Weather','A Room with a View','Soft Focus'];
if(MODE!=='empty') localStorage.setItem('__sc_store_sc-imports', JSON.stringify({
 state:{jobs:[{id:'sample-list',title:'Imported Sessions',createdAt:1709330000000,status:'done',
   rows:[{key:1,state:'found',artist:artist.username,title:tracks[0].title,track:tracks[0]},
         {key:2,state:'missing',artist:artist.username,title:'Archive Cut'}]}]},version:1,
}));
const playlists = Array.from({length:18},(_,i)=>({
 id:99+i, urn:'soundcloud:playlists:'+(99+i), user:owner,
 title:names[i%6]+(i<6?'':' '+i), playlist_type:'playlist', track_count:tracks.length,
 artwork_url:'https://demo.invalid/cover'+i+'.svg', description:'Late-night selections and patient rhythms.',
 likes_count:0, created_at:'2026-03-01T10:00:00Z', last_modified:'2026-03-01T10:00:00Z',
 sharing:'public', permalink_url:'https://demo.invalid/p'+i,
}));
const requests = new Map(), read = new Set();
window.fixtureWrites = [];
window.fixtureStatsReads = 0;
window.fixtureLikedResponseRead = false;
window.fixtureRecoverLibrary = false;
let nextRid = 1;
window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener(){}};
window.__TAURI_INTERNALS__ = {
  metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},
  transformCallback:()=>1, unregisterCallback:()=>{}, convertFileSrc:x=>x,
  invoke:async(cmd,input)=>{
    if(cmd==='get_server_ports')return [3081,3080];
    if(cmd==='plugin:fs|exists')return false;
    if(cmd==='plugin:window|scale_factor')return 1;
    if(cmd==='plugin:event|listen')return 42;
    if(cmd==='track_list_cached'||cmd==='audio_list_devices')return [];
    if(cmd==='plugin:http|fetch'){
      const url = new URL(input.clientConfig.url), pathname=decodeURIComponent(url.pathname);
      const page = Number(url.searchParams.get('page'));
      const rid = nextRid++;
      let status=200;
      let body={collection:[],page,has_more:false};
      if(pathname==='/me')body=owner;
      if(pathname==='/me/playlists'){
        if(MODE==='collection-error' && !window.fixtureRecoverLibrary) status=503;
        if(MODE!=='empty') body.collection=playlists;
      }
      if(pathname==='/me/followings'&&MODE!=='empty')body.collection=[artist];
      if(pathname==='/me/likes/tracks' && MODE!=='empty' && MODE!=='playlist-keys'){
        if(MODE==='liked-error') status=503;
        else body.collection=tracks;
      }
      if(pathname==='/history'){
        if(url.searchParams.get('limit')==='200')window.fixtureStatsReads++;
        body={collection:MODE==='empty'?[]:tracks.map((track,i)=>
          ({id:String(i),scTrackId:track.urn,title:track.title,artistName:artist.username,artistUrn:artist.urn,artworkUrl:track.artwork_url,duration:track.duration,playedAt:new Date(Date.now()-(i+1)*3600000).toISOString()})),total:MODE==='empty'?0:tracks.length};
      }
      if(pathname==='/playlists/soundcloud:playlists:99')body={...playlists[0],track_count:MODE==='partial-playlist'?5:tracks.length};
      if(pathname==='/playlists/soundcloud:playlists:99/tracks')body.collection=tracks;
      if(pathname==='/recommendations')body={clusters:[],allTracks:tracks};
      if(pathname==='/pending-actions/stats')body={pending:0,failed:0};
      if(input.clientConfig.method && !['GET','HEAD'].includes(input.clientConfig.method)){
        window.fixtureWrites.push([input.clientConfig.method,pathname]);
        status=405;
      }
      requests.set(rid,{rid,url:url.href,status,body});
      return rid;
    }
    if(cmd==='plugin:http|fetch_send'){
      const {rid,url,status}=requests.get(input.rid);
      return {rid,url,status,statusText:'',headers:[['content-type','application/json']]};
    }
    if(cmd==='plugin:http|fetch_read_body'){
      if(read.has(input.rid))return [1];
      read.add(input.rid);
      if(new URL(requests.get(input.rid).url).pathname==='/me/likes/tracks')window.fixtureLikedResponseRead=true;
      return [...new TextEncoder().encode(JSON.stringify(requests.get(input.rid).body)),0];
    }
    return null;
  },
};
"""


def screenshot(page, path, title):
    if path:
        page.screenshot(path=str(path / f'{title}.png'), animations='disabled')


def art(index):
    tones = [('#5e4d7e','#c5a6ed'),('#294666','#83b5dc'),('#54394b','#cf8292'),
             ('#655242','#d4ab7f'),('#2c5653','#8bc2ac'),('#3d4469','#9b9dd5')]
    bg, line = tones[index % len(tones)]
    shapes=''.join(f'<path d="M {-40+i*15} 410 L {275+i*15} -20" stroke="{line}" opacity="{.14+i/100}" stroke-width="2"/>' for i in range(30))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360">'
            f'<rect width="360" height="360" fill="{bg}"/>{shapes}'
            f'<circle cx="{147+index%4*24}" cy="180" r="95" fill="none" stroke="{line}" stroke-width="2"/>'
            f'<circle cx="{147+index%4*24}" cy="180" r="38" fill="{line}" opacity=".72"/></svg>')


def new_page(browser, origin, width, locale='en', mode='filled'):
    page=browser.new_page(locale='ru-RU' if locale=='ru' else 'en-US',viewport={'width':width,'height':860}, reduced_motion='reduce')
    def route(request):
        url=request.request.url
        if url.startswith(origin + '/'):
            return request.continue_()
        if request.request.resource_type=='image':
            path=urlparse(url).path
            if '/img/' in path:
                try:
                    path=urlparse(json.loads(base64.b64decode(unquote(path.split('/img/',1)[1])))[0]).path
                except (ValueError, KeyError, IndexError, TypeError):
                    pass
            digits=''.join(c for c in path if c.isdigit())
            return request.fulfill(status=200,content_type='image/svg+xml',body=art(int(digits or 0)))
        return request.abort()
    page.route('**/*',route)
    page.add_init_script(FIXTURE.replace('LANG',f"'{locale}'").replace('MODE',f"'{mode}'"))
    return page


def run(browser, origin, shots, capture_only):
    for width, lang in ([(1440,'en'),(800,'ru')] if shots else []):
        page=new_page(browser,origin,width,lang)
        for path, match, label in [
            ('/settings', 'Settings' if lang=='en' else 'Настройки','settings'),
            ('/library','My library' if lang=='en' else 'Медиатека','library'),
            ('/liked',None,'liked'),('/history',None,'history'),
            ('/offline',None,'offline'),('/library?show=dislikes',None,'dislikes'),
            ('/playlist/soundcloud%3Aplaylists%3A99','After Midnight','playlist'),
            ('/import/sample-list','Imported Sessions','import'),
            ('/import/not-present',None,'import-missing'),
        ]:
            page.goto(origin+path,wait_until='domcontentloaded')
            if match == 'Медиатека':
                expect(page.locator('main h1')).to_be_visible(timeout=10000)
            elif match:
                expect(page.get_by_role('heading',name=match,exact=True).first).to_be_visible(timeout=10000)
            else:
                expect(page.locator('main')).to_be_visible(timeout=10000)
            page.wait_for_timeout(500)
            screenshot(page,shots,f'{label}-{width}-{lang}')
            if label == 'settings' and width == 1440:
                for settings_label, key in [('Account','account'),('About','about'),('Backup','backup')]:
                    page.get_by_role('button',name=settings_label,exact=True).first.click()
                    expect(page.locator(f'#settings-{key}')).to_be_visible()
                    page.wait_for_timeout(175)
                    screenshot(page,shots,f'settings-{key}-{width}-{lang}')
        page.close()
    if capture_only:
        return

    page=new_page(browser,origin,800)
    page.goto(origin+'/library')
    standalone_likes=page.locator('main').get_by_role('link',name='Liked Tracks',exact=True)
    expect(standalone_likes).to_be_visible(timeout=8000)
    assert standalone_likes.bounding_box()['y'] < 525, 'Liked tracks must be reachable before scrolling a full collection'
    standalone_likes.click()
    expect(page).to_have_url(origin+'/liked')
    search=page.locator('main').get_by_role('searchbox')
    expect(search).to_be_visible()
    search.fill('Dry Signal')
    expect(page.get_by_text('Dry Signal',exact=True)).to_be_visible()
    expect(page.get_by_text('Northern Lines',exact=True)).to_have_count(0)
    search.press('Escape')
    expect(search).to_have_value('')
    expect(page.get_by_text('Northern Lines',exact=True)).to_be_visible()
    page.close()

    page=new_page(browser,origin,800,'ru')
    page.goto(origin+'/settings')
    search=page.get_by_role('searchbox')
    expect(search).to_be_visible()
    page.keyboard.press('Control+f')
    expect(search).to_be_focused()
    search.fill('кэш')
    expect(page.locator('main').get_by_role('heading',name='Кэш',exact=True)).to_be_visible()
    search.press('Escape')
    expect(search).to_have_value('')
    page.close()

    page=new_page(browser,origin,960,mode='partial-playlist')
    page.goto(origin+'/playlist/soundcloud%3Aplaylists%3A99')
    expect(page.get_by_text('Northern Lines',exact=True)).to_be_visible(timeout=8000)
    expect(page.get_by_text('3 of 5 tracks loaded',exact=True)).to_be_visible()
    expect(page.get_by_text('Editing is unavailable until every track has loaded.',exact=True)).to_be_visible()
    expect(page.get_by_role('button',name='Reorder Northern Lines',exact=True)).to_have_count(0)
    expect(page.get_by_role('button',name='Delete playlist',exact=True)).to_have_count(0)
    screenshot(page,shots,'playlist-read-only')
    page.close()

    page=new_page(browser,origin,800)
    page.goto(origin+'/playlist/soundcloud%3Aplaylists%3A99')
    reorder=page.get_by_role('button',name='Reorder Northern Lines',exact=True)
    expect(reorder).to_be_visible(timeout=8000)
    expect(page.locator('main').get_by_text('Album',exact=True)).to_have_count(0)
    title=page.locator('main').get_by_text('Northern Lines',exact=True)
    assert title.evaluate('(node) => node.scrollWidth <= node.clientWidth'), 'narrow title should not be clipped by an empty album column'
    reorder.focus()
    expect(reorder).to_be_focused()
    reorder.press('Space')
    expect(reorder).to_have_attribute('aria-pressed','true')
    reorder.press('Escape')
    expect(reorder).to_be_focused()
    page.locator('main').get_by_role('link',name='My library',exact=True).click()
    expect(page).to_have_url(origin+'/library')
    page.close()

    page=new_page(browser,origin,960,mode='collection-error')
    page.goto(origin+'/library')
    expect(page.get_by_text('Signal Coast',exact=True).first).to_be_visible()
    expect(page.locator('main').get_by_role('button',name='Retry',exact=True)).to_be_visible(timeout=8000)
    screenshot(page,shots,'library-partial-error')
    page.evaluate('window.fixtureRecoverLibrary = true')
    page.locator('main').get_by_role('button',name='Retry',exact=True).click()
    expect(page.locator('main').get_by_text('After Midnight',exact=True)).to_be_visible(timeout=8000)
    expect(page.locator('main').get_by_role('button',name='Retry',exact=True)).to_have_count(0)
    page.close()
    for path, text in [('/library','Your playlists, artists and albums will show up here'),('/liked','No liked tracks yet'),
                      ('/history','No listening history'),('/offline','No liked tracks downloaded on this device.'),
                      ('/library?show=dislikes','Tracks you dislike will show up here')]:
        page=new_page(browser,origin,800,mode='empty')
        page.goto(origin+path)
        expect(page.get_by_text(text,exact=True)).to_be_visible(timeout=8000)
        screenshot(page,shots,'empty-'+path.split('?')[-1].strip('/').replace('=', '-'))
        page.close()


    check_history_cancel(browser,origin,shots)
    check_library_accent(browser,origin)
    check_settings_identity_and_backup(browser,origin)
    check_history_timeline(browser,origin,shots)
    check_offline_choice(browser,origin)
    check_track_actions(browser,origin)


def check_history_cancel(browser,origin,shots):
    page=new_page(browser,origin,960)
    page.goto(origin+'/history')
    clear=page.get_by_role('button',name='Clear history',exact=True)
    expect(clear).to_be_visible(timeout=8000)
    clear.click()
    dialog=page.get_by_role('dialog',name='Clear history')
    expect(dialog).to_be_visible(timeout=3000)
    screenshot(page,shots,'history-confirm-clear')
    dialog.get_by_role('button',name='Cancel').click()
    expect(dialog).to_have_count(0)
    expect(clear).to_be_focused()
    assert page.evaluate('window.fixtureWrites') == [], 'confirmation must not write when dismissed'
    clear.click()
    dialog.get_by_role('button',name='Clear history',exact=True).click()
    expect(dialog.get_by_text('Could not clear the history. You can try again.',exact=True)).to_be_visible()
    assert page.evaluate('window.fixtureWrites') == [['DELETE','/history']]
    assert page.get_by_text('Northern Lines',exact=True).is_visible()
    page.close()

def check_library_accent(browser,origin):
    page=new_page(browser,origin,1440)
    page.goto(origin+'/settings')
    page.get_by_role('button',name='Appearance',exact=True).first.click()
    page.get_by_title('#3b82f6',exact=True).click()
    expect(page.locator('main').get_by_role('heading',name='Appearance',exact=True)).to_be_visible()
    page.locator('aside').get_by_role('link',name='My library',exact=True).click()
    likes=page.locator('main').get_by_role('link',name='Liked Tracks',exact=True)
    expect(likes).to_be_visible()
    # CSSOM may serialize this as rgb(...) or color(srgb...) across browser versions.
    rgb=likes.locator('svg').evaluate('''icon => {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        context.fillStyle = getComputedStyle(icon).color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }''')
    assert rgb == [59, 130, 246], f'Saved blue accent must also apply to library controls: {rgb}'
    page.close()



def check_settings_identity_and_backup(browser,origin):
    page=new_page(browser,origin,1440)
    page.goto(origin+'/settings')
    page.get_by_role('button',name='Account',exact=True).first.click()
    expect(page.locator('#settings-account').get_by_text('Demo Listener',exact=True)).to_be_visible(timeout=5000)
    page.get_by_role('button',name='Backup',exact=True).first.click()
    section=page.locator('#settings-backup')
    expect(section.get_by_text('Does not include your SoundCloud sign-in session.',exact=True)).to_be_visible()
    with page.expect_download() as downloaded:
        section.get_by_role('button',name='Export JSON',exact=True).click()
    artifact=Path(downloaded.value.path())
    payload=artifact.read_text()
    assert 'fixture-only' not in payload and 'sessionId' not in payload
    assert isinstance(json.loads(payload).get('settings'),dict)
    section.locator('input[type=file]').set_input_files({
        'name':'invalid.json','mimeType':'application/json','buffer':b'not valid JSON',
    })
    expect(page.get_by_text('Invalid backup file format',exact=True)).to_be_visible()
    page.get_by_role('button',name='About',exact=True).first.click()
    section=page.locator('#settings-about')
    expect(section.get_by_text('Status shows retry delays, not a live connection test.',exact=True)).to_be_visible()
    expect(section.get_by_text('Ready',exact=True)).to_have_count(0)
    page.close()



def check_history_timeline(browser,origin,shots):
    page=new_page(browser,origin,800)
    page.goto(origin+'/history')
    track=page.get_by_text('Northern Lines',exact=True)
    expect(track).to_be_visible(timeout=5000)
    assert track.bounding_box()['y'] < 525, 'recent tracks should be in the first viewport'
    assert page.evaluate('window.fixtureStatsReads') == 0, 'backend stats fetch must wait for expansion'
    page.get_by_text('Listening totals',exact=True).click()
    expect(page.get_by_text('3 plays',exact=True)).to_be_visible()
    expect(page.get_by_text('1 artist',exact=True)).to_be_visible()
    expect(page.get_by_role('button',name='All loaded',exact=True)).to_be_visible()
    assert page.evaluate('window.fixtureStatsReads') == 1
    screenshot(page,shots,'history-expanded-totals')
    page.close()



def check_offline_choice(browser,origin):
    page=new_page(browser,origin,800)
    page.goto(origin+'/offline')
    page.wait_for_function('window.fixtureLikedResponseRead')
    expect(page.get_by_text('No liked tracks downloaded on this device.',exact=True)).to_be_visible()
    page.get_by_role('button',name='Cache · 0',exact=True).click()
    expect(page.get_by_role('heading',name='Cache',exact=True)).to_be_visible()
    expect(page.get_by_text('No tracks downloaded on this device.',exact=True)).to_be_visible()
    page.close()



def check_track_actions(browser,origin):
    page=new_page(browser,origin,800,mode='playlist-keys')
    page.goto(origin+'/playlist/soundcloud%3Aplaylists%3A99')
    scope=page.locator('main')
    play=scope.get_by_role('button',name='Play Northern Lines',exact=True)
    expect(play).to_be_visible(timeout=8000)
    like=scope.get_by_role('button',name='Like Northern Lines',exact=True)
    expect(like).to_be_visible()
    expect(like).to_have_attribute('aria-pressed','false')
    like.focus()
    expect(like).to_be_focused()
    expect(like).to_have_css('opacity','1')
    page.keyboard.press('Tab')
    remove=scope.get_by_role('button',name='Remove Northern Lines',exact=True)
    expect(remove).to_be_focused()
    expect(remove).to_have_css('opacity','1')
    assert page.evaluate('window.fixtureWrites') == []
    page.close()



def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('dist')
    parser.add_argument('--screenshots',type=Path)
    parser.add_argument('--capture-only',action='store_true')
    parser.add_argument('--history-only',action='store_true')
    parser.add_argument('--accent-only',action='store_true')
    parser.add_argument('--settings-only',action='store_true')
    parser.add_argument('--timeline-only',action='store_true')
    parser.add_argument('--offline-only',action='store_true')
    parser.add_argument('--table-only',action='store_true')
    args=parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Frontend,directory=args.dist))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with server,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
        try:
            origin=f'http://127.0.0.1:{server.server_port}'
            if args.history_only:
                check_history_cancel(browser,origin,args.screenshots)
            elif args.accent_only:
                check_library_accent(browser,origin)
            elif args.settings_only:
                check_settings_identity_and_backup(browser,origin)
            elif args.timeline_only:
                check_history_timeline(browser,origin,args.screenshots)
            elif args.offline_only:
                check_offline_choice(browser,origin)
            elif args.table_only:
                check_track_actions(browser,origin)
            else:
                run(browser,origin,args.screenshots,args.capture_only)
        finally:
            browser.close()


if __name__=='__main__':
    main()
