# Features

Everything a listener can see or use in the app today. Read it before you propose, plan or build something: it may be here
already.

- Sorted by the version a feature first came in. The text says how it works **now**, also when it was redone later.
- Fixes and speed-ups are not here, they are in the [changelog](../CHANGELOG.md).
- The file at the end of a line is where to start reading. `src/` is `desktop/src/`, `rust/` is
  `desktop/src-tauri/src/`.
- A pull request that adds, changes or removes a feature changes its line here too.
- Checked on 2 January 2027 by reading the code of `dev` after 2.2.0 (`a3ed6af`); what was merged since then, up to
  `85ef0a9`, only corrects mistakes. The app was not run for it.

| | What came |
|---|---|
| [Before 2.0](#before-20) | The player, sources, offline, My Wave, Discover, import, playlists, line-by-line lyrics |
| [2.0](#20) | New look, words lit one by one, video, playlist editor, statistics, macOS |
| [2.1](#21) | Voice model for lyrics, search for lyrics, lists read straight from SoundCloud |
| [2.2](#22) | Own proxy, likes sent from this computer, one loudness by the whole song |

## Before 2.0

### Playback

- **Queue.** Play next, add to the end, jump, drag, remove, clear. `src/components/music/QueuePanel.tsx`
- **Shuffle and repeat** of all or of one song. Turning shuffle off brings the old order back. The shuffle is plain
  random. `src/stores/player.ts`
- **Music goes on after the queue.** With repeat off, related songs are added before the last one ends. There is no
  switch. `src/lib/audio.ts`
- **Seeking** by the bar, the arrow keys or the mouse wheel: 5 seconds, with Shift and the wheel 15.
  `src/lib/useWheelSeek.ts`
- **Volume** from 0 to 200%. `src/components/layout/NowPlayingBar.tsx`
- **Speed** from 0.5x to 2x and **pitch** by up to 12 semitones. They are tied: a change of pitch changes the tempo
  too. `src/components/layout/NowPlayingBar.tsx`
- **Sleep timer**: 5 to 60 minutes or the end of the song. Since 2.0 the sound fades over the last minute.
  `src/lib/sleep-timer.ts`
- **Smooth transitions** between songs: 1 to 12 seconds, three volume curves, songs of one album are not blended.
  `src/components/settings/TransitionsSection.tsx`
- **Skip silence** at the start and the end of a song, and **skip a stuck song** after 10 to 60 seconds. Both are off
  at first. `src/components/settings/PlaybackSection.tsx`
- **Equalizer** with ten bands and built-in presets. Redone in [2.0](#20). `src/components/music/EqualizerPanel.tsx`
- **One loudness** for quiet and loud songs. Measured by the whole song since [2.2](#22). `rust/audio/loudness.rs`
- **Output device.** On Linux the choice changes the device of the whole system. `rust/audio/device.rs`
- **Media keys** and the player of the system: play, pause, next, previous, seek, cover.
  `rust/audio/media_controls.rs`
- **"Now playing" column** to the right of the page and a **full-screen player**, opened by a click on the cover in
  the bar. `src/components/layout/NowPlayingPanel.tsx`, `src/components/music/FullscreenPlayer.tsx`

### Sources and offline

- **Three sources**: SoundCloud, Zaycev.net, YouTube Music. They can be put in another order or switched off; the next
  one is tried when a song is missing. `src/components/settings/SourceRow.tsx`
- **Quality**: the best copy there is or the lightest one. `rust/track_cache/state.rs`
- **Downloads** of a song, a playlist, an import or all likes. They are never cleaned by themselves.
  `src/lib/offline-download.ts`
- **Songs that were played stay on the disk**, up to 1, 2, 5, 10 or 20 GB or without a limit. Sizes are shown and
  cleared separately. `src/components/settings/CacheSection.tsx`
- **Offline mode** and an offline page. They work without signing in. `src/pages/OfflinePage.tsx`
- **Save a song as a file.** The name always ends in `.mp3`, even when the sound inside is AAC. `src/lib/cache.ts`
- **Rename a downloaded song**, only on this device. `src/stores/track-overrides.ts`

### My Wave and recommendations

- **My Wave**: music without an end, from likes and what was heard. A heard song rests for four days, a song skipped
  within 30 seconds goes away for long, songs of one artist are spread out. `src/pages/SoundWavePage.tsx`,
  `src/lib/wave-rank.ts`
- **Tuning of the wave**: six moods, three characters (familiar, unfamiliar, diverse), language, hiding of fan
  versions (slowed, sped up, nightcore, remixes, covers), and where picks come from: YouTube Music with SoundCloud, or
  SoundCloud only. `src/components/music/soundwave/wave-tune-dialog.tsx`
- **"Not this" and "More like this"** on the playing song. `src/pages/SoundWavePage.tsx`
- **A wave around an artist** in five parts. `src/components/artist/wave/ArtistSoundWave.tsx`
- **Similar songs** on the page of a song, in up to five groups. `src/components/music/soundwave/similar-block.tsx`
- **Discover**: spotlight, fresh releases, charts of 12 genres, trending artists, releases by year, artists by style,
  picks from likes, "Surprise me" and the full catalogue of artists and albums. `src/pages/Discover.tsx`

### Library, search and pages

- **Likes, dislikes, follows and history** of the SoundCloud account. A like can be moved to the top or the bottom of
  the list, on this device. `src/pages/LikedPage.tsx`, `src/pages/Library.tsx`
- **Library**: playlists, artists, albums and imports in one place, with a filter, sorting, grid or list.
  `src/pages/Library.tsx`
- **Playlists**: create, delete, drag, remove songs, public or private, "Add to playlist" with marks on those that
  have the song. `src/pages/PlaylistPage.tsx`
- **Import by link** from Yandex Music (playlist, album, track, artist), Spotify (playlist, album, track) and
  SoundCloud; likes of Yandex Music with a token. **Import as text**, one "Artist - Title" a line, for everything
  else. The search goes on in the background, can be paused and repeated for what was not found.
  `rust/import/link.rs`, `src/pages/ImportPage.tsx`
- **Search** of songs, playlists and people; a pasted SoundCloud link opens; recent searches are kept.
  `src/pages/Search.tsx`
- **Search inside a list**: likes, a playlist, history, an import. `src/components/music/TrackListPage.tsx`
- **Right-click menu of a song**: queue, like, playlist, download, go to the song or the artist, copy the link or the
  title. `src/components/music/track-menu/TrackMenuItems.tsx`
- **Command palette** (`Ctrl + K`): pages, playback, moods, equalizer presets, five colour themes, backgrounds,
  search. `src/components/layout/CommandPalette.tsx`
- **Pages of a song, an album, an artist and a person.** An album also shows songs that are not on SoundCloud.
  `src/pages/TrackPage.tsx`, `src/pages/AlbumPage.tsx`, `src/pages/ArtistPage.tsx`, `src/pages/UserPage.tsx`
- **Comments** at their moments of the song; a new one can be written. `src/components/track/TrackTalk.tsx`

### Lyrics

- **Lyrics that follow the song** line by line, a click on a line jumps there.
  `src/components/music/lyrics/SyncedLyrics.tsx`
- **Comments next to the lyrics**, a **visualizer** around the cover, copying of the text.
  `src/components/music/LyricsPanel.tsx`

### Look, window and system

- **Three panel styles**: Frosted glass, Liquid Glass, Plain. `src/components/settings/AppearanceSection.tsx`
- **Accent colour, own picture as the background** (a file or a link) with dimming and blur, **font**, and **scale**
  from 80 to 130%. `src/components/settings/AppearanceSection.tsx`, `src/components/settings/TextRows.tsx`
- **Mini player**, can stay on top of other windows. `src/components/layout/MiniPlayer.tsx`
- **Tray icon** with a small menu. Closing the window leaves the music playing. No tray icon on macOS.
  `rust/app/tray.rs`
- **Keys in the window**: playback, volume, queue, lyrics, search; `Ctrl + /` lists them.
  `src/components/layout/AppShell.tsx`
- **Discord** shows what is playing. `src/components/settings/DiscordSection.tsx`
- **Launch at login**, also straight into the tray. Windows and Linux. `rust/app/startup.rs`
- **Sign-in** in the browser or by a QR code from a device that is signed in. `src/pages/Login.tsx`
- **Settings in a file** (JSON): export and import of most settings, dislikes and the own order of likes.
  `src/lib/backup.ts`
- **Updates from inside the app**: the Windows installer and the Linux AppImage. `rust/app/update.rs`
- **"Report a problem"** opens a draft on GitHub with the version and the last errors. `src/lib/report.ts`
- **Search in the settings**, a choice of the **page to start with**, **English and Russian**.
  `src/pages/Settings.tsx`

## 2.0

### Look

- **The cover lights the whole window**: the one that plays or the one whose page is open. `src/lib/scene.ts`
- **Eight living backgrounds** in the colours of the cover: Silk, Fluted glass, Aurora, Colour blend, Eclipse, Smoke,
  Dunes, Record. `src/lib/scene-looks.ts`
- **Covers fly** from a list to the page that opens and tilt under the mouse. `src/lib/cover-flight.ts`
- **A printed cover** for songs and playlists without a picture. `src/components/ui/Sleeve.tsx`

### Lyrics and video

- **Words light up one by one**, without any model, when their times are known: from the Lyrics+ server or from an LRC
  text with stamps of words. Without them the whole line fills with light. `src/lib/lyricsplus.ts`,
  `src/lib/lyric-timing.ts`
- **Backing vocals and duets** stand apart from the main line, a long note glows.
  `src/components/music/lyrics/SyncedLyrics.tsx`
- **The text is moved to the voice by the sound**, also for sped up and slowed versions. `src/lib/lyrics-fit.ts`
- **Lyrics corrected by hand**: "By voice", pointing at the line that is sung, shift and speed.
  `src/components/music/lyrics/LyricsTuner.tsx`
- **Own LRC file**, kept for the song. `src/components/music/lyrics/useLyrics.ts`
- **Video of the song**, a clip or a loop, behind the lyrics or in place of the cover. **Own video**: MP4 or WebM up
  to 32 MB. `src/components/music/lyrics/TrackVideo.tsx`, `src/lib/local-lyrics-video.ts`

### Playback

- **Equalizer as one curve**: pull a point or draw it whole, the live sound behind it, 11 presets and your own.
  `src/components/music/equalizer/EqualizerBoard.tsx`
- **Transitions that fit the song**: they follow its own fade and leave a hard ending alone. Can be heard in the
  settings. `src/lib/transition-plan.ts`, `src/components/settings/TransitionStage.tsx`
- **Smooth pause** and switching of songs. `src/components/settings/TransitionsSection.tsx`
- **The song goes on from the same second** after a restart, the window opens where it was. `src/lib/resume-place.ts`
- **A cleared queue can be brought back**, the present one saved as a playlist. `src/lib/queue-undo.ts`
- **The real format, bitrate and source** of the sound. `src/lib/stream-format.ts`

### Library

- **Playlist editor**: title, description, access, cover (own picture with cropping or a collage), order by a rule,
  several songs at once, removal of copies, suggestions, undo. Saved by one press.
  `src/components/playlist/PlaylistEditor.tsx`
- **Copy of somebody's playlist** into your own. `src/pages/PlaylistPage.tsx`
- **Ring of covers** and a filter by artist on the page of likes. `src/components/music/LikesRing.tsx`
- **Statistics of listening**: real minutes, top artists and songs, hours of the week, for 7 days, 30 days, a year and
  all time. `src/pages/HistoryPage.tsx`
- **Artists that are never played** by themselves, with a list in the settings. `src/lib/block-artist.ts`
- **Editing of your own song** on SoundCloud: title, genre, tags, description, access.
  `src/components/track/EditOwnTrack.tsx`
- **Search start page** with genres from your likes, and one top result. `src/components/search/SearchStart.tsx`

### System

- **Global shortcuts** over other programs: play and pause, next, like, add to a chosen playlist. None is set at
  first. Not under Wayland. `src/components/settings/ShortcutsSection.tsx`
- **Mini player with three views**: controls, the line being sung, the whole text. `src/stores/mini-player.ts`
- **Discord card** set up with a live preview: cover, time, button, what to tell.
  `src/components/settings/DiscordSection.tsx`
- **macOS 13 and newer**, Apple Silicon and Intel. `.github/workflows/release.yml`

## 2.1

- **Lyrics that follow the voice.** A model (GigaAM, English and Russian, about 260 MB) listens on this computer. It
  gives a time to every word, corrects shift and speed and picks the right text. Off at first, for songs up to 15
  minutes. `rust/voice/mod.rs`, `src/lib/lyrics-voice.ts`
- **A song recognised by its words** when the text does not match: a few words go to the search of Yandex Music and
  NetEase. Only with the model. `src/lib/song-by-words.ts`
- **Search for lyrics by title**, and a **list of all texts found**, each with the line that should sound right now.
  `src/components/music/lyrics/TextSearch.tsx`, `src/components/music/lyrics/SongList.tsx`
- **A calm screen for songs without words.** `src/components/music/LyricsPanel.tsx`
- **Likes, playlists and follows read straight from SoundCloud**, past the app's server, when the site opens.
  `src/lib/site-lists.ts`
- **What has not reached SoundCloud yet** is shown and can be sent again. `src/lib/sync-state.ts`
- **macOS updates itself** too. `rust/app/update.rs`

## 2.2

- **Own proxy**: SOCKS5, SOCKS4 or HTTPS, in the settings and on the sign-in page. Without a login and a password.
  `src/components/settings/ProxyRows.tsx`
- **Likes sent straight from this computer** after one sign-in to SoundCloud, one every few seconds. Not while a proxy
  is on. `src/components/music/LikeSender.tsx`
- **Loudness measured by the whole song** and the way the ear hears it. `rust/audio/loudness.rs`
- **Tray menu as a small player** in the colours of the cover. `src/components/TrayMenu.tsx`
- **Notes of an update in the language of the app.** `src/lib/release-notes.ts`

In `dev`, not released yet:

- **Button for the mini player** in the title bar on every system. `src/components/layout/Titlebar.tsx`
- **Downloading for offline from the page of a song**, apart from saving it as a file. `src/components/track/TrackHero.tsx`
- **High priority for the thread of the sound** on Windows, against stutter on a busy computer. `Cargo.toml`
- **Four ways the lyrics move**: normal, soft, quiet and large, with the strength of the movement and how far the light
  is ahead of the voice. `src/lib/lyric-motion.ts`, `src/components/music/lyrics/MotionChoice.tsx`
- **Time of every word from LRCLIB** too, where Lyrics+ has none. With the voice model the heard words go first.
  `src/lib/lyrics-file.ts`, `src/lib/lrclib.ts`
- **Texts of the next two songs ready** while the lyrics are open, otherwise of one. `src/lib/useLyricsPrefetch.ts`
- **Songs of one album play without a pause** between them. `rust/audio/engine.rs`
- **Songs of an open playlist read straight from SoundCloud** while the app's server has not read them, and so are the
  lists on your own profile. Private playlists wait for the server. `rust/track_cache/sc_anon/playlist.rs`

## Limits worth knowing

- The button for a dislike in the bar is hidden in windows narrower than 900 px, and the right-click menu has none.
- The own order of likes cannot be reset.
- The five themes are only in the command palette and change only the accent colour.
- The chosen output device is not kept after a restart.
- A backup leaves out the proxy, global shortcuts, the switch of the voice model, pictures and font files.
- Nobody has checked on a real Linux whether the tray icon answers to clicks.

## Not in the app

Searched for in the code and not found:

- repeat of a part of a song, effects such as "slowed + reverb" or 8D, speed without a change of pitch;
- equalizer profiles for headphones;
- search that forgives a wrong keyboard layout;
- Last.fm and ListenBrainz;
- translation of lyrics;
- your own audio files, casting to other devices, a card for OBS;
- playback buttons on the Windows taskbar.
