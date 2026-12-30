<div align="center">

<img src="docs/banner-en.webp" alt="Three windows of SoundCloud Mod, each lit by the cover of the song it plays" width="100%" />

<h1>SoundCloud Mod</h1>

An unofficial SoundCloud app for your computer.<br/>
Free, no ads, and the lyrics light up word by word.

<a href="https://github.com/LazerProOk1/soundcloud_mod/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/en/windows-dark.webp" /><img src="docs/readme/en/windows.webp" alt="Download for Windows 10 and 11" height="58" /></picture></a>&nbsp;
<a href="https://github.com/LazerProOk1/soundcloud_mod/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/en/macos-dark.webp" /><img src="docs/readme/en/macos.webp" alt="Download for macOS 13 and newer" height="58" /></picture></a>&nbsp;
<a href="https://github.com/LazerProOk1/soundcloud_mod/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/en/linux-dark.webp" /><img src="docs/readme/en/linux.webp" alt="Download for Linux: AppImage, deb, rpm" height="58" /></picture></a>

[Which file do I need?](#install) · [Questions](#questions) · [Report a problem](https://github.com/LazerProOk1/soundcloud_mod/issues)

**SoundCloud на ПК, по-русски.** Неофициальное приложение SoundCloud для Windows, macOS и Linux:<br/>
работает в России без VPN, бесплатно, без рекламы, с текстами песен и музыкой без интернета.<br/>
[Описание и установка на русском](README.ru.md) · [Скачать](https://github.com/LazerProOk1/soundcloud_mod/releases/latest) · [Сайт](https://lazerprook1.github.io/soundcloud_mod/)

</div>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/en/lyrics.webp" />
  <img src="docs/screenshots/en/lyrics-film.webp" alt="A song plays, and its words light up one after another" width="100%" />
</picture>

## Lyrics that follow the voice

Words light up as they are sung, long notes move through the letters, and backing vocals sit apart from the main line.

Many songs only come with the time of each line, or with lyrics that drift from the recording. For those there is a
voice model. It listens to the song on your own computer, finds each word and puts it in its place, in sped-up, slowed
and cut versions too. It is off until you turn it on in the settings, takes 260 MB, and understands English and Russian.

<img src="docs/readme/en/lyrics.webp" alt="Out of 160 songs, words light up one by one in 53 with the model off and in 146 with it on; lines sit right on the voice in 95 and in 142" width="100%" />

<sub>Songs out of 160 picked at random, measured by the author on version 2.1. “Right on the voice” means within half a
second. The model itself decided where the voice is. It was checked separately on 43 songs with known word times: it
finds 92% of the words, and 94% of those are right to within a third of a second.</sub>

Wrong lyrics? Open the list. Each version found shows the line that should be sung right now, so the right one is easy
to tell by ear.

## Every song has its own light

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/en/home.webp" />
  <img src="docs/screenshots/en/tour.webp" alt="Songs change, and the colour of the whole window changes with the cover" width="100%" />
</picture>

The window takes its colours from a cover: the one that is playing, or the one whose page you opened.

## What's inside

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/en/catalog.webp" alt="Discover page" /></td>
    <td width="50%"><img src="docs/screenshots/en/liked.webp" alt="Liked tracks" /></td>
  </tr>
  <tr>
    <td valign="top"><b>Discover.</b> New releases, what is popular by genre, music by year and picks based on your likes.</td>
    <td valign="top"><b>Likes.</b> A ring of covers, a filter by artist, and one button that saves all of them to disk.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/en/stats.webp" alt="Listening history" /></td>
    <td><img src="docs/screenshots/en/equalizer.webp" alt="Equalizer" /></td>
  </tr>
  <tr>
    <td valign="top"><b>History.</b> Your minutes for a week, a month, a year and all time, and your top artists and songs.</td>
    <td valign="top"><b>Equalizer.</b> Ten bands on one curve, built-in presets and your own, with the live sound behind it.</td>
  </tr>
</table>

- **My Wave.** Endless music for your taste: Focus, Energy, Chill, Night, Workout, familiar songs or discoveries. Tell it
  once that you don't like an artist, and it won't play them on its own again.
- **Offline.** Download all your likes and listen without a connection. Songs you have played stay on disk too, up to
  1 GB by default.
- **Playlists.** Change the title, cover and order, remove duplicates, undo. The changes go to SoundCloud, sometimes with
  a delay.
- **Import** from Spotify and Yandex Music by link, from VK and Apple Music as a plain list.
- **Sound.** Smooth transitions, one loudness for quiet and loud songs, skipped silence, speed, and a sleep timer that
  fades out at the end.
- **Backgrounds.** Eight live ones in the colours of the cover, your own picture, or the song's video if it has one.
- **Tray menu** with the cover, the buttons and the heart, so the window can stay closed. Not on a Mac.
- **Discord** shows your friends the song, the artist, the cover and the time.
- **Your own proxy.** SOCKS5, SOCKS4 or HTTPS: all of the app's traffic goes through it.
- **Small.** The Windows installer is 9 MB. No paid version and no analytics.

### Mini player

Three sizes, two of them with lyrics. It can stay on top of other windows.

<p align="center">
  <img src="docs/screenshots/en/mini-bar.webp" alt="Mini player: buttons only" width="32%" valign="top" />
  <img src="docs/screenshots/en/mini-line.webp" alt="Mini player: one line of the song" width="32%" valign="top" />
  <img src="docs/screenshots/en/mini-text.webp" alt="Mini player: full lyrics" width="32%" valign="top" />
</p>

### Three looks

Frosted glass, Liquid Glass or Plain. The accent colour, font and scale are up to you as well.

<p align="center">
  <img src="docs/screenshots/en/home.webp" alt="Frosted glass" width="32%" />
  <img src="docs/screenshots/en/style-liquid.webp" alt="Liquid Glass" width="32%" />
  <img src="docs/screenshots/en/style-flat.webp" alt="Plain" width="32%" />
</p>

## Install

Take the file for your system from the [latest release](https://github.com/LazerProOk1/soundcloud_mod/releases/latest).

| System | File | Updates |
|---|---|---|
| **Windows 10 and 11** | `windows-x64-setup.exe` | One press in the app |
| Windows, no installation | `windows-x64-portable.zip` | By hand |
| **macOS 13 and newer** | `macos-arm64.dmg` for M1 and newer, `macos-x86_64.dmg` for Intel | One press in the app |
| **Linux** | `x86_64.AppImage`, then `chmod +x` and run | One press in the app |
| Ubuntu 22.04+, Debian 12+ | `amd64.deb`, then `sudo apt install ./soundcloud-mod-*.deb` | By hand |
| Fedora, openSUSE | `x86_64.rpm`, then `sudo dnf install ./soundcloud-mod-*.rpm` | By hand |

> [!NOTE]
> The app has no paid signature, so Windows and macOS warn you on the first launch. On Windows press “More info”, then
> “Run anyway”.

<details>
<summary><b>First launch on macOS</b></summary>

1. Drag the app to Applications and open it. macOS will say it cannot check the app: close that message.
2. Open System Settings → Privacy & Security and press “Open Anyway” at the bottom.
3. Confirm. After that the app opens as usual.

</details>

<details>
<summary><b>How to check the file</b></summary>

Compare it with `SHA256SUMS.txt` on the release page, or ask GitHub whether it was built from this code:

```bash
gh attestation verify <file> -R LazerProOk1/soundcloud_mod
```

</details>

## Questions

**Do I need a SoundCloud account?** Yes. You sign in on SoundCloud's own page in your browser, and the app never sees
your password. Downloaded music plays without signing in.

**Is it safe for my account?** The app never likes or follows anything on its own. It is unofficial, though, and its
server keeps the access you give when you sign in. The server is run by the
[SoundCloud-Desktop](https://github.com/zxcloli666/SoundCloud-Desktop) project, not by me.

**What if the server is down?** It does get overloaded sometimes. Downloaded music and saved lists keep working; sign-in,
search, the wave and new likes wait until it is back.

**Will my new likes show up on the SoundCloud site?** Yes, if you sign in to SoundCloud once more on the Likes page of the
app: they then go straight from your computer, one every few seconds. Without that, or with a proxy on, they wait in a
queue shared by all listeners of the app, which can take months. In the app they appear at once either way.

**Where is my data?** Settings, downloaded songs and copies of your lists are on your computer. Likes, playlists,
dislikes and listening history are also kept by the app's server.

**What leaves the computer?** What you play, like and search for goes to the app's server. Songs are loaded from SoundCloud
itself. Song titles and artists go to lyrics services, to Apple's catalogue when a cover is missing, to YouTube Music and
Zaycev.net when SoundCloud does not play a song, and to YouTube Music when the wave looks for similar ones. With the
voice model on, a few of the words it heard may go to the search of Yandex Music and NetEase. Discord gets the current
song if it is running.

**Is there a phone version?** No, only Windows, macOS and Linux.

<details>
<summary><b>Keyboard shortcuts</b></summary>

| Key | Action | Key | Action |
|---|---|---|---|
| `Space` | Play and pause | `Q` | Queue |
| `←` `→` | Seek 5 seconds | `L` | Lyrics |
| `↑` `↓` | Volume | `[` | Sidebar |
| `N` `P` | Next and previous track | `F11` | Full screen |
| `S` `R` | Shuffle and repeat | `Ctrl + K` | Quick commands |
| `M` | Mute | `Ctrl + /` | All shortcuts |

On a Mac, press `Cmd` instead of `Ctrl`. Play, next, like and “add to playlist” can also work while another program is in
front, except on Wayland: [how to set it up](docs/global-playback-shortcuts.md).

</details>

<details>
<summary><b>Build it yourself</b></summary>

Tauri 2, React 19, TypeScript, Tailwind CSS 4, and sound in Rust (`rodio`, Symphonia).
You need Node.js 22+, pnpm 10+ and Rust stable.

```bash
git clone https://github.com/LazerProOk1/soundcloud_mod.git
cd soundcloud_mod/desktop
pnpm install
pnpm tauri dev
```

Checks and code rules are in [AGENTS.md](AGENTS.md). Development happens in the `dev` branch, and the changes are listed
in [CHANGELOG.md](CHANGELOG.md). In Russian: the plan in [docs/plan.md](docs/plan.md), ideas in
[docs/ideas.md](docs/ideas.md) and building on a Mac in [docs/macos.md](docs/macos.md).

</details>

## Thanks

Based on [SoundCloud-Desktop](https://github.com/zxcloli666/SoundCloud-Desktop) (MIT), which also runs the server. Lyrics:
[LRCLib](https://lrclib.net) and [Lyrics+](https://github.com/ibratabian17/lyricsplus). Buttons and icons:
[led-ui](desktop/src/ice). The project is made by one person in their spare time: if you like it, a
star helps others find it.

## License

[GPL-3.0](LICENSE) or later: you may take and change the code, but what you build on it must be open too.
[NOTICE.md](NOTICE.md) lists whose parts are inside. The project is not affiliated with SoundCloud; SoundCloud is a
trademark of SoundCloud Global Limited & Co. KG. The pictures show the app's own interface with a demo library. Covers,
photos and song titles belong to their owners; the song with lyrics is “Bella ciao”, an Italian folk song, and its words
were timed by hand for the picture.
