"""The panel that moves the text: each press tries another place, every change can be taken back."""
import json
from playwright.sync_api import sync_playwright, expect
from panel import EXECUTABLE, Panel

PLACES = [dict(shift=1, pace=1, score=3, trust='guess'), dict(shift=-2, pace=1.25, score=2, trust='guess')]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=EXECUTABLE)
    context = browser.new_context(viewport={'width': 1200, 'height': 850}, reduced_motion='reduce')
    context.add_init_script('window.testPlaces = %s' % json.dumps(PLACES))
    page = context.new_page()
    panel = Panel(context, page)
    panel.open()
    page.get_by_role('button', name='Match to the voice').click()
    tuner = page.locator('.lyrics-tuner')
    status = tuner.get_by_role('status')
    auto = tuner.get_by_role('button', name='Auto')
    undo = tuner.get_by_role('button', name='Undo')

    def stands(shift, speed):
        expect(tuner.get_by_role('group', name='Shift')).to_contain_text(shift)
        expect(tuner.get_by_role('group', name='Speed')).to_contain_text(speed)

    # Opening the panel moves nothing on a mere guess.
    expect(status).to_contain_text('Press Auto')
    stands('0.0', '×1.00')
    expect(undo).to_have_count(0)
    auto.click()
    expect(status).to_contain_text('Option 1 of 2', timeout=8000)
    stands('+1.0', '×1.00')
    auto.click()
    expect(status).to_contain_text('Option 2 of 2')
    stands('-2.0', '×0.80')
    # Two steps of the speed and one of the shift are one change.
    tuner.get_by_role('button', name='Faster').click()
    tuner.get_by_role('button', name='Faster').click()
    tuner.get_by_role('button', name='Later').click()
    expect(tuner.get_by_role('group', name='Speed')).to_contain_text('×0.81')
    undo.click()
    stands('-2.0', '×0.80')
    undo.click()
    stands('+1.0', '×1.00')
    undo.click()
    stands('0.0', '×1.00')
    expect(undo).to_have_count(0)
    # No server answers here: there is nothing else to show, and the text stays.
    tuner.get_by_role('button', name='Other lyrics').click()
    expect(status).to_contain_text('no other lyrics', timeout=8000)
    expect(panel.line('First line')).to_be_visible()
    print('tuner: options, speed, undo and other lyrics passed', flush=True)
    browser.close()
