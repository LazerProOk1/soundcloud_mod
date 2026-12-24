"""Save the pictures of the installers. Needs `vite` of this folder on :1420, Playwright and a Mac (sips).

    python3 installer-art/render.py
"""

import pathlib
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

TAURI = pathlib.Path(__file__).resolve().parents[1] / 'src-tauri'
# part: size on the page, scale of the file. 144 dots per inch keep Finder sharp on a Retina screen;
# the installer takes only plain BMP, and 1.5 is the usual scale of a Windows laptop.
PARTS = {
    'dmg': (720, 440, 2, TAURI / 'dmg/background.jpg', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '90', '-s', 'dpiWidth', '144', '-s', 'dpiHeight', '144']),
    'sidebar': (191, 362, 1.5, TAURI / 'nsis/sidebar.bmp', ['-s', 'format', 'bmp']),
    'header': (175, 66, 1.5, TAURI / 'nsis/header.bmp', ['-s', 'format', 'bmp']),
}

with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    browser = p.chromium.launch(args=['--use-angle=metal'])
    for part, (width, height, scale, target, options) in PARTS.items():
        page = browser.new_page(viewport={'width': width, 'height': height}, device_scale_factor=scale * 2)
        page.goto(f'http://127.0.0.1:1420/installer-art/index.html?part={part}')
        page.wait_for_function('window.ready')
        shot = pathlib.Path(tmp) / f'{part}.png'
        page.screenshot(path=shot)
        size = [str(round(height * scale)), str(round(width * scale))]
        subprocess.run(['sips', '-z', *size, shot], check=True, stdout=subprocess.DEVNULL)
        target.parent.mkdir(exist_ok=True)
        subprocess.run(['sips', *options, shot, '--out', target], check=True, stdout=subprocess.DEVNULL)
        print(target.relative_to(TAURI), target.stat().st_size)
    browser.close()
