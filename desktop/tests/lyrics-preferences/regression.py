"""Run against the Vite dev server (python -m pip install playwright; playwright install chromium).
Set SC_TEST_URL or CHROMIUM to override the dev server URL or browser executable."""
import os
from playwright.sync_api import sync_playwright, expect

URL = os.getenv('SC_TEST_URL', 'http://127.0.0.1:1420') + '/tests/lyrics-preferences/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None)
    for lang in ('ru', 'en'):
        context = browser.new_context(viewport={'width': 1200, 'height': 850})
        page = context.new_page()
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(URL.split('/tests/')[0]+'/') else route.abort())
        page.on('pageerror', lambda e: print('BROWSER ERROR:', e, flush=True))
        page.goto(URL+'?lang='+lang)
        def open_panel():
            page.locator('[data-ui="player-bar"] button:has(.lucide-mic-vocal)').click()
        def next_track():
            page.locator('button:has(.lucide-skip-forward)').last.click()
        def expect_pressed(button, enabled):
            expect(button).to_have_attribute('aria-pressed', str(enabled).lower(), timeout=3500)
        estimate = page.get_by_role('button', name='Анимация ≈' if lang=='ru' else 'Animate ≈', exact=True)
        words = page.get_by_role('button', name='По словам' if lang=='ru' else 'Word by word', exact=True)
        open_panel()
        expect_pressed(estimate,False)
        estimate.click()
        expect_pressed(estimate,True)
        expect(page.locator('.lyric-w').first).to_be_visible()
        next_track()
        expect(page.get_by_text('Line B', exact=True).last).to_be_visible()
        print(lang, 'manual Next: expected pressed=true; observed', estimate.get_attribute('aria-pressed'), flush=True)
        expect_pressed(estimate,True)
        expect(page.locator('.lyric-w').first).to_be_visible()
        page.locator('.lyric-line').filter(has_text='Second line').click()
        page.wait_for_function('window.testSeekCount > 0')
        expect_pressed(estimate,True)
        page.keyboard.press('Escape')
        expect(estimate).to_have_count(0)
        open_panel()
        expect_pressed(estimate,True)
        # Native end event through the audio.ts event listener, not a call to next().
        page.evaluate('window.testNativeEnded()')
        expect(page.get_by_text('Instrumental', exact=True).last).to_be_visible()
        expect(estimate).to_have_count(0)
        next_track()
        expect(page.get_by_text('Plain lyrics')).to_be_visible()
        expect(estimate).to_have_count(0)
        next_track()
        expect_pressed(words,True)
        words.click()
        expect_pressed(words,False)
        next_track()
        expect_pressed(estimate,True)
        # Local and provider lines are per-track; motion preference isn't.
        page.locator('input[type=file]').set_input_files({'name':'test.lrc','mimeType':'text/plain','buffer':b'[00:00.00]Local line\n[00:04.00]Local two'})
        expect(page.locator('.lyric-line').filter(has_text='Local line')).to_be_visible()
        expect_pressed(estimate,True)
        page.get_by_role('button',name='Вернуть исходный текст' if lang=='ru' else 'Restore original').click()
        expect_pressed(estimate,True)
        # Restart WebView with same origin storage; no login or remotely loaded content.
        page.reload()
        open_panel()
        expect_pressed(estimate,True)
        estimate.click()
        expect_pressed(estimate,False)
        next_track()
        expect_pressed(estimate,False)
        context.close()
    browser.close()
