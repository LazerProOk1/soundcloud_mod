"""Actual panel, browser decoder and storage; only native audio/network are mocked by the existing fixture."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('SC_TEST_URL','http://127.0.0.1:1439')
URL=BASE+'/tests/lyrics-preferences/?lang=en'
BUDGET="""(() => {
 const c=URL.createObjectURL, r=URL.revokeObjectURL, active=new Set();let made=0,ended=0,peak=0;
 URL.createObjectURL=function(b){ const u=c.call(this,b);
   if(b.type.startsWith('video/')){made++;active.add(u);peak=Math.max(peak,active.size)} return u};
 URL.revokeObjectURL=function(u){if(active.delete(u))ended++;return r.call(this,u)};
 window.budget=()=>[active.size,made,ended,peak];
})()"""

def configure(context):
    context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') else r.abort())
    context.add_init_script(BUDGET)

def open_panel(page):
    page.locator('[data-ui="player-bar"] button:has([data-ice-icon=lyrics])').click()
    toggle=page.get_by_role('button',name='Video background',exact=True)
    expect(toggle).to_be_visible(timeout=5000)
    return toggle

def menu(page):
    popover=page.get_by_role('dialog',name='Lyrics and video settings')
    if not popover.count(): page.get_by_role('button',name='Lyrics and video settings').click()
    expect(popover).to_be_visible()
    return popover

def close_menu(page):
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog',name='Lyrics and video settings')).to_have_count(0)

def ready_clip(folder):
    given=os.getenv('SC_VIDEO_FILE')
    if given: return Path(given)
    fixture=folder/'test.mp4'
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=128x72:rate=15',
                    '-f','lavfi','-i','sine=frequency=440','-t','8','-c:v','libx264',
                    '-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',str(fixture)],check=True)
    return fixture

def emit(page,event,payload=None):
    page.evaluate("""async ([e,p]) => (await import('/node_modules/.vite/deps/@tauri-apps_api_event.js')).emit(e,p)""",[event,payload])

def move(page,direction,title):
    page.locator(f'button:has([data-ice-icon={dict(back="prev", forward="next")[direction]}])').last.click()
    expect(page.get_by_text(title,exact=True).last).to_be_visible()

with TemporaryDirectory() as td, sync_playwright() as pw:
    fixture=ready_clip(Path(td))
    profile=str(Path(td)/'profile')
    opts=dict(executable_path=os.getenv('CHROMIUM') or None,viewport={'width':1200,'height':820})
    context=pw.chromium.launch_persistent_context(profile,**opts); configure(context)
    page=context.pages[0]; page.goto(URL)
    toggle=open_panel(page)
    video=page.locator('video')
    shown=page.locator('.track-video[data-shown="true"]')
    # On from the start; the network is cut off, so there is nothing to show yet.
    expect(toggle).to_have_attribute('aria-pressed','true')
    expect(video).to_have_count(0)
    detach=page.get_by_role('button',name='Remove your video')
    for name,payload in [('fake.mp4',b'not a video'),('real-wrong.txt',fixture.read_bytes())]:
        menu(page).get_by_label('Choose your own video').set_input_files({'name':name,'mimeType':'video/mp4','buffer':payload})
        expect(page.get_by_text('Choose a valid MP4 or WebM video.')).to_be_visible()
        expect(detach).to_have_count(0)
    snap="""async()=>{const {exportedAt,...payload}=(await import('/src/lib/backup.ts')).createProfileBackup();return JSON.stringify(payload)}"""
    first=page.evaluate(snap)
    menu(page).get_by_label('Choose your own video').set_input_files(str(fixture))
    expect(detach).to_be_visible(); expect(shown).to_have_count(1)
    page.wait_for_function("document.querySelector('video')?.currentTime>.15")
    assert video.evaluate('(v)=>v.muted&&v.volume===0&&!v.controls&&!v.loop&&v.videoWidth>0')
    # The file itself stays in this profile: a backup must not carry it.
    assert page.evaluate(snap)==first
    menu(page).get_by_role('slider',name='Darkness').fill('87')
    assert float(shown.evaluate("(el)=>getComputedStyle(el).getPropertyValue('--darkness')"))==.87
    output=os.getenv('SC_VIDEO_SCREENSHOT')
    if output: page.screenshot(path=output)
    page.set_viewport_size({'width':800,'height':470})
    box=menu(page).bounding_box()
    assert box and 0<=box['x'] and box['x']+box['width']<=800 and box['y']+box['height']<=470
    page.set_viewport_size({'width':1200,'height':820})
    # In the cover and back: one element either way.
    menu(page).get_by_role('button',name='Cover',exact=True).click()
    expect(page.locator('.track-video[data-place="cover"]')).to_have_count(1); expect(video).to_have_count(1)
    menu(page).get_by_role('button',name='Background',exact=True).click()
    expect(page.locator('.track-video[data-place="background"]')).to_have_count(1); expect(video).to_have_count(1)
    close_menu(page)
    page.locator('.lyric-line').filter(has_text='Second line').first.click()
    page.wait_for_function("document.querySelector('video')?.currentTime>=3.8")
    emit(page,'media:pause'); page.wait_for_function("document.querySelector('video')?.paused")
    page.wait_for_timeout(200)
    paused=video.evaluate('(v)=>v.currentTime')
    page.wait_for_timeout(340)  # two samples test no advancement while paused
    assert abs(video.evaluate('(v)=>v.currentTime')-paused)<.03
    emit(page,'media:play'); page.wait_for_function("!document.querySelector('video')?.paused")
    length=video.evaluate('(v)=>v.duration')
    if length<24:
        emit(page,'media:seek',length+3)
        expect(shown).to_have_count(0,timeout=8000)
        menu(page).get_by_role('button',name='Loop',exact=True).click(); close_menu(page)
        expect(shown).to_have_count(1)
    toggle.click(); expect(video).to_have_count(0); expect(toggle).to_have_attribute('aria-pressed','false')
    page.wait_for_function('budget()[0]===0')
    toggle.click(); expect(video).to_have_count(1)
    for _ in range(3):
        move(page,'forward','Line B')
        expect(video).to_have_count(0)
        page.wait_for_function('budget()[0]===0')
        emit(page,'media:seek',0); move(page,'back','Line A')
        expect(video).to_have_count(1)
    page.emulate_media(reduced_motion='reduce')
    expect(video).to_have_count(0);page.wait_for_function('budget()[0]===0')
    page.emulate_media(reduced_motion='no-preference')
    expect(video).to_have_count(1)
    page.get_by_role('button',name='Close lyrics',exact=True).click()
    expect(video).to_have_count(0);page.wait_for_function('budget()[0]===0')
    active,made,ended,peak=page.evaluate('budget()')
    assert active==0 and ended==made and peak<=2,(active,made,ended,peak)
    print('Video budget: created, revoked, peak, after close:',made,ended,peak,active,flush=True)
    context.close()

    context=pw.chromium.launch_persistent_context(profile,**opts);configure(context)
    page=context.pages[0];page.goto(URL)
    open_panel(page)
    expect(page.locator('video')).to_have_count(1)
    menu(page).get_by_role('button',name='Remove your video').click()
    expect(page.locator('video')).to_have_count(0)
    page.reload();open_panel(page)
    expect(menu(page).get_by_role('button',name='Remove your video')).to_have_count(0)
    menu(page).get_by_label('Choose your own video').set_input_files(
        {'name':'broken.mp4','mimeType':'video/mp4','buffer':b'\0\0\0\x18ftypisom'})
    expect(page.locator('.video-toggle[data-status="failed"]')).to_have_count(1,timeout=45000)
    expect(page.locator('video')).to_have_count(0);page.wait_for_function('budget()[0]===0')
    print('Cold persistence, removal, immutable portable profile, malformed decoder fallback verified',flush=True)
    context.close()
