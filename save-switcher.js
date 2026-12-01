/* Save switcher + one-user coordination (UI layer).
 * The Unbound editor holds one save at a time. This file lets you hop between every save you
 * have opened (the Save Files shelf) and every Unbound save collected in Transfer Hub, from any
 * page, without losing work, and makes every tab of this site behave as one user:
 *  - Leaving a save stores its edited bytes (state.raw, the same bytes the verified download
 *    produces) on the shelf, and its edit list, checkpoints and undo in IndexedDB. Coming back,
 *    in this tab, another tab or after a reload, picks all of it up again.
 *  - A save can be open for editing in only one tab at a time (a Web Lock per save, released
 *    automatically if the tab closes). Opening it elsewhere offers "Move it here", which hands
 *    the save over with its full history instead of starting a second copy.
 *  - Save lists, the Transfer Hub library and the usage counters refresh live in every tab.
 * No save parsing or checksum logic lives here; it calls the app's own loaders.
 */
(() => {
 'use strict';
 const doc = document;
 const EDITS_KEY = 'pssl-switcher-edits-v1';
 const TAB = (crypto.randomUUID && crypto.randomUUID()) || String(Math.random()).slice(2);
 const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
 const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
 const sameBytes = (a, b) => { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
 const cur = () => { try { return state || null; } catch { return null; } };
 const route = () => doc.body.dataset.route || 'overview';
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
 const waitFor = (test, ms = 4000) => new Promise(res => { const t0 = performance.now(); (function tick() { if (test()) return res(true); if (performance.now() - t0 > ms) return res(false); setTimeout(tick, 40); })(); });

 /* Edit counts kept on the shelf (localStorage, so every tab and reload sees them). */
 const edits = {
  all() { try { return JSON.parse(localStorage.getItem(EDITS_KEY) || '{}'); } catch { return {}; } },
  get(name) { return this.all()[name] || null; },
  set(name, v) { const a = this.all(); if (v) a[name] = v; else delete a[name]; try { localStorage.setItem(EDITS_KEY, JSON.stringify(a)); } catch {} }
 };

 /* ---------- Per-save history (edits, checkpoints, undo) in IndexedDB, shared by all tabs ---------- */
 const history = (() => {
  const mem = new Map();
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
   if (!globalThis.indexedDB) return rej(new Error('no IndexedDB'));
   const r = indexedDB.open('pssl-switcher', 1);
   r.onupgradeneeded = () => r.result.createObjectStore('history');
   r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = (mode, fn) => db().then(d => new Promise((res, rej) => { const t = d.transaction('history', mode), s = t.objectStore('history'), out = fn(s); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); }));
  return {
   async put(name, h) { mem.set(name, h); try { await tx('readwrite', s => s.put(h, name)); } catch { /* memory copy still works in this tab */ } },
   async get(name) { try { const v = await tx('readonly', s => s.get(name)); if (v) return v; } catch {} return mem.get(name) || null; },
   async del(name) { mem.delete(name); try { await tx('readwrite', s => s.delete(name)); } catch {} }
  };
 })();

 /* ---------- One user across tabs ---------- */
 const bc = globalThis.BroadcastChannel ? new BroadcastChannel('pssl-one-user') : null;
 const post = m => { try { bc?.postMessage({ ...m, tab: TAB }); } catch {} };
 const LOCKS = !!navigator.locks;
 const lockName = n => `pssl-save:${n}`;
 let held = null;                 // { name, release }
 let elsewhere = new Set();       // saves open for editing in other tabs
 async function refreshElsewhere() {
  if (!LOCKS) return;
  try {
   const q = await navigator.locks.query(), mine = held ? lockName(held.name) : '';
   const next = new Set(q.held.filter(l => l.name.startsWith('pssl-save:') && l.name !== mine).map(l => l.name.slice(10)));
   const changed = next.size !== elsewhere.size || [...next].some(n => !elsewhere.has(n));
   elsewhere = next;
   if (changed) refreshAll();
  } catch {}
 }
 const tryLock = name => new Promise(ok => {
  navigator.locks.request(lockName(name), { ifAvailable: true }, lock => {
   if (!lock) { ok(false); return; }
   return new Promise(release => { held = { name, release }; ok(true); });
  }).catch(() => ok(false));
 });
 function releaseLock() { if (held) { held.release(); held = null; post({ type: 'locks' }); } }
 // One lock request at a time: opening a save can ask twice at once (the shelf's Open in editor and the
 // save-loaded hook), and the second request used to lose to the first and report "open in another tab".
 let lockChain = Promise.resolve();
 function ensureLock(retries = 0) { const run = lockChain.then(() => ensureLockNow(retries)); lockChain = run.catch(() => {}); return run; }
 async function ensureLockNow(retries = 0) {
  if (!LOCKS) return true;
  const name = cur()?.filename || '';
  if (held && held.name === name) return true;
  releaseLock();
  if (!name) return true;
  let ok = await tryLock(name);
  // Right after a handoff the other tab's lock may still be releasing.
  for (let i = 0; !ok && i < retries && cur()?.filename === name; i++) { await new Promise(r => setTimeout(r, 100)); ok = await tryLock(name); }
  post({ type: 'locks' });
  return ok;
 }

 /* ---------- Gather every save we know about ---------- */
 const summaryCache = new Map(), liveSum = new WeakMap();
 function summarize(key, bytesOrFn, name) {
  if (summaryCache.has(key)) return summaryCache.get(key);
  let s = { kind: 'unknown', label: 'Unrecognised file' };
  try {
   const bytes = typeof bytesOrFn === 'function' ? bytesOrFn() : bytesOrFn;
   const info = SaveSniff.identify(bytes);
   if (info.blank) s = { kind: 'blank', label: 'Blank save' };
   else if (info.family === 'vanilla-gen3') s = { kind: 'other', label: ({ firered: 'Pokémon FireRed', leafgreen: 'Pokémon LeafGreen', emerald: 'Pokémon Emerald' })[info.game] || (info.gen3 === 'frlg' ? 'Pokémon FireRed or LeafGreen' : info.gen3 === 'rs' ? 'Pokémon Ruby or Sapphire' : 'Official Gen III game') };
   else if (info.family === 'unbound' || info.family === 'radicalred') {
    const st = ConverterBoundary.import(bytes.slice(), name);
    const party = (st.party || []).filter(Boolean);
    s = { kind: 'unbound', label: info.family === 'radicalred' ? 'Pokémon Radical Red' : 'Pokémon Unbound', party: party.length, pc: (st.boxes || []).flat().filter(Boolean).length,
     team: party.map(m => m.nickname && m.nickname !== m.species ? `${m.nickname} (${m.species})` : m.species), level: party.length ? Math.round(party.reduce((a, m) => a + (m.level || 0), 0) / party.length) : 0 };
   }
  } catch { s = { kind: 'unknown', label: 'Could not read this file' }; }
  summaryCache.set(key, s);
  return s;
 }

 let memo = null;
 function entriesKey() {
  const st = cur();
  let shelf = '';
  try { const s = localStorage.getItem('pokemon-save-workspace-library-v1') || ''; shelf = s.length + s.slice(-64); } catch {}
  return `${shelf}|${(globalThis.Librarian?.archives || []).map(a => a.id).join(',')}|${st?.loadedAt}|${(st?.changes || []).length}|${st?.dirty}|${[...elsewhere].join(',')}`;
 }
 function entries() {
  const k = entriesKey();
  if (memo && memo.k === k) return memo.v;
  const v = buildEntries();
  memo = { k, v };
  return v;
 }
 function buildEntries() {
  const open = cur(), out = [], seen = new Set();
  let shelf = [];
  try { shelf = SaveLibrary.list(); } catch {}
  for (const row of shelf) {
   if (!row.raw) continue;
   seen.add(row.name.toLowerCase());
   out.push({ source: 'shelf', id: row.id, name: row.name, when: row.lastLoaded, sum: summarize(`shelf|${row.id}|${row.lastLoaded}|${row.raw.length}|${row.raw.slice(-24)}`, () => fromB64(row.raw), row.name), open: !!open && open.filename === row.name });
  }
  // Transfer Hub keeps only metadata in memory; the bytes are fetched from its store on switch.
  for (const a of (globalThis.Librarian?.archives || [])) {
   if (a.profile !== 'unbound' || !(a.bytes || a.hasBytes) || seen.has(String(a.name).toLowerCase())) continue;
   seen.add(String(a.name).toLowerCase());
   const sum = a.bytes ? summarize(`lib|${a.id}`, new Uint8Array(a.bytes), a.name) : { kind: 'unbound', label: 'Pokémon Unbound', party: a.party, pc: a.pc };
   out.push({ source: 'library', id: a.id, name: a.name, when: a.importedAt, sum, open: !!open && open.filename === a.name });
  }
  // The open save is summarised from the live editor state, re-read only when it changes.
  const live = out.find(e => e.open);
  if (live && open) {
   const k = `${open.loadedAt}|${(open.changes || []).length}|${open.dirty}`, c = liveSum.get(open);
   if (c && c.k === k) live.sum = c.sum;
   else { summaryCache.delete('live'); live.sum = summarize('live', open.raw, open.filename); summaryCache.delete('live'); liveSum.set(open, { k, sum: live.sum }); }
  }
  if (open && !live) out.unshift({ source: 'open', id: 'open', name: open.filename, sum: { kind: 'unbound', label: 'Pokémon Unbound' }, open: true });
  for (const e of out) e.away = !e.open && elsewhere.has(e.name);
  const rank = e => e.open ? 0 : e.sum.kind === 'unbound' ? 1 : 2;
  return out.sort((a, b) => rank(a) - rank(b) || String(b.when || '').localeCompare(String(a.when || '')));
 }

 /* ---------- Keep the current save's work before leaving it ---------- */
 function snapshot(st) {
  return {
   raw: st.raw.slice(), changes: (st.changes || []).slice(), dirty: !!st.dirty, at: Date.now(),
   points: (() => { try { return CheckpointManager.points.slice(); } catch { return []; } })(),
   undo: (() => { try { return SessionUndo.stack.slice(); } catch { return []; } })()
  };
 }
 /* Returns the number of edits kept, or -1 if the shelf could not store them. */
 function keepCurrent() {
  const st = cur();
  if (!st || !st.raw) return 0;
  const n = (st.changes || []).length;
  const snap = snapshot(st);
  if (n || st.dirty) {
   try { SaveLibrary.upsert(st.filename, st.raw); } catch (e) { toast(`Could not store edits to ${st.filename} in this browser: ${e.message || e}`, true); return -1; }
   // The shelf swallows storage errors (e.g. browser storage full), so check the bytes really landed.
   const stored = SaveLibrary.list().find(r => r.name === st.filename);
   if (!stored || stored.raw !== toB64(st.raw)) { toast(`Browser storage could not keep your edits to ${st.filename} (storage may be full). Download it from Save Manager before switching.`, true); return -1; }
   const prev = edits.get(st.filename);
   edits.set(st.filename, { count: Math.max(n, prev?.count || 0), at: new Date().toISOString() });
  }
  keepCurrent.pending = history.put(st.filename, snap);
  return n;
 }
 keepCurrent.pending = Promise.resolve();

 async function restoreHistory() {
  await keepCurrent.pending;
  const st = cur();
  const s = st && await history.get(st.filename);
  if (!s || cur() !== st || !sameBytes(s.raw, st.raw)) return false; // only if the bytes are exactly what was left
  st.changes = s.changes.slice(); st.dirty = s.dirty;
  try { CheckpointManager.points = s.points.slice(); } catch {}
  try { SessionUndo.stack = s.undo.slice(); } catch {}
  try { UI.render(); } catch {}
  return true;
 }

 /* Close the editor in this tab (used when a save moves to another tab). */
 function closeEditor() {
  try { state = null; } catch {}
  try { CheckpointManager.clear(); } catch {}
  try { SessionUndo.clear(); } catch {}
  releaseLock();
  try { UI.render(); } catch {}
 }

 /* ---------- Opening saves ---------- */
 let switching = false, switcherLoad = false, diskLoad = false;

 async function openEntry(entry, back) {
  if (entry.source === 'shelf' || entry.source === 'open') {
   const row = SaveLibrary.list().find(r => r.name === entry.name);
   if (!row || !SaveLibrary.activate(row.id)) throw new Error(`${entry.name} could not be opened.`);
  } else {
   const full = await globalThis.Librarian?.store?.get?.('archives', entry.id);
   if (!full?.bytes) throw new Error(`${entry.name} is no longer in Transfer Hub.`);
   const pick = doc.getElementById('filePick'), dt = new DataTransfer();
   dt.items.add(new File([new Uint8Array(full.bytes)], entry.name));
   pick.files = dt.files;
   switcherLoad = true; pick.__g3Asked = true;
   try { pick.dispatchEvent(new Event('change', { bubbles: true })); } finally { pick.__g3Asked = false; }
   if (!await waitFor(() => cur()?.filename === entry.name)) throw new Error(`${entry.name} did not open.`);
  }
  if (!await ensureLock(15)) { closeEditor(); throw new Error(`${entry.name} was just opened in another tab.`); }
  const restored = await restoreHistory();
  UI.go(back);
  return restored;
 }

 async function switchTo(entry, opts = {}) {
  if (switching || !entry || entry.open || !doc.getElementById('main')) return;
  if (entry.sum.kind !== 'unbound') { try { UI.go('converter'); } catch {} return; }
  await refreshElsewhere();
  if (elsewhere.has(entry.name) && !opts.handedOver) { closeMenu(); return askMove(entry.name); }
  // A Gen III save open in its editor is closed by this switch: ask before dropping undownloaded edits.
  if (globalThis.Gen3DropOk && !Gen3DropOk(entry.name)) { closeMenu(); return; }
  switching = true;
  const back = route(), from = cur()?.filename || '';
  try {
   const kept = keepCurrent();
   if (kept < 0) return;
   const restored = await openEntry(entry, back);
   const st = cur(), stored = edits.get(st.filename);
   let msg = opts.handedOver ? `Moved ${st.filename} here from your other tab.` : `Now editing ${st.filename}.`;
   if (kept > 0) msg += ` Your ${plural(kept, 'edit')} to ${from} ${kept === 1 ? 'is' : 'are'} kept in this browser.`;
   if (restored && st.changes.length) msg += ` ${plural(st.changes.length, 'earlier edit')} picked up, with undo and checkpoints.`;
   else if (stored) msg += ` It includes ${plural(stored.count, 'edit')} saved earlier in this browser.`;
   toast(msg);
  } catch (e) {
   toast(e.message || String(e), true);
  } finally { switching = false; switcherLoad = false; closeMenu(); refreshAll(); }
 }

 /* "Open in another tab" → move it here, with its history. */
 const pendingMoves = new Map();
 function requestMove(name) {
  return new Promise((res, rej) => {
   const t = setTimeout(() => { pendingMoves.delete(name); rej(new Error(`The other tab did not respond. Close it, or switch away from ${name} there, then try again.`)); }, 6000);
   pendingMoves.set(name, () => { clearTimeout(t); pendingMoves.delete(name); res(); });
   post({ type: 'move-request', name });
  });
 }
 async function moveHere(name) {
  try {
   await requestMove(name);
   await refreshElsewhere();
   const entry = entries().find(e => e.name === name);
   if (!entry) throw new Error(`${name} is no longer in this browser.`);
   await switchTo(entry, { handedOver: true });
  } catch (e) { toast(e.message || String(e), true); }
 }

 function askMove(name) {
  const back = doc.createElement('div');
  back.className = 'th-dialog-back sw-move';
  back.innerHTML = `<div class="th-dialog sw-dialog" role="alertdialog" aria-modal="true" aria-labelledby="swMvT" aria-describedby="swMvD"><h2 id="swMvT">${esc(name)} is open in another tab</h2><p id="swMvD">You are one user, so each save is edited in one place at a time. That keeps a single set of edits, checkpoints and undo instead of two copies that overwrite each other.</p><p>Move it here and the other tab hands it over with everything you did there.</p><div class="th-actions"><button type="button" data-k="cancel">Cancel</button><button type="button" class="go" data-k="move">Move it here</button></div></div>`;
  const prev = doc.activeElement;
  const close = () => { back.remove(); doc.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  const onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); close(); } if (ev.key === 'Tab') { const b = [...back.querySelectorAll('button')], i = b.indexOf(doc.activeElement); ev.preventDefault(); b[(i + (ev.shiftKey ? -1 : 1) + b.length) % b.length].focus(); } };
  back.addEventListener('click', ev => { const k = ev.target.closest('button')?.dataset.k; if (!k && ev.target !== back) return; close(); if (k === 'move') moveHere(name); });
  doc.addEventListener('keydown', onKey, true);
  doc.body.appendChild(back);
  back.querySelector('.go').focus();
 }

 function askReplace(file, n, open) {
  const name = file.name, stem = name.replace(/\.[^.]+$/, '');
  const back = doc.createElement('div');
  back.className = 'th-dialog-back sw-move';
  back.innerHTML = `<div class="th-dialog sw-dialog" role="alertdialog" aria-modal="true" aria-labelledby="swRpT" aria-describedby="swRpD"><h2 id="swRpT">Replace your edits to ${esc(name)}?</h2><p id="swRpD">You have ${esc(plural(n, open ? 'unsaved edit' : 'edit'))} to a save called <code>${esc(name)}</code>${open ? '' : ' kept in this browser'}. The file you picked has the same name, so loading it replaces those edits.</p><p>Download the edited copy first to keep it.</p><div class="th-actions"><button type="button" data-k="cancel">Cancel</button><button type="button" data-k="dl">Download edited copy</button><button type="button" class="go" data-k="load">Load and replace</button></div></div>`;
  const prev = doc.activeElement;
  const close = () => { back.remove(); doc.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  const onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); close(); } if (ev.key === 'Tab') { const b = [...back.querySelectorAll('button')], i = b.indexOf(doc.activeElement); ev.preventDefault(); b[(i + (ev.shiftKey ? -1 : 1) + b.length) % b.length].focus(); } };
  back.addEventListener('click', ev => {
   const k = ev.target.closest('button')?.dataset.k;
   if (!k && ev.target !== back) return;
   if (k === 'dl') {
    const st = cur(), row = SaveLibrary.list().find(r => r.name === name);
    const bytes = st && st.filename === name ? st.raw.slice() : row ? fromB64(row.raw) : null;
    // Same full export gate as Save Manager: re-import, audit, complete sections, unreadable-record check.
    let out = null;
    try { if (bytes) { const st2 = ConverterBoundary.import(bytes.slice(), name); if (!st2.audit?.fail) out = SaveEngine.emulatorSave(st2); } } catch {}
    if (!out) { toast('The edited copy did not pass the save checks, so it was not downloaded. Use Save Manager instead.', true); return; }
    const url = URL.createObjectURL(new Blob([out], { type: 'application/octet-stream' }));
    const a = Object.assign(doc.createElement('a'), { href: url, download: `${String(stem).replace(/[_ -]?PEP$/, '')}PEP.sav` });
    a.__thPass = true; doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(`Downloaded ${String(stem).replace(/[_ -]?PEP$/, '')}PEP.sav. Now choose Load and replace if you still want the other file.`);
    return;
   }
   close();
   if (k === 'load') {
    const pick = doc.getElementById('filePick'), dt = new DataTransfer();
    dt.items.add(file); pick.files = dt.files;
    pick.__swPass = true;
    try { pick.dispatchEvent(new Event('change', { bubbles: true })); } finally { pick.__swPass = false; }
   }
  });
  doc.addEventListener('keydown', onKey, true);
  doc.body.appendChild(back);
  back.querySelector('[data-k=dl]').focus();
 }

 bc && (bc.onmessage = async ({ data: m }) => {
  if (!m || m.tab === TAB) return;
  if (m.type === 'locks') return refreshElsewhere();
  if (m.type === 'library') { try { await globalThis.Librarian?.refresh?.(); } catch {} summaryCache.clear(); return refreshAll(); }
  // Still holding the lock of a save this tab has since closed (a Gen III save was opened over it): let it go.
  if (m.type === 'move-request' && held && held.name === m.name && cur()?.filename !== m.name) {
   releaseLock(); post({ type: 'moved', name: m.name, to: m.tab }); return refreshAll();
  }
  if (m.type === 'move-request' && held && held.name === m.name && cur()?.filename === m.name) {
   const n = keepCurrent();
   await keepCurrent.pending;
   closeEditor();
   post({ type: 'moved', name: m.name, to: m.tab });
   toast(`${m.name} moved to your other tab${n ? ` with ${plural(n, 'edit')}` : ''}. Open it there, or use Switch save to bring it back.`);
   return refreshAll();
  }
  if (m.type === 'moved' && m.to === TAB) pendingMoves.get(m.name)?.();
 });

 /* Load Save (from disk): keep edits to the current save, and refuse a save open in another tab. */
 window.addEventListener('change', e => {
  const t = e.target;
  if (!(t instanceof HTMLInputElement) || t.id !== 'filePick' || t.__sniffPass || switcherLoad) return;
  const f = t.files && t.files[0];
  if (f && elsewhere.has(f.name)) {
   // The list of saves held by other tabs is cached; right after a reload it can still name the lock of the
   // page that was just closed. Check again before claiming another tab has it.
   e.stopImmediatePropagation();
   refreshElsewhere().then(() => {
    if (elsewhere.has(f.name)) { t.value = ''; return askMove(f.name); }
    const dt = new DataTransfer(); dt.items.add(f); t.files = dt.files;
    t.dispatchEvent(new Event('change', { bubbles: true }));
   });
   return;
  }
  const st = cur();
  // A file with the same name replaces that save's stored edits (the shelf is keyed by name), so ask first.
  if (f && !t.__swPass) {
   const liveN = st && st.filename === f.name ? (st.changes || []).length || (st.dirty ? 1 : 0) : 0;
   const keptN = liveN || edits.get(f.name)?.count || 0;
   if (keptN) { e.stopImmediatePropagation(); t.value = ''; return askReplace(f, keptN, !!liveN); }
  }
  diskLoad = true; setTimeout(() => { diskLoad = false; }, 5000);
  if (st && st.filename !== f?.name && ((st.changes || []).length || st.dirty)) {
   const n = keepCurrent();
   if (n > 0) setTimeout(() => toast(`Your ${plural(n, 'edit')} to ${st.filename} ${n === 1 ? 'is' : 'are'} kept in this browser. Use Switch save to go back to it.`), 1600);
  }
 }, true);

 try {
  ProgramEvents.on('saveLoaded', () => {
   const st = cur();
   // A file freshly loaded from disk replaces any edited copy and its history.
   if (diskLoad && !switcherLoad && !switching && st) { diskLoad = false; edits.set(st.filename, null); history.del(st.filename); }
   summaryCache.clear();
   if (!switching) ensureLock().then(ok => { if (!ok && cur() === st) { const name = st.filename; closeEditor(); askMove(name); } });
   setTimeout(refreshAll, 0);
  });
 } catch {}

 /* Closing or reloading the tab keeps the open save's edits and history. */
 addEventListener('pagehide', () => { const st = cur(); if (st && ((st.changes || []).length || st.dirty)) keepCurrent(); });

 /* Other tabs changed the shelf, edit counts or counters: refresh what this tab shows. */
 addEventListener('storage', e => {
  if (e.key === 'pokemon-program-local-usage-v1') { try { UsageStats.render?.(); } catch {} }
  summaryCache.clear(); refreshAll();
 });
 addEventListener('focus', refreshElsewhere);
 doc.addEventListener('visibilitychange', () => { if (!doc.hidden) refreshElsewhere(); });

 /* Transfer Hub library changes reach the other tabs too. */
 const L = globalThis.Librarian;
 for (const k of ['intake', 'removeArchive', 'confirmAdapter', 'restore']) {
  if (L && typeof L[k] === 'function') { const f = L[k]; L[k] = async function (...a) { const r = await f.apply(this, a); post({ type: 'library' }); return r; }; }
 }

 /* ---------- Rendering ---------- */
 function row(e, compact) {
  const s = e.sum, ed = edits.get(e.name), live = e.open ? cur() : null;
  const liveEdits = live ? (live.changes || []).length : 0;
  const meta = s.kind === 'unbound'
   ? [s.label, s.party != null ? `${s.party} in party` : '', s.pc != null ? `${s.pc} in PC` : '', s.level ? `avg Lv ${s.level}` : ''].filter(Boolean).join(' · ')
   : s.label + (s.kind === 'other' ? ' · read it in Transfer Hub' : s.kind === 'blank' ? ' · nothing saved yet' : '');
  const team = s.team && s.team.length ? `<span class="sw-team">${esc(s.team.slice(0, compact ? 3 : 6).join(', '))}${s.team.length > (compact ? 3 : 6) ? '…' : ''}</span>` : '';
  const badges = [
   e.open ? '<span class="sw-badge open">Open now</span>' : '',
   e.away ? '<span class="sw-badge away">Open in another tab</span>' : '',
   e.open && liveEdits ? `<span class="sw-badge edit">${plural(liveEdits, 'unsaved edit')}</span>` : '',
   !e.open && ed ? `<span class="sw-badge edit" title="Stored in this browser; the file on your disk is unchanged until you download it.">${plural(ed.count, 'edit')} kept</span>` : '',
   e.source === 'library' ? '<span class="sw-badge">In Transfer Hub</span>' : ''
  ].join('');
  const action = e.open ? '' : s.kind === 'unbound'
   ? `<button class="btn${compact ? '' : ' primary'}" type="button" data-sw="${esc(e.source)}|${esc(e.id)}">${e.away ? 'Move here' : cur() ? 'Switch' : 'Open'}</button>`
   : s.kind === 'other' ? '<button class="btn" type="button" data-sw-hub="1">Transfer Hub</button>' : '<span class="sw-na">Can’t edit</span>';
  return `<li class="sw-row${e.open ? ' is-open' : ''}${s.kind !== 'unbound' ? ' is-other' : ''}"><div class="sw-main"><span class="sw-name">${esc(e.name)}</span><span class="sw-meta">${esc(meta)}</span>${team}</div><div class="sw-side">${badges}${action}</div></li>`;
 }
 function listHTML(compact) {
  const list = entries();
  if (!list.length) return '<p class="sw-empty">No saves yet. Load a .sav and it will appear here.</p>';
  return `<ul class="sw-list" role="list">${list.map(e => row(e, compact)).join('')}</ul>`;
 }

 /* Top-bar button, on every page (the top bar stays visible while scrolling). */
 function decorateTopbar() {
  const bar = doc.querySelector('.topbar .row');
  if (!bar) return;
  const n = entries().filter(e => e.sum.kind === 'unbound').length;
  let btn = bar.querySelector('.sw-open');
  if (n < 2 && !cur()) { btn?.remove(); return; }
  if (btn) { const c = btn.querySelector('.sw-count'); if (c && c.textContent !== String(n)) { c.textContent = n; btn.setAttribute('aria-label', `Switch save, ${n} editable saves`); } return; }
  btn = doc.createElement('button');
  btn.type = 'button'; btn.className = 'btn sw-open'; btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', `Switch save, ${n} editable saves`);
  btn.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7h10l-3-3M16 13H6l3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Switch save <span class="sw-count" aria-hidden="true">${n}</span>`;
  btn.addEventListener('click', e => { e.stopPropagation(); menu ? closeMenu() : openMenu(btn); });
  const load = [...bar.querySelectorAll('button')].find(b => /chooseSave/.test(b.getAttribute('onclick') || ''));
  bar.insertBefore(btn, load || null);
 }

 let menu = null, opener = null;
 function openMenu(btn) {
  closeMenu();
  opener = btn; btn.setAttribute('aria-expanded', 'true');
  menu = doc.createElement('div');
  menu.className = 'sw-menu'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Switch save');
  menu.innerHTML = `<div class="sw-head"><strong>Your saves</strong><span>Edits stay with each save when you switch, in every tab.</span></div>${listHTML(true)}<div class="sw-foot"><button class="btn" type="button" data-sw-load="1">Load another save</button><button class="btn" type="button" data-sw-files="1">Manage saves</button></div>`;
  doc.body.appendChild(menu);
  place();
  (menu.querySelector('[data-sw]') || menu.querySelector('button'))?.focus();
 }
 function place() {
  if (!menu || !opener) return;
  const r = opener.getBoundingClientRect(), w = Math.min(460, innerWidth - 24);
  menu.style.width = w + 'px';
  menu.style.left = Math.max(12, Math.min(r.right - w, innerWidth - w - 12)) + 'px';
  menu.style.top = (r.bottom + 8) + 'px';
  menu.style.maxHeight = Math.max(220, innerHeight - r.bottom - 24) + 'px';
 }
 function closeMenu() {
  if (!menu) return;
  menu.remove(); menu = null;
  if (opener?.isConnected) { opener.setAttribute('aria-expanded', 'false'); opener.focus(); }
  opener = null;
 }
 addEventListener('resize', place);
 addEventListener('scroll', place, true);
 doc.addEventListener('keydown', e => {
  if (!menu) return;
  if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
   const items = [...menu.querySelectorAll('button')], i = items.indexOf(doc.activeElement);
   e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }
 });
 doc.addEventListener('mousedown', e => { if (menu && !menu.contains(e.target) && !opener?.contains(e.target)) closeMenu(); });
 doc.addEventListener('click', e => {
  const sw = e.target.closest('[data-sw]');
  if (sw) { const [source, ...rest] = sw.dataset.sw.split('|'), id = rest.join('|'); return switchTo(entries().find(x => x.source === source && String(x.id) === id)); }
  if (e.target.closest('[data-sw-hub]')) { closeMenu(); try { UI.go('converter'); } catch {} return; }
  if (e.target.closest('[data-sw-load]')) { closeMenu(); try { UI.chooseSave(); } catch { doc.getElementById('filePick')?.click(); } return; }
  if (e.target.closest('[data-sw-files]')) { closeMenu(); try { UI.go('structure'); } catch {} }
 });

 /* Save Manager: list every save, not just the open one. */
 const sig = () => { const st = cur(); let n = 0; try { n = SaveLibrary.list().length + (globalThis.Librarian?.archives?.length || 0); } catch {} return `${st?.filename}|${(st?.changes || []).length}|${n}|${[...elsewhere].join(',')}|${JSON.stringify(edits.all())}`; };
 function decorateManager() {
  const host = doc.getElementById('main');
  if (!host || route() !== 'manager') return;
  let card = host.querySelector('.sw-card');
  const html = `<div class="sw-card-head"><div><span class="px-section-label">YOUR SAVES</span><h2>All saves in this browser</h2><p>Switch to any of them and you stay on this page. Edits are stored with each save until you download it, and each save is edited in one tab at a time.</p></div><button class="btn" type="button" data-sw-load="1">Load another save</button></div>${listHTML(false)}`;
  if (card) { if (card.dataset.sig !== sig()) { card.innerHTML = html; card.dataset.sig = sig(); } return; }
  card = doc.createElement('section');
  card.className = 'card sw-card'; card.dataset.sig = sig(); card.innerHTML = html;
  const hero = host.querySelector('.page-hero');
  if (hero) hero.after(card); else host.prepend(card);
 }

 function refreshAll() { decorateTopbar(); decorateManager(); if (menu) { const list = menu.querySelector('.sw-list'); if (list) list.outerHTML = listHTML(true); } }
 let q = false;
 const host = doc.getElementById('main');
 if (host) new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; decorateManager(); decorateTopbar(); }); }).observe(host, { childList: true, subtree: true });
 const topbar = doc.querySelector('.topbar');
 if (topbar) new MutationObserver(() => { if (!topbar.querySelector('.sw-open')) decorateTopbar(); }).observe(topbar, { childList: true, subtree: true });

 /* The shelf's own "Open in editor" button gets the same care as the switcher. */
 try {
  const act = SaveLibrary.activate;
  SaveLibrary.activate = function (id, ...rest) {
   if (switching) return act.call(this, id, ...rest);
   const row = SaveLibrary.list().find(r => r.id === id);
   if (row && elsewhere.has(row.name)) { askMove(row.name); return false; }
   const back = route(), kept = keepCurrent();
   if (kept < 0) return false;
   const ok = act.call(this, id, ...rest);
   if (ok) {
    ensureLock().then(async locked => {
     if (!locked) { const name = cur()?.filename; closeEditor(); return askMove(name); }
     await restoreHistory();
     UI.go(back || 'structure');
     if (kept > 0) toast(`Your ${plural(kept, 'edit')} to the previous save ${kept === 1 ? 'is' : 'are'} kept in this browser.`);
     refreshAll();
    });
   }
   return ok;
  };
 } catch {}

 /* For other editors (classic-editor.js): keep the open Unbound save's edits on the shelf, then close it. Returns false if they couldn't be kept. */
 async function keepAndClose() { const st = cur(); if (!st) return true; const n = keepCurrent(); if (n < 0) return false; await keepCurrent.pending; closeEditor(); if (n > 0) toast(`Your ${plural(n, 'edit')} to ${st.filename} ${n === 1 ? 'is' : 'are'} kept in this browser. Use Switch save to go back to it.`); return true; }
 globalThis.SaveSwitcher = Object.freeze({ keepAndClose, entries, switchTo, refresh: refreshAll, tab: TAB, held: () => held?.name || null, elsewhere: () => [...elsewhere] });
 refreshElsewhere();
 refreshAll();
})();
