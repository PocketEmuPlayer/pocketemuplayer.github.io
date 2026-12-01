/* Session memory: the site picks up where you left off after the tab is closed, the browser crashes
 * or the page is reloaded, and keeps working without an internet connection.
 *  - Every few seconds (and when the page is hidden or closed) the working state is written to this
 *    browser's IndexedDB: the page you were on, the open Gen III save with its edits and change log,
 *    and Card Import (photos, frames, everything you reviewed, the chosen save).
 *    Unbound editing and the Transfer Hub library already keep themselves (save-switcher.js, librarian.js).
 *  - On the next visit it is restored automatically, with a "Start fresh" button.
 *  - sw.js keeps a copy of the site so it opens and runs offline.
 * Nothing leaves the browser. Nothing here changes how a save is read or written.
 */
(() => {
 'use strict';
 const DB = 'pssl-session', STORE = 'kv', KEY = 'last', VERSION = 1;
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };

 function idb() {
  return new Promise((ok, bad) => {
   const r = indexedDB.open(DB, VERSION);
   r.onupgradeneeded = () => r.result.createObjectStore(STORE);
   r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  });
 }
 async function put(v) { const db = await idb(); return new Promise((ok, bad) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, KEY); t.oncomplete = ok; t.onerror = () => bad(t.error); }); }
 async function get() { const db = await idb(); return new Promise((ok, bad) => { const t = db.transaction(STORE); const q = t.objectStore(STORE).get(KEY); q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); }); }
 async function clear() { const db = await idb(); return new Promise(ok => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(KEY); t.oncomplete = ok; t.onerror = ok; }); }

 /* ---------- Capture ---------- */
 const route = () => document.body.dataset.route || 'overview';
 async function photoBlob(ph) {
  if (ph.blob) return ph.blob;
  const img = ph.img, c = document.createElement('canvas');
  c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
  ph.blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
  return ph.blob;
 }
 async function capture() {
  const snap = { at: Date.now(), route: route() };
  try { const g = globalThis.Gen3Editor; if (g && g.active && g.snapshot) snap.gen3 = g.snapshot(); } catch {}
  try {
   const C = globalThis.CardImport;
   if (C && (C.photos.length || C.cards.length)) {
    snap.cards = {
     layout: C.layout, japanese: C.japanese, progress: C.progress,
     photos: await Promise.all(C.photos.map(async p => ({ name: p.name, preset: p.preset, areas: p.areas, blob: await photoBlob(p) }))),
     cards: C.cards.map(c => ({ ...c, read: { ...c.read, candidates: (c.read.candidates || []).map(x => ({ id: x.sp.id, score: x.score, why: x.why })) } })),
     dest: C.dest ? { name: C.dest.name, bytes: C.dest.bytes } : null
    };
   }
  } catch {}
  // Transfer Hub: what is selected, the chosen destinations and the reviewed plan (the library itself keeps itself).
  try {
   const L = globalThis.Librarian;
   if (L && L.ready && (L.selected.size || L.destinations.size || L.plans.length))
    snap.th = { selected: [...L.selected], destinations: [...L.destinations], drafts: [...L.drafts], keepLevels: !!L.keepLevels, allowClones: !!L.allowClones, view: L.view, plans: L.plans, reviewNotes: L.reviewNotes || [] };
  } catch {}
  return snap;
 }
 const sig = s => JSON.stringify([s.route, s.gen3 && [s.gen3.name, s.gen3.changes.length, s.gen3.downloads.length], s.th && JSON.stringify([s.th.selected, s.th.destinations, s.th.drafts, s.th.view, s.th.keepLevels, s.th.allowClones, s.th.plans.map(p => [p.destinationId, p.hash, p.eligible, (p.recordIds || []).length])]), s.cards && [s.cards.photos.length, s.cards.cards.length, s.cards.dest && s.cards.dest.name, JSON.stringify(s.cards.cards.map(c => [c.include, c.nationalId, c.nickname, c.level, c.shiny, c.moves])), JSON.stringify(s.cards.photos.map(p => p.areas))]]);
 let last = '', busy = false, ready = false;
 async function autosave(force) {
  if (!ready || busy) return;
  busy = true;
  try {
   const s = await capture(), k = sig(s);
   if (force || k !== last) { await put(s); last = k; }
  } catch {} finally { busy = false; }
 }

 /* ---------- Restore ---------- */
 async function restore(s) {
  const done = [];
  if (s.gen3) {
   // Only edits made after the last download count as not downloaded (the snapshot's dlChanges).
   try { Gen3Editor.restore(s.gen3); const n = s.gen3.changes.length - Math.min(s.gen3.changes.length, Number(s.gen3.dlChanges) || 0); done.push(`${s.gen3.name}${n ? ` (${n} change${n === 1 ? '' : 's'} not downloaded yet)` : ''}`); }
   catch (e) { toast(`Your last session's ${s.gen3.name} couldn't be reopened: ${e.message || e}. Your original file is unchanged.`, true); }
  }
  if (s.cards && globalThis.CardImport) {
   try {
    const C = CardImport, SP = (globalThis.CardNames && CardNames.species) || [];
    C.layout = s.cards.layout || C.layout; C.japanese = !!s.cards.japanese;
    C.photos = await Promise.all(s.cards.photos.map(p => new Promise(ok => {
     const url = URL.createObjectURL(p.blob), img = new Image();
     img.onload = () => ok({ name: p.name, img, url, preset: p.preset, areas: p.areas, blob: p.blob });
     img.onerror = () => ok(null); img.src = url;
    }))).then(a => a.filter(Boolean));
    C.cards = s.cards.cards.map(c => ({ ...c, read: { ...c.read, candidates: (c.read.candidates || []).map(x => ({ sp: { id: x.id, name: SP[x.id] || '' }, score: x.score, why: x.why })) } }));
    if (s.cards.dest && s.cards.dest.bytes && globalThis.CardImportUI) {
     const levels = C.cards.map(c => [c.level, c.levelSet, c.levelFrom]);
     await CardImportUI.dest({ files: [new File([s.cards.dest.bytes], s.cards.dest.name)], value: '' });
     C.cards.forEach((c, i) => { if (levels[i][1]) { c.level = levels[i][0]; c.levelSet = true; c.levelFrom = levels[i][2]; } });
    }
    done.push(`Card Import (${C.cards.length || C.photos.length} ${C.cards.length ? 'cards' : 'photos'})`);
   } catch (e) { toast(`Card Import from your last session couldn't be restored: ${e.message || e}`, true); }
  }
  /* Transfer Hub selection, destinations and review come back silently (owner: nobody loses progress), kept in step
     with the library: anything whose Pokémon or save is gone is dropped, and a plan is kept only if all of it still exists. */
  if (s.th && globalThis.Librarian) {
   try {
    const L = Librarian;
    for (let i = 0; i < 200 && !L.ready; i++) await new Promise(r => setTimeout(r, 50));
    await L.refresh();
    const recs = new Set(L.records.map(r => r.id)), arcs = new Set(L.archives.map(a => a.id));
    L.selected = new Set(s.th.selected.filter(id => recs.has(id)));
    L.destinations = new Set(s.th.destinations.filter(id => arcs.has(id)));
    L.drafts = new Map((s.th.drafts || []).filter(([id]) => recs.has(id)));
    L.keepLevels = !!s.th.keepLevels; L.allowClones = !!s.th.allowClones;
    const intact = L.selected.size === s.th.selected.length && L.destinations.size === s.th.destinations.length;
    L.plans = intact ? (s.th.plans || []) : []; L.reviewNotes = intact ? (s.th.reviewNotes || []) : [];
    if (s.th.view) L.view = s.th.view === 'review' && !L.plans.length ? 'collection' : s.th.view === 'outputs' ? 'intake' : s.th.view;
   } catch {}
  }
  try { if (s.route && s.route !== route()) UI.go(s.route); else UI.render(); } catch {}
  if (done.length) banner(`Picked up where you left off: ${done.join(' and ')}.`);
 }
 function banner(text) {
  const b = document.createElement('div');
  b.className = 'px-resume'; b.setAttribute('role', 'status');
  b.innerHTML = `<span></span><button class="btn" type="button" data-a="keep">OK</button><button class="btn" type="button" data-a="fresh">Start fresh</button>`;
  b.querySelector('span').textContent = text;
  b.addEventListener('click', async e => {
   const a = e.target.closest('button'); if (!a) return;
   if (a.dataset.a === 'fresh') {
    if (!confirm('Close the restored work and start fresh? Edits you have not downloaded will be lost. Your original files are never changed.')) return;
    ready = false; await clear(); location.reload(); return;
   }
   b.remove();
  });
  document.body.appendChild(b);
  setTimeout(() => b.classList.add('in'), 30);
  setTimeout(() => { if (b.isConnected) b.remove(); }, 20000);
 }

 async function start() {
  let s = null;
  try { s = await get(); } catch {
   // Storage off (private window, blocked site data): say once that nothing here survives a reload (what-if E3).
   setTimeout(() => toast('This browser isn’t keeping data for this site (a private window, or site data blocked), so your work here won’t come back after a reload or when the tab closes. Download edited saves before you leave.', true), 1500);
  }
  // Older than 30 days: leave it alone (the browser may still clear it on its own).
  if (s && Date.now() - (s.at || 0) < 30 * 864e5) {
   const g3Active = (() => { try { return Gen3Editor.active; } catch { return false; } })();
   if (!g3Active) await restore(s);
  }
  ready = true;
  last = '';
  setInterval(() => autosave(false), 3000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autosave(true); });
  addEventListener('pagehide', () => autosave(true));
 }
 // Let the rest of the site finish starting first.
 if (document.readyState === 'complete') setTimeout(start, 400); else addEventListener('load', () => setTimeout(start, 400));

 /* ---------- Offline ---------- */
 if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
 }
 addEventListener('offline', () => toast('You are offline. Everything keeps working here, and your work is saved in this browser.'));
 addEventListener('online', () => toast('Back online.'));

 const css = `.px-resume{position:fixed;left:50%;bottom:18px;transform:translate(-50%,30px);opacity:0;transition:.35s;z-index:9000;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;max-width:min(92vw,720px);padding:12px 14px;border-radius:14px;background:rgba(16,19,26,.96);border:1px solid rgba(255,255,255,.14);box-shadow:0 10px 30px rgba(0,0,0,.45);color:#fff;font-size:.9rem}
.px-resume.in{transform:translate(-50%,0);opacity:1}.px-resume span{flex:1 1 260px}`;
 const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

 globalThis.SessionMemory = Object.freeze({ save: () => autosave(true), clear, peek: get });
})();
