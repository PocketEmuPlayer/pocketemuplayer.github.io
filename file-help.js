/* file-help.js — phone-proof file handling, in front of every save loader on the site.
 * 1) Any file the site is handed (Load a save, the editor's picker, Transfer Hub) is looked at first:
 *    - a .zip is opened in the browser and the save inside it is used (several saves: all of them go on);
 *    - a save whose name got mangled on the way ("Emerald.sav (1)", "Emerald.sav.txt", no extension, BizHawk
 *      ".SaveRAM", RetroArch ".srm") is passed on under a plain .sav name, so every reader accepts it;
 *    - an emulator save STATE, the game itself (ROM), a picture or a document is stopped with plain words
 *      on what to pick instead, and a link to the guide.
 * 2) The editor's file picker no longer limits the extensions, so phones can choose .srm / .dsv / .zip files.
 * 3) "Where's my save file?" page (route savehelp): where the popular emulators keep the in-game save.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch { alert(m); } };
 const GUIDE = ' See “Where’s my save file?” for where your emulator keeps it.';

 /* ---------- what is this file? ---------- */
 const has = (b, o, sig) => sig.every((x, i) => b[o + i] === x);
 const ext = n => (String(n).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
 const STATE_EXT = /\.(state\d*|state\.auto|ss\d|sgm|ds\d|dst|ml\d|svs|sta|st\d|gqs|savestate)$/i;
 const POKE_EXT = /\.(pk[1-9]|ck3|xk3|bk4|rk4|pb7|pb8|pa8|pa9|pgt|pcd|pgf|wc[4-9]|wc[67]full|wb7|wb8|wa8|wr7)$/i; // single Pokémon and Mystery Gift files
 const ROM_EXT = /\.(gba|gb|gbc|sgb|nds|dsi|3ds|cia|cci|nsp|xci|z64|n64|v64)$/i;
 function isSave(b, name) {
  if (b.length < 0x2000) return false;
  try { const i = SaveSniff.identify(b); if (i && (i.family || i.blank)) return true; } catch {}
  try { if (globalThis.Gen1Inspect && Gen1Inspect.profile(b)) return true; } catch {}
  try { if (globalThis.Gen2Inspect && Gen2Inspect.profile(b)) return true; } catch {}
  if (b.length >= 0x40000) for (const R of [globalThis.Gen4Inspect, globalThis.Gen5Inspect, globalThis.Gen6Inspect, globalThis.Gen7Inspect]) { try { const p = R && R.parse && R.parse(b, name); if (p && p.profile) return true; } catch {} }
  return false;
 }
 function romKind(b) {
  if (b.length >= 0xC0 && has(b, 4, [0x24, 0xFF, 0xAE, 0x51]) && b[0xB2] === 0x96) return 'a Game Boy Advance game (ROM)';
  if (b.length >= 0x150 && has(b, 0x104, [0xCE, 0xED, 0x66, 0x66])) return 'a Game Boy game (ROM)';
  if (b.length >= 0x200 && b[0x15C] === 0x56 && b[0x15D] === 0xCF) return 'a Nintendo DS game (ROM)';
  return '';
 }
 function otherKind(b) {
  if (has(b, 0, [0x89, 0x50, 0x4E, 0x47])) return 'a picture (PNG)';
  if (has(b, 0, [0xFF, 0xD8, 0xFF])) return 'a picture (JPEG)';
  if (has(b, 0, [0x47, 0x49, 0x46, 0x38])) return 'a picture (GIF)';
  if (has(b, 4, [0x66, 0x74, 0x79, 0x70])) return 'a photo or video';
  if (has(b, 0, [0x25, 0x50, 0x44, 0x46])) return 'a PDF document';
  if (has(b, 0, [0x52, 0x61, 0x72, 0x21])) return 'a RAR archive (unpack it first; the site opens .zip files)';
  if (has(b, 0, [0x37, 0x7A, 0xBC, 0xAF])) return 'a 7-Zip archive (unpack it first; the site opens .zip files)';
  if (has(b, 0, [0x52, 0x41, 0x53, 0x54, 0x41, 0x54, 0x45])) return 'a RetroArch save state';
  if (has(b, 0, [0x4D, 0x45, 0x4C, 0x4E])) return 'a melonDS save state';
  return '';
 }
 const STATE_WORDS = n => `${n} is a save state (a snapshot of the emulator), not the game’s own save. Save in the game (from the game’s menu, Save), then pick the battery save file: usually .sav, .srm or .dsv.${GUIDE}`;

 /* ---------- zip (stored or deflate), read in the browser ---------- */
 const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
 async function inflate(raw) {
  if (typeof DecompressionStream !== 'function') throw new Error('This browser can’t unpack .zip files. Unzip it first (Files app → tap the .zip), then pick the .sav.');
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
 }
 async function unzip(b) {
  let eo = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 0x10016); i--) if (u32(b, i) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error('The .zip file is damaged or incomplete. Download it again.');
  const n = u16(b, eo + 10), out = []; let p = u32(b, eo + 16);
  for (let k = 0; k < n && u32(b, p) === 0x02014b50; k++) {
   const method = u16(b, p + 10), csize = u32(b, p + 20), size = u32(b, p + 24), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), lo = u32(b, p + 42);
   const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
   if (name.endsWith('/') || /(^|\/)(__MACOSX|\.)/.test(name) || size > 64 * 1024 * 1024) continue;
   const start = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), raw = b.subarray(start, start + csize);
   out.push({ name: name.split('/').pop(), method, size, get: async () => method === 0 ? raw.slice() : method === 8 ? inflate(raw) : Promise.reject(new Error(`${name} uses a kind of compression the browser can’t open.`)) });
  }
  return out;
 }

 /* A clean name the readers accept: keep a known save extension, otherwise end in .sav. */
 function cleanName(n, b) {
  let s = String(n || 'save').replace(/\s*\(\d+\)(?=\.|$)/g, '').replace(/\.(txt|bin|download|crdownload|tmp)$/i, '');
  const e = ext(s);
  if (/^(sav|sa1|sps|dsv|srm)$/.test(e)) return s;
  s = s.replace(/\.(saveram|fla|dat|eep|bak)$/i, '').replace(/\.sav\s*\(\d+\)$/i, '');
  return (s.replace(/\.$/, '') || 'save') + (b && b.length >= 0x40000 && b.length % 0x40000 === 0x7A ? '.dsv' : '.sav');
 }
 const asFile = (bytes, name) => { try { return new File([bytes], name, { type: 'application/octet-stream' }); } catch { return { name, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }; } };

 /* prepare(files) -> { files, notes, stopped }: files to hand on (maybe renamed / unzipped), messages for the rest. */
 async function prepare(list) {
  const files = [], notes = [], stopped = [], pokeFiles = [], playFiles = [];
  // games, ROM-hack patches, and zips holding them go to Play (play-mods.js sorts them there)
  const isPatch = b => { const t = String.fromCharCode(...b.subarray(0, 5)); return t === 'PATCH' || t.startsWith('UPS1') || t.startsWith('BPS1') || (b[0] === 0xD6 && b[1] === 0xC3 && b[2] === 0xC4); };
  for (const f of list) {
   let b; try { b = new Uint8Array(await f.arrayBuffer()); } catch { files.push(f); continue; }
   if (!b.length) { files.push(f); continue; }
   if (has(b, 0, [0x50, 0x4B, 0x03, 0x04])) {
    try {
     const ents = await unzip(b), saves = [], states = [], roms = [];
     for (const z of ents) {
      if (ROM_EXT.test(z.name) || /\.(ips|ups|bps|xdelta|vcdiff|delta)$/i.test(z.name)) { roms.push(z.name); continue; }
      if (STATE_EXT.test(z.name) || /^(Core\.bin|Framebuffer\.bin)$/i.test(z.name)) { states.push(z.name); continue; }
      if (z.size < 0x2000 || z.size > 0x200000) continue;
      const d = await z.get(); if (isSave(d, z.name)) saves.push(asFile(d, cleanName(z.name, d)));
     }
     if (roms.length && globalThis.PlayMods) { playFiles.push(f); continue; } // a game or a hack (with its save, if any): Play takes the lot
     if (saves.length) { files.push(...saves); notes.push(`Opened ${f.name}: ${saves.map(s => s.name).join(', ')}.`); continue; }
     stopped.push(states.length && !roms.length ? STATE_WORDS(f.name) : roms.length ? `${f.name} holds the game itself (${roms[0]}), not a save. Pick the save file instead.${GUIDE}` : `${f.name} has no Pokémon save inside it${ents.length ? ` (it holds ${ents.slice(0, 3).map(z => z.name).join(', ')}${ents.length > 3 ? '…' : ''})` : ''}.${GUIDE}`);
    } catch (e) { stopped.push(`${f.name}: ${e.message || e}`); }
    continue;
   }
   if (has(b, 0, [0x1F, 0x8B])) { // gzip: a VBA .sgm state, or a gzipped save
    try { const d = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); if (isSave(d, f.name)) { const n = cleanName(String(f.name).replace(/\.gz$/i, ''), d); files.push(asFile(d, n)); notes.push(`Unpacked ${f.name} to ${n}.`); continue; } } catch {}
    stopped.push(STATE_WORDS(f.name)); continue;
   }
   if (POKE_EXT.test(f.name)) { pokeFiles.push(f); continue; } // a Pokémon or gift file: Mystery Gift & Pokémon files page
   const save = isSave(b, f.name);
   if (save) { const n = cleanName(f.name, b); if (n !== f.name) { files.push(asFile(b, n)); notes.push(`Opened ${f.name} as ${n}.`); } else files.push(f); continue; }
   const rom = romKind(b), other = otherKind(b);
   if ((rom || ROM_EXT.test(f.name) || isPatch(b)) && globalThis.PlayMods) { playFiles.push(f); continue; }
   if (rom || ROM_EXT.test(f.name)) { stopped.push(`${f.name} is ${rom || 'the game itself (ROM)'}, not a save. To play it here, use Play (your game stays on this device). The save is a separate, much smaller file (usually .sav, .srm or .dsv).${GUIDE}`); continue; }
   if (STATE_EXT.test(f.name) || /state/.test(other)) { stopped.push(STATE_WORDS(f.name)); continue; }
   if (other) { stopped.push(`${f.name} is ${other}, not a save file.${/picture|photo/.test(other) ? ' To add Pokémon from card photos, use Card Import.' : ''}${GUIDE}`); continue; }
   files.push(f); // unknown: the readers decide and explain
  }
  return { files, notes, stopped, pokeFiles, playFiles };
 }
 function report(r) {
  if (r.playFiles && r.playFiles.length && globalThis.PlayMods) { try { UI.go('emulation'); } catch {} PlayMods.bring(r.playFiles); if (!r.files.length && !r.stopped.length && !(r.pokeFiles && r.pokeFiles.length)) return; }
  if (r.pokeFiles && r.pokeFiles.length && globalThis.GiftsPage) { GiftsPage.openFiles(r.pokeFiles); if (!r.files.length && !r.stopped.length) return; }
  if (r.stopped.length) toast(r.stopped.join(' '), true);
  else if (r.notes.length) toast(r.notes.join(' '));
 }

 /* ---------- hooks ---------- */
 // Editor picker (#filePick): any file type, and look at it before every other listener (window capture runs first).
 const pick = document.getElementById('filePick');
 if (pick) {
  pick.removeAttribute('accept');
  window.addEventListener('change', async e => {
   if (e.target !== pick || pick.__helpPass || pick.__sniffPass) return;
   const f = pick.files && pick.files[0]; if (!f) return;
   e.stopImmediatePropagation();
   const asked = pick.__g3Asked;
   const r = await prepare([f]);
   if (!r.files.length) { pick.value = ''; return report(r); }
   if (r.notes.length) report(r);
   if (r.files.length > 1 && globalThis.HomeGallery) { pick.value = ''; return HomeGallery.loadFiles(r.files); }
   if (r.files[0] !== f && typeof DataTransfer === 'function') { const dt = new DataTransfer(); dt.items.add(r.files[0]); pick.files = dt.files; }
   pick.__g3Asked = asked;
   pick.__helpPass = true;
   try { pick.dispatchEvent(new Event('change', { bubbles: true })); } finally { pick.__helpPass = false; }
  }, true);
 }
 // Transfer Hub intake (Load a save with several files, the hub's own picker, Card Import's hand-off).
 const L = globalThis.Librarian;
 if (L && typeof L.intake === 'function' && !L.intake.__help) {
  const base = L.intake;
  const wrapped = async function (files, ...rest) {
   const list = [...(files || [])], real = list.filter(f => typeof File !== 'undefined' && f instanceof File);
   if (!real.length) return base.call(this, files, ...rest);
   const r = await prepare(real), keep = list.filter(f => !real.includes(f)).concat(r.files);
   if (r.stopped.length || r.files.some((f, i) => f !== real[i])) report(r);
   if (!keep.length) { this.intakeResults = []; return; }
   return base.call(this, keep, ...rest);
  };
  wrapped.__help = true; L.intake = wrapped;
 }

 /* ---------- downloads on phones ----------
    In-app browsers (Instagram, Facebook, Discord, Snapchat, Google app...) and an iPhone home-screen web app often
    ignore a download link: the file just never appears. There, a download goes through the share sheet instead
    ("Save to Files"), and if that isn't possible the user is told to open the site in Safari or Chrome. */
 const UA = navigator.userAgent || '', IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
 const WEBVIEW = /FBAN|FBAV|Instagram|Line\/|Discord|Snapchat|GSA\/|musical_ly|TikTok|Twitter|; wv\)/.test(UA) || (IOS && navigator.standalone === true);
 const nativeClick = HTMLAnchorElement.prototype.click;
 if (WEBVIEW && !nativeClick.__help) {
  const click = function () {
   const href = this.href || '', name = this.getAttribute('download');
   if (name == null || !/^(blob|data):/.test(href)) return nativeClick.call(this);
   (async () => {
    try {
     const blob = await (await fetch(href)).blob(), file = new File([blob], name || 'save.sav', { type: blob.type || 'application/octet-stream' });
     if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: file.name }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    nativeClick.call(this);
    toast(`If ${name || 'the file'} didn’t download, open this site in Safari or Chrome (this app’s built-in browser can block downloads).`, true);
   })();
  };
  click.__help = true;
  HTMLAnchorElement.prototype.click = click;
 }

 /* ---------- "Where's my save file?" ---------- */
 const EMU = [
  ['Phones', [
   ['Delta (iPhone, iPad)', 'Long-press the game in your library and choose the export save option, then save it to Files. Don’t export a save state: those are snapshots, not the game’s save.'],
   ['RetroArch (Android, iPhone, PC)', 'Battery saves are .srm files in RetroArch’s saves folder (Settings → Directory → Save Files shows where). If “Sort saves by core” is on, look in the folder named after the core (for example mGBA or Gambatte).'],
   ['My Boy! / My OldBoy! (Android)', 'Saves go to the save folder set in the app’s settings, not always next to the game. Search your phone’s storage for the game’s name ending in .sav.'],
   ['DraStic (Android)', 'Saves are .dsv files in DraStic’s backup folder. On Android 11 and newer that folder can be hidden: set a folder you can reach in DraStic’s storage settings first.'],
   ['Pizza Boy, John GBA and others', 'Look in the app’s settings for the save (or battery save) folder. The file has the game’s name and ends in .sav.']]],
  ['Computer', [
   ['mGBA', 'The .sav sits next to the game file, with the same name.'],
   ['VisualBoyAdvance-M', 'The .sav sits next to the game file unless a Battery Saves folder is set in its directory options.'],
   ['DeSmuME', 'The Battery folder next to DeSmuME holds a .dsv for each game.'],
   ['melonDS', 'The .sav sits next to the game file.'],
   ['BizHawk', 'Each system’s SaveRAM folder (for example GBA\\SaveRAM) holds a .SaveRAM file. Pick it as it is.'],
   ['Real cartridges', 'A cartridge reader (GB Operator, Joey Jr. and the like) or a homebrew save tool makes a .sav you can load directly.']]]
 ];
 if (globalThis.PxRoutes) PxRoutes.savehelp = { name: 'Where’s my save file?', group: 'Advanced', desc: 'Where your emulator keeps the in-game save, and which file to pick.', mode: 'Help', icon: 'spark', steps: [['Save in the game', 'From the game’s own menu.'], ['Find the battery save', '.sav, .srm or .dsv.'], ['Load it here', 'A .zip is fine too.']], related: ['rescue'] };
 Views.savehelp = function () {
  let hero = ''; try { hero = pageHero('savehelp', 'Where’s my save file?', 'Which file to pick, and where your emulator keeps it.'); } catch {}
  return `${hero}<div class="card"><h3>Pick the game’s own save</h3>
   <p>The site reads the save the <b>game</b> writes when you choose Save in its menu (a “battery save”). It ends in <b>.sav</b>, <b>.srm</b>, <b>.dsv</b> or <b>.SaveRAM</b> and is small: 32–128 KB for Game Boy games, 512 KB for DS games.</p>
   <ul><li><b>Not a save state.</b> Quick-save snapshots (.state, .ss0, .sgm, .ds0, .ml1, Delta’s save states) are the emulator’s own and hold no game save the site can read.</li>
   <li><b>Not the game itself.</b> .gba, .gbc, .nds files are the game (ROM). The site never needs them.</li>
   <li><b>.zip is fine.</b> The site opens it in your browser and uses the save inside.</li>
   <li><b>Renamed on download?</b> Names like “Emerald.sav (1)” or “Emerald.sav.txt” are fine too.</li></ul>
   <p class="muted-note">Saved in the game but the file looks old? Some emulators only write the save when you close the game: close it first, then copy the file.</p></div>
   ${EMU.map(([g, rows]) => `<div class="card"><h3>${E(g)}</h3><div class="fh-list">${rows.map(([n, t]) => `<div class="fh-row"><b>${E(n)}</b><p>${E(t)}</p></div>`).join('')}</div></div>`).join('')}
   <div class="card"><h3>Clock problems (Ruby, Sapphire, Emerald)</h3>
   <p><b>“The internal battery has run dry”</b> means the game can’t read its clock. On a cartridge the clock battery is empty and only a battery replacement fixes it. On an emulator, the emulator isn’t giving the game a clock: turn on its real-time clock (RTC) option if it has one. Your save itself is fine either way; only the clock-based events (berries, tides, daily events) stop.</p>
   <p><b>Berries stopped growing in Ruby or Sapphire?</b> Early copies of those two games have the “Berry glitch”: 366 days after the clock starts, every calendar event freezes for a year. It is a clock problem, not save damage. The official fix is the Berry Program Update, sent from FireRed, LeafGreen or Emerald over a link cable (press Select and B on their title screen); it moves the game’s clock forward. Emerald, FireRed and LeafGreen don’t have the glitch.</p></div>
   <div class="card"><h3>Putting it back</h3><p>After editing, download the file and put it where you found it, with the <b>same name</b> as the old save, including its ending (.srm for RetroArch, .dsv for DraStic). Keep a copy of the old save first. Close the game in the emulator before you swap the file, or it may write the old save back.</p>
   <div class="row"><button class="btn primary" type="button" onclick="HomeGallery.load()">Load a save</button></div></div>`;
 };
 const st = document.createElement('style');
 st.textContent = '.fh-list{display:grid;gap:8px}.fh-row{border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 10px}.fh-row b{display:block}.fh-row p{margin:4px 0 0}';
 document.head.appendChild(st);

 globalThis.FileHelp = Object.freeze({ prepare, report, isSave, cleanName, unzip });
})();
