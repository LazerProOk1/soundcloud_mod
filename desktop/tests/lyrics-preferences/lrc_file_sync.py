"""Real upload and transport with synthetic native IPC. See regression.py for invocation."""
import os
from playwright.sync_api import sync_playwright, expect

base = os.environ.get('SC_TEST_URL', 'http://127.0.0.1:1420')
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None)
    for lang in ('ru', 'en'):
        context = browser.new_context(viewport={'width': 1200, 'height': 850})
        context.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base + '/') else r.abort())
        page = context.new_page()
        page.goto(base + '/tests/lyrics-preferences/?lang=' + lang)
        page.locator('[data-ui="player-bar"] button:has(.lucide-mic-vocal)').click()
        # Observe only the native IPC boundary, not the parser, renderer or seek function.
        page.evaluate("""() => {
            const api = window.__TAURI_INTERNALS__;
            const invoke = api.invoke.bind(api);
            window.observedLyricSeeks = [];
            api.invoke = (command, args, ...rest) => {
              if (command === 'audio_seek') window.observedLyricSeeks.push(args.position);
              return invoke(command, args, ...rest);
            };
        }""")
        upload = page.locator('input[type=file]')
        upload.set_input_files({'name': 'chorus.lrc', 'mimeType': 'text/plain',
            'buffer': b'[00:02.00][00:08]Chorus\n[00:04]Bridge\n[offset:+250]'})
        chorus = page.locator('.lyric-line').filter(has_text='Chorus')
        expect(chorus).to_have_count(2)
        bridge = page.locator('.lyric-line').filter(has_text='Bridge')
        estimate = page.get_by_role('button', name='Анимация ≈' if lang == 'ru' else 'Animate ≈', exact=True)
        expect(estimate).to_be_visible()
        for row in (chorus.first, bridge, chorus.last):
            row.click()
        observed = page.evaluate('window.observedLyricSeeks')
        assert observed == [1.75, 3.75, 7.75], observed

        upload.set_input_files({'name': 'enhanced.lrc', 'mimeType': 'text/plain',
            'buffer': b'[offset:-250]\n[00:01.00]<00:01.25>One <00:02.00>two'})
        exact = page.get_by_role('button', name='По словам' if lang == 'ru' else 'Word by word', exact=True)
        expect(exact).to_have_attribute('aria-pressed', 'true')
        expect(estimate).to_have_count(0)
        expect(page.locator('.lyric-line .lyric-segment')).to_have_count(2)
        page.locator('.lyric-line').filter(has_text='One two').click()
        assert page.evaluate('window.observedLyricSeeks.at(-1)') == 1.25
        print(lang, 'refrain/bridge/refrain actual audio_seek =', observed,
              'enhanced exact segments = 2; seek = 1.25', flush=True)
        context.close()
    browser.close()
