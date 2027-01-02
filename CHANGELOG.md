# Changelog

In Russian, with every version since 2.0: [CHANGELOG.ru.md](CHANGELOG.ru.md).

## Unreleased

### New

- Choose how the lyrics move: "Normal", "Soft", "Quiet" (the whole line lights up) or "Large" (one big line, its words come
  out of a blur). The choice is in Settings → Lyrics and in the menu of the lyrics screen. Two sliders in the settings
  set how strongly the words move and how much earlier than the voice they light up.
- The page of a song says that it is downloaded and can download it for offline. Saving the song as a file is a button of
  its own there, and the menu of a song calls it so too.
- On Windows and Linux the mini player opens with a button in the title bar, as on macOS.

### Changed

- The lyrics move more softly: lines and words rise less and settle without a bounce. A word is white a little before it
  has been sung, and a long one lights up as a whole and no longer letter by letter.
- On the lyrics screen the name of the song opens its page, and the name of the artist theirs.
- "Shuffle" cannot be pressed in My Wave, which picks its own order. The choice stays for the next list.

### Fixed

- A like no longer goes out by itself when the server does not answer or there is no internet. It is kept on this
  computer, stays in the list of liked songs, also after a restart, and is sent once the server answers. Removed likes
  are kept the same way.
- A like takes the dislike back and a dislike takes the like back, wherever you press them: in the menu, on the page of
  the song, in the wave and by the shortcut. Before, only the heart in the player at the bottom did so.
- Following somebody and liking a playlist no longer go out by themselves when there is no answer from the server. They
  are kept on this computer and sent later, like the likes of songs, also after a restart.
- Quick presses on a dislike end as you left it: a late answer from the server no longer undoes the last press.
- Downloaded songs, the lists kept for the time without internet and saved lyrics are no longer lost when another program,
  such as an antivirus, holds their file for a moment. Lyrics that did not fit on the disk are saved again later.
- The global shortcut that adds the song to a playlist no longer shortens a playlist that the server has not read to its
  end. It also works for playlists with songs that are closed in your country, and says when the playlist is full.
- A backup with wrong values in it no longer breaks the settings: what the app cannot have is left out, and the setting
  in use stays. Speed and pitch from a backup stay within what the player can do.
- "Mute" and the volume act on both songs during a transition. Before, the one that was ending played on as loud as it
  was, also while the next one was still loading.
- A song that was asked for twice at the same moment, by the player and by the download ahead, no longer loads for ever.
- Songs saved while the app was starting are marked as downloaded at once, and deleting one import never deletes another.
- An artist you asked not to play is passed over also when several of their songs stand in a row. A song of theirs, or one
  you dislike, plays when you pick it yourself, even if it is the very next one.
- Songs of one album play without a pause between them. The next one is opened ahead, and the silence that every file has
  around the music is left out. It has to be downloaded by then: over a slow connection there can still be a pause.
- The import of playlists tells a remix, a cover, a sped up or slowed song, a karaoke and an instrumental from the
  original in Russian titles too, and it knows Daycore, Type Beat, acoustic and demo versions.
- Songs such as «Счастье» and «Диверсия» keep their names: the app no longer takes «часть» and «версия» inside a word
  for a version. «Ускорение» and «Минус один» are no longer taken for a sped up song and an instrumental.
- The name of a slowed song keeps its last word when it is "Up", "Down" or "Bass", so its lyrics are found:
  "Hurry Up slowed" is "Hurry Up" and not "Hurry".
- One name typed in two ways (with an accent or without, «ё» or «е») is one song for the import, the wave and the search
  for copies in a playlist.
- After signing in to another account the app no longer skips the songs that the previous one disliked, and it loads the
  dislikes of the new account at once. Before, both needed a restart. The list of dislikes no longer shows those of
  another account either; dislikes kept by older versions have no account noted and stay visible in all of them.
- When shuffle is turned off, a song that stands in the queue twice goes on from the copy that plays, not from the first
  one, and a song started from a comment on its page stays in the queue. Dragging a song that has just left the queue no
  longer breaks the queue.
- The songs of a public playlist, and the likes, playlists and followings on your own profile, are read straight from
  SoundCloud while the server has not read them. Before, they could stay empty for hours. SoundCloud does not show private
  playlists this way, so those wait for the server ([#53](https://github.com/LazerProOk1/soundcloud_mod/issues/53)).
- When the server has not read a list yet, the app says how long that takes and has a "Retry" button. When it has
  stopped asking by itself, it says that too, instead of loading for ever.
- The playlist editor opens also while the server has not read the songs: the name, the description, the cover and the
  access can be changed at once, and the songs as soon as the whole list is known. Before, it showed "0 tracks" and
  nothing could be changed.
- A playlist that SoundCloud is still making no longer opens in an editor that cannot save anything: the app says that it
  will appear later. The import does not make such a playlist a second time.
- After a click on the progress bar the arrow keys move from where the song is playing, and change the volume without a
  jump. Before, the first arrow threw the song back to where you had clicked.
- "Check for updates" no longer says that you are on the latest version when it could not find that out.
- With the voice model on, a text that belongs to the song keeps all its lines. Before, lines that were heard badly were cut
  out. A line that had slipped away from its place goes back to those around it, and numbers are heard too.
- Backing vocals in brackets no longer flash by: every word of them stays long enough to be read, and may sound together
  with the line above.
- Words light up one by one in more songs: where Lyrics+ has no times for them, LRCLIB often does.
- A song whose name leads to no text or to another one is recognised by its words much sooner: the search begins with the
  first words that are heard, and the text is shown as soon as they match it, not after the whole song.
- While the lyrics are open, the texts of the next two songs are got ready, not of one.
- On Windows the sound no longer breaks off for a moment when the processor is fully busy.
- A playlist whose songs the server could not read says so and offers to try again. It no longer says that it is empty.

## 2.2.0

Likes straight from your computer, your own proxy, lyrics closer to the voice, and one loudness for every song.

### New

- Your own proxy: SOCKS5, SOCKS4 or HTTPS, in Settings → General and on the sign-in page. Everything goes through it:
  search, songs, covers, videos and lyrics. Changes apply at once, and you can see whether the proxy answers. A proxy
  with a login and password is not supported yet, and the sign-in page opens in your browser, which has settings of its
  own ([#31](https://github.com/LazerProOk1/soundcloud_mod/issues/31)).
- Likes straight from your computer, without the shared queue on the server. Sign in to SoundCloud once, on the page of
  likes or in the account settings, and the likes that got stuck go out by themselves, the oldest first, one every few
  seconds. Removed likes go the same way. The sign-in is kept only on this computer, and the app never sees the
  password. If SoundCloud asks for a check or stops taking likes, sending stops and says so. Without the sign-in, and
  with a proxy on, everything works as before.
- The menu of the tray icon looks like a mini player: it is lit with the colours of the cover, the buttons are bigger,
  the icons come alive under the pointer, and the heart of a liked song is orange again.
- Even loudness is measured over the whole song and the way the ear hears it: bass weighs less than a voice, and quiet
  parts do not count. Only the first 30 seconds were measured before, so a song with a quiet start then played louder
  than the rest. A song that is still downloading no longer starts louder than others, and it reaches its exact loudness
  smoothly, within a couple of seconds.
- The update window shows what is new in the language of the app.

### Fixed

- On Windows the covers in the ring of liked songs can be clicked. The ring used to turn, but a click almost never
  played the song.
- Lyrics no longer jerk. The highlight kept stepping 0.04 seconds back, which showed in fast songs, and sometimes the
  previous line lit up for a moment.
- Lines that stood in the wrong place. A line the voice model did not hear no longer puts out the one still being sung
  and does not swap places with it: such songs will be listened to again. A short phrase of a second voice is shown
  under the long line and does not take the highlight from it. When two lines have the same time, both are visible. If
  the lyrics mark the end of every word, those times are no longer lost. Lyrics made for this very recording come before
  those of another version. If the time of a line is wrong and four or more other lyrics of the song agree on another
  one, theirs is used.
- Matching to the voice places single lines more exactly. A line lights up before the voice far less often when its first
  word or letter was not heard. In lyrics without times, a line sung unclearly is looked for between its neighbours
  instead of being put right after the previous one. When the lyrics are a second or a second and a half late with one
  line, the voice is believed. Songs the model has already heard will be listened to again.
- If a song is in the queue twice, turning shuffle off keeps the copy you did not remove.
- A song from YouTube is no longer damaged when the server sends the whole file instead of the next part.
- Offline mode, when turned on by hand, no longer goes online to look for a better copy of a saved song.
- The last song before the app is closed counts towards the minutes in your history.
- The download bar no longer gets stuck at 96% when the song is already playing.
- On Linux the `zbus` library is updated: the previous version had a known vulnerability.
- On a Mac the window buttons have the new look, as in other apps on macOS 26 and later. They were the old ones in the
  build from the site.
- No more Russian words in the English interface: names of themes in the command palette, Yandex Music and the sample
  list in the import window, Zaycev.net among the sources.
