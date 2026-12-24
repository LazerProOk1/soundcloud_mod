"""Run against the Vite dev server (python -m pip install playwright; playwright install chromium).
Set SC_TEST_URL or CHROMIUM to override the dev server URL or browser executable; name a language
(ru, en) to run only that half."""
import sys
from playwright.sync_api import sync_playwright, expect
from panel import EXECUTABLE, Panel

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=EXECUTABLE)
    for lang in sys.argv[1:] or ('ru', 'en'):
        context = browser.new_context(viewport={'width': 1200, 'height': 850})
        page = context.new_page()
        panel = Panel(context, page, lang)
        panel.open()
        # Word by word is the default, and turning it off holds on every following track.
        panel.expect_words(True)
        panel.switch_words()
        panel.expect_words(False)
        panel.next()
        expect(page.get_by_text('Line B', exact=True).last).to_be_visible()
        panel.expect_words(False)
        panel.switch_words()
        panel.expect_words(True)
        panel.line('Second line').click()
        page.wait_for_function('window.testSeekCount > 0')
        panel.expect_words(True)
        # Escape closes the popover alone, not the panel under it.
        panel.menu()
        panel.close_menu()
        expect(page.locator('.lyric-line').first).to_be_visible()
        panel.close()
        panel.open()
        panel.expect_words(True)
        # Native end event through the audio.ts event listener, not a call to next().
        page.evaluate('window.testNativeEnded()')
        expect(page.get_by_text('Instrumental', exact=True).last).to_be_visible()
        panel.expect_no_choice(lines=0)
        panel.next()
        expect(page.get_by_text('Plain lyrics')).to_be_visible()
        panel.expect_no_choice(lines=0)
        # Times of the source itself: every word is there once, the drawn-out one in letters.
        panel.next()
        panel.expect_words(True)
        expect(page.locator('.lyric-w')).to_have_text(['One', 'two', 'Three'])
        assert page.locator('.lyric-w').first.locator('.lyric-letter').count() == 3
        panel.next()
        panel.expect_words(True)
        # Local and provider lines are per-track; the way they move isn't.
        panel.choose_lrc('test.lrc', b'[00:00.00]Local line\n[00:04.00]Local two')
        expect(panel.line('Local line')).to_be_visible()
        panel.expect_no_choice(lines=2)
        panel.menu().get_by_role('button', name=panel.names['restore']).click()
        expect(panel.line('First line')).to_be_visible()
        panel.close_menu()
        panel.expect_words(True)
        # Restart WebView with same origin storage; no login or remotely loaded content.
        panel.switch_words()
        page.reload()
        panel.open()
        panel.expect_words(False)
        print(lang, 'word mode: on by default, kept across tracks, files and a restart', flush=True)
        context.close()
    browser.close()
