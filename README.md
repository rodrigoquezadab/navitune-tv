<p align="center"><img src="docs/banner.png" alt="Navitune TV" width="480"></p>

# Navitune TV

A lightweight [Navidrome](https://www.navidrome.org/) client for **Android TV**, designed to be driven
entirely with the TV remote. It is a small web app (plain HTML, CSS and JavaScript, no build step)
plus a tiny Android TV wrapper app.

- Browse all artists in a horizontal carousel of 1, 2, 3 or 5 rows (pick what suits your TV),
  jump by letter, open albums and play.
- Browse by genre (most albums first) and shuffle a whole genre.
- Search artists, albums and songs, by typing or by voice (🎤 uses the TV's own speech
  recognizer; music pauses while listening and resumes after). Results also suggest artists
  with similar names, so a misheard “agua” still finds “Aqua”. Remotes whose search key reaches
  the app start the voice search too; mic buttons wired straight to the Assistant can't be used.
- Playlists stored in Navidrome: save the current queue as a playlist, add songs or whole albums
  to a new or existing playlist, or to the play queue.
- Fixed player bar with previous / play-pause / next, add-to-playlist and a seek mode
  (OK on the bar, then ◀ ▶ skips 10 s).
- Remote friendly: spatial navigation with the arrows, Back closes dialogs and returns to the
  previous screen, media keys work, and a right-hand column takes you to the player controls.
- **Bit-perfect friendly streaming**: files are sent untouched (`format=raw`) and decoded on the
  TV. Only formats the Android WebView can't play (WavPack, APE, DSD, …) are converted by the
  server, to lossless FLAC.
- Keeps the screen on while music is playing, so the screensaver doesn't kick in; when paused
  the TV sleeps as usual.
- English UI, automatically in Spanish when the TV or browser language is Spanish.
- Also works in any desktop or phone browser.

## How it works

```
TV app (WebView) ──► nginx ──► /            Navitune TV web app (web/)
                          └──► /rest/...    Navidrome (Subsonic API)
```

nginx serves the web app and proxies `/rest/` to Navidrome, so the page and the API share one
origin and no CORS configuration is needed. You sign in with your normal Navidrome account; the
password is never stored, only the Subsonic salted token.

## Server setup

You need Docker and a running Navidrome (or use the included example to start both).

1. Clone this repository on your server:

   ```sh
   git clone https://github.com/rodrigoquezadab/navitune-tv.git
   cd navitune-tv
   ```

2. Edit `docker-compose.yml`:
   - Starting from scratch: set the path to your music library and start both services.
   - Already running Navidrome: keep only the `navitune` service and attach it to the same Docker
     network as your Navidrome container (named `navidrome`), or change the Navidrome address in
     `nginx.conf`, e.g. `http://192.168.1.10:4533`.

3. Start it:

   ```sh
   docker compose up -d
   ```

4. Open `http://<server-ip>:9190` in a browser to check it works.

## TV setup

1. Download `navitune-tv.apk` from the [latest release](https://github.com/rodrigoquezadab/navitune-tv/releases/latest).
2. Install it on the TV, for example with adb (enable *Developer options → USB/Network debugging*
   on the TV first):

   ```sh
   adb connect <tv-ip>:5555
   adb install navitune-tv.apk
   ```

   Or copy the APK to a USB drive and open it with a file manager on the TV.
3. Open **Navitune TV**, enter the server address (e.g. `192.168.1.10:9190`) and sign in with your
   Navidrome user. To switch servers later, sign out and choose *Change server*.

## Building the APK

No Gradle or Android Studio needed: `android/build.sh` uses the SDK command-line tools directly.

Requirements: JDK 17+, Python 3 and the Android SDK with `build-tools;35.0.0` and
`platforms;android-35` (`sdkmanager "build-tools;35.0.0" "platforms;android-35"`).

```sh
cd android
ANDROID_HOME=/path/to/Android/Sdk ./build.sh      # -> build/navitune-tv.apk
```

The first run creates a signing key in `~/.android/navitune-tv.keystore` (override with
`NAVITUNE_KEYSTORE`). Keep it safe and out of git: updates must be signed with the same key.
Works on Linux, macOS and Windows (Git Bash).

## Remote control

| Key | Action |
| --- | --- |
| Arrows | Move between items |
| OK | Open / play / press |
| Back | Close a dialog, leave a text field, go to the previous screen; on the home screen the app goes to the background and the music keeps playing |
| ＋ next to a song | Add to the play queue or a playlist |
| OK on the progress bar | Seek mode: ◀ ▶ skip 10 s, OK again to leave |
| Media keys | Play/pause, next, previous |

## Notes

- The Android app enables WebView remote debugging, which is only reachable over adb from a
  computer the TV already trusts.
- Playlists imported by Navidrome from `.m3u` files are read-only, so they are not offered as
  targets when adding songs.

## License

[MIT](LICENSE)
