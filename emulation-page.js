/* Play (route `emulation`): play your own game in the browser and edit your save while you play.
 * - The game file (ROM) is the player's own: picked from their device, kept only in this browser if they choose
 *   (IndexedDB, "Games on this device"), never uploaded. The site provides no games.
 * - The emulator is EmulatorJS 4.2.3 (GPL-3.0) in emulator/ — Game Boy / Color (Gambatte), Game Boy Advance (mGBA),
 *   Nintendo DS (DeSmuME) — running in a frame (emulator/play.html) that stays alive while you use the rest of the site.
 * - Edit my save: the game's battery save is taken out of the emulator and opened in the site's editor. Back to game puts
 *   the edited save in and restarts the game, which then reads it (games only read their save when they start).
 */
(() => {
 'use strict';
 const routes = globalThis.PxRoutes;
 if (!routes || typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 routes.emulation = { name: 'Play', group: 'Start', // near the top of the menu, right under Workspace
  desc: 'Play your own game in the browser and edit your save while you play.', mode: 'Play', icon: 'spark', steps: [['Add your game', 'Your own game file. It stays on this device.'], ['Play', 'Game Boy to DS, keyboard, controller or touch.'], ['Edit while you play', 'Edit my save, then Back to game.']], related: ['converter', 'newsave'] };

 /* ---------- the game file ---------- */
 const ascii = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n)).replace(/\0.*$/s, '').replace(/[^\x20-\x7e]/g, '').trim();
 function identify(bytes, name) {
  const ext = (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
  if (bytes.length > 4 && ((bytes[0] === 0x80 && bytes[1] === 0x37) || (bytes[0] === 0x37 && bytes[1] === 0x80) || (bytes[0] === 0x40 && bytes[1] === 0x12))) { const k = RomPatch.identify(bytes); return { system: 'n64', core: 'n64', label: 'Nintendo 64', title: k ? k.title : '', code: k ? k.code : '' }; }
  if (bytes.length > 0xC0 && bytes[0xB2] === 0x96) return { system: 'gba', core: 'gba', label: 'Game Boy Advance', title: ascii(bytes, 0xA0, 12), code: ascii(bytes, 0xAC, 4) };
  if (bytes.length > 0x150 && bytes[0x104] === 0xCE && bytes[0x105] === 0xED) { const cgb = bytes[0x143] & 0x80; return { system: cgb ? 'gbc' : 'gb', core: 'gb', label: cgb ? 'Game Boy Color' : 'Game Boy', title: ascii(bytes, 0x134, cgb ? 11 : 16), code: ascii(bytes, 0x13F, 4) }; }
  if (bytes.length > 0x200 && bytes[0x15C] === 0x56 && bytes[0x15D] === 0xCF) return { system: 'nds', core: 'desmume', label: 'Nintendo DS', title: ascii(bytes, 0, 12), code: ascii(bytes, 0x0C, 4) };
  if (ext === 'gba') return { system: 'gba', core: 'gba', label: 'Game Boy Advance', title: '', code: '' };
  if (ext === 'gbc' || ext === 'gb') return { system: ext, core: 'gb', label: ext === 'gbc' ? 'Game Boy Color' : 'Game Boy', title: '', code: '' };
  if (ext === 'nds') return { system: 'nds', core: 'desmume', label: 'Nintendo DS', title: '', code: '' };
  if (/^(z64|n64|v64)$/.test(ext)) return { system: 'n64', core: 'n64', label: 'Nintendo 64', title: '', code: '' };
  return null;
 }
 const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 1) || 1; };
 const ASPECT = { gba: '3 / 2', gb: '10 / 9', gbc: '10 / 9', nds: '2 / 3', n64: '4 / 3' };

 /* ---------- games on this device (IndexedDB) ---------- */
 const DB = 'pssl-play', STORE = 'games';
 const db = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
 async function tx(mode, fn) { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE); let out; Promise.resolve(fn(s)).then(v => { out = v; }); t.oncomplete = () => ok(out); t.onerror = () => no(t.error); }); }
 const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
 // Games linked from your game folder are read from the folder; with the folder not connected they have no file (blob).
 async function fromFolder(a) { a = a || []; if (globalThis.PlayFolder) for (const g of a) if (g.handle && !g.blob) { try { g.blob = await PlayFolder.fileOf(g); } catch {} } return a; }
 const lib = {
  list: () => tx('readonly', s => req(s.getAll())).then(fromFolder).then(a => (a || []).sort((x, y) => (y.played || 0) - (x.played || 0))).catch(() => []),
  // a game from your game folder (play-folder.js) is kept as a link to the file, never as a copy
  put: g => { if (g && g.handle) { const { blob, ...rest } = g; g = rest; } return tx('readwrite', s => req(s.put(g))); },
  remove: id => tx('readwrite', s => req(s.delete(id)))
 };

 /* ---------- the emulator frame ---------- */
 const P = { game: null, frame: null, ready: null, running: false, paused: false, games: null, editing: '', n: 0, waits: new Map(), keep: true, saveChoice: 'device' };
 addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || !e.data.play || !P.frame || e.source !== P.frame.contentWindow) return;
  const m = e.data;
  if (m.play === 'ready' && P.ready) P.ready.ok();
  if (m.play === 'reply') { const w = P.waits.get(m.id); if (w) { P.waits.delete(m.id); w(m); } }
  if (m.play === 'started') {
   P.running = true; P.startSave = null; render();
   // the save the game started with: Edit my save warns if the game hasn't saved since (that save is an older point)
   const fr = P.frame; setTimeout(() => { if (P.frame === fr) cmd('getSave').then(r => { if (P.frame === fr) P.startSave = r.ok && r.save && r.save.length ? r.save.slice() : 'none'; }); }, 1500);
   watchSaves(fr);
  }
  if (m.play === 'error') toast(m.error, true);
 });
 function cmd(playCmd, data) {
  const id = ++P.n;
  return new Promise(ok => { P.waits.set(id, ok); P.frame.contentWindow.postMessage({ playCmd, id, ...(data || {}) }, location.origin); setTimeout(() => { if (P.waits.has(id)) { P.waits.delete(id); ok({ ok: false, error: 'The game didn’t answer.' }); } }, 20000); });
 }
 function dock() {
  let d = document.getElementById('playDock');
  if (!d) { d = Object.assign(document.createElement('div'), { id: 'playDock' }); document.body.appendChild(d); }
  return d;
 }
 /* The frame lives outside the page content, so it keeps running while other pages are open; on Play it sits over the
    page's game area. */
 function place() {
  const d = document.getElementById('playDock'); if (!d) return;
  const slot = document.getElementById('playSlot'), on = document.body.dataset.route === 'emulation' && slot;
  if (!on) { d.style.cssText = 'position:absolute;left:-10000px;top:0;width:480px;height:320px;visibility:hidden'; return; }
  // a phone (or any narrow screen) plays full screen: the game and its touch pad fill it; a slim bar on top has the rest
  if (phone()) { d.style.cssText = 'position:fixed;left:0;top:44px;width:100vw;height:calc(100dvh - 44px);z-index:9000;overflow:hidden;background:#000'; phoneBar(true); return; }
  phoneBar(false); d.dataset.css = '';
  const r = slot.getBoundingClientRect();
  d.style.cssText = `position:absolute;left:${r.left + scrollX}px;top:${r.top + scrollY}px;width:${r.width}px;height:${r.height}px;z-index:5;border-radius:14px;overflow:hidden;background:#000`;
 }
 const phone = () => (innerWidth <= 760 || (matchMedia('(pointer:coarse)').matches && innerWidth <= 1024)) && !!P.frame && document.body.dataset.route === 'emulation';
 function phoneBar(on) {
  let b = document.getElementById('plPhoneBar');
  if (document.body.classList.contains('pl-phone') !== on) document.body.classList.toggle('pl-phone', on);
  if (!on) { if (b) b.remove(); document.body.classList.remove('pl-live-sheet'); return; }
  if (b) { const t = b.querySelector('b'), n = P.game ? String(globalThis.PlaySlots ? PlaySlots.displayName(P.game) : P.game.title).replace(/^Pok[eé]mon\s+/i, '') : ''; if (t && t.textContent !== n) t.textContent = n; return; } // only when it changes: the page watches its own changes
  b = document.createElement('div'); b.id = 'plPhoneBar';
  b.innerHTML = `<button type="button" data-a="back" aria-label="Back to the site">‹</button><b></b><button type="button" data-a="edit">Edit save</button><button type="button" data-a="rew" aria-label="Back 5 seconds">⏪</button><button type="button" data-a="mash" title="Auto A">⟳A</button><button type="button" data-a="live" aria-label="Live view" title="Live view">📊</button><button type="button" data-a="pause">⏸</button><button type="button" data-a="stop" aria-label="Stop the game">✕</button>`;
  b.addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; const PP = globalThis.PlayPage; if (!PP) return;
   if (a === 'back') { UI.go('overview'); } else if (a === 'edit') PP.edit(); else if (a === 'mash') PP.mash(); else if (a === 'rew') PP.rewind(); else if (a === 'live') { const on = !document.body.classList.contains('pl-live-sheet'); document.body.classList.toggle('pl-live-sheet', on); b.querySelector('[data-a=live]').classList.toggle('on', on); if (on && globalThis.PlayLive && !document.querySelector('#playLive .pl-live-grid')) PlayLive.toggle(); } else if (a === 'pause') { PP.pause(); setTimeout(() => { const p = b.querySelector('[data-a=pause]'); if (p) p.textContent = P.paused ? '▶' : '⏸'; }, 150); } else if (a === 'stop') PP.stop(); });
  document.body.appendChild(b); phoneBar(true);
 }
 { const st = document.createElement('style'); st.textContent = `
#plPhoneBar{position:fixed;left:0;right:0;top:0;height:44px;z-index:9001;display:flex;align-items:center;gap:6px;padding:0 6px;background:#0b0e14;border-bottom:1px solid rgba(255,255,255,.12);color:#fff}
#plPhoneBar b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:800 14px system-ui}
#plPhoneBar button{min-width:40px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:#1a1f2a;color:#fff;font:700 13px system-ui;padding:0 10px}
/* phones: Live view as a sheet over the bottom of the game (5-hour loop, round 45) */
body.pl-phone.pl-live-sheet #playLive{position:fixed;left:0;right:0;bottom:0;max-height:62dvh;overflow:auto;z-index:9002;margin:0;padding:12px 12px calc(12px + env(safe-area-inset-bottom));background:#0b0e14;border-top:2px solid #ffcb05;border-radius:16px 16px 0 0;box-shadow:0 -10px 30px rgba(0,0,0,.6)}
body.pl-phone.pl-live-sheet #playLive:empty::before{content:'Starting Live view…';opacity:.7}
#plPhoneBar [data-a=live].on{background:#3b82f6;border-color:#3b82f6}
@media (max-width:440px){#plPhoneBar{gap:4px;padding:0 4px}#plPhoneBar button{padding-left:7px!important;padding-right:7px!important;min-width:0!important}#plPhoneBar [data-a=edit]{font-size:13px}}
#plPhoneBar [data-a=edit]{background:#ffcb05;color:#1a1300;border-color:#ffcb05}#plPhoneBar [data-a=mash].on{background:#3b82f6;border-color:#3b82f6}
body.pl-phone{overflow:hidden}`; document.head.appendChild(st); }
 addEventListener('resize', () => requestAnimationFrame(place));
 // the loading screen while the game starts (the first time, the emulator and its engine download)
 function loadingUntilStarted(game) {
  if (!globalThis.Loading) return;
  const fr = () => P.frame;
  Loading.task(`Starting ${globalThis.PlaySlots ? PlaySlots.displayName(game) : game.title || 'your game'}`, new Promise(ok => { const t = setInterval(() => { if (P.running || !fr()) { clearInterval(t); ok(); } }, 150); setTimeout(() => { clearInterval(t); ok(); }, 20000); }));
 }
 async function boot(game, rom, save) {
  loadingUntilStarted(game);
  stopFrame();
  P.game = game; P.rom = rom; P.running = false; P.paused = false; // the game file stays in memory for Live view
  let ok; P.ready = { promise: new Promise(r => { ok = r; }), ok: () => ok() };
  const f = Object.assign(document.createElement('iframe'), { src: 'emulator/play.html?v=45', title: `${game.title} (game)`, allow: 'autoplay; fullscreen; gamepad' });
  f.setAttribute('allowfullscreen', '');
  f.style.cssText = 'border:0;width:100%;height:100%;display:block';
  dock().appendChild(f); P.frame = f;
  UI.go('emulation'); render();
  await P.ready.promise;
  const r = await cmd('start', { rom, core: game.core, gameId: game.gameId, name: game.title, save: save || undefined });
  if (!r.ok) toast(r.error, true);
 }
 function stopFrame() { P.mash = false; if (P.frame) { P.frame.remove(); P.frame = null; } P.running = false; P.game = null; }

 /* ---------- the editor side ---------- */
 function editorSave() {
  try { if (typeof state !== 'undefined' && state && state.raw) return { bytes: SaveEngine.emulatorSave(state), name: state.filename || state.fileName || 'save' }; } catch {}
  try { if (globalThis.Gen3Editor && Gen3Editor.active) return { bytes: Gen3Editor._test.build(), name: Gen3Editor.name }; } catch {}
  try { if (globalThis.ClassicEditor && ClassicEditor.active) return { bytes: ClassicEditor._test.S.bytes, name: ClassicEditor.name }; } catch {}
  return null;
 }
 /* The game's save once the game has finished writing it. Some games take several seconds to save ("Don't turn off the
    power"); taking the save in the middle gives a half-written file. So: the same bytes twice, 1.5 s apart, that pass
    the site's own checks. The game keeps running meanwhile so it can finish. */
 function saveOk(b) {
  try {
   const i = SaveSniff.identify(b);
   if (i && i.family === 'vanilla-gen3' && SaveSniff.gen3Check) return SaveSniff.gen3Check(b).ok;
   if (i && (i.family === 'unbound' || i.family === 'radicalred')) { const st = SaveEngine.parse(b.slice(), 'check.sav'); return !!(st.audit && !st.audit.fail && st.audit.complete !== false); }
  } catch {}
  try { return !!(globalThis.FileHelp && FileHelp.isSave(b, 'check.sav')); } catch { return true; }
 }
 const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
 async function finishedSave() {
  if (P.paused) { await cmd('resume'); P.paused = false; }
  let last = null, told = false;
  for (let i = 0; i < 16; i++) {
   const r = await cmd('getSave');
   if (!r.ok) return r;
   if (!r.save || !r.save.length) return { ok: false, error: 'This game hasn’t saved yet. Save in the game first, then press Edit my save.' };
   if (same(last, r.save) && saveOk(r.save)) return { ok: true, save: r.save };
   if (i === 1 && !told) { told = true; toast('Waiting for the game to finish saving…'); }
   last = r.save;
   await new Promise(x => setTimeout(x, 1500));
  }
  return { ok: false, error: 'The game’s save didn’t settle into a complete save. Let the game finish saving (until it says it saved), then try again.' };
 }
 /* When did the game last save? (owner 2026-11-26: Edit my save must not open an old save without saying so.) While a game
    runs, its battery save is checked every few seconds; P.savedAt is when it last changed (0: not since the game started). */
 const fp = b => { let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193); return b.length + ':' + (h >>> 0); };
 function watchSaves(fr) {
  if (P.watchT) clearInterval(P.watchT);
  P.savedAt = 0; P.seen = '';
  P.watchT = setInterval(async () => {
   if (!P.frame || P.frame !== fr) { clearInterval(P.watchT); P.watchT = 0; return; }
   if (P.watchBusy || P.paused || P.editing) return; P.watchBusy = true;
   try { const r = await cmd('getSave'); if (r.ok && r.save && r.save.length) { const k = fp(r.save); if (P.seen && k !== P.seen) P.savedAt = Date.now(); P.seen = k; } }
   catch {} finally { P.watchBusy = false; }
  }, 4000);
 }
 const ago = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'less than a minute ago' : m === 1 ? 'a minute ago' : m < 60 ? `${m} minutes ago` : `${Math.round(m / 60)} hour${m >= 90 ? 's' : ''} ago`; };
 /* Edit my save without a fresh in-game save: say why and what to do, keep the game running, and open the editor by itself
    as soon as the game saves (no questions). The older save can still be chosen, with what that loses spelled out. */
 function endWait() { if (P.waitT) { clearInterval(P.waitT); P.waitT = 0; } if (P.waitMsg) { P.waitMsg = ''; const w = document.getElementById('plWait'); if (w) w.remove(); } }
 const waitHtml = () => `<div class="pl-wait" id="plWait" role="status"><b>Save in the game first</b> (Start menu → Save). ${E(P.waitMsg)} The editor opens by itself as soon as the game has saved.${P.waitOld ? ` <button class="btn" type="button" onclick="PlayPage.editOld()">Edit the save from ${E(P.waitOld)} instead</button><small>That save doesn’t have anything you did after it.</small>` : ''}</div>`;
 function waitForSave(why, old) {
  P.waitMsg = why || 'The game itself hasn’t saved since you started playing, so the editor would only see an older save.'; P.waitOld = old || '';
  const slot = document.getElementById('playSlot'), w = document.getElementById('plWait');
  if (w) w.outerHTML = waitHtml(); else if (slot) slot.insertAdjacentHTML('beforebegin', waitHtml());
  if (P.waitT) return;
  const fr = P.frame; let base = '';
  P.waitT = setInterval(async () => {
   if (!P.frame || P.frame !== fr) return endWait();
   if (P.waitBusy) return; P.waitBusy = true;
   try {
    const r = await cmd('getSave');
    if (r.ok && r.save && r.save.length) {
     const k = fp(r.save);
     if (!base) base = k; // the save as it was when Edit my save was pressed
     else if (k !== base && saveOk(r.save)) { P.savedAt = Date.now(); P.seen = k; endWait(); globalThis.PlayPage.edit(); }
    }
   } finally { P.waitBusy = false; }
  }, 1500);
 }
 const saveName = g =>`${String(g.title || 'game').replace(/[\\/:*?"<>|]/g, '_')} (Play).sav`;

 /* ---------- view ---------- */
 const fmtSize = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
 Views.emulation = function () {
  if (!P.games) { lib.list().then(a => { P.games = a; render(); }); }
  const g = P.game;
  // no game running: the library (play-console.js) and a game's slots (play-slots.js) fill this
  if (!g) return '<!--library--><!--/library-->';
  const name = globalThis.PlaySlots ? PlaySlots.displayName(g) : g.title, sl = P.slot;
  const saved = sl ? (sl.at ? `Saved ${PlaySlots.ago(sl.at)}` : 'Not saved yet') : '';
  return `<div class="card pl-stage"><div class="pl-head"><div><b>${E(name)}</b><small>${E(sl ? sl.name : g.label)}${P.running ? '' : ' · starting…'}</small>${sl ? `<small id="plSaved" class="pl-saved">${E(saved)}</small>` : ''}</div>
    <div class="row pl-ctl"><button class="btn" type="button" onclick="PlayPage.pause()">${P.paused ? 'Resume' : 'Pause'}</button><button class="btn" type="button" onclick="PlayPage.saveNow()" title="Keeps the game’s own save (the one from its Save menu) in this slot now. It’s also kept by itself every time the game saves.">Save to slot</button><button class="btn primary" type="button" onclick="PlayPage.edit()">Edit my save</button><button class="btn" id="plRewind" type="button" onclick="PlayPage.rewind()" title="Goes back 5 seconds in the game. Press again to go further (up to about 30 seconds).">⏪ Back 5 s</button><button class="btn${P.mash ? ' primary' : ''}" id="plMash" type="button" onclick="PlayPage.mash()" title="Presses A for you, 20 times a second, until you turn it off: skips text, hatches eggs (key: T)">${P.mash ? '⟳ Auto A: on' : '⟳ Auto A'}</button><button class="btn" type="button" onclick="PlayPage.stop()">Stop</button>
     <details class="pl-more" ontoggle="PlayPage._moreMenu(this)"><summary class="btn" aria-label="More">⋯</summary><div class="pl-more-list"><!--pl-more--><button class="btn" type="button" onclick="PlayPage.download()">Download save</button></div></details></div></div>
    ${P.waitMsg ? waitHtml() : ''}<div id="playSlot" class="pl-slot" style="aspect-ratio:${ASPECT[g.system] || '3 / 2'}"></div>
    <p class="muted-note">Save in the game as usual: every save is kept in this slot by itself (the last 15, under History). <b>Edit my save</b> opens that save in the editor; <b>Back to game</b> (at the bottom of every page) puts your edits in and restarts the game, so choose Continue. Keyboard: arrows, Z = A, X = B, Enter = Start, V = Select.</p></div>`;
 };
 function render() { try { if (document.body.dataset.route === 'emulation') UI.render(); } catch {} pill(); requestAnimationFrame(place); }

 /* "Back to game" on every other page while a game is running. */
 function pill() {
  let b = document.getElementById('playPill');
  const show = P.game && document.body.dataset.route !== 'emulation';
  if (!show) { if (b) b.remove(); return; }
  if (!b) { b = Object.assign(document.createElement('div'), { id: 'playPill' }); document.body.appendChild(b); }
  const html = `<span>▶ ${E(P.game.title)}</span>${P.editing ? '<button class="btn primary" type="button" onclick="PlayPage.back()">Back to game with my edits</button>' : ''}<button class="btn" type="button" onclick="PlayPage.show()">Back to game</button>`;
  if (b.innerHTML !== html) b.innerHTML = html;
 }

 async function pickSave() {
  if (P.saveChoice === 'editor') { const ed = editorSave(); if (!ed) toast('No save is open in the editor, so the game starts with its own save.', true); return ed ? ed.bytes : null; }
  if (P.saveChoice === 'file') {
   return new Promise(ok => { const i = Object.assign(document.createElement('input'), { type: 'file' }); i.onchange = async () => { const f = i.files && i.files[0]; ok(f ? new Uint8Array(await f.arrayBuffer()) : null); }; i.click(); });
  }
  return null; // the emulator keeps each game's own save in this browser
 }

 /* Play runs Pokémon games only: the main series from Red/Blue to Black 2/White 2 and ROM hacks of them (rom-patch.js
    knows them by header), so every game here works with the site's save editors, transfers and tools. */
 async function gameFile(f) {
  if (/\.zip$/i.test(f.name)) {
   const files = await RomPatch.unzip(new Uint8Array(await f.arrayBuffer()));
   const g = files.find(x => /\.(gba|gbc|gb|nds|z64|n64|v64)$/i.test(x.name)); if (!g) throw new Error(`${f.name} has no game in it (.gba, .gbc, .gb, .nds, .z64, .n64 or .v64).`);
   f = new File([g.bytes], g.name.split('/').pop());
  }
  return f;
 }
 const pk = (k, b) => { const crc = RomPatch.hex8(RomPatch.crc32(b)); return { game: k.game, gen: k.gen, system: k.system, code: k.code, rev: k.rev, region: k.region, crc, clean: RomPatch.KNOWN[crc] || '', name: RomPatch.describe(k), spinoff: !!k.spinoff }; };
 async function addGame(f, extra, save, noBoot) { // noBoot: keep it in Your games without starting it
  const b = new Uint8Array(await f.arrayBuffer()), k = RomPatch.identify(b);
  if (!k) return toast(`${f.name} isn’t a Game Boy, Game Boy Advance or DS game file.`, true);
  if (!k.pokemon) return toast(`${f.name} isn’t a Pokémon game (it says “${k.title || k.code}”). Play runs Pokémon games only: the main games from Red to White 2, ROM hacks of them, and spin-offs on Game Boy, Game Boy Advance, DS and N64.`, true);
  const id0 = identify(b.subarray(0, 0x200), f.name);
  // The file's own name: ROM hacks keep their base game's header title (Radical Red says POKEMON FIRE).
  const title = extra.title || f.name.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '').trim() || id0.title || 'Game';
  const game = { ...id0, header: id0.title, id: `${id0.system}:${id0.code}:${id0.title}:${f.size}${extra.patch ? ':' + extra.crc : ''}`, title, fileName: f.name, size: f.size, added: Date.now(), played: Date.now(), pk: pk(k, b), ...(extra.patch ? { patch: extra.patch } : {}) };
  // Two different files can share a header and size (ROM hacks of the same game: Radical Red and Unbound are both FireRed
  // hacks of 32 MB). The second gets its checksum added to its id, so it doesn't replace the first in Your games or share
  // its in-game save. Games already kept keep their ids.
  if (!extra.patch) { try {
   const all = await lib.list(), alt = `${game.id}:${game.pk.crc}`, old = all.find(y => y.id === game.id);
   if (all.some(y => y.id === alt)) game.id = alt;
   else if (old && old.blob) { const oc = old.pk && old.pk.crc || RomPatch.hex8(RomPatch.crc32(new Uint8Array(await old.blob.arrayBuffer()))); if (oc !== game.pk.crc) game.id = alt; }
  } catch {} }
  game.gameId = hash(game.id);
  try { await lib.put(extra.handle ? { ...game, handle: extra.handle, folderPath: extra.path || '' } : { ...game, blob: f }); P.games = null; } catch { toast('This browser couldn’t keep the game file; it will play this time only.', true); }
  // A save handed to a game is kept in that game's history first: a game that doesn't accept it (a ROM hack with its own
  // save layout says "the save file has been erased") can then never lose it.
  if (noBoot) { P.games = null; render(); return game; }
  // It starts in a new slot of its own (never over another slot's save). A save handed in goes into that slot and its
  // history first: a game that doesn't accept it ("the save file has been erased") can then never lose it.
  if (globalThis.PlaySlots) {
   if (P.frame && P.slot) await PlaySlots.backupNow('Before switching games');
   await PlaySlots.migrate().catch(() => {});
   const s = await PlaySlots.create(game, { save: save || null });
   if (save && globalThis.PlayBackups) { try { await PlayBackups.keep(s.id, s.name, save); } catch {} }
   P.games = null; await PlaySlots.start(s.id); return game;
  }
  boot(game, f, save);
  return game;
 }
 /* What the site can do with a game: shown on each game so Play ties into the rest of the site. */
 function abilities(x) {
  const k = x.pk || {};
  if (k.spinoff || x.system === 'n64') return ['Save history', 'Save a copy', 'Speed', 'Cheats'];
  const out = ['Edit my save', 'Save history', 'Cheats'];
  if (x.system === 'gba' && /FireRed|LeafGreen|Emerald|Ruby|Sapphire/.test(k.game || '')) out.push('Live view', 'Nuzlocke log', 'Memory tools');
  if (x.system === 'gba' || k.gen === 2) out.push('Game Pokédex');
  if (k.gen) out.push('Transfers');
  return out;
 }

 globalThis.PlayPage = Object.freeze({
  async add(input) {
   let f = input.files && input.files[0]; input.value = ''; if (!f) return;
   try { f = await gameFile(f); } catch (e) { return toast(e.message || String(e), true); }
   const save = await pickSave();
   return addGame(f, {}, save);
  },
  async play(id) {
   const all = await lib.list(), x = all.find(g => g.id === id); if (!x) return toast('That game isn’t on this device any more.', true);
   if (globalThis.PlaySlots) { await PlaySlots.migrate().catch(() => {}); const mine = PlaySlots.live(await PlaySlots.slots(), PlaySlots.keyOf(x)).sort((a, b) => (b.played || 0) - (a.played || 0)); if (mine[0]) return PlaySlots.start(mine[0].id); return PlaySlots.newGame(x.id); }
   if (!x.pk) { const b = new Uint8Array(await x.blob.arrayBuffer()), k = RomPatch.identify(b); if (!k || !k.pokemon) return toast(`${x.title} isn’t a Pokémon game. Play runs Pokémon games only (Red to White 2 and ROM hacks of them); remove it from this device.`, true); x.pk = pk(k, b); }
   if (!x.blob) return globalThis.PlayFolder ? PlayFolder.missing(x) : toast('That game file isn’t on this device any more.', true);
   x.played = Date.now(); lib.put(x).catch(() => {}); P.games = null;
   const { blob, ...game } = x;
   const save = await pickSave();
   boot(game, new File([blob], x.fileName), save);
  },
  async forget(id) { if (!confirm('Remove this game file from this device? Its slots and saves stay in this browser: add the game again and they come back.')) return; await lib.remove(id); P.games = null; if (globalThis.PlaySlots) PlaySlots.back(); render(); },
  keep(v) { P.keep = !!v; },
  saveChoice(v) { P.saveChoice = v; },
  // Auto A (turbo): the game frame presses A over and over until it's turned off; the T key does the same
  rewind(sec = 5) { if (!P.frame) return 0; let n = 0; try { n = P.frame.contentWindow.PlayRewind.back(sec); } catch {} if (globalThis.UI && UI.toast) UI.toast(n ? 'Went back ' + sec + ' seconds.' : 'Nothing to go back to yet — play a few seconds first.'); return n; },
  mash() { if (!P.frame) return; let on = null; try { on = P.frame.contentWindow.PlayInput.mash(P.mash ? null : 8); } catch {} P.mash = on != null; const b = document.getElementById('plMash'); if (b) { b.textContent = P.mash ? '⟳ Auto A: on' : '⟳ Auto A'; b.classList.toggle('primary', P.mash); } const pb = document.querySelector('#plPhoneBar [data-a=mash]'); if (pb) pb.classList.toggle('on', P.mash); },
  async pause() { if (!P.frame) return; const r = await cmd(P.paused ? 'resume' : 'pause'); if (r.ok) P.paused = !P.paused; render(); },
  async edit() {
   if (!P.frame) return;
   if (P.game && ((P.game.pk && P.game.pk.spinoff) || P.game.system === 'n64')) return toast('The site’s save editors read the main games and their ROM hacks; this spin-off’s save can’t be edited here. Save a copy keeps it, and Earlier saves keeps its history.', true);
   // the game's save has to be fresh (saved in the last minute), or the editor opens an older point than where you are
   if (!P.useOld) {
    const age = P.savedAt ? Date.now() - P.savedAt : Infinity;
    if (age > 60000) return P.savedAt ? waitForSave(`The game itself last saved ${ago(age)}, so the editor wouldn’t see what you’ve done since.`, ago(age)) : waitForSave(P.startSave && P.startSave !== 'none' ? 'The game itself hasn’t saved since you started playing, so the editor would only see the save you started from.' : '', P.startSave && P.startSave !== 'none' ? 'when you started' : '');
   }
   P.useOld = false;
   const r = await finishedSave();
   if (!r.ok) return /saved yet/.test(r.error || '') ? waitForSave() : toast(r.error, true);
   endWait();
   await cmd('pause'); P.paused = true;
   try { if (globalThis.PlaySlots && /radical/i.test(PlaySlots.displayName(P.game))) SaveSniff.hint(r.save, 'radicalred'); } catch {} // so it opens in the Radical Red editor
   const name = saveName(P.game);
   P.editing = name;
   try { await HomeGallery.loadFiles([new File([r.save], name)]); } catch (e) { toast(e.message || String(e), true); }
   try { UI.go('party'); } catch {} // straight to your Pokémon
   pill();
  },
  editOld() { P.useOld = true; endWait(); return globalThis.PlayPage.edit(); },
  async back() {
   if (!P.frame || !P.game) return;
   const ed = editorSave();
   if (!ed) return toast('No save is open in the editor.', true);
   if (P.editing && ed.name !== P.editing) return toast(`The editor has ${ed.name} open, not this game’s save. Press Edit my save to edit this game’s save, then Back to game.`, true);
   if (globalThis.PlaySlots && P.slot) { await PlaySlots.backupNow('Before your edits went in'); }
   const r = await cmd('putSave', { save: ed.bytes });
   if (!r.ok) return toast(r.error, true);
   if (globalThis.PlaySlots && P.slot) { await PlaySlots.keepIn(P.slot.id, ed.bytes, 'Your edits'); P.slot.at = Date.now(); }
   P.editing = ''; P.paused = false;
   UI.go('emulation'); render();
   toast('Your edited save is in the game. It restarted: choose Continue.');
  },
  async show() { UI.go('emulation'); render(); },
  async download() {
   if (!P.frame) return;
   const r = await finishedSave();
   if (!r.ok) return toast(r.error, true);
   const a =Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.save])), download: saveName(P.game) });
   document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
  },
  async stop() {
   endWait();
   const id = P.game && P.game.id;
   if (globalThis.PlaySlots && P.slot) { try { await PlaySlots.backupNow('Stopped the game'); } catch {} }
   stopFrame(); P.editing = ''; P.slot = null; P.games = null;
   if (globalThis.PlaySlots && id) PlaySlots.open(id); else render();
  },
  async saveNow() {
   if (!P.frame || !P.slot) return;
   const r = await finishedSave();
   if (!r.ok) return toast(r.error, true);
   const changed = await PlaySlots.keepIn(P.slot.id, r.save, 'Save to slot');
   P.slot.at = changed ? Date.now() : P.slot.at; const el = document.getElementById('plSaved'); if (el) el.textContent = `Saved ${PlaySlots.ago(P.slot.at || Date.now())}`;
   toast(changed ? `Saved in ${P.slot.name}.` : `${P.slot.name} already has the game’s latest save. (Save in the game first to make a new one.)`);
  },
  // the ⋯ menu opens above the game (the game's frame sits over the page), right under its button; a click elsewhere closes it
  _moreMenu(d) {
   let m = document.getElementById('plMoreFloat');
   if (!d.open) { if (m) m.remove(); return; }
   const r = d.querySelector('summary').getBoundingClientRect();
   if (!m) { m = Object.assign(document.createElement('div'), { id: 'plMoreFloat', className: 'pl-more-list' }); document.body.appendChild(m); }
   m.innerHTML = d.querySelector('.pl-more-list').innerHTML;
   m.style.cssText = `position:fixed;top:${Math.round(r.bottom + 6)}px;right:${Math.max(8, Math.round(innerWidth - r.right))}px;z-index:90`;
   const close = () => { d.open = false; m.remove(); removeEventListener('pointerdown', off, true); };
   const off = e => { if (!m.contains(e.target) && !d.contains(e.target)) close(); };
   addEventListener('pointerdown', off, true); addEventListener('scroll', close, { once: true, passive: true });
   m.addEventListener('click', e => { if (e.target.closest('button')) setTimeout(close, 0); });
  },
  _state: P, _boot: (g, rom, save) => boot(g, rom, save), _cmd: (c, d) => cmd(c, d), _abilities: x => abilities(x), _editorSave: () => editorSave(), _addGame: (f, extra, save, noBoot) => addGame(f, extra, save, noBoot), _gameFile: f => gameFile(f), _lib: lib, _pickSave: () => pickSave()
 });

 /* Leaving Play pauses the game; the pill and the frame follow the route. */
 let lastRoute = document.body.dataset.route;
 new MutationObserver(() => {
  const r = document.body.dataset.route;
  if (r !== lastRoute) { if (lastRoute === 'emulation' && r !== 'emulation' && P.frame && P.running && !P.paused) { cmd('pause').then(x => { if (x.ok) P.paused = true; }); } lastRoute = r; }
  pill(); place();
 }).observe(document.body, { attributes: true, attributeFilter: ['data-route'], childList: true, subtree: true });
 addEventListener('resize', place); addEventListener('scroll', place, { passive: true });

 const st = document.createElement('style');
 st.textContent = `.pl-stage{display:grid;gap:10px}.pl-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.pl-head b,.pl-head small{display:block}.pl-head small{color:var(--th-muted);font-size:12px}
.pl-saved{color:#9fd99a!important}.pl-more{position:relative}.pl-more summary{list-style:none;cursor:pointer}.pl-more summary::-webkit-details-marker{display:none}.pl-more>.pl-more-list{display:none}.pl-more-list{display:grid;gap:8px;min-width:220px;padding:10px;border-radius:12px;background:#15171c;border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 30px rgba(0,0,0,.5)}.pl-more-list .btn{justify-content:flex-start}
.pl-wait{margin:0 0 10px;padding:10px 14px;border-radius:12px;background:rgba(255,203,5,.12);border:1px solid rgba(255,203,5,.45);color:#ffe9a6;font-weight:600}.pl-wait .btn{margin:8px 8px 0 0}.pl-wait small{display:block;margin-top:4px;font-weight:400;opacity:.85}
.pl-slot{width:min(100%,960px);margin:0 auto;max-height:75vh;border-radius:14px;background:#000}
@media (max-width:700px),(pointer:coarse) and (max-width:1024px){.pl-slot{aspect-ratio:auto!important;height:min(78vh,720px);max-height:none}}
.pl-can{display:flex!important;flex-wrap:wrap;gap:4px;margin-top:4px}.pl-can span{font-size:11px;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:1px 7px;color:var(--th-muted)}
.pl-save,.pl-keep{display:inline-flex;gap:8px;align-items:center;font-size:13px;margin:8px 0}
#playPill{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:60;display:flex;gap:8px;align-items:center;padding:8px 10px;border-radius:999px;background:rgba(10,14,24,.92);border:1px solid rgba(255,255,255,.18);box-shadow:0 8px 24px rgba(0,0,0,.4);max-width:calc(100vw - 32px);flex-wrap:wrap;justify-content:center}
#playPill span{font-weight:700;font-size:13px;padding:0 4px}
/* Play in the menu: a little bigger than the others, with a gold edge and a light that sweeps across it now and then. */
html body #nav .nav button[data-tab="emulation"]{height:auto!important;min-height:62px!important;padding-top:14px!important;padding-bottom:14px!important;font-size:15.5px!important;font-weight:700;margin:3px 0 5px;border:1px solid rgba(255,203,5,.6)!important;box-shadow:0 0 0 1px rgba(255,203,5,.14) inset,0 4px 18px rgba(255,203,5,.2)!important;isolation:isolate}
html body #nav .nav button[data-tab="emulation"].on,html body #nav .nav button[data-tab="emulation"]:hover,html[data-th]:not(#_) body #nav .nav button[data-tab="emulation"][aria-current="page"],html:not(#_) body #nav .nav button[data-tab="emulation"][aria-current="page"]{border-color:#ffcb05!important;box-shadow:0 0 0 1px rgba(255,203,5,.25) inset,0 4px 22px rgba(255,203,5,.3)!important}
#nav .nav button[data-tab="emulation"]:not(.on):not(:hover){background:linear-gradient(135deg,rgba(255,203,5,.17),rgba(42,117,187,.16))!important}
/* No ball on Play: just the word, bold and centered. */
html body #nav .nav button[data-tab="emulation"] > img.px-nav-ball{display:none!important}
html:not(#_):not(#_) body #nav .nav button[data-tab="emulation"]{display:grid!important;grid-template-columns:minmax(0,1fr)!important;justify-items:center!important;justify-content:center!important;align-items:center;text-align:center!important;padding-left:30px!important;padding-right:30px!important;font-weight:800!important;letter-spacing:.02em}
html:not(#_):not(#_) body #nav .nav button[data-tab="emulation"] > span{grid-column:1/-1;justify-self:center;text-align:center;font-size:21px;line-height:1.1}
@media (max-width:900px){html:not(#_):not(#_) body #nav .nav button[data-tab="emulation"] > span{font-size:24px}}
#nav .nav button[data-tab="emulation"]::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:-1;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.42) 47%,rgba(255,240,180,.16) 54%,transparent 64%) no-repeat;background-size:260% 100%;background-position:160% 0;animation:pl-nav-shine 4.8s ease-in-out infinite}
@media (max-width:900px){html body #nav .nav button[data-tab="emulation"]{min-height:68px!important;font-size:17.5px!important}}
@keyframes pl-nav-shine{0%,62%{background-position:160% 0}100%{background-position:-70% 0}}
@media (prefers-reduced-motion:reduce){#nav .nav button[data-tab="emulation"]::before{animation:none;background-position:50% 0;opacity:.45}}`;
 document.head.appendChild(st);
})();
