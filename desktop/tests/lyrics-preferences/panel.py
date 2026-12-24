"""What the suites of the lyrics panel share: opening it, its settings popover and its transport."""
import os
from playwright.sync_api import expect

BASE = os.getenv('SC_TEST_URL', 'http://127.0.0.1:1420')
URL = BASE + '/tests/lyrics-preferences/?lang='
EXECUTABLE = os.getenv('CHROMIUM') or None
NAMES = {
    'ru': dict(menu='Настройки текста и видео', words='По словам', restore='Вернуть исходный текст',
               other='Найти другой текст', close='Закрыть текст'),
    'en': dict(menu='Lyrics and video settings', words='Word by word', restore='Restore original',
               other='Find other lyrics', close='Close lyrics'),
}


class Panel:
    def __init__(self, context, page, lang='en'):
        self.page = page
        self.names = NAMES[lang]
        self.lang = lang
        context.route('**/*', lambda r: r.continue_() if r.request.url.startswith(BASE + '/') else r.abort())
        page.on('pageerror', lambda e: print('BROWSER ERROR:', e, flush=True))
        page.goto(URL + lang)

    def open(self):
        self.page.locator('[data-ui="player-bar"] button:has([data-ice-icon=lyrics])').click()

    def close(self):
        self.page.get_by_role('button', name=self.names['close'], exact=True).click()
        expect(self.page.locator('.lyric-line')).to_have_count(0)

    def menu(self):
        """Opens the popover if it is closed."""
        # One on its way out is still on the page for a moment.
        popover = self.page.get_by_role('dialog', name=self.names['menu']).and_(
            self.page.locator('[data-state="open"]'))
        if not popover.count():
            self.page.get_by_role('button', name=self.names['menu']).click()
        expect(popover).to_be_visible()
        return popover

    def close_menu(self):
        self.page.keyboard.press('Escape')
        expect(self.page.get_by_role('dialog', name=self.names['menu'])).to_have_count(0)

    def expect_words(self, on):
        """The text moves word by word, or the choice is off. Both need a text with word times."""
        switch = self.menu().get_by_role('switch', name=self.names['words'])
        expect(switch).to_have_attribute('aria-checked', str(on).lower(), timeout=3500)
        self.close_menu()
        words = self.page.locator('.lyric-w')
        expect(words.first).to_be_visible() if on else expect(words).to_have_count(0)

    def expect_no_choice(self, lines):
        """Without word times there is nothing to choose: lines light up whole, if they are timed."""
        expect(self.menu().get_by_role('switch', name=self.names['words'])).to_have_count(0)
        self.close_menu()
        expect(self.page.locator('.lyric-w')).to_have_count(0)
        expect(self.page.locator('.lyric-whole')).to_have_count(lines)

    def switch_words(self):
        self.menu().get_by_role('switch', name=self.names['words']).click()
        self.close_menu()

    def next(self):
        self.page.locator('button:has([data-ice-icon=next])').last.click()

    def choose_lrc(self, name, text):
        self.menu().locator('input[accept=".lrc"]').set_input_files(
            {'name': name, 'mimeType': 'text/plain', 'buffer': text})

    def line(self, text):
        return self.page.locator('.lyric-line').filter(has_text=text)
