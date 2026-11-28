/*
 * Ultimate Guitar Favorites -> ChordPro collector
 * -----------------------------------------------
 * Runs in YOUR signed-in browser (Chrome or Edge on a computer) and saves the
 * songs in your own Favorites as ChordPro (.cho) files, bundled in one .zip.
 *
 * How to use (see README.md for the full walkthrough):
 *   1. Sign in at ultimate-guitar.com and open your Favorites ("My Tabs") page:
 *        https://www.ultimate-guitar.com/user/mytabs
 *   2. Press F12 -> Console, paste this whole file, press Enter.
 *      It finds your favorites and opens the first song page.
 *   3. On that song page, open the Console again (F12), press the Up arrow to
 *      bring the script back, and press Enter. It downloads each song slowly
 *      (45-60 seconds apart, at random, with a 3-5 minute break every 15-25
 *      songs) and then saves "UG Favorites <date>.zip". Expect roughly
 *      1 hour per 60 songs. Keep the tab open and the computer awake.
 *
 * It also reads the transpose (and sharps/flats) saved on each favorite in
 * your UG account. New songs get it as they're fetched. Songs saved by an
 * earlier run get theirs read once, 30-45 seconds apart. The zip includes
 * ug-transpose.json, and importing the zip into Songbook applies it.
 *
 * For each new song it also looks up the release year (Apple's iTunes search,
 * or MusicBrainz if iTunes has no match; only the title and artist are sent)
 * and writes {x_year} and {x_genre} into the .cho. Songbook uses them to tag the
 * song with its decade, plus 🌵 for Country and 🎄 for Holiday.
 *
 * Each song is saved in the browser as soon as it arrives, so closing the tab
 * loses nothing: paste the script on any song page to download what was saved.
 * Re-running later only fetches favorites that weren't saved before
 * (you'll be asked).
 *
 * It only reads pages you can already open yourself. It is deliberately slow
 * to stay gentle on the site. Ultimate Guitar's terms discourage automated
 * access, so use it for your own library, at your own risk.
 */
(async function UGSongbookCollector() {
  'use strict';

  // Pacing: unhurried and irregular, like someone working through a list.
  const GAP_MIN_MS = 45000;            // shortest wait between songs
  const GAP_MAX_MS = 60000;            // longest wait between songs
  const BREAK_EVERY = [15, 25];        // take a longer break after this many songs (random)
  const BREAK_MS = [180000, 300000];   // break length: 3-5 minutes (random)
  const TR_GAP_MS = [30000, 45000];    // wait after reading only a transpose (no song page)
  const SLOW_DOWN_MS = 300000;         // if the site pushes back, wait 5 minutes
  const TR_KEY = 'songbook_tr_progress';   // tab id -> { t: transpose, f: flats }
  const TR_DIRTY_KEY = 'songbook_tr_dirty'; // set when transposes were read since the last zip
  const TR_FILE = 'ug-transpose.json';
  const TR_API = 'https://api-web.ultimate-guitar.com/v1/tab/settings/settings?tab_id=';
  // Transposes read on 2026-11-27 before this was part of the collector (tab id -> [transpose, flats]).
  const TR_SEED = { 10730: [0, 0], 82067: [-3, 0], 103899: [0, 0], 171488: [-2, 0], 355074: [0, 0], 366291: [3, 0], 584043: [0, 0], 675427: [5, 0], 951790: [0, 0], 958714: [0, 0], 1083083: [0, 0], 1237247: [0, 0], 1694152: [0, 0], 3012761: [0, 0], 3924788: [0, 0], 4705433: [0, 0], 4832702: [0, 0], 4912954: [0, 0] };
  const HASH_KEY = 'ugsongbook=';
  const DONE_KEY = 'ugsongbook_done_v1';
  const SKIP_TYPES = /^(pro|guitar pro|official|video|power|power tab)$/i;

  /* ======================= ChordPro conversion ======================= */

  const hasChord = (l) => /\[ch\]/.test(l);
  const stripChordTags = (l) => l.replace(/\[\/?ch\]/g, '');
  // Literal brackets/braces in lyrics would be misread as chords/directives.
  const safeText = (t) => t.replace(/\[/g, '(').replace(/\]/g, ')').replace(/[{]/g, '(').replace(/[}]/g, ')');

  function isPureChordLine(l) {
    return hasChord(l) && l.replace(/\[ch\][\s\S]*?\[\/ch\]/g, '').trim() === '';
  }
  function isHeader(l) {
    return !hasChord(l) && /^\s*\[[^\[\]]{1,40}\]\s*:?\s*$/.test(l);
  }
  function isTabLine(l) {
    const t = l.trim();
    if (!t || hasChord(l)) return false;
    if (/^[A-Ga-g][#b]?\s*[|:]/.test(t) && (t.match(/-/g) || []).length >= 4) return true;
    return /\|/.test(t) && (t.match(/-/g) || []).length >= 8 && /^[\s\-|0-9hpbrsx~\/\\().^*]+$/.test(t);
  }
  function chordPositions(l) {
    const re = /\[ch\]([\s\S]*?)\[\/ch\]/g;
    const res = [];
    let col = 0, last = 0, m;
    while ((m = re.exec(l))) {
      col += m.index - last;
      res.push({ col, name: m[1].trim() });
      col += m[1].length;
      last = re.lastIndex;
    }
    return res;
  }
  function mergeChordsIntoLyric(chordLine, lyricLine) {
    let lyric = safeText(lyricLine.replace(/\s+$/, ''));
    const pos = chordPositions(chordLine);
    for (let i = pos.length - 1; i >= 0; i--) {
      const { col, name } = pos[i];
      if (!name) continue;
      if (lyric.length < col) lyric = lyric.padEnd(col, ' ');
      lyric = lyric.slice(0, col) + '[' + name + ']' + lyric.slice(col);
    }
    return lyric;
  }
  function inlineChords(l) {
    return l
      .split(/(\[ch\][\s\S]*?\[\/ch\])/)
      .map((part, i) => (i % 2 ? '[' + stripChordTags(part).trim() + ']' : safeText(part)))
      .join('')
      .replace(/\s+$/, '');
  }

  function ugToChordPro(content, info) {
    const head = [];
    const d = (k, v) => {
      if (v === undefined || v === null || String(v).trim() === '') return;
      head.push(`{${k}: ${String(v).replace(/[{}\r\n]/g, ' ').trim()}}`);
    };
    d('title', info.title);
    d('artist', info.artist);
    d('key', info.key);
    if (info.capo > 0) d('capo', info.capo);
    if (info.tuning && info.tuning.name && !/^standard$/i.test(info.tuning.name)) {
      d('comment', 'Tuning: ' + [info.tuning.name, info.tuning.value].filter(Boolean).join(' - '));
    }
    d('x_ug_id', info.id);
    d('x_ug_type', info.type);
    d('x_ug_url', info.url);
    d('x_year', info.year);
    d('x_genre', info.genre);

    const lines = content.replace(/\r\n?/g, '\n').replace(/\[\/?tab\]/g, '').split('\n');
    const body = [];

    if (!/\[ch\]/.test(content)) {
      // Plain tablature (no chord markup): keep it exactly as written.
      body.push('{start_of_tab}', ...lines.map((l) => l.replace(/\s+$/, '')), '{end_of_tab}');
    } else {
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (isTabLine(l)) {
          body.push('{start_of_tab}');
          while (i < lines.length && isTabLine(lines[i])) body.push(lines[i++].replace(/\s+$/, ''));
          i--;
          body.push('{end_of_tab}');
        } else if (isHeader(l)) {
          body.push(`{comment: ${l.trim().replace(/^\[|\]\s*:?$/g, '').replace(/[{}]/g, '').trim()}}`);
        } else if (isPureChordLine(l)) {
          const next = lines[i + 1];
          if (next !== undefined && next.trim() && !hasChord(next) && !isHeader(next) && !isTabLine(next)) {
            body.push(mergeChordsIntoLyric(l, next));
            i++;
          } else {
            body.push(inlineChords(l));
          }
        } else {
          body.push(inlineChords(l));
        }
      }
    }
    const text = body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    return head.join('\n') + '\n\n' + text + '\n';
  }

  /* ======================= page data helpers ======================= */

  function getStore(doc) {
    const el = doc.querySelector('.js-store');
    if (el) {
      try { return JSON.parse(el.getAttribute('data-content')).store; } catch (e) { /* fall through */ }
    }
    return doc === document && window.UGAPP ? window.UGAPP.store : null;
  }

  function extractSong(store, path) {
    const d = store && store.page && store.page.data;
    if (!d || !d.tab) return { error: 'song data not found on page' };
    const tab = d.tab, tv = d.tab_view || {}, meta = tv.meta || {};
    const content = tv.wiki_tab && tv.wiki_tab.content;
    if (!content || !content.trim()) {
      return { error: tv.blocked ? 'not available (blocked)' : 'no text version (Pro/official tab)' };
    }
    const info = {
      id: tab.id,
      title: tab.song_name,
      artist: tab.artist_name,
      type: tab.type || tab.type_name,
      version: tab.version,
      key: meta.tonality || tab.tonality_name,
      capo: Number(meta.capo) || 0,
      tuning: meta.tuning,
      url: tab.tab_url || 'https://tabs.ultimate-guitar.com' + path,
    };
    return { info, content, text: ugToChordPro(content, info) };
  }

  /* ======================= release year lookup ======================= */
  // Songbook tags each new song with its decade. The year comes from Apple's iTunes
  // search, or MusicBrainz if iTunes has no match. Only the song title and artist are
  // sent. No confident match means no year, and the song shows under "?" in Songbook.
  // UG drops apostrophes ("Lets Stay Together"), so they're dropped here too before comparing.
  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’‘`]/g, '').toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/&/g, ' and ').replace(/^\s*the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const sameArtist = (a, b) => {
    a = fold(a); b = fold(b);
    if (!a || !b) return false;
    if (a === b || a.includes(b) || b.includes(a)) return true;
    // "Hall and Oates" vs "Daryl Hall and John Oates": every word of one name is in the other.
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    const words = new Set(l.split(' '));
    return s.split(' ').length > 1 && s.split(' ').every((w) => words.has(w));
  };
  const sameTitle = (a, b) => { a = fold(a); b = fold(b); return !!a && !!b && (a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ')); };
  const okYear = (y) => y >= 1900 && y <= new Date().getFullYear();

  async function lookupYear(artist, title) {
    // "Misc Christmas", "Misc Cartoons" and the like aren't real artists, so there is nothing to match.
    if (!artist || !title || /^misc\b/i.test(artist)) return null;
    try {
      const r = await fetch('https://itunes.apple.com/search?entity=song&limit=25&term=' + encodeURIComponent(artist + ' ' + title));
      if (r.ok) {
        const hits = ((await r.json()).results || [])
          .filter((x) => sameArtist(x.artistName, artist) && sameTitle(x.trackName, title) && x.releaseDate)
          .map((x) => ({ year: parseInt(x.releaseDate, 10), genre: x.primaryGenreName || '' }))
          .filter((x) => okYear(x.year))
          .sort((a, b) => a.year - b.year);
        if (hits.length) return { year: hits[0].year, genre: hits[0].genre, source: 'iTunes' };
      }
    } catch (e) { /* try the next source */ }
    try {
      const q = `recording:"${title.replace(/"/g, '')}" AND artist:"${artist.replace(/"/g, '')}"`;
      const r = await fetch('https://musicbrainz.org/ws/2/recording/?fmt=json&limit=25&query=' + encodeURIComponent(q));
      if (r.ok) {
        const years = ((await r.json()).recordings || [])
          .filter((x) => (x.score || 0) >= 90 && sameTitle(x.title, title)
            && (x['artist-credit'] || []).some((c) => sameArtist(c.name, artist)))
          .map((x) => parseInt(x['first-release-date'], 10))
          .filter(okYear)
          .sort((a, b) => a - b);
        if (years.length) return { year: years[0], genre: '', source: 'MusicBrainz' };
      }
    } catch (e) { /* no year */ }
    return null;
  }

  function collectFavorites() {
    const found = new Map();
    const add = (url, type, title, artist) => {
      let u;
      try { u = new URL(url, 'https://tabs.ultimate-guitar.com'); } catch (e) { return; }
      if (!/^\/tab\//.test(u.pathname)) return;
      if (!found.has(u.pathname)) found.set(u.pathname, { p: u.pathname, type: type || '', title: title || '', artist: artist || '' });
    };
    // Ignore "recommended / top / latest ..." lists that also appear on pages.
    const SKIP_KEYS = /recommend|^top|latest|popular|trend|similar|chart|related|recent|suggest|best_pro/i;
    const seen = new Set();
    (function walk(o, depth) {
      if (!o || typeof o !== 'object' || depth > 10 || seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
      if (typeof o.tab_url === 'string') add(o.tab_url, o.type || o.type_name, o.song_name, o.artist_name);
      for (const k of Object.keys(o)) if (!SKIP_KEYS.test(k)) walk(o[k], depth + 1);
    })(getStore(document)?.page?.data, 0);
    if (!found.size) {
      const main = document.querySelector('main, article') || document.body;
      main.querySelectorAll('a[href*="/tab/"]').forEach((a) => add(a.href));
    }
    return [...found.values()];
  }

  /* ======================= zip (no compression) ======================= */

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function makeZip(files) {
    const enc = new TextEncoder();
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const locals = [], centrals = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      locals.push(lh.buffer, name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true);
      ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      centrals.push(ch.buffer, name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = centrals.reduce((n, b) => n + b.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...locals, ...centrals, end.buffer], { type: 'application/zip' });
  }

  // Test hook (used only when this file is loaded by the test script in Node).
  if (globalThis.__UGSB_TEST__) {
    Object.assign(globalThis.__UGSB_TEST__, { ugToChordPro, extractSong, makeZip, crc32, lookupYear });
    return;
  }

  /* ======================= on-page panel ======================= */

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let stopRequested = false;
  const between = (lo, hi) => lo + Math.random() * (hi - lo);
  // Average of two randoms: waits cluster mid-range with the odd short or long one.
  const songGap = () => GAP_MIN_MS + ((Math.random() + Math.random()) / 2) * (GAP_MAX_MS - GAP_MIN_MS);
  const nextBreakAfter = () => Math.round(between(BREAK_EVERY[0], BREAK_EVERY[1]));
  const fmtTime = (ms) => {
    const m = Math.round(ms / 60000);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  };
  // Waits `ms`, showing a countdown; `label` is e.g. "Next song" or "Taking a short break".
  async function politeWait(ms, label, onTick) {
    const until = Date.now() + ms;
    while (!stopRequested && Date.now() < until) {
      if (onTick) onTick(`${label} in ${Math.ceil((until - Date.now()) / 1000)}s`);
      await sleep(500);
    }
  }

  /* ======================= on-page panel ======================= */

  function makePanel() {
    document.getElementById('ugsb-panel')?.remove();
    const box = document.createElement('div');
    box.id = 'ugsb-panel';
    box.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;width:370px;max-height:80vh;overflow:auto;background:#16181d;color:#eee;font:13px/1.45 system-ui,sans-serif;padding:14px 16px;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.5)';
    const title = document.createElement('div');
    title.textContent = 'Songbook collector';
    title.style.cssText = 'font-weight:700;font-size:14px';
    const status = document.createElement('div');
    status.style.cssText = 'margin:8px 0';
    const wait = document.createElement('div');
    wait.style.cssText = 'margin:-4px 0 8px;color:#a7acb8;font-variant-numeric:tabular-nums';
    const track = document.createElement('div');
    track.style.cssText = 'height:6px;background:#2c2f36;border-radius:3px;overflow:hidden';
    const bar = document.createElement('div');
    bar.style.cssText = 'height:100%;width:0;background:#4ade80;transition:width .3s';
    track.appendChild(bar);
    const buttons = document.createElement('div');
    buttons.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:12px';
    const tip = document.createElement('div');
    tip.style.cssText = 'margin-top:10px;font-size:12px;color:#d9c27a';
    const logBox = document.createElement('div');
    logBox.style.cssText = 'margin-top:10px;font-size:12px;color:#a7acb8;white-space:pre-wrap';
    box.append(title, status, wait, track, buttons, tip, logBox);
    document.body.appendChild(box);
    return {
      status: (t) => { status.textContent = t; },
      wait: (t) => { wait.textContent = t; },
      tip: (t) => { tip.textContent = t; },
      progress: (f) => { bar.style.width = Math.round(f * 100) + '%'; },
      log: (t) => { logBox.textContent = t + '\n' + logBox.textContent; },
      clearButtons: () => { buttons.textContent = ''; },
      addButton: (label, onClick, primary) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = `padding:7px 11px;border-radius:6px;border:0;cursor:pointer;color:#fff;background:${primary ? '#2f7d5b' : '#3b3f48'}`;
        b.onclick = onClick;
        buttons.appendChild(b);
        return b;
      },
      remove: () => box.remove(),
    };
  }

  /* ======================= saved songs (survive closing the tab) ======================= */
  // Every song is written to this browser's storage for tabs.ultimate-guitar.com as
  // soon as it's fetched, so closing the tab, a crash, or sleep loses nothing.

  function openSavedDB() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('ugsongbook', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'path' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function savedRun(mode, fn) {
    const db = await openSavedDB();
    return new Promise((res, rej) => {
      const t = db.transaction('songs', mode);
      const r = fn(t.objectStore('songs'));
      t.oncomplete = () => { db.close(); res(r && 'result' in r ? r.result : undefined); };
      t.onerror = t.onabort = () => { db.close(); rej(t.error); };
    });
  }
  const loadSaved = () => savedRun('readonly', (s) => s.getAll());
  const putSaved = (recs) => savedRun('readwrite', (s) => { recs.forEach((r) => s.put(r)); });
  const clearSaved = () => savedRun('readwrite', (s) => { s.clear(); });

  /* ---- transposes saved on her UG account ---- */
  // Kept in this browser's storage for tabs.ultimate-guitar.com, apart from the songs,
  // so "Forget saved songs" doesn't lose them.
  const tabIdOf = (path) => (String(path).match(/-(\d+)$/) || [])[1];
  function loadTransposes() {
    let tr = {};
    try { tr = JSON.parse(localStorage.getItem(TR_KEY) || '{}') || {}; } catch (e) { tr = {}; }
    for (const [id, v] of Object.entries(TR_SEED)) if (!(id in tr)) tr[id] = { t: v[0], f: v[1] };
    return tr;
  }
  const transposes = loadTransposes();
  const trDirty = () => localStorage.getItem(TR_DIRTY_KEY) === '1';
  function saveTranspose(id, t, f) {
    transposes[id] = { t, f };
    try { localStorage.setItem(TR_KEY, JSON.stringify(transposes)); localStorage.setItem(TR_DIRTY_KEY, '1'); } catch (e) { /* kept in memory */ }
  }
  // Reads one favorite's saved settings. Returns { t, f }, or throws.
  async function fetchTranspose(id) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const r = await fetch(TR_API + id, { credentials: 'include' });
      if (r.status === 429 || r.status === 403 || r.status === 503) {
        ui.log(`Site asked us to slow down (HTTP ${r.status}). Waiting 5 minutes...`);
        await politeWait(SLOW_DOWN_MS, 'Trying again', ui.wait);
        if (stopRequested) throw new Error('stopped');
        continue;
      }
      if (!r.ok) throw new Error('transpose: HTTP ' + r.status);
      const j = await r.json();
      const d = ((j && j.info) || {})['tools_tab:' + id];
      const data = (d && d.data) || {};
      return { t: Number(data.transpose) || 0, f: data.flats ? 1 : 0 };
    }
    throw new Error('rate limited');
  }
  function transposeFile() {
    const songs = {};
    for (const [id, v] of Object.entries(transposes)) if (v && (v.t || v.f)) songs[id] = [v.t || 0, v.f ? 1 : 0];
    return { name: TR_FILE, text: JSON.stringify({ version: new Date().toISOString().slice(0, 10), source: 'Ultimate Guitar favorites', read: Object.keys(transposes).length, songs }) };
  }

  // Builds the zip and starts the download right away (no waiting), so it works
  // straight from a button click. Every zip carries all the transposes read so far.
  function downloadZip(recs) {
    const used = new Set();
    const files = recs.map((r) => {
      let n = r.name, i = 2;
      while (used.has(n.toLowerCase())) n = r.name.replace(/\.cho$/, ` ${i++}.cho`);
      used.add(n.toLowerCase());
      return { name: n, text: r.text };
    });
    files.push(transposeFile());
    try { localStorage.removeItem(TR_DIRTY_KEY); } catch (e) { /* ignore */ }
    const d = new Date(), pad = (x) => String(x).padStart(2, '0');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(makeZip(files));
    a.download = `UG Favorites ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 120000);
    recs.forEach((r) => { r.downloaded = true; });
    putSaved(recs).catch(() => {});
    return a.download;
  }

  /* ======================= step 1: favorites page ======================= */

  const onTabsSite = location.hostname === 'tabs.ultimate-guitar.com' || !!globalThis.__UGSB_LOCAL_TEST__;

  if (!onTabsSite) {
    const favs = collectFavorites();
    const usable = favs.filter((f) => !SKIP_TYPES.test(f.type));
    if (!usable.length) {
      alert('No favorites found on this page.\n\nSign in, open https://www.ultimate-guitar.com/user/mytabs, scroll so the list is showing, then run this again.');
      return;
    }
    const skipped = favs.length - usable.length;
    // tools\update-songbook.ps1 sets __UGSB_AUTO__ and re-runs the script on the next page itself.
    const ok = globalThis.__UGSB_AUTO__ || confirm(
      `Found ${usable.length} favorites to save` +
      (skipped ? ` (${skipped} Pro/official/video tabs have no text version and will be skipped)` : '') +
      '.\n\nNext, the first song page will open. When it has loaded:\n' +
      '  1. Open the Console again (F12)\n  2. Press the Up arrow to bring this script back\n  3. Press Enter\n\nContinue?'
    );
    if (!ok) return;
    const list = usable.map((f) => f.p);
    location.href = 'https://tabs.ultimate-guitar.com' + list[0] + '#' + HASH_KEY + encodeURIComponent(JSON.stringify(list));
    return;
  }

  /* ======================= step 2: fetch songs ======================= */

  const ui = makePanel();
  let saved = [];
  try { saved = await loadSaved(); } catch (e) { ui.log('Warning: this browser blocked storage, so progress is only kept until the tab closes.'); }
  const savedByPath = new Map(saved.map((r) => [r.path, r]));
  const notDownloaded = () => [...savedByPath.values()].filter((r) => !r.downloaded);
  const legacyDone = new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); // from older versions
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  function showSavedActions(statusPrefix) {
    ui.clearButtons();
    const nd = notDownloaded(), all = [...savedByPath.values()];
    ui.status((statusPrefix || '') + (all.length
      ? `${plural(all.length, 'song')} saved in this browser` + (nd.length ? `, ${nd.length} not downloaded yet.` : ', all downloaded.')
      : 'No songs saved in this browser.'));
    if (nd.length || trDirty()) {
      ui.addButton(nd.length ? `Download ${plural(nd.length, 'new song')}` + (trDirty() ? ' and transposes' : '') : 'Download new transposes', () => {
        ui.log('Downloaded ' + downloadZip(nd));
        showSavedActions();
      }, true);
    }
    if (all.length) {
      ui.addButton(`Download all ${plural(all.length, 'saved song')}`, () => {
        ui.log('Downloaded ' + downloadZip(all));
        showSavedActions();
      });
      ui.addButton('Forget saved songs', async () => {
        if (!confirm('Remove the saved copies from this browser?\n\nZip files you already downloaded are not affected. The next run will fetch every favorite again.')) return;
        await clearSaved().catch(() => {});
        localStorage.removeItem(DONE_KEY);
        savedByPath.clear();
        ui.status('Saved songs removed from this browser.');
        showSavedActions();
      });
    }
    ui.addButton('Close', () => ui.remove());
  }

  const hash = decodeURIComponent(location.hash.slice(1));
  if (!hash.startsWith(HASH_KEY)) {
    // Opened without a list: offer the songs saved by earlier (maybe interrupted) runs.
    if (!savedByPath.size) {
      ui.remove();
      alert('Start on your Favorites page first:\nhttps://www.ultimate-guitar.com/user/mytabs\n\nRun the script there and it will bring you here with your list.');
      return;
    }
    const nd = notDownloaded().length;
    ui.status(`${plural(savedByPath.size, 'song')} saved in this browser` + (nd ? `, ${nd} not downloaded yet.` : ', all downloaded.'));
    ui.wait('To fetch more favorites, run the script on your Favorites page.');
    ui.progress(1);
    showSavedActions();
    return;
  }

  let list;
  try { list = JSON.parse(hash.slice(HASH_KEY.length)); } catch (e) { ui.remove(); alert('Could not read the favorites list. Start again from the Favorites page.'); return; }

  // Songs already in Songbook from another computer (tab ids), set by tools\update-songbook.ps1
  // before this script runs. They count as fetched, with their key already read.
  const seeded = new Set((globalThis.__UGSB_KNOWN__ || []).map(String));
  const known = (p) => savedByPath.has(p) || legacyDone.has(p) || seeded.has(tabIdOf(p));
  const hasTranspose = (p) => { const id = tabIdOf(p); return !id || id in transposes || seeded.has(id); };
  const already = list.filter(known).length;
  const trMissing = list.filter((p) => !hasTranspose(p)).length;
  // Ask what to do, with buttons in the panel.
  ui.status(`${plural(list.length, 'favorite')}: ${already} saved in this browser, ${trMissing} transposes still to read.`);
  ui.wait('Choose what to fetch:');
  ui.tip('Songs already in Songbook from another computer or an earlier zip? Choose "Transposes only" so they aren\'t fetched again.');
  const mode = await new Promise((res) => {
    if (globalThis.__UGSB_AUTO__) { res('new'); return; }   // unattended run from the update script
    ui.addButton(`New songs and transposes (${list.length - already} songs)`, () => res('new'), true);
    ui.addButton(`Transposes only (${trMissing})`, () => res('tr'));
    if (already) ui.addButton('Everything again', () => res('all'));
    ui.addButton('Cancel', () => res('cancel'));
  });
  ui.clearButtons(); ui.tip(''); ui.wait('');
  if (mode === 'cancel') { showSavedActions(); return; }
  // One job per favorite: fetch the song, read its transpose, or both.
  // Songs come first (missing and new ones, with their transposes), so they're all saved
  // within the first hour or so; reading the remaining transposes follows.
  const jobs = list
    .map((p) => ({ path: p, song: mode === 'all' || (mode === 'new' && !known(p)), tr: mode === 'all' || !hasTranspose(p) }))
    .filter((j) => j.song || j.tr);
  jobs.sort((a, b) => Number(b.song) - Number(a.song));
  const lastSongJob = jobs.map((j) => j.song).lastIndexOf(true);
  if (!jobs.length) {
    ui.progress(1);
    showSavedActions('Nothing new to fetch: every favorite and its transpose is already saved. ');
    globalThis.__UGSB_DONE__ = { songs: 0, transposes: 0, problems: [], nothingNew: true };
    return;
  }

  const problems = [];
  let savedThisRun = 0, running = true;
  const fileSafe = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';

  ui.tip('Keep this tab open and in front, and don’t let the computer sleep. Each song is saved as it arrives, so if the tab closes, run the script again on any song page to download what was saved.');
  ui.addButton('Stop and download', () => {
    stopRequested = true;
    const nd = notDownloaded();
    if (nd.length || trDirty()) ui.log('Downloaded ' + downloadZip(nd));
    else ui.log('Nothing new saved yet, so there was nothing to download.');
    ui.status('Stopping...');
    ui.wait('');
  }, true);
  ui.addButton('Download what’s saved so far', () => {
    const nd = notDownloaded();
    if (!nd.length && !trDirty()) { ui.log('Nothing new saved since the last download.'); return; }
    ui.log('Downloaded ' + downloadZip(nd) + ' - still running.');
  });
  // Warn before closing the tab with songs not downloaded yet (they stay saved either way).
  window.addEventListener('beforeunload', (e) => {
    if (running && (notDownloaded().length || trDirty())) { e.preventDefault(); e.returnValue = ''; }
  });

  async function fetchStore(path) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const r = await fetch(path, { credentials: 'include' });
      if (r.status === 429 || r.status === 403 || r.status === 503) {
        ui.log(`Site asked us to slow down (HTTP ${r.status}). Waiting 5 minutes...`);
        await politeWait(SLOW_DOWN_MS, 'Trying again', ui.wait);
        if (stopRequested) throw new Error('stopped');
        continue;
      }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      const store = getStore(doc);
      if (!store) throw new Error('no song data on page (security check?)');
      return store;
    }
    throw new Error('rate limited');
  }

  let failuresInARow = 0, transposesThisRun = 0;
  let breakAfter = nextBreakAfter(), sinceBreak = 0;
  // Rough time left: average gap per job plus a share of the breaks.
  const breakShare = ((BREAK_MS[0] + BREAK_MS[1]) / 2) / ((BREAK_EVERY[0] + BREAK_EVERY[1]) / 2);
  const avgFor = (j) => (j.song ? (GAP_MIN_MS + GAP_MAX_MS) / 2 : (TR_GAP_MS[0] + TR_GAP_MS[1]) / 2) + breakShare;
  const trGap = () => TR_GAP_MS[0] + ((Math.random() + Math.random()) / 2) * (TR_GAP_MS[1] - TR_GAP_MS[0]);
  const songJobs = jobs.filter((j) => j.song).length;
  ui.log(`To do: ${plural(songJobs, 'song')} to fetch, ${plural(jobs.filter((j) => j.tr).length, 'transpose')} to read.`);
  for (let i = 0; i < jobs.length && !stopRequested; i++) {
    const { path, song: getSong, tr: getTr } = jobs[i];
    const id = tabIdOf(path);
    ui.status(`${i + 1} of ${jobs.length}, about ${fmtTime(jobs.slice(i).reduce((n, j) => n + avgFor(j), 0))} left`);
    globalThis.__UGSB_PROGRESS__ = `${i + 1} of ${jobs.length}, about ${fmtTime(jobs.slice(i).reduce((n, j) => n + avgFor(j), 0))} left`;
    ui.wait(getSong ? 'Fetching song...' : 'Reading transpose...');
    ui.progress(i / jobs.length);
    try {
      if (getSong) {
        const song = extractSong(await fetchStore(path), path);
        if (song.error) {
          problems.push(`${path}: ${song.error}`);
          ui.log('Skipped: ' + path.split('/').pop() + ' (' + song.error + ')');
        } else {
          const { info } = song;
          const yr = await lookupYear(info.artist, info.title);
          if (yr) {
            info.year = yr.year; info.genre = yr.genre;
            song.text = ugToChordPro(song.content, info);
            ui.log(`Year ${yr.year}${yr.genre ? ', ' + yr.genre : ''} (${yr.source}): ${info.title}`);
          } else {
            ui.log('No release year found: ' + info.title);
          }
          const name = `${fileSafe(info.artist)} - ${fileSafe(info.title)} (${fileSafe(info.type || 'Chords')}${info.version > 1 ? ' v' + info.version : ''}).cho`;
          const rec = { path, name, text: song.text, downloaded: false, savedAt: Date.now() };
          savedByPath.set(path, rec);
          savedThisRun++;
          try { await putSaved([rec]); } catch (e) { ui.log('Warning: could not save to browser storage (' + e.message + ').'); }
          ui.log('Saved: ' + name);
        }
      }
      if (getTr && id) {
        try {
          const v = await fetchTranspose(id);
          saveTranspose(id, v.t, v.f);
          transposesThisRun++;
          if (v.t || v.f) ui.log(`Transpose ${v.t > 0 ? '+' : ''}${v.t}${v.f ? ', flats' : ''}: ` + path.split('/').pop());
        } catch (e) {
          if (String(e.message) === 'stopped') throw e;
          if (getSong) ui.log('Transpose not read (will try next run): ' + path.split('/').pop() + ' (' + e.message + ')');
          else throw e;
        }
      }
      failuresInARow = 0;
    } catch (e) {
      if (String(e.message) === 'stopped') break;
      problems.push(`${path}: ${e.message}`);
      ui.log('Problem: ' + path.split('/').pop() + ' (' + e.message + ')');
      if (++failuresInARow >= 3) {
        ui.log('Three problems in a row - stopping to be safe. Reload the page, complete any security check, and run again from the Favorites page; anything already saved will be skipped.');
        break;
      }
    }
    // Once the last song is in, download the songs right away so they can be imported
    // while the remaining transposes are read.
    if (i === lastSongJob && i < jobs.length - 1 && !stopRequested && notDownloaded().length) {
      ui.log('All songs fetched. Downloaded ' + downloadZip(notDownloaded()) + ' - import it into Songbook now. Still reading transposes; another zip comes when they’re done.');
    }
    if (i < jobs.length - 1 && !stopRequested) {
      if (++sinceBreak >= breakAfter) {
        const ms = between(BREAK_MS[0], BREAK_MS[1]);
        ui.log(`Taking a ${Math.round(ms / 60000)}-minute break.`);
        await politeWait(ms, 'Break over', ui.wait);
        sinceBreak = 0;
        breakAfter = nextBreakAfter();
      } else {
        await politeWait(getSong ? songGap() : trGap(), 'Next one', ui.wait);
      }
    }
  }

  running = false;
  ui.progress(1);
  ui.wait('');
  ui.tip('');
  // A full run downloads automatically; after Stop, any song that finished
  // arriving afterwards is offered with the buttons below.
  if (!stopRequested && (notDownloaded().length || trDirty())) ui.log('Downloaded ' + downloadZip(notDownloaded()));
  showSavedActions(
    (stopRequested ? 'Stopped. ' : 'Finished. ') +
    `Saved ${plural(savedThisRun, 'song')} and ${plural(transposesThisRun, 'transpose')} this run` + (problems.length ? `, ${problems.length} skipped` : '') +
    '. Check your Downloads folder; if no zip appeared, use the buttons below. '
  );
  if (problems.length) console.warn('Songbook collector - skipped:\n' + problems.join('\n'));
  // Read by tools\update-songbook.ps1 to know the run is over.
  globalThis.__UGSB_DONE__ = { songs: savedThisRun, transposes: transposesThisRun, problems, stopped: stopRequested };
})();
