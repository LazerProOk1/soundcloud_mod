"""Lyrics put where the voice is: they stand still till it is heard, and then all go by words."""
import json
from playwright.sync_api import sync_playwright, expect
from panel import EXECUTABLE, Panel

TEXT = dict(source='lrclib', plain=None, synced=[
    dict(time=0, text='First line'), dict(time=2, text='Badly heard line'), dict(time=20, text='Last line')])
WORDS = [dict(text='First ', start=0, end=0.4), dict(text='line', start=0.4, end=1)]
PLACE = dict(text=0, pace=1, lines=[
    dict(time=0.2, byText=0.2, words=WORDS), dict(time=2, byText=2, words=[]), dict(time=20, byText=20, words=[])],
    again=[])
# The end of the song has the first line once more, and the text does not say so.
MORE = dict(PLACE, again=[dict(line=0, time=25, byText=25, words=WORDS)])


def opened(browser, voice, text=TEXT, place=None, early=None, motion='reduce'):
    context = browser.new_context(viewport={'width': 1200, 'height': 850}, reduced_motion=motion)
    context.add_init_script('window.testText = %s; window.testVoice = %s; window.testPlace = %s; window.testEarly = %s' %
                            tuple(json.dumps(x) for x in (text, voice, place, early)))
    page = context.new_page()
    panel = Panel(context, page)
    panel.open()
    return page


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=EXECUTABLE)

    page = opened(browser, dict(place=PLACE, other=False))
    text = page.locator('.lyrics-scroll')
    expect(text).to_have_attribute('data-still', 'true')
    expect(text.locator('.lyric-line[data-state="active"]')).to_have_count(0)
    # Every line goes by words, also the two that were not heard.
    expect(text.locator('.lyric-w')).to_have_count(7, timeout=5000)
    expect(text.locator('.lyric-whole')).to_have_count(0)
    expect(text).not_to_have_attribute('data-still', 'true')
    expect(text.locator('.lyric-line[data-state="active"]')).to_have_count(1)

    # The beginning of the song tells the place before the whole of it is heard; the rest comes later.
    page = opened(browser, dict(place=MORE, other=False), early=[20, PLACE])
    expect(page.locator('.lyrics-scroll .lyric-w')).to_have_count(7, timeout=1200)
    expect(page.locator('.lyrics-scroll')).not_to_have_attribute('data-still', 'true')
    expect(page.locator('.lyrics-scroll .lyric-w')).to_have_count(9, timeout=5000)

    # A place that was set before the voice was heard gives way to it, and the panel leaves it there.
    page = opened(browser, dict(place=PLACE, other=False), dict(TEXT, chosen=True), dict(lyricsOffset=-9.3))
    expect(page.locator('.lyrics-scroll .lyric-w')).to_have_count(7, timeout=8000)
    page.get_by_role('button', name='Match to the voice').click()
    tuner = page.locator('.lyrics-tuner')
    expect(tuner.get_by_role('group', name='Shift')).to_contain_text('0.0')
    tuner.get_by_role('button', name='Later').click()
    expect(tuner.get_by_role('group', name='Shift')).to_contain_text('+0.')
    tuner.get_by_role('button', name='Auto').click()
    expect(tuner.get_by_role('status')).to_contain_text('already follow the voice')
    expect(tuner.get_by_role('group', name='Shift')).to_contain_text('0.0')

    # Light runs over the text while it waits, unless the listener wants no motion.
    page = opened(browser, dict(place=PLACE, other=False), motion='no-preference')
    lit = "document.querySelector('.lyrics-scroll[data-still] .lyric-line')?.getAnimations().length > 0"
    page.wait_for_function(lit, timeout=1200)

    # Moved by hand over the lines of an earlier listening: the new ones take their place.
    old = dict(TEXT, voice=dict(by=1, lines=[dict(time=9, text='First line')]))
    page = opened(browser, dict(place=PLACE, other=False), old, dict(lyricsOffset=6))
    expect(page.locator('.lyrics-scroll .lyric-w')).to_have_count(7, timeout=8000)

    # The voice says nothing: the lines go as the text has them.
    page = opened(browser, dict(place=None, other=False))
    text = page.locator('.lyrics-scroll')
    expect(text).to_have_attribute('data-still', 'true')
    expect(text.locator('.lyric-line[data-state="active"]')).to_have_count(1, timeout=8000)
    expect(text.locator('.lyric-whole')).to_have_count(3)

    # Other words are sung in this recording: nothing lights up.
    page = opened(browser, dict(place=None, other=True))
    expect(page.get_by_text('Badly heard line')).to_be_visible()
    expect(page.locator('.lyric-line')).to_have_count(0, timeout=8000)
    expect(page.get_by_text('Badly heard line')).to_be_visible()
    print('voice: still text, early words, words in every line, stored places, a foreign text passed', flush=True)
    browser.close()
