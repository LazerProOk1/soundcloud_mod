"""Relaunch an actual browser process using only a temporary synthetic disk profile."""
import os
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

BASE = os.getenv('SC_TEST_URL', 'http://127.0.0.1:1420')
with TemporaryDirectory() as profile_a, TemporaryDirectory() as profile_b, sync_playwright() as pw:
    for folder, expected, mutate in ((profile_a, False, True), (profile_b, False, False),
                                      (profile_a, True, False)):
        context = pw.chromium.launch_persistent_context(folder, executable_path=os.getenv('CHROMIUM') or None)
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(BASE+'/') else route.abort())
        page = context.pages[0]
        page.goto(BASE + '/tests/lyrics-preferences/?lang=en')
        page.locator('[data-ui="player-bar"] button:has(.lucide-mic-vocal)').click()
        toggle = page.get_by_role('button',name='Animate ≈', exact=True)
        expect(toggle).to_have_attribute('aria-pressed', str(expected).lower())
        if mutate:
            toggle.click()
            expect(toggle).to_have_attribute('aria-pressed', 'true')
        context.close()
    print('3 cold Chromium processes: profile A opted in, separate B defaulted off, A restored on')
