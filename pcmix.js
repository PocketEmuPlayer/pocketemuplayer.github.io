/* pcmix.js — Side by side (owner request 2026-11-26): the open save's PC on the left, the PC of any save in Your saves
 * (or every save at once) on the right. Drag a Pokémon from the right into the left to copy it in; the save it came
 * from never changes, so copying is how you duplicate. Drag inside the left to move Pokémon around, as on PC Boxes.
 * Phones: tap a Pokémon on the right, then tap an empty slot on the left.
 *
 * Every copy between different games goes through Transfer Hub's own checked path (librarian.js: prepare ->
 * generateOne, with its conversion rules, writers and read-back checks), with clones allowed and levels kept. Transfer
 * Hub always fills the first free slot, so the copy is then moved to the slot it was dropped on, and handed to the open
 * editor through its usual change path (so it shows in the change list, Undo and the download). The temporary Transfer
 * Hub entries made for the copy are removed afterwards. Unbound -> Unbound and Radical Red -> Radical Red copy the
 * record as it is (Transfer Hub doesn't handle Radical Red), through the CFRU editor's checked transaction.
 */
(() => {
 'use strict';
 const routes = globalThis.PxRoutes;
 if (!routes || typeof Views === 'undefined' || typeof UI === 'undefined' || !globalThis.PcBox) return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 routes.pcmix = { name: 'Side by side', group: 'Pokémon', desc: 'Your PC next to the PC of any other save. Drag a Pokémon across to copy it.', mode: 'Copy', icon: 'spark', steps: [['Open the save to fill', 'Its PC is on the left.'], ['Pick a save on the right', 'Any save you keep here, or all of them at once.'], ['Drag across', 'The Pokémon is copied in; the save it came from doesn’t change.']], related: ['boxes', 'allpc'] };

 /* ---------- the open save (left) ---------- */
 const SHAPE = { 1: [12, 20], 2: [14, 20], 3: [14, 30], 4: [18, 30], 5: [24, 30], cfru: [24, 30] };
 function target() {
  try { if (typeof state !== 'undefined' && state) { let rr = false; try { rr = /radical/i.test(CFRUProfile.label()); } catch {} return { ed: 'unbound', fam: rr ? 'radicalred' : 'unbound', gen: 3, label: rr ? 'Pokémon Radical Red' : 'Pokémon Unbound', name: state.filename || '', shape: SHAPE.cfru, hub: rr ? '' : 'unbound' }; } } catch {}
  if (globalThis.Gen3Editor && Gen3Editor.active) { const g3 = (Gen3Editor._test.S.info || {}).gen3; return { ed: 'gen3', fam: 'gen3', gen: 3, label: Gen3Editor.label, name: Gen3Editor.name, shape: SHAPE[3], hub: g3 === 'emerald' ? 'emerald' : g3 === 'rs' ? 'ruby' : 'firered' }; }
  if (globalThis.ClassicEditor && ClassicEditor.active) { const S = ClassicEditor._test.S; return { ed: 'classic', fam: 'gen' + S.gen, gen: S.gen, label: ClassicEditor._test.view().game, name: ClassicEditor.name, shape: SHAPE[S.gen] || SHAPE[4], hub: 'auto' }; }
  return null;
 }
 const parseWhere = w => { const p = /^Party (\d+)/.exec(w); if (p) return { party: +p[1] }; const b = /^Box (\d+) slot (\d+)/.exec(w); return b ? { box: +b[1], slot: +b[2] } : null; };
 function leftMons() { const c = globalThis.Passport && Passport.current(); return c ? c.mons.map(m => ({ ...m, at: parseWhere(m.where) })).filter(m => m.at) : []; }

 /* ---------- the other saves (right) ---------- */
 const famOf = s => { const p = String((s.meta && s.meta.profile) || ''), art = String((s.meta && s.meta.art) || ''); if (p === 'radicalred' || art === 'radicalred') return 'radicalred'; if (p === 'unbound' || art === 'unbound') return 'unbound'; const g = (s.meta && s.meta.gen) || 0; return g === 3 ? 'gen3' : g ? 'gen' + g : ''; };
 const genOf = f => (f === 'unbound' || f === 'radicalred' || f === 'gen3' ? 3 : Number(String(f).slice(3)) || 0);
 const hubProfile = s => { const p = String((s.meta && s.meta.profile) || ''), art = String((s.meta && s.meta.art) || ''); if (['firered', 'leafgreen', 'ruby', 'sapphire', 'emerald', 'unbound'].includes(p)) return p; if (p === 'frlg') return art === 'leafgreen' ? 'leafgreen' : 'firered'; if (p === 'rs') return art === 'sapphire' ? 'sapphire' : 'ruby'; return famOf(s) === 'radicalred' ? '' : 'auto'; };
 const MAXNAT = { 1: 151, 2: 251, 3: 386, 4: 493, 5: 649 };
 /* Transfer Hub's rules, read ahead so the right side can grey out what can't go into the open save (Transfer Hub still decides). */
 function canGo(t, fam, nat) {
  if (!t) return 'Open a save first.';
  const g = genOf(fam);
  if (t.fam === 'radicalred') return fam === 'radicalred' ? '' : 'Radical Red takes Pokémon only from other Radical Red saves.';
  if (fam === 'radicalred') return 'Pokémon from Radical Red can only go into Radical Red saves.';
  if (t.fam === 'unbound') return g === 3 ? '' : 'Unbound takes Pokémon from Gen III games and Unbound.';
  if (t.gen === 1 || t.gen === 2) { if (g > 2) return 'Red to Crystal take Pokémon only from Red to Crystal.'; if (nat > MAXNAT[t.gen]) return `${t.label} doesn’t have this Pokémon.`; return ''; }
  if (t.gen === 3) { if (g !== 3) return g < 3 ? 'Pokémon from Red to Crystal can’t go into Gen III games.' : 'Pokémon can’t go back to an older game.'; if (fam === 'unbound' && nat > 386) return `${t.label} doesn’t have this Pokémon.`; return ''; }
  if (g < 3) return 'Pokémon from Red to Crystal can’t go into this game.';
  if (fam === 'unbound') return 'Pokémon from Unbound can’t go into this game.';
  if (g > t.gen) return 'Pokémon can’t go back to an older game.';
  if (nat > MAXNAT[t.gen]) return `${t.label} doesn’t have this Pokémon.`;
  return '';
 }

 const ui = { lb: 1, src: '', rb: 1, q: '', shiny: false, picked: [], busy: '', last: null, log: [], keep: false }; // keep: Keep original levels (owner's level rule: off by default, as in Transfer Hub)
 let asking = false;
 function saves() {
  const M = globalThis.MySaves; if (!M) return null;
  const list = M.cached && M.cached();
  if (!list) { if (!asking) { asking = true; M.list().then(() => { asking = false; if (document.body.dataset.route === 'pcmix') UI.render(); }).catch(() => { asking = false; }); } return null; }
  return list.filter(s => !s.deleted && s.save);
 }
 const shapeOf = s => { const f = famOf(s); return f === 'unbound' || f === 'radicalred' ? SHAPE.cfru : SHAPE[genOf(f)] || SHAPE[3]; };
 /* The right side's cells: one save's real boxes, or every save (filtered) laid out 30 to a box. */
 function rightView(list) {
  const q = ui.q.trim().toLowerCase(), ok = m => (!ui.shiny || m.sh) && (!q || m.s.toLowerCase().includes(q) || String(m.k || '').toLowerCase().includes(q) || String(m.n) === q.replace(/^#/, ''));
  if (ui.src && ui.src !== '*') {
   const s = list.find(x => x.id === ui.src); if (!s) return null;
   const [boxes, per] = shapeOf(s), mons = (s.mons || []).map(m => ({ ...m, sid: s.id, sname: s.name, fam: famOf(s), at: parseWhere(m.w) })).filter(m => m.at);
   const b = Math.min(Math.max(1, ui.rb), boxes);
   const slots = Array.from({ length: per }, (_, i) => mons.find(m => m.at.box === b && m.at.slot === i + 1) || null);
   const party = Array.from({ length: 6 }, (_, i) => mons.find(m => m.at.party === i + 1) || null);
   return { title: `${s.name} · Box ${b}`, boxes, box: b, per, slots, party, dim: x => x && !ok(x), save: s };
  }
  const all = list.filter(s => Array.isArray(s.mons)).flatMap(s => s.mons.map(m => ({ ...m, sid: s.id, sname: s.name, fam: famOf(s), at: parseWhere(m.w) }))).filter(m => m.at && ok(m));
  const boxes = Math.max(1, Math.ceil(all.length / 30)), b = Math.min(Math.max(1, ui.rb), boxes);
  return { title: `All saves · ${b} of ${boxes}`, boxes, box: b, per: 30, slots: Array.from({ length: 30 }, (_, i) => all[(b - 1) * 30 + i] || null), party: null, dim: () => false, all: all.length };
 }
 let RV = null; // the right side as last drawn: from {box, slot} / {party} to the Pokémon there
 const entryAt = w => !RV ? null : w.party ? (RV.party || [])[w.party - 1] : RV.slots[w.slot - 1];

 /* ---------- copying ---------- */
 const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
 // the list itself, not the cache: each copy refreshes it
 async function srcBytes(sid) { const s = (await MySaves.list()).find(x => x.id === sid && !x.deleted); if (!s) throw new Error('That save isn’t on this device any more.'); return { s, bytes: new Uint8Array(await s.save.arrayBuffer()) }; }
 function workingBytes(t) {
  if (t.ed === 'classic') return ClassicEditor._test.S.bytes.slice();
  if (t.ed === 'gen3') return Gen3Compat.build(Gen3Editor._test.S.st);
  return new Uint8Array(SaveEngine.emulatorSave(state));
 }
 /* Transfer Hub: put this one Pokémon into a copy of the open save; returns the new bytes and where it landed. */
 async function viaHub(t, e, src) {
  const L = globalThis.Librarian; if (!L) throw new Error('Transfer Hub isn’t loaded on this page.');
  const before = new Set((await L.store.all('archives')).map(a => a.id)), made = [];
  const flags = { allowClones: L.allowClones, keepLevels: L.keepLevels };
  try {
   const add = async (bytes, name, profile) => {
    await L.intake([new File([bytes], name)], profile || 'auto');
    const r = (L.intakeResults || [])[0]; if (!r || !r.id) throw new Error((r && (r.error || r.status)) || `Transfer Hub couldn’t read ${name}.`);
    if (!before.has(r.id)) made.push(r.id);
    const a = await L.store.get('archives', r.id);
    if (a && !L.confirmed(a) && profile && profile !== 'auto') await L.confirmAdapter(r.id, profile);
    return r.id;
   };
   const fileName = /\.[a-z0-9]{2,4}$/i.test(src.s.file || '') ? src.s.file : `${src.s.name}.sav`;
   const srcId = await add(src.bytes, fileName, hubProfile(src.s));
   const destId = await add(workingBytes(t), `${(t.name || 'open save').replace(/\.[^.]+$/, '')} (working copy).sav`, t.hub);
   await L.refresh();
   const rec = (L.records || []).find(r => r.archiveId === srcId && (e.at.party ? r.source === 'party' && Number(r.sourceSlot) === e.at.party : r.source !== 'party' && Number(r.sourceBox) === e.at.box && Number(r.sourceSlot) === e.at.slot));
   if (!rec) throw new Error(`Transfer Hub couldn’t find ${e.s} in ${src.s.name}. Open that save once so its list is up to date.`);
   L.allowClones = true; L.keepLevels = !!ui.keep;
   const plan = await L.prepare(destId, [rec.id]), row = (plan.rows || [])[0];
   if (!row || !row.ok) throw new Error((row && row.reason) || plan.problem || 'Transfer Hub refused this Pokémon.');
   if (plan.problem) throw new Error(plan.problem);
   let out;
   try { out = await L.generateOne(plan); }
   catch (err) { // Gen III / Unbound writers can still skip a Pokémon the plan allowed; say why in the writer's own words
    let why = '';
    try { const a = await L.store.get('archives', destId), H = globalThis.TransferHub, recs = plan.rows.filter(r => r.ok).map(r => r.mapped); const res = a.profile === 'unbound' ? H.buildUnbound(recs, new Uint8Array(a.bytes), a) : H.buildGen3(recs, new Uint8Array(a.bytes), a); why = ((res.excluded || [])[0] || {}).reason || ''; } catch {}
    throw why ? new Error(why) : err;
   }
   if (out.id && !before.has(out.id)) made.push(out.id);
   const ins = ((out.report && out.report.inserted) || [])[0]; if (!ins) throw new Error('Transfer Hub didn’t report where the Pokémon went.');
   const a = await L.store.get('archives', out.id);
   return { bytes: new Uint8Array(a.bytes), at: { box: Number(ins.box), slot: Number(ins.slot) }, changes: [...(row.normalizations || []), ...Object.keys(row.alterations || {})] };
  } finally {
   L.allowClones = flags.allowClones; L.keepLevels = flags.keepLevels;
   for (const id of [...new Set(made)]) { try { await L.removeArchive(id); } catch {} }
  }
 }
 /* Unbound / Radical Red into the same game: the 58-byte box record as it is. */
 function cfruRaw(bytes, name, at) {
  const st = SaveEngine.parse(bytes.slice(), name || 'source.sav');
  if (at.party) { const m = (st.party || []).find(x => x.slot === at.party); if (!m) throw new Error('That party slot is empty now.'); return PokemonRepository.partyToBoxed(st, m); }
  const r = PokemonRepository.pcSlot(st, at.box, at.slot); if (!r || !r.raw || !PokemonCodec.validBoxed(r.raw)) throw new Error('That PC slot is empty or damaged now.'); return r.raw.slice();
 }
 function cfruWrite(raw, to, text) {
  if (!PokemonCodec.validBoxed(raw)) throw new Error('The copied record didn’t check out, so nothing was written.');
  TransactionService.run(state, text, tx => { PokemonRepository.writePcRaw(tx, state, to.box, to.slot, raw, 'copied in (Side by side)'); }, cand => { const r = PokemonRepository.pcSlot(cand, to.box, to.slot); return !!(r && r.raw && sameBytes(r.raw, raw)); });
 }
 async function copyOne(e, to) {
  const t = target(); if (!t) throw new Error('Open the save to copy into first.');
  const why = canGo(t, e.fam, e.n); if (why) throw new Error(why);
  if (leftMons().some(m => m.at.box === to.box && m.at.slot === to.slot)) throw new Error(`Box ${to.box} slot ${to.slot} has a Pokémon in it. Drop on an empty slot.`);
  const src = await srcBytes(e.sid), name = e.k || e.s, from = `${src.s.name}, ${e.w}`;
  if (t.ed === 'unbound') {
   let raw;
   // the record as it is only for Radical Red (Transfer Hub doesn't take it) or with Keep original levels; otherwise Transfer Hub sets the level
   if (e.fam === t.fam && (t.fam === 'radicalred' || ui.keep)) raw = cfruRaw(src.bytes, src.s.file, e.at);
   else { const r = await viaHub(t, e, src); raw = cfruRaw(r.bytes, 'hub.sav', r.at); }
   cfruWrite(raw, to, `Copied ${name} from ${from} → Box ${to.box} slot ${to.slot}`);
   UI.render(); return { to, name };
  }
  const r = await viaHub(t, e, src);
  if (t.ed === 'classic') {
   const S = ClassicEditor._test.S; let bytes = r.bytes, at = r.at;
   if (at.box !== to.box || at.slot !== to.slot) { const mv = S.mod.editor.move(bytes, at, to); bytes = mv.bytes || mv; at = to; }
   // Red to Crystal keep each box as a packed list: a Pokémon dropped past the end goes to the end of that box
   if (t.gen <= 2) { try { const v = S.mod.parse(bytes), list = v.boxes[to.box - 1] || []; const i = list.filter(Boolean).length; at = { box: to.box, slot: i }; } catch {} }
   ClassicEditor.receiveGift({ bytes, name, encounter: `copied from ${from}`, box: at.box, slot: at.slot, via: 'Copied' });
   return { to: at, name, changes: r.changes };
  }
  // Gen III: the 80-byte record Transfer Hub wrote, given to the editor the way a gift is, then moved to the slot
  const st = Gen3Compat.parse(r.bytes, t.hub), off = 4 + ((r.at.box - 1) * 30 + (r.at.slot - 1)) * 80;
  const dec = Gen3Editor._test.decrypt(st.storage.slice(off, off + 80)); if (!dec || !dec.ok) throw new Error('The copied record didn’t check out, so nothing was written.');
  const pk = btoa(String.fromCharCode(...dec.plain.slice(0, 80)));
  const spot = Gen3Editor.receiveGift({ pk, name, encounter: `copied from ${from}`, via: 'Copied' });
  if (spot.box !== to.box || spot.slot !== to.slot) PcBox.move('gen3', spot, to);
  return { to, name, changes: r.changes };
 }
 /* one at a time, in order: each copy builds on the save the last one left */
 let queue = Promise.resolve();
 function copy(list) {
  const jobs = list.filter(x => x.e);
  if (!jobs.length) return;
  queue = queue.then(async () => {
   let done = 0; const failed = [];
   for (const { e, to } of jobs) {
    ui.busy = `Copying ${e.k || e.s}${jobs.length > 1 ? ` (${done + failed.length + 1} of ${jobs.length})` : ''}…`; paintBusy();
    try { const r = await copyOne(e, to); done++; ui.last = r.to; ui.log.unshift({ ok: true, text: `${r.name} → Box ${r.to.box} slot ${r.to.slot}`, note: (r.changes || []).length ? `Changed to fit: ${r.changes.join(', ')}` : '' }); }
    catch (err) { failed.push(e); ui.log.unshift({ ok: false, text: `${e.k || e.s} (${e.sname})`, note: err.message || String(err) }); }
   }
   ui.log = ui.log.slice(0, 60); ui.busy = ''; ui.picked = [];
   UI.render(); flash();
   if (jobs.length === 1) toast(done ? `Copied ${jobs[0].e.k || jobs[0].e.s} into Box ${ui.last.box} slot ${ui.last.slot}. ${src0(jobs[0].e)} didn’t change.` : ui.log[0].note, !done);
   else toast(`Copied ${done} of ${jobs.length} Pokémon${failed.length ? `; ${failed.length} couldn’t go in (see Copy log)` : ''}.`, !done);
  });
  return queue;
 }
 const src0 = e => e.sname || 'The save it came from';
 const paintBusy = () => { const b = document.getElementById('pmBusy'); if (b) { b.textContent = ui.busy; b.hidden = !ui.busy; } };
 const flash = () => { if (!ui.last) return; const el = document.querySelector(`#pmLeft [data-pcx-box="${ui.last.box}"][data-pcx-slot="${ui.last.slot}"]`); if (el) { el.classList.add('pm-new'); setTimeout(() => el.classList.remove('pm-new'), 1600); } };
 /* empty slots of the left box from slot `from` on (then the next boxes), for copying several */
 function emptiesFrom(t, box, slot) {
  const used = new Set(leftMons().filter(m => m.at.box).map(m => `${m.at.box}:${m.at.slot}`)), out = [], [boxes, per] = t.shape;
  for (let b = box; b <= boxes; b++) for (let s = b === box ? slot : 1; s <= per; s++) if (!used.has(`${b}:${s}`)) out.push({ box: b, slot: s });
  return out;
 }

 /* ---------- drag and tap ---------- */
 PcBox.use('pcsrc', {
  move(from, to, toEd) {
   if (ui.busy) return toast('One moment: still copying.', true);
   if (toEd === 'pcsrc') return toast('The right side is for looking and copying from: the save it shows never changes.', true);
   const t = target(), e = entryAt(from); if (!e || !t) return;
   if (to.party) return toast('Drop it on a PC box slot. Move it into your party from there.', true);
   const many = ui.picked.length > 1 && ui.picked.some(p => p.sid === e.sid && p.w === e.w) ? ui.picked : [e];
   const slots = emptiesFrom(t, to.box, to.slot);
   if (leftMons().some(m => m.at.box === to.box && m.at.slot === to.slot)) return toast(`Box ${to.box} slot ${to.slot} has a Pokémon in it. Drop on an empty slot.`, true);
   copy(many.map((x, i) => ({ e: x, to: slots[i] })).filter(j => j.to));
  }
 });
 const keyOf = e => `${e.sid}|${e.w}`;
 const A = {
  leftBox(b) { const t = target(); if (!t) return; ui.lb = ((Number(b) - 1 + t.shape[0]) % t.shape[0]) + 1; UI.render(); },
  rightBox(b) { if (!RV) return; ui.rb = ((Number(b) - 1 + RV.boxes) % RV.boxes) + 1; UI.render(); },
  source(id) { ui.src = id; ui.rb = 1; ui.picked = []; UI.render(); },
  pickRight(n, party) { const e = party ? (RV.party || [])[n - 1] : RV.slots[n - 1]; if (!e) return; const k = keyOf(e), i = ui.picked.findIndex(p => keyOf(p) === k); if (i >= 0) ui.picked.splice(i, 1); else ui.picked.push(e); UI.render(); },
  pickLeft(n, party) {
   const t = target(); if (!t) return;
   if (ui.picked.length && !party) { const slots = emptiesFrom(t, ui.lb, n); if (leftMons().some(m => m.at.box === ui.lb && m.at.slot === n)) return toast(`Box ${ui.lb} slot ${n} has a Pokémon in it. Tap an empty slot.`, true); return copy(ui.picked.map((e, i) => ({ e, to: slots[i] })).filter(j => j.to)); }
   if (ui.picked.length && party) return toast('Copy into a PC box slot. Move it into your party from there.', true);
   const here = party ? { party: n } : { box: ui.lb, slot: n };
   if (ui.moving) { const from = ui.moving; ui.moving = null; try { PcBox.move(t.ed, from, here); } catch (err) { toast(err.message || String(err), true); } UI.render(); return; }
   if (leftMons().some(m => party ? m.at.party === n : m.at.box === ui.lb && m.at.slot === n)) { ui.moving = here; UI.render(); }
  },
  copyBox() {
   const t = target(); if (!t || !RV) return;
   const mons = RV.slots.filter(Boolean).filter(e => !canGo(t, e.fam, e.n)); if (!mons.length) return toast('Nothing in this box can go into your save.', true);
   const slots = emptiesFrom(t, ui.lb, 1); if (!slots.length) return toast('Your PC has no empty slots from this box on.', true);
   copy(mons.map((e, i) => ({ e, to: slots[i] })).filter(j => j.to));
  },
  copyPicked() { const t = target(); if (!t) return; const slots = emptiesFrom(t, ui.lb, 1); copy(ui.picked.map((e, i) => ({ e, to: slots[i] })).filter(j => j.to)); },
  clearPicked() { ui.picked = []; ui.moving = null; UI.render(); },
  search(v) { ui.q = v; ui.rb = 1; clearTimeout(ui.t); ui.t = setTimeout(() => { UI.render(); const i = document.querySelector('#main .pm-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); },
  shiny() { ui.shiny = !ui.shiny; ui.rb = 1; UI.render(); },
  keep(on) { ui.keep = !!on; UI.render(); },
  async openLeft(id) { await MySaves.open(id); setTimeout(() => { try { UI.go('pcmix'); } catch {} }, 300); }
 };
 globalThis.PcMix = Object.freeze({ ...A, _copy: copy, _canGo: canGo, _target: target, _rv: () => RV, _busy: () => ui.busy, _log: () => ui.log });

 /* ---------- the page ---------- */
 const pic = m => { try { return `<img src="${E(spriteUrl({ species: m.species || m.s, shiny: !!(m.shiny ?? m.sh) }, true))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`; } catch { return ''; } };
 function leftHtml(t) {
  const mons = leftMons(), [boxes, per] = t.shape; ui.lb = Math.min(Math.max(1, ui.lb), boxes);
  const cell = m => m ? { html: pic(m), label: `${m.nickname || m.species}, Lv. ${m.level}`, picked: ui.moving && (m.at.party ? ui.moving.party === m.at.party : ui.moving.box === m.at.box && ui.moving.slot === m.at.slot) } : { empty: true, label: 'Empty' };
  const slots = Array.from({ length: per }, (_, i) => cell(mons.find(m => m.at.box === ui.lb && m.at.slot === i + 1)));
  const party = Array.from({ length: 6 }, (_, i) => cell(mons.find(m => m.at.party === i + 1)));
  return PcBox.html({ ed: t.ed, box: ui.lb, boxCount: boxes, name: `Box ${ui.lb}`, slots, party, pick: 'PcMix.pickLeft({n})', pickParty: 'PcMix.pickLeft({n},true)', go: 'PcMix.leftBox({b})' });
 }
 function rightHtml(t, rv) {
  const cell = e => { if (!e) return { empty: true, label: 'Empty' }; const no = canGo(t, e.fam, e.n), dim = rv.dim(e); return { html: `<span class="pm-c${no ? ' pm-no' : ''}${dim ? ' pm-dim' : ''}" title="${E(`${e.k || e.s} · Lv. ${e.l || '?'}${rv.all ? ` · ${e.sname}, ${e.w}` : ''}${no ? `\n${no}` : ''}`)}">${pic(e)}${e.sh ? '<i class="pm-star">★</i>' : ''}</span>`, label: `${e.k || e.s}, Lv. ${e.l || '?'}${no ? ` (${no})` : ''}`, picked: ui.picked.some(p => keyOf(p) === keyOf(e)) }; };
  return PcBox.html({ ed: 'pcsrc', box: rv.box, boxCount: rv.boxes, name: rv.title, slots: Array.from({ length: rv.per }, (_, i) => cell(rv.slots[i])), party: rv.party ? rv.party.map(cell) : null, pick: 'PcMix.pickRight({n})', pickParty: 'PcMix.pickRight({n},true)', go: 'PcMix.rightBox({b})' });
 }
 Views.pcmix = function () {
  let hero = ''; try { hero = pageHero('pcmix', 'Side by side', 'Your PC next to the PC of any other save. Drag a Pokémon from the right into your PC to copy it; the save it came from doesn’t change.'); } catch {}
  const t = target(), list = saves();
  if (!t) return `${hero}<div class="card"><h3>Open the save you want to fill</h3><p class="muted-note">Its PC goes on the left. On the right you can show any save you keep here, or all of them at once.</p><div class="row">${(list || []).slice(0, 8).map(s => `<button class="btn" type="button" onclick="PcMix.openLeft('${E(s.id)}')">Open ${E(s.name)}</button>`).join('')}<button class="btn primary" type="button" onclick="UI.go('overview')">Load a save</button></div></div>`;
  if (!list) { RV = null; return hero + '<div class="card"><p class="muted-note">Reading your saves…</p></div>'; }
  const others = list.filter(s => Array.isArray(s.mons));
  if (!ui.src) ui.src = (others.find(s => s.name !== String(t.name).replace(/\.[^.]+$/, '')) || others[0] || {}).id || '*';
  RV = rightView(list) || (ui.src = '*', rightView(list));
  const waiting = list.filter(s => !Array.isArray(s.mons));
  const pickedN = ui.picked.length;
  return `${hero}
  <div class="card pm-bar"><div class="pm-tools">
   <label class="ap-pick">Right side <select onchange="PcMix.source(this.value)" aria-label="Save shown on the right"><option value="*"${ui.src === '*' ? ' selected' : ''}>All my saves</option>${others.map(s => `<option value="${E(s.id)}"${s.id === ui.src ? ' selected' : ''}>${E(s.name)} · ${E((s.meta && s.meta.game) || '')}</option>`).join('')}</select></label>
   <input class="ft-search pm-search" placeholder="Search the right side…" value="${E(ui.q)}" oninput="PcMix.search(this.value)" aria-label="Search the right side">
   <button class="btn${ui.shiny ? ' primary' : ''}" type="button" aria-pressed="${ui.shiny}" onclick="PcMix.shiny()">★ Shiny only</button>
   <label class="ap-pick" title="Off: copies arrive at your save’s progress level, as in Transfer Hub. On: they keep their level, and the save counts for the Hacker leaderboard."><input type="checkbox" ${ui.keep ? 'checked' : ''} onchange="PcMix.keep(this.checked)"> Keep original levels</label>
  </div>
  <p class="muted-note">Drag from the right into an empty slot on the left to copy, or tap one (or several) on the right and then an empty slot on the left. Drag inside the left to move Pokémon around. Copies arrive at your save’s progress level unless Keep original levels is on${t.fam === 'radicalred' ? ' (Radical Red copies always keep theirs)' : ''}. Greyed-out Pokémon can’t go into ${E(t.label)}; hover or tap for why.${waiting.length ? ` ${waiting.length} save${waiting.length === 1 ? ' isn’t' : 's aren’t'} listed yet: open ${waiting.length === 1 ? 'it' : 'each'} once.` : ''}</p>
  <div id="pmBusy" class="pm-busy" role="status" ${ui.busy ? '' : 'hidden'}>${E(ui.busy)}</div></div>
  <div class="pm-two">
   <section class="card pm-side" id="pmLeft"><div class="pm-head"><div><small class="muted-note">Copying into</small><h3>${E(t.name)} · ${E(t.label)}</h3></div><div class="pm-act"><button class="btn" type="button" onclick="UI.go('manager')">Download in Save Manager</button></div></div>
    ${ui.moving ? '<p class="pm-hint">Tap where it should go.</p>' : ''}${leftHtml(t)}</section>
   <section class="card pm-side" id="pmRight"><div class="pm-head"><div><small class="muted-note">Copying from (never changes)</small><h3>${E(ui.src === '*' ? `All my saves · ${RV.all} Pokémon` : RV.save.name)}</h3></div>
    <div class="pm-act">${pickedN ? `<button class="btn primary" type="button" onclick="PcMix.copyPicked()">Copy ${pickedN} picked into Box ${ui.lb}</button><button class="btn" type="button" onclick="PcMix.clearPicked()">Clear</button>` : `<button class="btn" type="button" onclick="PcMix.copyBox()">Copy this whole box</button>`}</div></div>
    ${rightHtml(t, RV)}</section>
  </div>
  ${ui.log.length ? `<div class="card"><h3>Copy log</h3><ul class="pm-log">${[...ui.log.filter(l => !l.ok), ...ui.log.filter(l => l.ok)].map(l => `<li class="${l.ok ? 'ok' : 'bad'}"><b>${l.ok ? 'Copied' : 'Not copied'}:</b> ${E(l.text)}${l.note ? `<small>${E(l.note)}</small>` : ''}</li>`).join('')}</ul><p class="muted-note">Every copy is one change in your save’s change list, and Save Manager can undo it. Nothing is final until you download the save.</p></div>` : ''}`;
 };
 addEventListener('mysaves', () => { if (document.body.dataset.route === 'pcmix' && !ui.busy) setTimeout(() => { if (MySaves.cached()) UI.render(); else MySaves.list().then(() => UI.render()).catch(() => {}); }, 0); });

 const st = document.createElement('style');
 st.textContent = `
.pm-two{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}
@media (max-width:1100px){.pm-two{grid-template-columns:1fr}}
.pm-side{min-width:0}.pm-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap}.pm-head h3{margin:2px 0 0;font-size:16px}
.pm-act{display:flex;gap:6px;flex-wrap:wrap}.pm-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.pm-tools .ft-search{flex:1 1 220px;min-width:0}
.pm-busy{margin-top:8px;padding:8px 12px;border-radius:10px;background:#ffcb0526;border:1px solid #ffcb0566;font-weight:700}
.pm-hint{margin:6px 0 0;font-weight:700;color:#ffcb05}
.pm-c{position:relative;display:grid;place-items:center;width:100%;height:100%}.pm-c img{width:88%;height:88%;object-fit:contain;image-rendering:pixelated}
.pm-c.pm-no img{filter:grayscale(1);opacity:.35}.pm-c.pm-dim{opacity:.25}
.pm-star{position:absolute;top:1px;right:3px;font-style:normal;font-size:11px;color:#ffcb05;text-shadow:0 1px 2px #000}
.pcx-cell.pm-new{animation:pmNew 1.6s ease-out}@keyframes pmNew{0%{background:#4ade80aa;box-shadow:inset 0 0 0 3px #4ade80}100%{background:transparent}}
.pm-log{margin:0;padding-left:18px;display:grid;gap:4px}.pm-log li small{display:block;opacity:.75}.pm-log li.bad b{color:#f87171}.pm-log li.ok b{color:#4ade80}`;
 document.head.appendChild(st);
})();
