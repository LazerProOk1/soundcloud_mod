"""Additional migration/isolation and stale-result checks. Same invocation as regression.py."""
import json
from playwright.sync_api import sync_playwright, expect
from panel import EXECUTABLE, Panel

KEY = '__sc_store_sc-settings'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=EXECUTABLE)
    for version in (21, 22):
        context = browser.new_context(viewport={'width': 1200, 'height': 850}, reduced_motion='reduce')
        seed = json.dumps({'state': {'lyricsWordMode': False, 'lyricsVisualizer': False,
                    'crossfadeKeepAlbums': False, 'uiScale': 95, 'language': 'en',
                    'audioCacheLimitMB': 1024}, 'version': version})
        context.add_init_script('if (!localStorage.getItem(%s)) localStorage.setItem(%s,%s)'
                                % (json.dumps(KEY), json.dumps(KEY), json.dumps(seed)))
        page = context.new_page()
        panel = Panel(context, page)
        panel.open()
        # The choice of an old profile outlives the new default.
        panel.expect_words(False)
        panel.switch_words()
        panel.expect_words(True)
        saved = page.evaluate('(k)=>JSON.parse(localStorage.getItem(k)).state', KEY)
        assert saved['lyricsWordMode'] is True and saved['crossfadeKeepAlbums'] is False
        assert saved['uiScale'] == 95
        # A manual lookup on the current song must not demote animation or leak source lines.
        panel.menu().get_by_role('button', name=panel.names['other']).click()
        # The title alone is enough: the song is of another artist.
        page.get_by_role('combobox', name='Song title').fill('Replacement')
        page.get_by_role('option', name='Someone Else').click()
        expect(panel.line('Replacement verse')).to_be_visible()
        panel.expect_words(True)
        # Delay only the external File API. The stale promise resolves after Next.
        page.evaluate('''() => { const read=File.prototype.text; File.prototype.text=async function() {
          await new Promise(resolve=>window.releaseTestFile=resolve); return read.call(this); }; }''')
        panel.choose_lrc('old.lrc', b'[00:00.00]Late result from A')
        page.wait_for_function('!!window.releaseTestFile')
        panel.next()
        expect(page.get_by_text('Line B',exact=True).last).to_be_visible()
        page.evaluate('window.releaseTestFile()')
        expect(panel.line('First line')).to_be_visible()
        expect(page.get_by_text('Late result from A')).to_have_count(0)
        panel.expect_words(True)
        # Check the whole settings payload, not a few exemplar keys, through rapid changes.
        panel.next()
        panel.next()
        expect(page.get_by_text('Plain lyrics')).to_be_visible()
        final = page.evaluate('(k)=>JSON.parse(localStorage.getItem(k)).state', KEY)
        assert final == saved, (set(final) ^ set(saved), 'a track transition modified other settings')
        print('legacy v%s: choice kept, %s unchanged preferences, stale file isolation and search passed'
              % (version,len(saved)), flush=True)
        context.close()
    browser.close()
