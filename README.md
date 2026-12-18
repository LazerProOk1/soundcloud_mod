# Форма / Signal lab

Interactive project presentation for [SoundCloud Mod](https://github.com/LazerProOk1/soundcloud_mod). The `gh-pages` branch is the complete, buildless static site. It does not contain the desktop app. The waveform instrument and synthesized arpeggios are original illustrations, not recordings or SoundCloud streams. No accounts, analytics, external fonts or API calls.

## Run locally

From the site branch, run `python3 -m http.server 8000` and open http://127.0.0.1:8000/. Assets and links work at the project subpath as well. Choose a shape, drag it sideways or use the keyboard on Phase. Audio is off until explicitly enabled and stops when the document is hidden.

## Verify

Use Python Playwright and a local Chromium executable. Set `CHROMIUM` if it is not at /usr/bin/chromium. With the server running:

```sh
python3 .github/site-tests/smoke.py http://127.0.0.1:8000/
python3 .github/site-tests/interaction.py http://127.0.0.1:8000/
```

GitHub Pages source: branch `gh-pages`, folder `/(root)`. Published project path: `/soundcloud_mod/`.
