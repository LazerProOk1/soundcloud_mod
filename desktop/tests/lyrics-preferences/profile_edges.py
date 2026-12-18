"""Additional migration/isolation and stale-result checks. Same invocation as regression.py."""
import json
import os
from playwright.sync_api import sync_playwright, expect

BASE = os.getenv('SC_TEST_URL', 'http://127.0.0.1:1420')
KEY = '__sc_store_sc-settings'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None)
    for version in (21, 22):
        context = browser.new_context(viewport={'width': 1200, 'height': 850}, reduced_motion='reduce')
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(BASE+'/') else route.abort())
        seed = json.dumps({'state': {'lyricsWordMode': False, 'lyricsVisualizer': False,
                    'crossfadeKeepAlbums': False, 'uiScale': 95, 'language': 'en',
                    'audioCacheLimitMB': 1024}, 'version': version})
        context.add_init_script('if (!localStorage.getItem(%s)) localStorage.setItem(%s,%s)'
                                % (json.dumps(KEY), json.dumps(KEY), json.dumps(seed)))
        page = context.new_page()
        page.goto(BASE + '/tests/lyrics-preferences/?lang=en')
        page.locator('[data-ui="player-bar"] button:has(.lucide-mic-vocal)').click()
        toggle = page.get_by_role('button',name='Animate ≈', exact=True)
        expect(toggle).to_have_attribute('aria-pressed','false')
        toggle.click()
        expect(toggle).to_have_attribute('aria-pressed','true')
        saved = page.evaluate('(k)=>JSON.parse(localStorage.getItem(k)).state', KEY)
        assert saved['lyricsWordMode'] is False and saved['crossfadeKeepAlbums'] is False
        assert saved['lyricsApproximateTiming'] is True and saved['uiScale'] == 95
        # A manual lookup on the current song must not demote animation or leak source lines.
        page.get_by_role('button',name='Manual search').click()
        page.get_by_placeholder('Title').fill('Replacement')
        page.get_by_role('button',name='Search', exact=True).click()
        expect(page.locator('.lyric-line').filter(has_text='Replacement verse')).to_be_visible()
        expect(toggle).to_have_attribute('aria-pressed','true')
        # Delay only the external File API. The stale promise resolves after Next.
        page.evaluate('''() => { const read=File.prototype.text; File.prototype.text=async function() {
          await new Promise(resolve=>window.releaseTestFile=resolve); return read.call(this); }; }''')
        page.locator('input[type=file]').set_input_files({
            'name':'old.lrc','mimeType':'text/plain','buffer':b'[00:00.00]Late result from A'})
        page.wait_for_function('!!window.releaseTestFile')
        page.locator('button:has(.lucide-skip-forward)').last.click()
        expect(page.get_by_text('Line B',exact=True).last).to_be_visible()
        page.evaluate('window.releaseTestFile()')
        expect(page.locator('.lyric-line').filter(has_text='First line')).to_be_visible()
        expect(page.get_by_text('Late result from A')).to_have_count(0)
        expect(toggle).to_have_attribute('aria-pressed','true')
        # Check the whole settings payload, not a few exemplar keys, through rapid changes.
        page.locator('button:has(.lucide-skip-forward)').last.click()
        page.locator('button:has(.lucide-skip-forward)').last.click()
        expect(page.get_by_text('Plain lyrics')).to_be_visible()
        final = page.evaluate('(k)=>JSON.parse(localStorage.getItem(k)).state', KEY)
        assert final == saved, (set(final) ^ set(saved), 'a track transition modified other settings')
        print('legacy v%s: opt-in, %s unchanged preferences, stale file isolation and search passed'
              % (version,len(saved)), flush=True)
        context.close()
    browser.close()
