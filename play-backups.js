/* play-backups.js — automatic save history for Play's slots (play-slots.js). Every time the game writes its save, a copy is
 * kept on this device (IndexedDB "pssl-play-saves", the last 15 different saves per slot) and becomes the slot's save.
 * Any of them can be put back or downloaded from the slot's History. Browsers can clear a site's storage (Safari on
 * iPhone does after a while unused), so the page also asks the browser to keep this site's storage.
 * (Before slots, history was kept per game; play-slots.js moves each game's history to its Slot 1.)
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || typeof Views === 'undefined') return;
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const P = PlayPage._state, KEEP = 15;
 const B = { busy: false, t: 0 };
 const open = () => new Promise((ok, no) => { const r = indexedDB.open('pssl-play-saves', 1); r.onupgradeneeded = () => { const s = r.result.createObjectStore('saves', { keyPath: 'key', autoIncrement: true }); s.createIndex('game', 'game'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
 const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
 const done = t => new Promise((ok, no) => { t.oncomplete = ok; t.onerror = () => no(t.error); });
 async function listFor(game) { const d = await open(); const all = await req(d.transaction('saves').objectStore('saves').index('game').getAll(game)); return (all || []).sort((a, b) => b.at - a.at); }
 const hash = b => { let h = 2166136261; for (let i = 0; i < b.length; i += 7) { h ^= b[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(16) + ':' + b.length; };
 async function add(game, title, bytes) {
  const h = hash(bytes), list = await listFor(game);
  if (list[0] && list[0].hash === h) return false; // same as the newest copy
  const d = await open(), t = d.transaction('saves', 'readwrite'), s = t.objectStore('saves');
  s.add({ game, title, at: Date.now(), size: bytes.length, hash: h, blob: new Blob([bytes]) });
  for (const old of list.slice(KEEP - 1)) s.delete(old.key);
  await done(t);
  return true;
 }
 const ask = (playCmd, data) => new Promise(ok => { if (!P.frame) return ok({ ok: false }); const id = 'b' + Math.random(); const on = e => { if (e.data && e.data.play === 'reply' && e.data.id === id) { removeEventListener('message', on); ok(e.data); } }; addEventListener('message', on); P.frame.contentWindow.postMessage({ playCmd, id, ...(data || {}) }, location.origin); setTimeout(() => { removeEventListener('message', on); ok({ ok: false }); }, 10000); });
 const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
 async function keepRunning(bytes) { // into the playing slot: its save and its history
  if (!P.slot) return false;
  const ok = globalThis.PlaySlots ? await PlaySlots.keepIn(P.slot.id, bytes) : await add(P.slot.id, P.slot.name, bytes);
  if (ok) { P.slot.at = Date.now(); persist(); savedLabel(); }
  return ok;
 }

 /* When the game saves: wait until the save stops changing (some games take seconds to write it), then keep a copy. */
 async function onSaved() {
  if (B.busy || !P.game || !P.slot) return; B.busy = true;
  try {
   await new Promise(r => setTimeout(r, 2500));
   let last = null;
   for (let i = 0; i < 8; i++) { const r = await ask('getSave'); if (!r.ok || !r.save) break; if (same(last, r.save)) { await keepRunning(r.save); break; } last = r.save; await new Promise(x => setTimeout(x, 1500)); }
  } catch {} finally { B.busy = false; }
 }
 addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.play === 'saved' && P.frame && e.source === P.frame.contentWindow) { clearTimeout(B.t); B.t = setTimeout(onSaved, 200); } });
 // The emulator's "save changed" signal doesn't always arrive, so the save is also checked every 10 seconds while a game runs.
 let lastSeen = '';
 setInterval(async () => {
  if (!P.frame || !P.running || P.paused || B.busy || document.hidden) return;
  const r = await ask('getSave'); if (!r.ok || !r.save || !r.save.length) return;
  const h = hash(r.save); if (h === lastSeen) return; lastSeen = h; onSaved();
 }, 10000);
 async function persist() { try { if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {} safety(); }
 // Save safety (5-hour loop, round 31; research rounds 8, 20, 30): after an in-game save, if this browser may clear the
 // site's data (it didn't agree to keep it, or Safari on iPhone/iPad outside the Home Screen, which clears sites unused
 // for 7 days), one quiet card says so with the fix right there. No OK/Cancel; dismissed for a week.
 const SAFE = 'pssl-safe-seen';
 async function safety() {
  try {
   if (document.getElementById('plSafe') || document.body.dataset.route !== 'emulation') return;
   const seen = Number(localStorage.getItem(SAFE) || 0); if (Date.now() - seen < 7 * 864e5) return;
   const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
   const home = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
   let kept = false; try { kept = !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()); } catch {}
   const risky = (ios && !home) || !kept; if (!risky) return;
   const why = ios && !home ? 'Safari clears a site’s saves if you don’t visit it for 7 days.' : 'This browser hasn’t agreed to keep the site’s saves, so clearing browsing data would remove them.';
   const fix = ios && !home ? 'Tap Share, then “Add to Home Screen”, and play from there — or keep a copy:' : 'Keep a copy now and then:';
   const c = document.createElement('div'); c.id = 'plSafe'; c.setAttribute('role', 'status');
   c.innerHTML = `<b>Keep your saves safe</b><p>${why} ${fix}</p><div><button type="button" class="btn primary" data-a="export">Export everything</button><button type="button" class="btn" data-a="close">Got it</button></div>`;
   c.addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; if (!a) return; try { localStorage.setItem(SAFE, String(Date.now())); } catch {} if (a === 'export' && globalThis.PlaySlots && PlaySlots.exportAll) PlaySlots.exportAll(); c.remove(); });
   document.body.appendChild(c);
  } catch {}
 }
 { const st = document.createElement('style'); st.textContent = `#plSafe{position:fixed;right:16px;bottom:16px;z-index:9002;max-width:340px;display:grid;gap:6px;padding:12px 14px;border-radius:14px;background:#111827;border:1px solid #ffcb05;color:#f8fafc;box-shadow:0 12px 30px rgba(0,0,0,.5);font-size:13px}#plSafe p{margin:0;opacity:.9;line-height:1.4}#plSafe div{display:flex;gap:8px;flex-wrap:wrap}@media (max-width:700px){#plSafe{left:10px;right:10px;bottom:10px;max-width:none}}`; document.head.appendChild(st); }
 // "Saved 10s ago" next to the playing slot's name
 function savedLabel() { const el = document.getElementById('plSaved'); if (!el || !P.slot) return; const t = el.textContent, n = P.slot.at ? `Saved ${globalThis.PlaySlots ? PlaySlots.ago(P.slot.at) : ''}` : 'Not saved yet'; if (t !== n) el.textContent = n; }
 setInterval(savedLabel, 5000);

 async function get(key) { const d = await open(); return req(d.transaction('saves').objectStore('saves').get(key)); }
 globalThis.PlayBackups = Object.freeze({ _safety: () => safety(),
  listFor: id => listFor(id),
  // Newest kept save of a slot or (old data) a game, or null: for starting a new version of a hack with the old one's save.
  async latest(id) { let l = await listFor(id); if (!l.length && globalThis.PlaySlots) { const g = (P.games || []).find(x => x.id === id), list = await PlaySlots.slots(); const key = g ? PlaySlots.keyOf(g) : ''; const s = list.filter(x => !x.deleted && (x.gameId === id || x.game === key) && x.save).sort((a, b) => (b.played || b.updated) - (a.played || a.updated))[0]; if (s) return new Uint8Array(await s.save.arrayBuffer()); } return l[0] ? new Uint8Array(await l[0].blob.arrayBuffer()) : null; },
  async gamesWithSaves() { const out = new Map(); if (globalThis.PlaySlots) { const games = await PlayPage._lib.list(); for (const s of await PlaySlots.slots()) { if (s.deleted || !s.save) continue; const g = games.find(x => x.id === s.gameId) || games.find(x => PlaySlots.keyOf(x) === s.game); if (!g) continue; const at = s.updated || s.played; if (!out.has(g.id) || out.get(g.id).at < at) out.set(g.id, { game: g.id, title: g.title, at }); } } return [...out.values()].sort((a, b) => b.at - a.at); },
  // Keep these save bytes in a slot's history (a save about to be put into a game, which might not accept it).
  async keep(id, title, bytes) { if (!bytes || !bytes.length) return false; return add(id, title, bytes); },
  // Keep a copy of the playing slot's save right now (before cheats or memory changes, for example).
  async snapshot() { if (!P.game) return false; const r = await ask('getSave'); if (!r.ok || !r.save || !r.save.length) return false; await keepRunning(r.save); return true; },
  async bytes(key) { const s = await get(key); return s ? new Uint8Array(await s.blob.arrayBuffer()) : null; },
  async download(key) { const s = await get(key); if (!s) return; const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(s.blob), download: `${String(s.title).replace(/[\\/:*?"<>|]/g, '_')} ${new Date(s.at).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.sav` }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000); },
  // history kept under an old game id moves to a slot (play-slots.js, once)
  async rekey(from, to, title) { const d = await open(), t = d.transaction('saves', 'readwrite'), s = t.objectStore('saves'); const all = await req(s.index('game').getAll(from)); for (const x of all || []) { x.game = to; x.title = title || x.title; s.put(x); } await done(t); return (all || []).length; },
  async forget(id) { const d = await open(), t = d.transaction('saves', 'readwrite'), s = t.objectStore('saves'); const all = await req(s.index('game').getAll(id)); for (const x of all || []) s.delete(x.key); await done(t); },
  _B: B, _savedLabel: savedLabel
 });
})();
