/* play-folder.js — "Your game folder": link a folder on this computer once (Chrome / Edge: File System Access API) and
 * the site reads your games and saves from it by itself.
 * - Pokémon games in it (also inside .zip) go into Play's Your games. A game file that isn't zipped is kept as a LINK to
 *   the file (a file handle in IndexedDB), never copied, so a folder of DS games doesn't fill the browser's storage; it
 *   is read from the folder when it plays. A zipped game is small (Game Boy / GBA) and is unpacked and kept.
 * - Pokémon saves in it go into Your saves (my-saves.js). A save named like a game in the folder (melonDS / mGBA keep
 *   "<game name>.sav") also becomes that game's first slot in Play, if the game has no slots yet.
 * - Other files (other consoles' games, savestates, .7z/.rar) are counted and left alone: Play runs Pokémon games only.
 * - Nothing is uploaded and nothing in the folder is changed (read-only access).
 * The browser asks once for permission. Chrome offers "Allow on every visit"; with that, the folder is read again each
 * time the site opens (only new or changed files). Otherwise the Play page shows a one-click Connect.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || !globalThis.RomPatch || typeof Views === 'undefined') return;
 const CAN = typeof globalThis.showDirectoryPicker === 'function';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const P = PlayPage._state;
 const SCAN_V = 2; // 2: same-size ROM hacks told apart by their contents
 const F = { root: null, perm: '', busy: false, msg: '', last: null, seen: {}, ready: null };

 /* ---------- storage: IndexedDB "pssl-folder" ---------- */
 let dbp = null;
 const db = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('pssl-folder', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
 const kv = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); }); };
 const get = k => kv('readonly', s => s.get(k)).catch(() => undefined);
 const set = (k, v) => kv('readwrite', s => s.put(v, k));
 const del = k => kv('readwrite', s => s.delete(k));

 async function perm(h, ask) {
  let p = 'prompt'; try { p = await h.queryPermission({ mode: 'read' }); } catch {}
  if (p !== 'granted' && ask) { try { p = await h.requestPermission({ mode: 'read' }); } catch {} }
  return p;
 }
 // The file behind a linked game. Asks for the folder again only during a click (the browser allows that only then).
 async function fileOf(g) {
  if (!g || !g.handle) return null;
  const active = !!(navigator.userActivation && navigator.userActivation.isActive);
  if (await perm(F.root || g.handle, active) !== 'granted' && await perm(g.handle, active) !== 'granted') return null;
  const f = await g.handle.getFile();
  F.perm = 'granted';
  return f;
 }

 /* ---------- reading .zip without unpacking it all: list the files, then only the start of each game ---------- */
 async function zipList(file) {
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer()), tv = new DataView(tail.buffer);
  let e = -1; for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) return [];
  const n = tv.getUint16(e + 10, true), size = tv.getUint32(e + 12, true), off = tv.getUint32(e + 16, true);
  if (off === 0xFFFFFFFF || off + size > file.size) return [];
  const cd = new Uint8Array(await file.slice(off, off + size).arrayBuffer()), cv = new DataView(cd.buffer), out = []; let p = 0;
  for (let i = 0; i < n && p + 46 <= cd.length && cv.getUint32(p, true) === 0x02014b50; i++) {
   const nl = cv.getUint16(p + 28, true), xl = cv.getUint16(p + 30, true), cl = cv.getUint16(p + 32, true);
   out.push({ name: new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nl)), method: cv.getUint16(p + 10, true), csize: cv.getUint32(p + 20, true), usize: cv.getUint32(p + 24, true), off: cv.getUint32(p + 42, true) });
   p += 46 + nl + xl + cl;
  }
  return out;
 }
 async function zipHead(file, z, want = 0x10000) {
  const lh = new DataView(await file.slice(z.off, z.off + 30).arrayBuffer()), at = z.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
  const raw = file.slice(at, at + z.csize);
  if (z.method === 0) return new Uint8Array(await raw.slice(0, want).arrayBuffer());
  if (z.method !== 8 || typeof DecompressionStream !== 'function') return null;
  const r = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let got = 0;
  try { while (got < want) { const { value, done } = await r.read(); if (done) break; parts.push(value); got += value.length; } } catch {} finally { r.cancel().catch(() => {}); }
  const b = new Uint8Array(got); let o = 0; for (const x of parts) { b.set(x, o); o += x.length; } return b;
 }

 /* ---------- reading the folder ---------- */
 const GAME = /\.(gba|gbc|gb|nds|z64|n64|v64)$/i, SAVE = /\.(sav|srm|dsv|sps|fla|sa[1-9])$/i, OTHER_GAME = /\.(3ds|cia|cci|nes|sfc|smc|iso|cue|bin|chd|pbp|gen|md|sms|gg|pce|7z|rar)$/i;
 async function* walk(dir, path, depth) {
  for await (const [name, h] of dir.entries()) {
   if (h.kind === 'directory') { if (depth < 6 && !name.startsWith('.')) yield* walk(h, path + name + '/', depth + 1); }
   else yield { name, h, path: path + name };
  }
 }
 const stemOf = n => String(n).split('/').pop().replace(/\.[^.]+$/, '').replace(/\s*\(from [^)]*\)+\s*$/i, '').replace(/\s*\(\d+\)$/, '').trim().toLowerCase();
 const say = m => { F.msg = m; paint(); };

 async function scan(full) {
  if (!F.root || F.busy) return;
  F.busy = true; say('Reading your game folder…');
  const seen = full ? {} : { ...F.seen }, now = {}, sum = { games: 0, newGames: 0, saves: 0, newSaves: 0, slots: 0, other: 0, notPokemon: 0, cant: [] };
  const keys = new Set(), gameByStem = new Map(), saves = [];
  const prev = F.last || {};
  let n = 0;
  try {
   for await (const x of walk(F.root, '', 0)) {
    if (!GAME.test(x.name) && !SAVE.test(x.name) && !/\.zip$/i.test(x.name)) { if (OTHER_GAME.test(x.name)) sum.other++; continue; }
    n++; if (n % 10 === 0) say(`Reading your game folder… ${n} files`);
    let f; try { f = await x.h.getFile(); } catch { continue; }
    const sig = `${f.size}:${f.lastModified}`; now[x.path] = sig;
    if (SAVE.test(x.name)) { if (f.size <= 0x200000) saves.push({ x, f, fresh: seen[x.path] !== sig }); continue; }
    if (seen[x.path] === sig) { const k = F.seen['@' + x.path]; if (k) { now['@' + x.path] = k; if (k !== '-') { sum.games++; gameByStem.set(stemOf(x.name), k); } else sum.notPokemon++; } continue; }
    try {
     if (/\.zip$/i.test(x.name)) {
      const ents = (await zipList(f)).filter(z => GAME.test(z.name));
      if (!ents.length) { now['@' + x.path] = '-'; continue; }
      let poke = null;
      for (const z of ents) { const head = await zipHead(f, z); const k = head && RomPatch.identify(head); if (k && k.pokemon) { poke = z; break; } }
      if (!poke) { now['@' + x.path] = '-'; sum.notPokemon++; continue; }
      if (poke.usize > 0x4000000) { sum.cant.push(`${x.name} (a game this big has to be unzipped first)`); continue; }
      const all = await RomPatch.unzip(new Uint8Array(await f.arrayBuffer())), g = all.find(z => z.name === poke.name);
      if (!g) continue;
      const added = await PlayPage._addGame(new File([g.bytes], poke.name.split('/').pop()), { title: x.name.replace(/\.zip$/i, '') }, undefined, true);
      if (added) { now['@' + x.path] = added.id; sum.games++; sum.newGames += prev.ids && prev.ids.includes(added.id) ? 0 : 1; gameByStem.set(stemOf(x.name), added.id); keys.add(added.id); }
      continue;
     }
     const head = new Uint8Array(await f.slice(0, 0x10000).arrayBuffer());
     let k = RomPatch.identify(head);
     if (k && !k.pokemon && k.system === 'gba' && k.changedHeader && f.size <= 0x2000000) k = RomPatch.identify(new Uint8Array(await f.arrayBuffer())); // a hack with its own header
     if (!k || !k.pokemon) { now['@' + x.path] = '-'; sum.notPokemon++; continue; }
     // the same game twice (a copy named "(from …)", "(1)"): only the first
     // (ROM hacks of one game share its header and often its size: compare a few pieces of the contents too)
     const piece = async at => { const b = new Uint8Array(await f.slice(at, at + 4096).arrayBuffer()); let x = 0; for (const v of b) x = (Math.imul(x, 31) + v) >>> 0; return x.toString(16); };
     const dup = `${k.system}:${k.code}:${k.title}:${f.size}:${await piece(f.size >> 1)}:${await piece(Math.max(0, f.size - 0x80000))}:${await piece(0x800000 % Math.max(1, f.size))}`;
     if (keys.has(dup)) { now['@' + x.path] = '-'; continue; }
     keys.add(dup);
     const added = await PlayPage._addGame(f, { handle: x.h, path: x.path }, undefined, true);
     if (added) { now['@' + x.path] = added.id; sum.games++; sum.newGames += prev.ids && prev.ids.includes(added.id) ? 0 : 1; gameByStem.set(stemOf(x.name), added.id); }
    } catch (e) { sum.cant.push(`${x.name} (${e.message || e})`); }
   }
   // saves: into Your saves; a save named like a game here starts that game's first slot
   const slots = globalThis.PlaySlots ? await PlaySlots.slots().catch(() => []) : [], games = await PlayPage._lib.list();
   for (const { x, f, fresh } of saves) {
    let b = new Uint8Array(await f.arrayBuffer()), meta = null;
    try { const u = globalThis.SaveSniff && SaveSniff.unwrapSharkPort && SaveSniff.unwrapSharkPort(b); if (u && u.length) b = u; } catch {}
    try { meta = globalThis.MySaves ? await MySaves.describe(b, x.name) : null; } catch {}
    if (!meta || !meta.profile || meta.blank) continue;
    sum.saves++;
    if (fresh) { try { if (await MySaves.keep(b, x.name, 'From your game folder', { touch: false })) sum.newSaves++; } catch {} }
    const gid = gameByStem.get(stemOf(x.name)), g = gid && games.find(y => y.id === gid);
    if (!g || !globalThis.PlaySlots || F.seen['slot:' + x.path] === now[x.path]) { if (F.seen['slot:' + x.path]) now['slot:' + x.path] = F.seen['slot:' + x.path]; continue; }
    now['slot:' + x.path] = now[x.path];
    if (PlaySlots.live(slots, PlaySlots.keyOf(g)).length || PlaySlots.mismatch(g, b)) continue;
    const dt = new DataTransfer(); dt.items.add(new File([b], x.name));
    await PlaySlots.importFile(g.id, { files: dt.files, value: '' }); sum.slots++;
   }
   now.__v = SCAN_V; F.seen = now; F.last = { at: Date.now(), games: sum.games, saves: sum.saves, other: sum.other + sum.notPokemon, ids: [...gameByStem.values()] };
   await set('seen', now); await set('last', F.last);
   const bits = [];
   if (sum.newGames) bits.push(`${sum.newGames} new game${sum.newGames === 1 ? '' : 's'}`);
   if (sum.newSaves) bits.push(`${sum.newSaves} new save${sum.newSaves === 1 ? '' : 's'}`);
   if (sum.slots) bits.push(`${sum.slots} save${sum.slots === 1 ? '' : 's'} put in ${sum.slots === 1 ? 'its game' : 'their games'}`);
   F.msg = (bits.length ? `Added ${bits.join(', ')}.` : '') + (sum.cant.length ? ` Couldn’t read: ${sum.cant.slice(0, 3).join('; ')}${sum.cant.length > 3 ? '…' : ''}.` : '');
   if (bits.length) toast(`Your game folder: ${bits.join(', ')}.`);
  } catch (e) {
   F.msg = `The folder couldn’t be read (${e.message || e}). It may have moved: choose it again.`;
   if (e && e.name === 'NotFoundError') F.perm = 'gone';
  } finally { F.busy = false; P.games = null; refresh(); }
 }

 /* ---------- linking ---------- */
 async function choose() {
  if (!CAN) return toast('This browser can’t link a folder. Use Chrome or Edge on a computer, or add games with “Add your game”.', true);
  let h; try { h = await showDirectoryPicker({ id: 'pokeloom-games', mode: 'read', startIn: 'documents' }); } catch (e) { if (e && e.name !== 'AbortError') toast(e.message || String(e), true); return; }
  const same = F.root && await F.root.isSameEntry(h).catch(() => false);
  F.root = h; F.perm = 'granted'; await set('root', h);
  if (!same) { F.seen = {}; F.last = null; await del('seen'); await del('last'); }
  scan(false);
 }
 async function connect() { if (!F.root) return choose(); F.perm = await perm(F.root, true); if (F.perm === 'granted') scan(false); else paint(); }
 async function unlink() {
  if (!F.root || !confirm(`Unlink ${F.root.name}? Games read from it leave Your games (their slots and saves stay in this browser; link the folder again and they come back). Saves already in Your saves stay.`)) return;
  for (const g of await PlayPage._lib.list()) if (g.handle) await PlayPage._lib.remove(g.id);
  F.root = null; F.perm = ''; F.seen = {}; F.last = null; F.msg = ''; await del('root'); await del('seen'); await del('last');
  P.games = null; refresh();
 }
 function missing(g) {
  if (F.root && F.perm !== 'granted') { toast(`${g.title || 'This game'} is read from your game folder (${F.root.name}). Choose Connect on the Play page, then play it.`, true); try { UI.go('emulation'); } catch {} return null; }
  toast(`${g.title || 'This game'} isn’t in your game folder any more${g.folderPath ? ` (${g.folderPath})` : ''}. Put it back, or add the game again.`, true); return null;
 }

 /* ---------- the strip on Play ---------- */
 const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
 function strip() {
  if (!CAN) return '';
  let body;
  if (!F.root) body = `<div><b>Link your game folder</b><small>Pick the folder with your games and saves (for example E:\\Emulation). The site reads it by itself from then on: Pokémon games go into Your games, saves into Your saves. Nothing is copied or uploaded, and nothing in the folder is changed.</small></div><button class="btn primary" type="button" onclick="PlayFolder.choose()">Choose folder</button>`;
  else if (F.perm !== 'granted') body = `<div><b>Your game folder: ${E(F.root.name)}</b><small>The browser asks before the site reads it again. Choose <b>Allow on every visit</b> and it’s read by itself from then on.</small></div><button class="btn primary" type="button" onclick="PlayFolder.connect()">Connect</button><button class="btn" type="button" onclick="PlayFolder.unlink()">Unlink</button>`;
  else {
   const l = F.last;
   const facts = F.busy ? '' : l ? `${l.games} Pokémon game${l.games === 1 ? '' : 's'} · ${l.saves} Pokémon save${l.saves === 1 ? '' : 's'}${l.other ? ` · ${l.other} other game${l.other === 1 ? '' : 's'} left out (Play runs Pokémon games only)` : ''} · read ${ago(l.at)}` : '';
   body = `<div><b>Your game folder: ${E(F.root.name)}</b><small>${E(facts)}</small></div><button class="btn" type="button" onclick="PlayFolder.scan()"${F.busy ? ' disabled' : ''}>Read it again</button><button class="btn" type="button" onclick="PlayFolder.unlink()"${F.busy ? ' disabled' : ''}>Unlink</button>`;
  }
  return `<div class="pf-strip" id="pfStrip">${body}${F.msg ? `<p class="pf-msg">${E(F.msg)}</p>` : ''}</div>`;
 }
 function paint() { const el = document.getElementById('pfStrip'); if (!el) return; const t = document.createElement('div'); t.innerHTML = strip(); if (t.firstElementChild) el.replaceWith(t.firstElementChild); }
 function refresh() { const r = document.body.dataset.route; if ((r === 'emulation' && !P.game) || r === 'overview') { try { UI.render(); } catch {} } else paint(); }

 const base = Views.emulation;
 Views.emulation = function (...a) {
  const h = base.apply(this, a);
  if (P.game || !/id="cxConsole"/.test(h)) return h;
  return h.replace(/<div class="lb[^"]*" id="cxConsole"/, m => strip() + m);
 };

 // and on the home page, above Your saves (wrapped once every layer has added its part to the home page)
 addEventListener('DOMContentLoaded', () => {
  const home = Views.overview; if (typeof home !== 'function') return;
  Views.overview = function (...a) { const h = home.apply(this, a); return /id="pfStrip"/.test(h) ? h : h.replace(/<[a-z]+[^>]*data-ms="home"/, m => strip() + m); };
  if (document.body.dataset.route === 'overview' || !document.body.dataset.route) { try { UI.render(); } catch {} }
 });

 globalThis.PlayFolder = Object.freeze({ choose, connect, unlink, scan: () => scan(false), fileOf, missing, get linked() { return !!F.root; }, _F: F });

 // on opening the site: read the folder again if the browser still allows it (only new or changed files are read)
 F.ready = (async () => {
  F.root = (await get('root')) || null; F.seen = (await get('seen')) || {}; F.last = (await get('last')) || null;
  if (F.seen.__v !== SCAN_V) F.seen = {}; // the way the folder is read changed: read it all again once
  if (F.root) F.perm = await perm(F.root, false);
  paint();
  if (F.root && F.perm === 'granted') setTimeout(() => scan(false), 1500);
 })().catch(() => {});

 const st = document.createElement('style');
 st.textContent = `
.pf-strip{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;margin:0 0 12px;padding:12px 14px;border-radius:14px;background:rgba(255,203,5,.08);border:1px solid rgba(255,203,5,.35)}
.pf-strip>div{display:grid;gap:3px;flex:1 1 320px;min-width:0}.pf-strip small{opacity:.85;line-height:1.4}
.pf-msg{flex-basis:100%;margin:0;font-size:13px;opacity:.9}`;
 document.head.appendChild(st);
})();
