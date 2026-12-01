/* passport.js — a history ("passport") for every Pokémon that passes through the site.
 *
 * The site doesn't judge whether a Pokémon is legal here; it records what actually happened to it while it was in
 * this browser: where it was first seen ("found", history before that unknown), what was changed and when, whether
 * it was made by the site (Creation, Card Import), moved by Transfer Hub (with the save it went to), or released.
 *
 * - A Pokémon's state has a fingerprint (fp) made from its species, personality value, EXP, moves, IVs and EVs.
 *   Nickname, item, friendship and nature are tracked as fields; changing them stamps a "changed" event too.
 * - Every stamp is chained: hash = SHA-256(previous hash + the stamp), so an exported passport can't be quietly
 *   edited in the middle without breaking the chain (Passport.verify checks it). It proves the history is
 *   consistent, not that it is true to an outsider: the browser is the only witness.
 * - Editors are watched, not rewired: after every change (the change counter of the open editor moves) the save's
 *   Pokémon are compared with the last snapshot of that save and the differences are stamped.
 * - Everything stays in this browser (IndexedDB) and can be exported / imported as a JSON file.
 */
(() => {
 'use strict';
 const DB = 'pssl-passports', VER = 1;
 const mem = { passports: new Map(), index: new Map(), last: new Map(), ready: false };
 let db = null;
 const idb = () => new Promise((ok, bad) => {
  if (db) return ok(db);
  const r = indexedDB.open(DB, VER);
  r.onupgradeneeded = () => { const d = r.result; for (const s of ['passports', 'last']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
  r.onsuccess = () => { db = r.result; ok(db); }; r.onerror = () => bad(r.error);
 });
 const tx = async (store, mode, fn) => { const d = await idb(); return new Promise((ok, bad) => { const t = d.transaction(store, mode), s = t.objectStore(store); const out = fn(s); t.oncomplete = () => ok(out && out.result !== undefined ? out.result : out); t.onerror = () => bad(t.error); }); };
 async function load() {
  try {
   const d = await idb();
   await new Promise(ok => { const t = d.transaction(['passports', 'last']), p = t.objectStore('passports').openCursor(), l = t.objectStore('last').openCursor();
    p.onsuccess = () => { const c = p.result; if (c) { mem.passports.set(c.key, c.value); c.continue(); } };
    l.onsuccess = () => { const c = l.result; if (c) { mem.last.set(c.key, c.value); c.continue(); } };
    t.oncomplete = ok; t.onerror = ok; });
   for (const p of mem.passports.values()) if (p.fp) mem.index.set(p.fp, p.id);
  } catch {}
  mem.ready = true;
 }
 const saveP = p => tx('passports', 'readwrite', s => s.put(p, p.id)).catch(() => {});
 const saveLast = (k, v) => tx('last', 'readwrite', s => s.put(v, k)).catch(() => {});

 /* ---------- fingerprints and hashing ---------- */
 function fnv(str) { let a = 0x811c9dc5, b = 0x1000193 ^ 0x5bd1e995; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15); } return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'); }
 const STATS = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD'];
 const fpOf = m => fnv([m.sp, m.pid >>> 0, m.exp >>> 0, (m.moves || []).map(Number).join('.'), STATS.map(k => Number((m.ivs || {})[k]) || 0).join('.'), STATS.map(k => Number((m.evs || {})[k]) || 0).join('.')].join('|'));
 async function sha(s) { try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch { return fnv(s) + fnv(s + '#'); } }
 const uid = () => 'pp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

 /* ---------- Pokémon from each editor / Transfer Hub, in one shape ---------- */
 const where = w => (w.party ? `Party ${w.party}` : `Box ${w.box} slot ${w.slot}`);
 const shape = (w, m, sp, extra = {}) => ({ where: where(w), sp, species: m.species || extra.species || '', nickname: String(m.nickname || '').trim(), level: Number(m.level) || 0, pid: Number(m.pid) || 0, exp: Number(m.exp) || 0,
  moves: (m.moves || []).map(Number), ivs: m.ivs || {}, evs: m.evs || {}, item: Number(m.itemId) || 0, friendship: m.friendship ?? m.happiness ?? null, nature: m.natureId ?? m.nature ?? null, shiny: !!m.shiny, ...extra });
 function classicMons() {
  return viewMons(ClassicEditor._test.view(), 'classic:' + ClassicEditor.name, ClassicEditor.name);
 }
 function gen3Mons() {
  const T = Gen3Editor._test, C = globalThis.Gen3Compat, out = [];
  for (const m of T.all()) { if (!m || m.empty || !m.valid || m.egg) continue; const nat = C.internalToNational(m.species) || 0; const w = m.where.party != null ? { party: m.where.party + 1 } : { box: m.where.box, slot: m.where.slot }; out.push(shape(w, { ...m, species: C.nationalName ? C.nationalName(nat) : '' }, 'n' + nat)); }
  return { key: 'gen3:' + Gen3Editor.name, save: Gen3Editor.name, game: Gen3Editor.label, mons: out };
 }
 function unboundMons() {
  const out = [];
  for (const m of state.party || []) if (m && m.speciesId) out.push(shape({ party: m.slot }, m, 'u' + m.speciesId));
  for (const m of PokemonRepository.pcMons(state, { stableOnly: false, includePreset: false }) || []) if (m && m.speciesId) out.push(shape({ box: m.box, slot: m.slot }, m, 'u' + m.speciesId));
  return { key: 'unbound:' + state.filename, save: state.filename, game: 'Pokémon Unbound', mons: out };
 }
 const hubSp = (a, r) => (a.profile === 'unbound' && Number(r.unboundSpeciesId) ? 'u' + r.unboundSpeciesId : 'n' + r.nationalId);
 function hubMons(a) {
  const out = [];
  for (const r of (Librarian.records || []).filter(r => r.archiveId === a.id && !r.isEgg && !r.isBadEgg)) {
   const w = r.source === 'party' ? { party: Number(r.sourceSlot) || 1 } : { box: Number(r.sourceBox) || 1, slot: Number(r.sourceSlot) || 1 };
   out.push(shape(w, { ...r, level: r.level || levelOf(a, r) }, hubSp(a, r), { recordId: r.id }));
  }
  return { key: 'hub:' + a.name, save: a.name, game: a.profileName || a.profile, mons: out };
 }
 /* Saves the Gen I/II/IV/V editor can read are read the same way the editor reads them (Transfer Hub's records leave
    out Gen I/II DVs and stat experience), so a Pokémon gets the same fingerprint in Transfer Hub and in the editor. */
 const modFor = profile => { const p = String(profile || ''); return /^gen1/.test(p) ? globalThis.Gen1Inspect : /^gen2/.test(p) ? globalThis.Gen2Inspect : ['dp', 'pt', 'hgss'].includes(p) ? globalThis.Gen4Inspect : ['bw', 'b2w2'].includes(p) ? globalThis.Gen5Inspect : null; };
 function viewMons(v, key, save) {
  const out = [];
  v.party.forEach((m, i) => m && !m.isEgg && out.push(shape({ party: i + 1 }, m, 'n' + m.nationalId)));
  v.boxes.forEach((b, bi) => b.forEach((m, si) => m && !m.isEgg && out.push(shape({ box: bi + 1, slot: si + 1 }, m, 'n' + m.nationalId))));
  return { key, save, game: v.game, mons: out };
 }
 async function hubMonsAsync(a) {
  const mod = modFor(a.profile);
  if (mod && mod.editor) { try { const full = await Librarian.store.get('archives', a.id); if (full && full.bytes) return viewMons(mod.editor.view(new Uint8Array(full.bytes)), 'hub:' + a.name, a.name); } catch {} }
  return hubMons(a);
 }
 function levelOf(a, r) { try { const g = { rb: 1, y: 1, gs: 2, c: 2, dp: 4, pt: 4, hgss: 4, bw: 5, b2w2: 5 }[a.profile] || (/^gen1/.test(a.profile) ? 1 : /^gen2/.test(a.profile) ? 2 : 0); return g ? SaveProgress.levelOf(g, r) : 0; } catch { return 0; } }

 /* ---------- stamping ---------- */
 const FIELDS = [['nickname', 'Nickname'], ['level', 'Level'], ['moves', 'Moves'], ['ivs', 'IVs'], ['evs', 'EVs'], ['item', 'Item'], ['friendship', 'Friendship'], ['nature', 'Nature'], ['shiny', 'Shiny']];
 const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
 const diff = (a, b) => FIELDS.filter(([k]) => !same(a[k], b[k])).map(([k, label]) => ({ field: label, from: a[k], to: b[k] }));
 const card = m => ({ species: m.species, nickname: m.nickname, level: m.level, sp: m.sp, pid: m.pid });
 let chain = Promise.resolve();
 const lastSave = new Map(); // passport id -> save of its latest stamp, known before the stamp is written
 function stamp(id, ev, fp, mon) {
  if (ev.save) lastSave.set(id, ev.save);
  chain = chain.then(async () => {
   let p = mem.passports.get(id);
   if (!p) { p = { id, created: new Date().toISOString(), events: [] }; mem.passports.set(id, p); }
   const prev = p.events.length ? p.events[p.events.length - 1].hash : '';
   const e = { at: new Date().toISOString(), ...ev };
   e.hash = await sha(prev + JSON.stringify(e));
   p.events.push(e);
   if (mon) p.mon = card(mon);
   if (fp) { if (p.fp && mem.index.get(p.fp) === id && p.fp !== fp) mem.index.delete(p.fp); p.fp = fp; mem.index.set(fp, id); }
   await saveP(p);
  });
  return chain;
 }
 /* Compare a save's Pokémon with its last snapshot and stamp the differences. reason: the editor's change text. */
 function observe(snap, reason, wrote) {
  const key = snap.key, now = snap.mons.map(m => ({ ...m, fp: fpOf(m) })), prev = mem.last.get(key), at = { save: snap.save, game: snap.game };
  mem.last.set(key, now.map(m => ({ where: m.where, fp: m.fp, sum: m }))); saveLast(key, mem.last.get(key));
  if (!prev || !wrote) {
   // First time this save is seen (or re-opened): anything without a passport is "found" here.
   const usedIds = new Set();
   for (const m of now) {
    let id = mem.index.get(m.fp);
    if (id && usedIds.has(id)) id = null; // an identical twin in the same save is a different Pokémon
    if (!id) { id = uid(); usedIds.add(id); if (!mem.index.has(m.fp)) mem.index.set(m.fp, id); stamp(id, { type: 'found', ...at, where: m.where, note: 'First seen here. Its history before this is unknown.' }, m.fp, m); continue; } // reserved now, so a second look at the same save can't make another
    usedIds.add(id);
    { const p = mem.passports.get(id), last = lastSave.get(id) || (p && p.events.length ? p.events[p.events.length - 1].save : ''); if (last !== snap.save) stamp(id, { type: 'seen', ...at, where: m.where }, m.fp, m); }
   }
   return;
  }
  const before = prev.map(x => ({ ...x.sum, fp: x.fp })), after = now.slice(), used = new Set();
  const take = (list, pred) => { const i = list.findIndex(pred); return i < 0 ? null : list.splice(i, 1)[0]; };
  // 1) same fingerprint: moved inside the save and/or nickname/item/... changed
  for (const a of after.slice()) {
   const b = take(before, x => x.fp === a.fp && x.where === a.where) || take(before, x => x.fp === a.fp);
   if (!b) continue; after.splice(after.indexOf(a), 1); used.add(a);
   const id = mem.index.get(a.fp) || uid(), d = diff(b, a);
   if (d.length) stamp(id, { type: 'changed', ...at, where: a.where, reason, changes: d }, a.fp, a);
   else if (b.where !== a.where) stamp(id, { type: 'moved-in-save', ...at, from: b.where, where: a.where, reason }, a.fp, a);
  }
  // 2) same individual (species + personality value) or same slot: edited
  for (const a of after.slice()) {
   const b = take(before, x => x.sp === a.sp && x.pid === a.pid && (x.pid || x.where === a.where)) || take(before, x => x.where === a.where && x.sp === a.sp);
   if (!b) continue; after.splice(after.indexOf(a), 1);
   const id = mem.index.get(b.fp) || uid();
   stamp(id, { type: 'changed', ...at, where: a.where, reason, changes: diff(b, a) }, a.fp, a);
  }
  // 3) new here: made by the site (Creation / Card Import) or put here some other way
  for (const a of after) {
   const made = /creat|card|materiali|added|import/i.test(reason || '');
   const id = mem.index.get(a.fp) || uid();
   stamp(id, { type: made ? 'made' : 'appeared', ...at, where: a.where, reason, note: made ? 'Made by this site.' : 'Appeared in this save while it was being edited here.' }, a.fp, a);
  }
  // 4) gone: released (or removed)
  for (const b of before) { const id = mem.index.get(b.fp); if (id) stamp(id, { type: 'released', ...at, where: b.where, reason }, null, null); }
 }

 /* ---------- watching the editors ---------- */
 const watch = { sig: '' };
 function current() {
  try { if (typeof state !== 'undefined' && state && state.filename) return { key: 'unbound:' + state.filename, snap: unboundMons, n: (state.changes || []).length, text: () => { const c = (state.changes || []).slice(-1)[0]; return c ? (c.label || c.description || c.text || c.kind || JSON.stringify(c).slice(0, 80)) : ''; } }; } catch {}
  if (globalThis.Gen3Editor && Gen3Editor.active) return { key: 'gen3:' + Gen3Editor.name, snap: gen3Mons, n: Gen3Editor._test.S.changes.length, text: () => (Gen3Editor._test.S.changes.slice(-1)[0] || {}).text || '' };
  if (globalThis.ClassicEditor && ClassicEditor.active) return { key: 'classic:' + ClassicEditor.name, snap: classicMons, n: ClassicEditor.changes, text: () => (ClassicEditor._test.S.changes.slice(-1)[0] || {}).text || '' };
  return null;
 }
 let lastKey = '', lastN = -1;
 function tick() {
  if (!mem.ready) return;
  const c = current(); if (!c) return;
  const sig = c.key + '#' + c.n; if (sig === watch.sig) return; // nothing changed: don't read the save again
  let snap; try { snap = c.snap(); } catch { return; }
  watch.sig = sig;
  const wrote = snap.key === lastKey && c.n !== lastN;
  const reason = wrote ? (c.n < lastN ? 'Undo' : c.text()) : '';
  lastKey = snap.key; lastN = c.n;
  observe(snap, reason, wrote);
 }
 const render = UI.render;
 UI.render = function (...a) { const r = render.apply(this, a); try { setTimeout(tick, 0); } catch {} return r; };

 /* ---------- Transfer Hub: collected saves are "found"; transfers link source → destination ---------- */
 async function hubFound(a) { try { observe(await hubMonsAsync(a), '', false); } catch {} }
 function wrapHub() {
  const L = globalThis.Librarian; if (!L || L.__passport) return; L.__passport = true;
  const gen = L.generateOne && L.generateOne.bind(L);
  if (gen) L.generateOne = async function (plan) {
   const res = await gen(plan);
   try {
    await L.refresh?.();
    const out = (L.archives || []).find(a => a.id === res.id), recs = (L.records || []);
    for (const x of (res.report && res.report.inserted) || []) {
     const src = recs.find(r => r.id === x.libraryId), sa = src && (L.archives || []).find(a => a.id === src.archiveId); if (!src || !sa) continue;
     const sw = src.source === 'party' ? `Party ${Number(src.sourceSlot) || 1}` : `Box ${Number(src.sourceBox) || 1} slot ${Number(src.sourceSlot) || 1}`;
     const sm = (await hubMonsAsync(sa)).mons.find(m => m.where === sw) || hubMons(sa).mons.find(m => m.recordId === src.id); if (!sm) continue;
     const sfp = fpOf(sm), known = mem.index.get(sfp), id = known || uid();
     if (!known) mem.index.set(sfp, id);
     if (!known) await stamp(id, { type: 'found', save: sa.name, game: sa.profileName || sa.profile, where: sm.where, note: 'First seen here. Its history before this is unknown.' }, sfp, sm);
     const dest = out && (await hubMonsAsync(out)).mons.find(m => m.where === `Box ${x.box} slot ${x.slot}`);
     await stamp(id, { type: 'transferred', save: sa.name, game: sa.profileName || sa.profile, where: sm.where, to: res.filename, toGame: out && (out.profileName || out.profile), toWhere: `Box ${x.box} slot ${x.slot}`, changes: dest ? diff(sm, dest) : [] }, dest ? fpOf(dest) : null, dest || sm);
    }
   } catch {}
   return res;
  };
  const intake = L.intake && L.intake.bind(L);
  if (intake) L.intake = async function (...args) { const r = await intake(...args); try { await L.refresh?.(); for (const x of L.intakeResults || []) { const a = (L.archives || []).find(a => a.id === x.id); if (a && !a.generated) hubFound(a); } } catch {} return r; };
 }

 /* ---------- Card Import into saves the editors don't have open: stamp the new file's Pokémon as made ---------- */
 function madeIn(bytes, name, profile, inserted, reason) {
  try {
   if (profile === 'unbound') {
    const st = SaveEngine.parse(bytes, name), pc = PokemonRepository.pcMons(st, { stableOnly: false, includePreset: false });
    for (const x of inserted || []) { const m = pc.find(p => p.box === x.box && p.slot === x.slot); if (!m) continue; const s = shape({ box: x.box, slot: x.slot }, m, 'u' + m.speciesId); stamp(uid(), { type: 'made', save: name, game: 'Pokémon Unbound', where: s.where, reason, note: 'Made by this site.' }, fpOf(s), s); }
    return;
   }
   const mod = /^gen1/.test(profile) ? Gen1Inspect : /^gen2/.test(profile) ? Gen2Inspect : ['dp', 'pt', 'hgss'].includes(profile) ? Gen4Inspect : ['bw', 'b2w2'].includes(profile) ? Gen5Inspect : null;
   if (!mod || !mod.editor) return;
   const v = mod.editor.view(bytes);
   for (const x of inserted || []) { const m = (v.boxes[x.box - 1] || [])[x.slot - 1]; if (!m) continue; const s = shape({ box: x.box, slot: x.slot }, m, 'n' + m.nationalId); stamp(uid(), { type: 'made', save: name, game: v.game, where: s.where, reason, note: 'Made by this site.' }, fpOf(s), s); }
  } catch {}
 }

 /* ---------- reading ---------- */
 const byFp = fp => { const id = mem.index.get(fp); return id ? mem.passports.get(id) : null; };
 function forMon(m, sp) { try { return byFp(fpOf(shape({ box: 1, slot: 1 }, m, sp))); } catch { return null; } }
 /* What the site knows about a passport, in one word. */
 function verdict(p) {
  if (!p) return { label: 'No passport', cls: 'unknown' };
  const t = new Set(p.events.map(e => e.type));
  if (t.has('made')) return { label: 'Made here', cls: 'made' };
  if (t.has('changed') || t.has('appeared')) return { label: 'Changed here', cls: 'changed' };
  if (t.has('transferred')) return { label: 'Transferred', cls: 'moved' };
  return { label: 'Untouched here', cls: 'found' };
 }
 async function verify(p) {
  let prev = '';
  for (const e of p.events) { const { hash, ...rest } = e; if (await sha(prev + JSON.stringify(rest)) !== hash) return false; prev = hash; }
  return true;
 }
 function exportAll() { return { schema: 'pssl-passports', version: 1, exportedAt: new Date().toISOString(), passports: [...mem.passports.values()] }; }
 async function importAll(obj) {
  if (!obj || obj.schema !== 'pssl-passports' || !Array.isArray(obj.passports)) throw new Error('That file isn’t a passport export from this site.');
  let added = 0, broken = 0, kept = 0;
  for (const p of obj.passports) {
   if (!p || !p.id || !Array.isArray(p.events)) continue;
   if (!(await verify(p))) { broken++; continue; }
   const mine = mem.passports.get(p.id);
   if (mine && mine.events.length >= p.events.length) { kept++; continue; }
   mem.passports.set(p.id, p); if (p.fp) mem.index.set(p.fp, p.id); await saveP(p); added++;
  }
  return { added, kept, broken };
 }
 async function clearAll() { mem.passports.clear(); mem.index.clear(); mem.last.clear(); try { await tx('passports', 'readwrite', s => s.clear()); await tx('last', 'readwrite', s => s.clear()); } catch {} watch.sig = ''; lastKey = ''; }

 globalThis.Passport = Object.freeze({
  ready: () => mem.ready, settle: () => chain, fpOf, shape, forMon, byFp, verdict, verify, exportAll, importAll, clearAll, madeIn,
  current: () => { const c = current(); if (!c) return null; try { const s = c.snap(); return { ...s, mons: s.mons.map(m => ({ ...m, fp: fpOf(m), passport: byFp(fpOf(m)) })) }; } catch { return null; } },
  all: () => [...mem.passports.values()], tick, hubMons: hubMonsAsync, _test: { mem, observe, classicMons, gen3Mons, unboundMons, hubMons }
 });
 load().then(() => { wrapHub(); tick(); });
 // Transfer Hub may finish starting after this file loads.
 let tries = 0; const t = setInterval(() => { wrapHub(); if ((globalThis.Librarian && Librarian.__passport) || ++tries > 40) clearInterval(t); }, 500);
})();
