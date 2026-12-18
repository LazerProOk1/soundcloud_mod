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
    page.locator('[data-ui="player-bar"] button:has(.lucide-mic-vocal)').click()
    trigger=page.get_by_role('button',name='Video background',exact=True)
    expect(trigger).to_be_visible(timeout=5000)
    return trigger

def emit(page,event,payload=None):
    page.evaluate("""async ([e,p]) => (await import('/node_modules/.vite/deps/@tauri-apps_api_event.js')).emit(e,p)""",[event,payload])

def move(page,direction,title):
    page.locator(f'button:has(.lucide-skip-{direction})').last.click()
    expect(page.get_by_text(title,exact=True).last).to_be_visible()

with TemporaryDirectory() as td, sync_playwright() as pw:
    fixture=Path(td)/'test.mp4'
    subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=128x72:rate=15',
                    '-f','lavfi','-i','sine=frequency=440','-t','8','-c:v','libx264',
                    '-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',str(fixture)],check=True)
    profile=str(Path(td)/'profile')
    opts=dict(executable_path=os.getenv('CHROMIUM') or None,viewport={'width':1200,'height':820})
    context=pw.chromium.launch_persistent_context(profile,**opts); configure(context)
    page=context.pages[0]; page.goto(URL)
    page.evaluate("""async()=>{const {useSettingsStore}=await import('/src/stores/settings.ts');
    useSettingsStore.setState({lyricsVisualizer:true})}""")
    canvas=page.locator('div[style*="min(56vh"] > canvas')
    trigger=open_panel(page); expect(canvas).to_have_count(1); trigger.click()
    togg=page.get_by_role('checkbox',name='Enable video backgrounds')
    picker=page.get_by_label('Choose video file')
    detach=page.get_by_role('button',name='Detach video')
    video=page.locator('video')
    expect(togg).not_to_be_checked()
    expect(video).to_have_count(0)
    for name,payload in [('fake.mp4',b'not a video'),('real-wrong.txt',fixture.read_bytes())]:
        picker.set_input_files({'name':name,'mimeType':'video/mp4','buffer':payload})
        expect(page.get_by_text('Choose a valid MP4 or WebM video.')).to_be_visible()
        expect(detach).to_have_count(0)
    snap="""async()=>{const {exportedAt,...payload}=(await import('/src/lib/backup.ts')).createProfileBackup();return JSON.stringify(payload)}"""
    first=page.evaluate(snap)
    picker.set_input_files(str(fixture))
    expect(detach).to_be_visible(); expect(video).to_have_count(0)
    togg.check()
    visible=page.locator('.local-lyrics-video[data-visible="true"]')
    expect(visible).to_have_count(1)
    expect(canvas).to_have_count(0)
    page.wait_for_function("document.querySelector('video')?.currentTime>.15")
    assert video.evaluate('(v)=>v.muted&&v.volume===0&&!v.controls&&!v.loop&&v.videoWidth===128')
    page.get_by_role('slider',name='Background darkness').fill('87')
    assert float(visible.evaluate("(el)=>getComputedStyle(el).getPropertyValue('--lyrics-video-darkness')"))==.87
    assert page.evaluate(snap)==first
    output=os.getenv('SC_VIDEO_SCREENSHOT')
    if output: page.screenshot(path=output)
    page.set_viewport_size({'width':800,'height':470})
    menu=page.get_by_role('group',name='Video background').bounding_box()
    assert menu and 0<=menu['x'] and menu['x']+menu['width']<=800 and menu['y']+menu['height']<=470
    if output: page.screenshot(path=output.replace('.png','-compact.png'))
    page.set_viewport_size({'width':1200,'height':820})
    trigger.click()
    page.locator('.lyric-line').filter(has_text='Second line').first.click()
    page.wait_for_function("document.querySelector('video')?.currentTime>=3.8")
    emit(page,'media:pause'); page.wait_for_function("document.querySelector('video')?.paused")
    paused=video.evaluate('(v)=>v.currentTime')
    page.wait_for_timeout(340)  # two samples test no advancement while paused
    assert abs(video.evaluate('(v)=>v.currentTime')-paused)<.03
    emit(page,'media:play'); page.wait_for_function("!document.querySelector('video')?.paused")
    emit(page,'media:seek',12)
    expect(visible).to_have_count(0)
    expect(canvas).to_have_count(1)
    trigger.click()
    page.get_by_role('combobox',name='Video timing').select_option('loop')
    expect(visible).to_have_count(1)
    assert video.evaluate('(v)=>v.loop&&v.muted')
    with page.expect_file_chooser() as wait:
        page.get_by_text('Choose video file',exact=True).click()
    move(page,'forward','Line B')
    assert not wait.value.element.evaluate('(input)=>input.isConnected'), 'Picker leaked across track identity'
    expect(video).to_have_count(0)
    page.wait_for_function('budget()[0]===0')
    emit(page,'media:seek',0); move(page,'back','Line A')
    expect(video).to_have_count(1)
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
    page.evaluate("""()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
      document.dispatchEvent(new Event('visibilitychange'))}""")
    expect(video).to_have_count(0)
    page.evaluate("""()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'))}""")
    expect(video).to_have_count(1)
    page.get_by_role('button',name='Comments',exact=True).click()
    expect(video).to_have_count(0)
    page.get_by_role('button',name='Lyrics',exact=True).click(); expect(video).to_have_count(1)
    page.keyboard.press('Escape')
    expect(video).to_have_count(0);page.wait_for_function('budget()[0]===0')
    active,made,ended,peak=page.evaluate('budget()')
    assert active==0 and made>=8 and ended==made and peak==1
    print('Video budget: created, revoked, peak, after close:',made,ended,peak,active,flush=True)
    context.close()

    context=pw.chromium.launch_persistent_context(profile,**opts);configure(context)
    page=context.pages[0];page.goto(URL)
    open_panel(page).click()
    expect(page.get_by_role('checkbox',name='Enable video backgrounds')).to_be_checked()
    expect(page.get_by_role('combobox',name='Video timing')).to_have_value('loop')
    expect(page.locator('video')).to_have_count(1)
    page.get_by_role('button',name='Detach video').click()
    expect(page.locator('video')).to_have_count(0)
    page.reload();open_panel(page).click()
    expect(page.get_by_role('button',name='Detach video')).to_have_count(0)
    page.get_by_label('Choose video file').set_input_files(
        {'name':'broken.mp4','mimeType':'video/mp4','buffer':b'\0\0\0\x18ftypisom'})
    expect(page.get_by_text('This video could not play on this desktop. The artwork is shown instead.')).to_be_visible()
    expect(page.get_by_role('checkbox',name='Enable video backgrounds')).to_be_checked()
    expect(page.locator('video')).to_have_count(0);page.wait_for_function('budget()[0]===0')
    print('Cold persistence, detach, immutable portable profile, malformed decoder fallback verified',flush=True)
    context.close()
