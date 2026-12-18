"""Run: python qa/smoke.py http://localhost:8769/soundcloud_mod/"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
base=sys.argv[1]
def check(page):
    assert page.get_by_role('heading',level=1).count()==1, 'Interactive landing not published'
    assert page.get_by_role('link', name='Скачать приложение').get_attribute('href')=='#download'
    assert page.get_by_role('button',name='Включить звук').get_attribute('aria-pressed')=='false'
    b=page.get_by_role('button',name='Включить звук')
    b.click(); assert page.get_by_role('button',name='Выключить звук').get_attribute('aria-pressed')=='true'; page.get_by_role('button',name='Выключить звук').click()
    key=page.get_by_role('button', name='Спираль', exact=True); key.click()
    assert key.get_attribute('aria-pressed')=='true'
    val=page.get_by_label('Фаза волны'); val.focus(); before=val.input_value(); val.press('ArrowRight'); assert val.input_value()!=before
    assert page.locator('#phase-value').inner_text().endswith('°')
    page.get_by_role('button',name='Очередь',exact=True).click()
    assert page.locator('#feature-detail').get_by_role('heading').is_visible()
    page.get_by_role('link',name='Скачать приложение').click()
    assert page.url.endswith('#download'); assert page.locator('#download').is_visible()
    assert page.get_by_role('link', name='Windows',exact=False).count()>=1
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM','/usr/bin/chromium'), args=['--no-sandbox'])
    for w,h in [(1440,920),(390,844),(320,740)]:
        pg=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,reduced_motion='reduce')
        errors=[]; broken=[]; badnet=[]
        pg.on('pageerror',lambda e: errors.append(str(e)))
        pg.on('response', lambda r: broken.append((r.status,r.url)) if r.status>=400 else None)
        pg.on('request',lambda r: badnet.append(r.url) if not r.url.startswith(base.split('#')[0]) and not r.url.startswith('data:') else None)
        pg.goto(base,wait_until='networkidle')
        check(pg)
        assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'sideways overflow {w}'
        pg.goto(base+'#instrument',wait_until='networkidle')
        assert pg.locator('#instrument').is_visible()
        if __import__('os').environ.get('SCREENSHOTS'):
            pg.goto(base,wait_until='networkidle');pg.screenshot(path=f'screen-{w}.png',full_page=True)
        assert not errors,(w,errors);assert not broken,(w,broken);assert not badnet,(w,badnet)
        print(f'{w}px: presets, Web Audio start/stop, keyboard range, independent feature selector, downloads anchor, deep link, no overflow/errors/external requests PASS')
        pg.close()
    browser.close()
