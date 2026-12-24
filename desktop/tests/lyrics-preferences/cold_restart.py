"""Relaunch an actual browser process using only a temporary synthetic disk profile."""
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from panel import EXECUTABLE, Panel

with TemporaryDirectory() as profile_a, TemporaryDirectory() as profile_b, sync_playwright() as pw:
    for folder, expected, mutate in ((profile_a, True, True), (profile_b, True, False),
                                      (profile_a, False, False)):
        context = pw.chromium.launch_persistent_context(folder, executable_path=EXECUTABLE)
        panel = Panel(context, context.pages[0])
        panel.open()
        panel.expect_words(expected)
        if mutate:
            panel.switch_words()
            panel.expect_words(False)
        context.close()
    print('3 cold Chromium processes: profile A opted out, separate B kept the default, A stayed off')
