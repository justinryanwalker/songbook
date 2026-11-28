# Songbook: Ultimate Guitar favorites on the iPad, with transpose

Two pieces, both free:

| Piece | What it is | Where it runs |
|---|---|---|
| `collector/ug-favorites-collector.js` | Saves your UG favorites as ChordPro (`.cho`) files in one `.zip` | Chrome or Edge on a computer, signed in to UG |
| `songbook/` | An iPad app (a web page saved to the Home Screen) that imports those files and shows them with transpose, text size, 2 columns, auto-scroll | Safari on the iPad, works offline |

Songs never go onto the web. The songbook page is an empty app, and the songs are stored only on the iPad.

**For the day-to-day routine, see [HANDOFF.md](HANDOFF.md):** one double-click (`tools/Update Songbook.cmd`) fetches new favorites into Google Drive, and `tools/Publish App.cmd` sends app changes to GitHub. In the GitHub repo, the app files described below as `songbook/` sit at the top level, because GitHub Pages serves the top of the repo.

---

## 1. Put the songbook online (once)

The iPad needs to load the app from a web address once. After that it works offline. Free options:

**GitHub Pages (recommended, permanent):**
1. Create a free account at github.com and make a new **public** repository, e.g. `songbook`.
2. Click **Add file → Upload files** and drag in everything *inside* the `songbook` folder (`index.html`, `sw.js`, `manifest.webmanifest`, `icon-180.png`, `icon-512.png`, `streamer-tags.json`, `decade-tags.json`). Commit.
3. Go to **Settings → Pages**, set Source to **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
4. After a minute the address is `https://<your-username>.github.io/songbook/`.

**Netlify Drop (alternative):** sign up free at netlify.com, open app.netlify.com/drop, and drag the `songbook` folder onto the page. Use an account so the site doesn't expire.

## 2. Install it on Sabrina's iPad

1. Open the address in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. **From now on, always open Songbook from the Home Screen icon.** The Home Screen app keeps its own storage, separate from Safari tabs. Safari can clear storage for websites that aren't visited for a while, but Home Screen apps are kept.

## 3. Collect the favorites (on a computer)

1. In Chrome or Edge, sign in at ultimate-guitar.com and open **https://www.ultimate-guitar.com/user/mytabs**.
2. Press **F12**, open the **Console** tab, paste the whole contents of `collector/ug-favorites-collector.js`, and press **Enter**.
   (Chrome may ask you to type `allow pasting` first. That's a normal safety check.)
3. It tells you how many favorites it found. Click **OK**, and the first song page opens.
4. On that page, press **F12** again, click in the Console, press the **Up arrow** to bring the script back, and press **Enter**.
5. A panel in the corner shows progress, a countdown to the next song, and the estimated time left. When it finishes, `UG Favorites <date>.zip` lands in your Downloads folder.

**Pacing:** it waits a random 45–60 seconds between songs, mostly in the middle of that range, with the occasional quicker or slower one. Every 15–25 songs (also random) it takes a 3–5 minute break. If the site ever pushes back, it waits 5 minutes before retrying, and it stops after three problems in a row. Expect roughly **1 hour per 60 songs**, so 200 songs is about 3½ hours. During the run:
- Keep the tab open and visible. Chrome slows timers in hidden or minimized tabs, which stretches the waits further.
- Don't let the computer sleep. On Windows, use Settings → System → Power to set Sleep to "Never" while it runs.
- **Every song is saved in the browser the moment it arrives**, so closing the tab, a crash or the computer sleeping doesn't lose anything. Chrome also asks before you close the tab if some songs haven't been downloaded yet.

**Buttons while it runs:**
- **Stop and download** stops and immediately downloads a zip of everything not downloaded yet.
- **Download what's saved so far** downloads a zip now and keeps going. Each zip holds only the songs added since the previous download, and Songbook can import several zips.

**If the tab was closed or the run stopped:** open any song page on ultimate-guitar.com, paste the script into the Console again, and press Enter. The panel shows how many songs are saved and offers **Download N new songs** (or **Download all saved songs** if you need a fresh copy). To carry on fetching, run it from the Favorites page as usual. It skips everything already saved.

**Forget saved songs** clears the browser's saved copies, for example to start completely fresh. Zips you've already downloaded aren't affected.

**Her UG transposes come along too.** Each run also reads the transpose (and sharps/flats) saved on each favorite in her UG account. It only reads, and nothing on UG is changed.
- When it starts on the song page, it asks what to do: **New songs and transposes**, **Transposes only**, or **Everything again**. Use **Transposes only** on a computer whose browser hasn't run the collector before, when the songs are already in Songbook. Otherwise it would fetch every song again.
- New favorites get theirs as they're fetched.
- **Release years:** for each new song the collector looks up the release year on Apple's iTunes search (or MusicBrainz if iTunes has no match), sending only the title and artist, and writes `{x_year}` and `{x_genre}` into the `.cho`. On import, Songbook gives a new song its decade tag unless it already has one, plus 🌵 for Country and 🎄 for Holiday. No year found means the song shows under **?**.
- **Songs come first.** Missing and new songs are fetched before any transpose-only reading, and a zip of them downloads as soon as the last one is in, so they can be imported while the transposes carry on.
- Songs saved by an earlier run get theirs read once, 30–45 seconds apart, with the same breaks. Reading all ~820 for the first time takes roughly 10–11 hours. It can be stopped and resumed any time, and it carries on where it left off.
- Every zip includes `ug-transpose.json`. Importing the zip into Songbook sets each song to her UG key, including songs already on the iPad. A song she has already transposed in Songbook keeps her Songbook setting.
- The panel's **Download new transposes** button saves a zip with just the transposes, if there are no new songs.

Slow, irregular pacing makes it far less likely to stand out, but nothing can guarantee the site won't notice.

Notes:
- Guitar Pro, "Official" and video tabs have no text version, so they're skipped. The panel lists anything it skipped.
- Next time, run it the same way. It offers to fetch only favorites added since the last run.
- Ultimate Guitar's terms discourage automated access. The script is deliberately slow and only reads your own favorites, but use it at your own risk.

## 4. Get the zip onto the iPad and import

1. Put the zip somewhere the iPad's **Files** app can see: iCloud Drive, OneDrive, Google Drive, or email it and save the attachment to Files.
2. Open Songbook from the Home Screen, tap **Import songs**, and pick the zip. Single `.cho` files work too, from any source.

Re-importing a song that's already in the library updates it and keeps its transpose setting. A zip from the collector also sets songs to her saved UG transpose; the message after importing says how many.

## Using it

- **Finding songs:** the search box, Title/Artist buttons and tag filters stay pinned at the top while the list scrolls. Results that start with what she typed come first, then names where a later word starts with it, then matches in the middle of a word ("pl" lists The Platters above Coldplay). With **Artist** selected the search looks only at artist names (so "heart" shows Heart, not songs titled "Heart…"); with **Title**, only at song titles. If nothing matches, matches from the other one are listed below. The ✕ in the search box clears it in one tap and keeps the keyboard up. The song count sits at the end of the tag row.
- **A–Z strip** on the right edge: tap a letter, or slide a finger down it, to jump through the list like phone contacts. It follows the sort (artists when sorted by Artist, titles when sorted by Title), ignores "The", "A" and "An", and greys out letters with no songs.
- **− / +** changes the key a half step at a time. Tap the key in the middle to reset. Each song remembers its own setting.
- **♯/♭** switches between sharps, flats, or automatic. Automatic picks whichever suits the new key, e.g. Bb rather than A#.
- **A− / A+** sets text size. **1 column / 2 columns** fits more on screen in landscape.
- **Scroll** auto-scrolls, and **− / +** sets the speed. The screen stays awake while a song is open.
- **•••** in the library: **Back up all songs** (saves a zip with each song's transpose included), light/dark appearance, delete all.
- **•••** on a song → **Fonts…** opens a strip of font choices for lyrics and chords. Tap one and the song behind it changes right away, so you can compare while reading. The choice applies to every song and is remembered.
  - Helvetica Neue is the default for everything (lyrics, chords, buttons and menus), because Sabrina reads it best.
  - Lyrics: Helvetica Neue (default), Charter, Georgia, Palatino, Iowan Old Style, Baskerville, Avenir Next, Gill Sans, Verdana, American Typewriter, Menlo (fixed width, like the UG site)
  - Chords: Helvetica Neue (default), Avenir Next Condensed, Avenir Next, Futura, Gill Sans, Georgia, Menlo, Marker Felt (handwritten look)
  - All of these are built into the iPad, so nothing gets downloaded. To change the default later, edit `lyricFont` / `chordFont` near the top of the script in `index.html`.
- **•••** on a song → **Edit song…** opens the song's ChordPro text. Delete or fix anything, then tap **Save**. The song keeps its key setting and tags, and her edited version is kept if the same song is imported again.
- **•••** on a song: share it as a `.cho` file, or delete it.

### Tags (from Sabrina's Streamer Songlist)

- **Filter buttons** under the search box: 20s through 2010s, OGs (her originals), 🪄 (Disney), 🎄, 🌵 (Country), 💃 (Dance), 🏴‍☠️ (Pirate Weekend) and 🎃 (Spooky), matching her Streamer Songlist. Each button shows how many songs have that tag. Tap several to see only songs that have **all** of them (90s + 🌵 shows 90s country songs), and tap **Clear** to see everything. **?** lists songs that still need tags. (MorBalls! was retired in v12.)
- **Automatic tags:** `songbook/streamer-tags.json` is a copy of the tags on streamersonglist.com/t/sabrinasoloshow. When a song is imported, or already on the iPad when the app updates, it gets its tags if the title and artist match a song on her list. Small spelling differences are allowed: "The", "&" vs "and", apostrophes, "Chasin'" vs "Chasing", and text in brackets. Songs that aren't on her list, or whose names differ too much, show under **Untagged**.
- **Decade tags:** `songbook/decade-tags.json` gives songs that had no tags a decade, by the release year of the version on her favorite, plus 🎄, 🪄, 🏴‍☠️ or 🌵 where they clearly fit. It's applied once per song and only to songs with no tags, so hand tagging is never overwritten. Traditional and children's songs stay under **?**.
- **One song:** the tags appear under the song title. Tap one (or **+ Tags**, or **••• → Tags…**) to turn tags on or off, or type a new one. Emoji work, for example 🎃.
- **All tags:** **Edit tags** at the end of the filter buttons (also **••• → Edit tags…** in the library) lets you rename tags, reorder the buttons, add tags for new events, and delete tags. Deleting a tag removes it from songs but doesn't delete any songs. Renamed tags keep their link to the songlist.
- Tags are saved in backups: each `.cho` gets a `{x_tags: 70s | DANCE!}` line, and `songbook-tags.json` in the zip keeps the tag order and empty tags. Restoring a backup brings back the tags exactly as they were, and tags you removed by hand aren't added back.
- **Refreshing from the songlist:** the iPad can't read streamersonglist.com directly, because the site doesn't allow other web pages to read its data. To update tags after she changes them on her list, re-create `streamer-tags.json` and push it. The app then adds only tags that are new on her list, and tags you removed by hand stay removed.

The `.cho` files are standard ChordPro, so they also open in other chord apps if you ever switch.

## Updating the app

Edit the files, change `VERSION` in `sw.js` (e.g. `songbook-v2`), and upload again. The iPad picks up the new version the next time it's opened online. Songs aren't affected.
