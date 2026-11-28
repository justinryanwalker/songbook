# Songbook handoff guide (for Terry)

Sabrina plays from **Songbook**, an app on her iPad that shows her Ultimate Guitar (UG) favorites as chord sheets in her key. When she favorites new songs on UG, she emails you:

> Added new favorites to Ultimate Guitar, can you update the songbook?

Your part is one double-click. Your computer fetches the new songs from her UG account and puts a zip file in your Google Drive. She imports that zip on her iPad.

---

## When Sabrina asks for an update

1. Double-click **Update Songbook** on your desktop.
2. A Chrome window opens on her UG Favorites page and starts fetching. Leave it open. It's slow on purpose, about one new song a minute, so it looks like a person browsing.
3. When it's done, the black window says **Done** and names the zip it saved in **Google Drive → Songbook**. A few new songs take a few minutes; 50 take about an hour.
4. Reply to Sabrina: *"Done. The zip is in the Songbook folder in my Drive."*

On her iPad she opens Songbook, taps **Import songs**, then picks **Google Drive → Songbook →** the newest zip. Each new song arrives in her key, tagged with its decade and her Streamer Songlist tags.

If it says **No new favorites since last time**, there's nothing new to send.

### If something goes wrong

| What you see | What to do |
|---|---|
| "The Favorites list isn't showing" | In the Chrome window, sign in to Sabrina's UG account (or finish the "are you human" check), open her Favorites, then press Enter in the black window. |
| "No progress for 30 minutes" | Look at the Chrome window. Finish any security check, close it, and double-click Update Songbook again. Songs already fetched are kept and won't be fetched again. |
| You need to stop it | Close the Chrome window. Next time, it carries on from where it stopped. |
| Some songs listed as "Skipped" | Official, Pro and video tabs have no text chords, so they can't be added. That's normal. |

Don't use the Songbook Chrome window for anything else, and don't sign out of UG in it.

---

## One-time setup on Terry's PC (with Justin)

You need Windows, about 20 minutes, and Justin for the GitHub sign-in.

1. **Install the programs** (all free):
   - Google Chrome: google.com/chrome
   - Google Drive for desktop: google.com/drive/download. Sign in with your Google account. Drive then shows up in File Explorer as a drive letter, like `G:\My Drive`.
   - Git for Windows: git-scm.com/download/win. The default options are fine.
2. **Make the shared Drive folder.** In `My Drive`, create a folder named **Songbook** and share it with Sabrina (right-click → Share).
3. **Put the latest song zip in it.** Justin copies `UG Favorites 2026-11-27 02.09.23.zip` (or a Songbook backup from Sabrina's iPad: ••• → Back up all songs) into that Songbook folder. The update reads it to learn which songs she already has, so it only fetches new ones. Keep the zips there; don't delete them.
4. **Get the Songbook files.** Open the Start menu, type `cmd`, press Enter, and paste:
   ```
   cd %USERPROFILE%\Documents
   git clone https://github.com/justinryanwalker/songbook.git
   ```
   This makes `Documents\songbook`.
5. **Sign in to GitHub as Justin** (only needed for publishing app changes). In the same window:
   ```
   cd songbook
   git config user.name "justinryanwalker"
   git config user.email "361656643+justinryanwalker@users.noreply.github.com"
   git push
   ```
   A GitHub sign-in window opens. Justin signs in and authorizes Git Credential Manager. After that, Terry's PC can publish without signing in again.
6. **Desktop shortcuts.** Open `Documents\songbook\tools`, right-click **Update Songbook.cmd** → **Show more options** → **Send to → Desktop (create shortcut)**. Do the same for **Publish App.cmd** if you'll maintain the app.
7. **First run.** Double-click Update Songbook. The first time:
   - It finds the Songbook folder in Drive by itself. If it asks, type the folder path, like `G:\My Drive\Songbook`.
   - A new Chrome window opens. Sabrina (or you, with her login) signs in to **her** UG account there, opens her Favorites, then you press Enter in the black window. The window stays signed in after that.
   - The first run also fetches the 50 older favorites that never made it to her iPad. Expect about an hour.

---

## Maintaining the app

The app is a website hosted free on GitHub Pages at **justinryanwalker.github.io/songbook**. Her iPad keeps an offline copy and checks for a newer one whenever Songbook is opened online. Her songs live only on her iPad, never on the website.

### What's in the folder

| File | What it is |
|---|---|
| `index.html` | The whole Songbook app: screens, search, tags, transpose, editor. |
| `sw.js` | Keeps the app working offline. Its `VERSION` line must go up by one for each app change (Publish App does this for you). |
| `manifest.webmanifest`, `icon-180.png`, `icon-512.png` | App name and Home Screen icon. |
| `streamer-tags.json` | Tags copied from Sabrina's Streamer Songlist (streamersonglist.com/t/sabrinasoloshow), matched to songs by title and artist. |
| `decade-tags.json` | One-time decade tags for songs that came in before release years were looked up. |
| `collector/ug-favorites-collector.js` | The script that fetches favorites from UG. Update Songbook runs it in Chrome for you. |
| `tools/Update Songbook.cmd` → `update-songbook.ps1` | The one-click update. |
| `tools/Publish App.cmd` → `publish-app.ps1` | Sends app changes to GitHub. |
| `tools/config.json` | Your Drive folder path. Made on the first run and kept only on your PC. |
| `README.md` | How the app and collector work in detail. |
| `HANDOFF.md` | This guide. |

### Changing the app

1. Edit the files in `Documents\songbook` with any text editor (Notepad works; VS Code is nicer). Most changes are in `index.html`.
2. Double-click **Publish App**. It:
   - gets the latest copy from GitHub,
   - raises `VERSION` in `sw.js` if an app file changed,
   - asks for a short note ("Bigger chord letters"), commits and pushes,
   - waits until the live site shows the new version.
3. Tell Sabrina to open Songbook while online, then close it fully (swipe it away) and reopen it.

Changes to the collector or the tools only need Publish App too. They don't change her iPad.

To undo a bad change, ask Justin. Every published version is kept in GitHub's history.

### Updating tags from her Streamer Songlist

If Sabrina changes the tags on her Streamer Songlist, `streamer-tags.json` needs rebuilding from that site, then Publish App. The app only adds tags that are new on her list; tags she removed by hand stay removed. Ask Justin (or Claude) to rebuild the file.

---

## Good to know

- **Use the same PC every time.** The Songbook Chrome window remembers what it has fetched. On a different computer, set it up the same way and keep the zips in the Drive folder so it knows what's already there.
- **Release years** come from Apple's iTunes search, or MusicBrainz if iTunes has no match. Only the song title and artist are sent. A song with no year found shows under **?** in Songbook, where Sabrina can tag it by hand.
- **Ultimate Guitar's terms** discourage automated access. The collector only reads her own favorites, at a slow, human pace, but use it at your own risk.
- **Backups.** Sabrina can save everything from Songbook (••• → Back up all songs) into the Drive folder now and then. Importing that zip on a new iPad restores songs, keys and tags.
