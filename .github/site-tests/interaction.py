"""Pointer movement changes the same phase as the keyboard range; rendering follows both."""
from playwright.sync_api import sync_playwright
import sys,os
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1024,'height':768},reduced_motion='reduce')
 page.goto(sys.argv[1]);page.wait_for_selector('#plot.rendered')
 el=page.locator('#plot');box=el.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
 before=el.screenshot(); phase=page.locator('#phase').input_value()
 page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+box['width']*.14,y,steps=6);page.mouse.up()
 assert phase!=page.locator('#phase').input_value(),'Dragging visible sculpture did not change phase'
 assert before!=el.screenshot(),'Phase changed without redrawing the plot'
 page.get_by_role('button',name='Спираль',exact=True).click()
 assert '3 : 2'==page.locator('#fig-ratio').inner_text()
 print('PASS: pointer scrubs phase and redraws figure, preset updates displayed frequency ratio')
 b.close()
