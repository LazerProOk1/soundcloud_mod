"""Real upload and transport with synthetic native IPC. See regression.py for invocation."""
from playwright.sync_api import sync_playwright, expect
from panel import EXECUTABLE, Panel

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=EXECUTABLE)
    for lang in ('ru', 'en'):
        context = browser.new_context(viewport={'width': 1200, 'height': 850})
        page = context.new_page()
        panel = Panel(context, page, lang)
        panel.open()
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
        panel.choose_lrc('chorus.lrc', b'[00:02.00][00:08]Chorus\n[00:04]Bridge\n[offset:+250]')
        chorus = panel.line('Chorus')
        expect(chorus).to_have_count(2)
        for row in (chorus.first, panel.line('Bridge'), chorus.last):
            row.click()
        observed = page.evaluate('window.observedLyricSeeks')
        assert observed == [1.75, 3.75, 7.75], observed

        panel.choose_lrc('enhanced.lrc', b'[offset:-250]\n[00:01.00]<00:01.25>One <00:02.00>two')
        expect(page.locator('.lyric-line .lyric-segment')).to_have_count(2)
        panel.expect_words(True)
        panel.line('One two').click()
        assert page.evaluate('window.observedLyricSeeks.at(-1)') == 1.25
        print(lang, 'refrain/bridge/refrain actual audio_seek =', observed,
              'enhanced exact segments = 2; seek = 1.25', flush=True)
        context.close()
    browser.close()
