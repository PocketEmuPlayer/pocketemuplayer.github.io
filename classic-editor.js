/* classic-editor.js — the editor pages for Generation I, II, IV and V saves
   (Red/Blue/Yellow, Gold/Silver/Crystal, Diamond/Pearl/Platinum/HeartGold/SoulSilver, Black/White/Black 2/White 2).
   Opening one of these saves (Load a save, or a single file dropped on the home page) now also opens it here, next
   to Transfer Hub. Party, PC Boxes, Pokémon Creation, Save Manager, Raw Hex and Diagnostics work on a working copy
   in memory; the original file is never changed. All reading and writing goes through each generation's module
   (GenNInspect.editor.view / edit / release, GenNInspect.createRecords), which fix the game's checksums and re-read
   the result before handing it back. Every change can be undone one step at a time. */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const KEYS = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD'], LABEL = { HP: 'HP', Atk: 'Attack', Def: 'Defense', Spe: 'Speed', SpA: 'Sp. Atk', SpD: 'Sp. Def' };
 const NATURES = ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky'];
 const natureFx = i => { const up = Math.floor(i / 5), dn = i % 5, K = ['Atk', 'Def', 'Spe', 'SpA', 'SpD']; return up === dn ? `${NATURES[i]} (neutral)` : `${NATURES[i]} (+${K[up]}, −${K[dn]})`; };
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch { alert(m); } };
 const refresh = () => { try { UI.render(); } catch {} };

 function genOf(profile) {
  const p = String(profile || '');
  if (/^gen1-/.test(p)) return 1; if (/^gen2-/.test(p)) return 2;
  if (['dp', 'pt', 'hgss'].includes(p)) return 4; if (['bw', 'b2w2'].includes(p)) return 5;
  return 0;
 }
 const modOf = g => ({ 1: globalThis.Gen1Inspect, 2: globalThis.Gen2Inspect, 4: globalThis.Gen4Inspect, 5: globalThis.Gen5Inspect })[g] || null;
 const supports = profile => { const m = modOf(genOf(profile)); return !!(m && m.editor && typeof m.editor.edit === 'function'); };

 const S = { active: false, name: '', profile: '', gen: 0, mod: null, input: null, bytes: null, hist: [], changes: [], downloads: [], dlChanges: 0, cache: null };
 // A Pokémon just created in the PC moves to the party when there's room, like a catch in the game. null: it stays put.
 function partyFirst(bytes, box, slot) { try { const n = view().party.length; if (!box || n >= 6 || !ed().move) return null; const m = ed().move(bytes, { box, slot }, { party: n + 1 }); return m && m.bytes || null; } catch { return null; } }
 const sel = { multi: null, moving: null, pocket: '', party: 1, box: 1, slot: 1, tab: 'party', create: { species: '', level: 5 } };
 const ed = () => S.mod.editor;
 function view() { if (!S.cache || S.cache.bytes !== S.bytes) S.cache = { bytes: S.bytes, v: ed().view(S.bytes) }; return S.cache.v; }
 const active = () => { let st = null; try { st = state; } catch {} return S.active && !st && !(globalThis.Gen3Editor && Gen3Editor.active); };
 const pending = () => S.changes.length - Math.min(S.changes.length, S.dlChanges);
 const label = w => (w.party ? `Party slot ${w.party}` : `Box ${w.box} slot ${w.slot}`);
 const monAt = w => { const v = view(); return w.party ? v.party[w.party - 1] || null : ((v.boxes[w.box - 1] || [])[w.slot - 1]) || null; };

 /* ---------- opening ---------- */
 async function open(bytes, name, profile) {
  sel.multi = null; sel.moving = null; // a new save starts without a selection
  const g = genOf(profile), mod = modOf(g);
  if (!mod || !mod.editor) throw new Error(`Editing ${name} isn't available.`);
  const u = new Uint8Array(bytes); mod.editor.view(u); // throws with a plain message if the save can't be read
  if (S.active && pending() && S.name !== name && !keepClassic()) return false;
  try { if (globalThis.Gen3Editor && Gen3Editor.active) { if (globalThis.Gen3Shelf && !Gen3Shelf.keepBeforeLeaving(name)) return false; Gen3Editor.close(); } } catch {}
  try { if (globalThis.SaveSwitcher && SaveSwitcher.keepAndClose && !(await SaveSwitcher.keepAndClose())) return false; } catch {}
  Object.assign(S, { active: true, name, profile, gen: g, mod, input: u.slice(), bytes: u.slice(), hist: [], changes: [], downloads: [], dlChanges: 0, cache: null });
  sel.party = 1; sel.box = 1; sel.slot = 1;
  try { ThemeLayer.refresh(); } catch {}
  const kept = shelf().find(r => r.name === name);
  toast(`Opened ${name} (${view().game}). Your original file stays unchanged.${kept ? ' You also have kept edits to this save on the Save Files page.' : ''}`);
  try { UI.go('party'); } catch { refresh(); }
  return true;
 }
 async function openArchive(id) {
  const L = globalThis.Librarian; if (!L) return false;
  const a = await L.store.get('archives', id); if (!a || !a.bytes || !supports(a.profile)) return false;
  return open(new Uint8Array(a.bytes), a.name, a.profile);
 }
 function close() { S.active = false; refresh(); }

 /* ---------- changes ---------- */
 function apply(nextBytes, text) {
  S.hist.push(S.bytes); if (S.hist.length > 200) S.hist.shift();
  S.bytes = new Uint8Array(nextBytes); S.changes.push({ text, at: new Date().toLocaleTimeString() });
  refresh();
 }
 const A = {
  pickParty(i) { if (sel.moving) return A.drop({ party: i }); sel.party = i; refresh(); }, pickBox(b) { sel.box = b; sel.slot = 1; refresh(); }, pickSlot(s) { if (sel.moving) return A.drop({ box: sel.box, slot: s }); if (sel.multi) { const k = `${sel.box}:${s}`; if (!monAt({ box: sel.box, slot: s })) return; if (sel.multi.has(k)) sel.multi.delete(k); else sel.multi.add(k); return refresh(); } sel.slot = s; refresh(); },
  multiToggle() { sel.multi = sel.multi ? null : new Set(); sel.moving = null; refresh(); },
  multiAll() { if (!sel.multi) return; (view().boxes[sel.box - 1] || []).forEach((m, i) => { if (m) sel.multi.add(`${sel.box}:${i + 1}`); }); refresh(); },
  multiClear() { if (sel.multi) sel.multi.clear(); refresh(); },
  /* Work from the highest slot down in each box: Gen I/II box lists close up after each removal, so a lower slot
     number stays right while higher ones are handled first. */
  multiMove(target) {
   const b = Number(target); if (!b || !sel.multi || !sel.multi.size) return;
   if (!ed().move) return toast('Moving Pok\u00e9mon isn\u2019t available for this game yet.', true);
   const list = [...sel.multi].map(k => k.split(':').map(Number)).filter(([x]) => x !== b).sort((p, q) => p[0] - q[0] || q[1] - p[1]);
   let bytes = S.bytes, moved = 0, left = 0, err = '';
   for (const [x, s] of list) {
    try {
     const v = ed().view(bytes), free = (v.boxes[b - 1] || []).findIndex(m => !m);
     if (free < 0) { left++; continue; }
     bytes = ed().move(bytes, { box: x, slot: s }, { box: b, slot: free + 1 }).bytes; moved++;
    } catch (e) { err = e.message || String(e); left++; }
   }
   sel.multi = new Set();
   if (!moved) { refresh(); return toast(err || `${(view().boxNames || [])[b - 1] || 'Box ' + b} is full.`, true); }
   apply(bytes, `Moved ${moved} Pok\u00e9mon to ${(view().boxNames || [])[b - 1] || 'Box ' + b}`); sel.box = b; refresh();
   toast(`Moved ${moved} Pok\u00e9mon.${left ? ` ${left} couldn\u2019t be moved${err ? `: ${err}` : ' (the box is full)'}.` : ''}`, !!left);
  },
  multiRelease() {
   if (!sel.multi || !sel.multi.size) return;
   const list = [...sel.multi].map(k => k.split(':').map(Number)).sort((p, q) => p[0] - q[0] || q[1] - p[1]);
   if (!confirm(`Release ${list.length} Pok\u00e9mon? They will be gone from the edited save (your original file keeps them).`)) return;
   let bytes = S.bytes, n = 0, err = '';
   for (const [x, s] of list) { try { bytes = ed().release(bytes, { box: x, slot: s }).bytes; n++; } catch (e) { err = e.message || String(e); } }
   sel.multi = new Set();
   if (!n) { refresh(); return toast(err || 'Nothing was released.', true); }
   apply(bytes, `Released ${n} Pok\u00e9mon`);
   if (err) toast(`Released ${n}. Some couldn\u2019t be: ${err}`, true);
  },
  /* Tap to move: tap Move, then tap any slot (party or PC). An occupied slot swaps the two, as the game's PC does. */
  startMove(kind) { const w = kind === 'party' ? { party: sel.party } : { box: sel.box, slot: sel.slot }; if (!monAt(w)) return; sel.moving = w; refresh(); },
  cancelMove() { sel.moving = null; refresh(); },
  setTrainer() {
   try {
    const T = ed().trainer; if (!T) throw new Error('This game\u2019s trainer card can\u2019t be edited yet.');
    const old = T.view(S.bytes), name = String(document.getElementById('ceTrName')?.value || '').trim(), g = document.getElementById('ceTrGender')?.value;
    const ch = {}; if (name !== old.name) ch.name = name; if (old.hasGender && g && g !== old.gender) ch.gender = g;
    if (!Object.keys(ch).length) return toast('Nothing changed.');
    const r = T.set(S.bytes, ch), parts = [];
    if (ch.name) parts.push(`name ${old.name} \u2192 ${name}`); if (ch.gender) parts.push(ch.gender === 'female' ? 'now a girl' : 'now a boy');
    apply(r.bytes, `Trainer card: ${parts.join(', ')}`);
    toast(`Trainer card updated.${ch.name && r.mismatchedOT ? ` ${r.mismatchedOT} Pok\u00e9mon you caught still show ${old.name} as their trainer, as they would after a name change in the game.` : ''}`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  renameBox(b, v) {
   try {
    const T = ed().trainer, old = (T.view(S.bytes).boxNames || [])[b - 1];
    if (String(v).trim() === old) return;
    const r = T.set(S.bytes, { boxNames: { [b]: String(v).trim() } });
    apply(r.bytes, `Renamed ${old} to ${String(v).trim()}`);
   } catch (e) { toast(e.message || String(e), true); refresh(); }
  },
  dexSet(seen, caught, text) {
   try {
    const D = ed().dex; if (!D) throw new Error('This game\u2019s Pok\u00e9dex can\u2019t be edited yet.');
    const before = D.view(S.bytes), r = D.set(S.bytes, { seen, caught }), after = D.view(r.bytes);
    if (before.seen.join() === after.seen.join() && before.caught.join() === after.caught.join()) return toast('Your Pok\u00e9dex already looks like that.');
    apply(r.bytes, text || 'Pok\u00e9dex updated');
   } catch (e) { toast(e.message || String(e), true); }
  },
  drop(to) {
   const from = sel.moving; sel.moving = null;
   try {
    if (!from) return refresh();
    if (!ed().move) throw new Error('Moving Pok\u00e9mon isn\u2019t available for this game yet.');
    if (from.party ? to.party === from.party : (to.box === from.box && to.slot === from.slot)) return refresh();
    const v = view(), m = monAt(from), other = monAt(to);
    if (to.party && to.party > v.party.length + 1) to = { party: v.party.length + 1 };
    const r = ed().move(S.bytes, from, to), who = m.nickname || speciesName(m.nationalId);
    apply(r.bytes, other ? `Swapped ${who} (${label(from)}) with ${other.nickname || speciesName(other.nationalId)} (${label(to)})` : `Moved ${who} from ${label(from)} to ${label((r.mon && r.mon.where) || to)}`);
    const at = (r.mon && r.mon.where) || to; // packed lists (Gen I/II) put it at the end of the list
    if (at.party) sel.party = Math.min(at.party, view().party.length); else { sel.box = at.box; sel.slot = at.slot; }
    toast(other ? `Swapped ${who} and ${other.nickname || speciesName(other.nationalId)}.` : `Moved ${who} to ${label((r.mon && r.mon.where) || to)}.`);
   } catch (e) { refresh(); toast(e.message || String(e), true); }
  },
  moveToParty() { const v = view(); if (v.party.length >= 6) return toast('Your party is full (6). Tap Move\u2026 and pick a party Pok\u00e9mon to swap with.', true); sel.moving = { box: sel.box, slot: sel.slot }; A.drop({ party: v.party.length + 1 }); },
  moveToBox(b, kind) { b = Number(b); if (!b) return; const v = view(), box = v.boxes[b - 1] || [], free = box.findIndex(x => !x); if (free < 0) return toast(`${(v.boxNames || [])[b - 1] || 'Box ' + b} is full.`, true); sel.moving = kind === 'box' ? { box: sel.box, slot: sel.slot } : { party: sel.party }; A.drop({ box: b, slot: free + 1 }); },
  save(kind) {
   try {
    const w = kind === 'party' ? { party: sel.party } : { box: sel.box, slot: sel.slot }, m = monAt(w);
    if (!m) throw new Error('Choose a Pokémon first.');
    const ch = readForm(m), r = ed().edit(S.bytes, w, ch);
    if (!Object.keys(ch).length) return toast('Nothing changed.');
    apply(r.bytes, `Edited ${m.nickname || speciesName(m.nationalId)} (${label(w)})`);
    toast(`Saved changes to ${(r.mon && r.mon.nickname) || m.nickname || speciesName(m.nationalId)}.`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  release(kind) {
   try {
    const w = kind === 'party' ? { party: sel.party } : { box: sel.box, slot: sel.slot }, m = monAt(w);
    if (!m) return;
    if (!confirm(`Release ${m.nickname || speciesName(m.nationalId)}? It will be gone from the edited save (your original file keeps it).`)) return;
    const r = ed().release(S.bytes, w);
    apply(r.bytes, `Released ${m.nickname || speciesName(m.nationalId)} (${label(w)})`);
    if (w.party) sel.party = Math.max(1, Math.min(sel.party, view().party.length));
   } catch (e) { toast(e.message || String(e), true); }
  },
  async create() {
   if (document.getElementById('ceLegal')?.checked) return A.createLegal();
   try {
    const nat = Number(document.getElementById('ceSpecies')?.value), level = Number(document.getElementById('ceLevel')?.value) || 5;
    if (!nat) throw new Error('Choose a Pokémon first.');
    const nick = String(document.getElementById('ceNick')?.value || '').trim(), shiny = !!document.getElementById('ceShiny')?.checked;
    const r = S.mod.createRecords(S.bytes.slice(), [{ nationalId: nat, level, moves: [], shiny, nickname: nick }], new Date());
    if (!r || !r.bytes || !(r.inserted || []).length) throw new Error(((r && r.skipped && r.skipped[0] && (r.skipped[0].reason || r.skipped[0].why)) || 'There is no room for it in the PC.'));
    const x = r.inserted[0], name = speciesName(nat), pb = x && partyFirst(r.bytes, x.box, x.slot);
    if (pb) { apply(pb, `Created ${name} Lv.${level} (party)`); toast(`${name} joined your party.`); return; }
    apply(r.bytes, `Created ${name} Lv.${level}${x && x.box ? ` (Box ${x.box} slot ${x.slot})` : ''}`);
    toast(`${name} was added to ${x && x.box ? `Box ${x.box}, slot ${x.slot}` : 'the PC'}.`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  /* Real origin: PKHeX builds the Pokémon from an encounter this game really has, at that encounter's level. */
  async createLegal() {
   const nat = Number(document.getElementById('ceSpecies')?.value), shiny = !!document.getElementById('ceShiny')?.checked, nick = String(document.getElementById('ceNick')?.value || '').trim(), want = Number(document.getElementById('ceLevel')?.value) || progressLevel();
   if (!nat) return toast('Choose a Pokémon first.', true);
   const btn = [...document.querySelectorAll('#main button')].find(b => /Create Pokémon/.test(b.textContent)); if (btn) { btn.disabled = true; btn.textContent = 'Asking PKHeX…'; }
   try {
    const r = await PKHeXCheck.make(S.bytes, S.name, nat, shiny, want);
    if (!r.ok) throw new Error(r.error);
    let bytes = r.bytes, name = speciesName(nat);
    if (nick && nick.toLowerCase() !== name.toLowerCase()) { try { bytes = ed().edit(bytes, { box: r.box, slot: r.slot }, { nickname: nick }).bytes; } catch (e) { toast(`Nickname not set: ${e.message || e}`, true); } }
    const pb = partyFirst(bytes, r.box, r.slot);
    apply(pb || bytes, `Created ${name} Lv.${r.level} with a real origin (${r.encounter}) (${pb ? 'party' : `Box ${r.box} slot ${r.slot}`})`);
    toast(`${PKHeXCheck.describe(r, name)} It’s in ${pb ? 'your party' : `Box ${r.box}, slot ${r.slot}`}.`, !r.legal);
   } catch (e) { toast(e.message || String(e), true); refresh(); }
  },
  undo() {
   if (!S.changes.length || !S.hist.length) return;
   S.bytes = S.hist.pop(); const c = S.changes.pop(); S.dlChanges = Math.min(S.dlChanges, S.changes.length);
   toast(`Undid: ${c.text}`); refresh();
  },
  reset() { if (!S.changes.length || confirm('Undo every change and go back to the file as it was loaded?')) { S.bytes = S.input.slice(); S.hist = []; S.changes = []; S.dlChanges = 0; refresh(); } },
  download() {
   try {
    S.mod.parse(S.bytes); ed().view(S.bytes); // the finished file must read back
    const m = String(S.name).match(/^(.*?)(\.[^.]*)?$/), stem = (m[1] || 'save').replace(/(?:[_ -]+edited)(?:[_ -]*\d+)?$/i, ''), ext = m[2] || '.sav';
    let used = []; try { used = JSON.parse(sessionStorage.getItem('pssl-edited-names') || '[]'); } catch {}
    let name = `${stem.replace(/[_ -]?PEP$/, '')}PEP${ext}`; // the site's working copy: casual.sav -> casualPEP.sav
  used.push(name.toLowerCase()); try { sessionStorage.setItem('pssl-edited-names', JSON.stringify(used)); } catch {}
    const url = URL.createObjectURL(new Blob([S.bytes], { type: 'application/octet-stream' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    S.downloads.push(name); S.dlChanges = S.changes.length; refresh();
    toast(`Downloaded ${name}. Your original file is unchanged.`);
   } catch (e) { toast(`Download blocked to protect your game: ${e.message || e}`, true); }
  },
  hexJump(v) { const n = typeof v === 'number' ? v : parseInt(String(v).replace(/^0x/i, ''), 16); hex.off = Number.isFinite(n) ? Math.max(0, n) : 0; refresh(); },
  hexNextChange() { for (let i = hex.off - (hex.off % 16) + 16; i < S.bytes.length; i++) if (S.bytes[i] !== S.input[i]) { hex.off = i; refresh(); return; } toast('No more changed bytes after this point.'); },
  evolve(kind, toSpecies) {
   try {
    const w = kind === 'party' ? { party: sel.party } : { box: sel.box, slot: sel.slot }, m = monAt(w); if (!m) throw new Error('Choose a Pokémon first.');
    const r = ed().evolve(S.bytes, w, Number(toSpecies)), to = speciesName(Number(toSpecies));
    apply(r.bytes, `Evolved ${m.nickname || speciesName(m.nationalId)} into ${to} (${label(w)})`);
    toast(`${m.nickname || speciesName(m.nationalId)} evolved into ${to}!`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  openShelf: name => openKept(name), forgetShelf: name => forgetKept(name),
  bagPocket(id) { sel.pocket = id; refresh(); },
  bagSet(pocketId, item, qty) {
   try {
    const p = bagView().pockets.find(x => x.id === pocketId); if (!p) throw new Error('That pocket is not in this game.');
    const rows = p.items.map(x => ({ item: x.item, qty: x.qty })), r = rows.find(x => x.item === Number(item)), before = r ? r.qty : 0, q = Math.max(0, Math.min(p.maxQty || 1, Math.round(Number(qty) || 0)));
    if (before === q) return;
    if (r) r.qty = q; else rows.push({ item: Number(item), qty: q });
    const out = ed().bag.set(S.bytes, pocketId, rows.filter(x => x.qty > 0));
    const nm = (p.allowed.find(a => a[0] === Number(item)) || [0, `Item #${item}`])[1];
    apply(out.bytes, `${p.name}: ${nm} ${before} → ${q}`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  bagAdd(pocketId) {
   try {
    const p = bagView().pockets.find(x => x.id === pocketId), name = String(document.getElementById('ceBagItem')?.value || '').trim().toLowerCase();
    const hit = p && p.allowed.find(a => String(a[1]).toLowerCase() === name);
    if (!hit) throw new Error('Choose an item from the list for this pocket.');
    const qty = p.hasQty === false ? 1 : Number(document.getElementById('ceBagQty')?.value);
    if (!Number.isInteger(qty) || qty < 1) throw new Error('Enter how many (at least 1).');
    A.bagSet(pocketId, hit[0], qty);
   } catch (e) { toast(e.message || String(e), true); }
  },
  money() {
   try {
    const v = Number(document.getElementById('ceMoney')?.value), b = bagView();
    if (!Number.isInteger(v) || v < 0 || v > b.moneyMax) throw new Error(`Money must be a whole number from 0 to ${b.moneyMax.toLocaleString()}.`);
    if (v === b.money) return toast(`Money is already ${v.toLocaleString()}.`);
    apply(ed().bag.setMoney(S.bytes, v).bytes, `Money ${b.money.toLocaleString()} → ${v.toLocaleString()}`);
   } catch (e) { toast(e.message || String(e), true); }
  }
 };
 if (globalThis.BagPage) BagPage.use('classic', {
  pick: id => A.bagPocket(id), set: (p, item, qty) => A.bagSet(p, item, qty), add: (p, item, qty) => A.bagSet(p, item, qty),
  money(v) { const b = bagView(); if (v === b.money) return toast(`Money is already ${v.toLocaleString()}.`); apply(ed().bag.setMoney(S.bytes, v).bytes, `Money ${b.money.toLocaleString()} → ${v.toLocaleString()}`); }
 });
 function bagView() { if (!S.bagCache || S.bagCache.bytes !== S.bytes) S.bagCache = { bytes: S.bytes, v: ed().bag.view(S.bytes) }; return S.bagCache.v; }
 const hex = { off: 0 };

 /* ---------- kept edits (Save Files) ---------- */
 const KEY = 'pssl-classic-shelf-v1';
 const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
 const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
 const shelf = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
 function keepClassic() {
  try {
   const row = { name: S.name, profile: S.profile, game: view().game, changes: S.changes.slice(), savedAt: new Date().toISOString(), input: b64(S.input), bytes: b64(S.bytes) };
   localStorage.setItem(KEY, JSON.stringify([row, ...shelf().filter(r => r.name !== S.name)].slice(0, 6)));
   toast(`Your ${S.changes.length} change${S.changes.length === 1 ? '' : 's'} to ${S.name} ${S.changes.length === 1 ? 'is' : 'are'} kept on the Save Files page.`);
   return true;
  } catch { return confirm(`This browser couldn't keep your changes to ${S.name}. Continue and drop them?`); }
 }
 async function openKept(name) {
  const r = shelf().find(x => x.name === name); if (!r) return;
  if (!(await open(unb64(r.input), r.name, r.profile))) return;
  S.bytes = unb64(r.bytes); S.changes = r.changes || []; S.hist = []; S.cache = null;
  localStorage.setItem(KEY, JSON.stringify(shelf().filter(x => x.name !== name)));
  toast(`${name} is open again with your ${S.changes.length} change${S.changes.length === 1 ? '' : 's'}.`); refresh();
 }
 function forgetKept(name) { if (!confirm(`Forget your kept edits to ${name}? The original file is not affected.`)) return; localStorage.setItem(KEY, JSON.stringify(shelf().filter(x => x.name !== name))); refresh(); }

 /* ---------- names, sprites ---------- */
 let moveList = null, itemList = null;
 const moves = () => moveList || (moveList = new Map(ed().moveNames()));
 const items = () => itemList || (itemList = new Map(ed().itemNames ? ed().itemNames() : []));
 const moveName = id => (id ? moves().get(id) || `Move #${id}` : '—');
 function speciesName(nat) { try { return Gen4Inspect.creation.speciesName(nat, 2, 5) || `#${nat}`; } catch { return `#${nat}`; } }
 const maxSpecies = () => ({ 1: 151, 2: 251, 4: 493, 5: 649 })[S.gen] || 151;
 const sprite = m => { const slug = String(speciesName(m.nationalId)).toLowerCase().replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, ''); return m.isEgg ? '' : `<img class="pc-mon-img" alt="" loading="lazy" src="https://play.pokemonshowdown.com/sprites/gen5${m.shiny ? '-shiny' : ''}/${slug}.png" onerror="this.style.visibility='hidden'">`; };

 /* ---------- the edit form ---------- */
 function readShared(m) {
  const lim = view().limits, gb = lim.ivMax <= 15, r = MonForm.read(), ch = {};
  if (r.nickname != null && r.nickname !== m.nickname) ch.nickname = r.nickname;
  if (r.level != null && r.level !== m.level) ch.level = r.level;
  if (r.moves && r.moves.join() !== m.moves.map(Number).join()) ch.moves = r.moves;
  const iv = { ...r.ivs }, ev = { ...r.evs };
  if (gb) { iv.SpD = iv.SpA; ev.SpD = ev.SpA; }
  if (gb && r.shiny !== undefined && r.shiny !== !!m.shiny) { // Gen I/II shininess is the DVs
   if (r.shiny) { iv.Def = 10; iv.Spe = 10; iv.SpA = iv.SpD = 10; if (![2, 3, 6, 7, 10, 11, 14, 15].includes(iv.Atk)) iv.Atk = 10; }
   else { iv.Def = 9; }
  }
  if (gb) iv.HP = ((iv.Atk & 1) << 3) | ((iv.Def & 1) << 2) | ((iv.Spe & 1) << 1) | (iv.SpA & 1);
  if (KEYS.some(k => iv[k] !== m.ivs[k])) ch.ivs = iv;
  if (KEYS.some(k => ev[k] !== m.evs[k])) ch.evs = ev;
  if (r.itemId != null && r.itemId !== Number(m.itemId || 0)) ch.itemId = r.itemId;
  if (r.friendship != null && r.friendship !== Number(m.friendship)) ch.friendship = r.friendship;
  if (r.natureId != null && lim.natureEditable !== false && r.natureId !== Number(m.natureId)) ch.natureId = r.natureId;
  return ch;
 }
 function readForm(m) {
  if (globalThis.MonForm && document.querySelector('.mf[data-mf-ed="classic"]')) return readShared(m);
  const lim = view().limits, ch = {}, val = id => document.getElementById(id), num = id => Number(val(id)?.value);
  const nick = String(val('ceNickname')?.value ?? '').trim(); if (nick && nick !== m.nickname) ch.nickname = nick;
  const lv = num('ceLevel'); if (lv && lv !== m.level) ch.level = lv;
  const mv = [0, 1, 2, 3].map(i => Number(val('ceMove' + i)?.value) || 0); if (mv.join() !== m.moves.map(Number).join()) ch.moves = mv;
  const iv = {}, ev = {};
  for (const k of KEYS) { const kk = lim.ivMax <= 15 && k === 'SpD' ? 'SpA' : k; iv[k] = num('ceIv' + kk); ev[k] = num('ceEv' + kk); }
  if (lim.ivMax <= 15) iv.HP = ((iv.Atk & 1) << 3) | ((iv.Def & 1) << 2) | ((iv.Spe & 1) << 1) | (iv.SpA & 1); // Gen I/II: the HP DV is worked out from the other four
  if (KEYS.some(k => iv[k] !== m.ivs[k])) ch.ivs = iv;
  if (KEYS.some(k => ev[k] !== m.evs[k])) ch.evs = ev;
  if (lim.hasItem && val('ceItem') && Number(val('ceItem').value) !== Number(m.itemId || 0)) ch.itemId = Number(val('ceItem').value);
  if (lim.hasFriendship && val('ceFriend') && num('ceFriend') !== Number(m.friendship)) ch.friendship = num('ceFriend');
  if (lim.natureEditable !== false && lim.hasNature && val('ceNature') && num('ceNature') !== Number(m.natureId)) ch.natureId = num('ceNature');
  return ch;
 }
 function form(m, kind) {
  const lim = view().limits, gb = lim.ivMax <= 15, statKeys = gb ? ['HP', 'Atk', 'Def', 'Spe', 'SpA'] : KEYS;
  const statLabel = k => (gb && k === 'SpA' ? 'Special' : LABEL[k]);
  const moveOpts = cur => `<option value="0">— No move —</option>${[...moves()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => `<option value="${id}" ${id === Number(cur) ? 'selected' : ''}>${E(n)}</option>`).join('')}`;
  if (m.isEgg) return `<div class="card"><h3>Egg</h3><p class="muted-note">Eggs can be moved or released here.</p>${moveHTML(m, kind)}<button class="btn danger" type="button" onclick="ClassicEditor.ui.release('${kind}')">Release</button></div>`;
  return `<div class="card ce-form"><div class="ce-head">${sprite(m)}<div><h3>${E(m.nickname || speciesName(m.nationalId))}</h3><p>#${String(m.nationalId).padStart(3, '0')} ${E(speciesName(m.nationalId))} · Lv.${m.level}${m.natureId != null ? ' · ' + E(natureFx(m.natureId)) : ''}${m.shiny ? ' · ★ shiny' : ''}${m.itemId ? ' · ' + E(items().get(m.itemId) || 'Item #' + m.itemId) : ''}</p>
   <p class="muted-note">Moves: ${m.moves.filter(Boolean).map(moveName).map(E).join(' / ') || 'none'}${m.stats ? ` · Stats: ${KEYS.filter(k => m.stats[k] != null).map(k => `${k} ${m.stats[k]}`).join(', ')}` : ''}</p></div></div>

   ${globalThis.MonForm ? sharedForm(m, kind, lim, gb, statKeys, statLabel) : oldForm(m, kind, lim, gb, statKeys, statLabel, moveOpts)}
   ${moveHTML(m, kind)}${evolveHTML(m, kind)}
   <div class="row"><button class="btn danger" type="button" onclick="ClassicEditor.ui.release('${kind}')">Release</button></div></div>`;
 }
 // the form every editor shares (mon-form.js)
 function sharedForm(m, kind, lim, gb, statKeys, statLabel) {
  const labels = Object.fromEntries(statKeys.map(k => [k, statLabel(k)]));
  return MonForm.html({ ed: 'classic', kind,
   nickname: { value: m.nickname || speciesName(m.nationalId), max: 10 }, level: { value: m.level, min: lim.levelMin || 1, max: lim.levelMax || 100 },
   nature: lim.hasNature ? { value: Number(m.natureId) || 0, options: NATURES.map((n, i) => [i, natureFx(i)]), locked: lim.natureEditable === false ? 'In Diamond, Pearl, Platinum, HeartGold and SoulSilver the nature is tied to the Pokémon’s personality value, so it can’t be changed safely.' : '' } : null,
   item: lim.hasItem ? { value: Number(m.itemId) || 0, options: [[0, 'No item'], ...[...items()].sort((a, b) => a[1].localeCompare(b[1]))] } : null,
   friendship: lim.hasFriendship ? { value: Number(m.friendship) || 0, max: 255 } : null,
   shiny: gb ? { value: !!m.shiny } : { value: !!m.shiny, locked: 'In this game shininess comes from the Pokémon’s personality value, which also sets its nature, ability and gender, so it can’t be switched here.' },
   moves: { values: [0, 1, 2, 3].map(i => Number(m.moves[i]) || 0), options: [[0, '— No move —'], ...[...moves()].sort((a, b) => a[1].localeCompare(b[1]))] },
   stats: { keys: statKeys, labels, ivMax: lim.ivMax, evMax: lim.evMax, evTotal: lim.evTotal || null, ivs: m.ivs, evs: m.evs, ivName: gb ? 'DV' : 'IV', evName: gb ? 'Stat exp.' : 'EV',
    derived: gb ? { HP: 'In Generation I and II games the HP value is worked out from the other four.' } : null },
   note: `${S.gen === 4 ? 'In Diamond, Pearl, Platinum, HeartGold and SoulSilver the IVs are tied to the Pokémon’s personality value. Changed IVs work in the game, but PKHeX will flag the Pokémon. ' : ''}${gb ? 'Shiny in Generation I and II comes from the DVs: switching it on sets Defense, Speed and Special to 10 (and Attack to a shiny value). ' : ''}Everything here works in the game. PKHeX flags a Pokémon if it ends up below the level it was caught at, or knows a move it couldn’t have learned by its level.`,
   save: `ClassicEditor.ui.save('${kind}')` });
 }
 function oldForm(m, kind, lim, gb, statKeys, statLabel, moveOpts) {
  return `<div class="editor">
    <div class="field"><label>Nickname</label><input id="ceNickname" value="${E(m.nickname || '')}" maxlength="12"></div>
    <div class="field"><label>Level</label><input id="ceLevel" type="number" min="1" max="100" value="${m.level}"></div>
    ${lim.hasItem ? `<div class="field"><label>Held item</label><select id="ceItem"><option value="0">None</option>${[...items()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => `<option value="${id}" ${id === Number(m.itemId) ? 'selected' : ''}>${E(n)}</option>`).join('')}</select></div>` : ''}
    ${lim.hasFriendship ? `<div class="field"><label>Friendship</label><input id="ceFriend" type="number" min="0" max="255" value="${Number(m.friendship) || 0}"></div>` : ''}
    ${lim.hasNature ? `<div class="field"><label>Nature</label><select id="ceNature" ${lim.natureEditable === false ? 'disabled data-lock="In Diamond, Pearl, Platinum, HeartGold and SoulSilver the nature is tied to the Pokémon’s personality value, so it can’t be changed safely."' : ''}>${NATURES.map((n, i) => `<option value="${i}" ${i === Number(m.natureId) ? 'selected' : ''}>${natureFx(i)}</option>`).join('')}</select></div>` : ''}
   </div>
   <h3>Moves</h3><div class="editor">${[0, 1, 2, 3].map(i => `<div class="field"><label>Move ${i + 1}</label><select id="ceMove${i}">${moveOpts(m.moves[i])}</select></div>`).join('')}</div>
   <h3>${gb ? 'DVs (0–15)' : 'IVs (0–31)'}</h3>${S.gen === 4 ? '<p class="muted-note">In Diamond, Pearl, Platinum, HeartGold and SoulSilver the IVs are tied to the Pokémon’s personality value. Changed IVs work in the game, but PKHeX will flag the Pokémon.</p>' : ''}<div class="editor">${statKeys.map(k => `<div class="field"><label>${statLabel(k)}</label><input id="ceIv${k}" type="number" min="0" max="${lim.ivMax}" value="${m.ivs[k]}" ${gb && k === 'HP' ? 'disabled data-lock="In Generation I and II games the HP value is worked out from the other four, so it can’t be set on its own."' : ''}></div>`).join('')}</div>
   <h3>${gb ? 'Stat experience (0–65535)' : 'EVs (0–255, 510 total)'}</h3><div class="editor">${statKeys.map(k => `<div class="field"><label>${statLabel(k)}</label><input id="ceEv${k}" type="number" min="0" max="${lim.evMax}" value="${m.evs[k]}"></div>`).join('')}</div>
   <p class="muted-note">Everything here works in the game. PKHeX flags a Pokémon if it ends up below the level it was caught at, or knows a move it couldn’t have learned by its level.</p>
`;
 }

 function moveHTML(m, kind) {
  if (!ed().move) return '';
  const v = view(), names = v.boxes.map((b, i) => [i + 1, (v.boxNames || [])[i] || 'Box ' + (i + 1), b.filter(Boolean).length, b.length]);
  return `<div class="ce-move"><button class="btn" type="button" onclick="ClassicEditor.ui.startMove('${kind}')">Move\u2026</button>${kind === 'box' ? `<button class="btn" type="button" onclick="ClassicEditor.ui.moveToParty()"${v.party.length >= 6 ? ' disabled' : ''}>Move to party</button>` : ''}<select aria-label="Move to a box" onchange="ClassicEditor.ui.moveToBox(this.value, '${kind}')"><option value="">Move to a box\u2026</option>${names.map(([n, t, c, cap]) => `<option value="${n}"${c >= cap ? ' disabled' : ''}>${E(t)} (${c}/${cap})</option>`).join('')}</select></div>`;
 }
 /* While moving: a banner on Party and PC Boxes, and the party row on the PC page so either can be the target. */
 function movingHTML(here) {
  if (!sel.moving) return '';
  const m = monAt(sel.moving), v = view();
  if (!m) { sel.moving = null; return ''; }
  const party = here === 'boxes' ? `<div class="ce-grid ce-party-row">${v.party.map((p, i) => tile(p, `ClassicEditor.ui.drop({party:${i + 1}})`, false, sel.moving.party === i + 1)).join('')}${v.party.length < 6 ? tile(null, `ClassicEditor.ui.drop({party:${v.party.length + 1}})`, false) : ''}</div>` : '';
  return `<div class="card ce-moving"><p><b>Moving ${E(m.nickname || speciesName(m.nationalId))}</b> from ${E(label(sel.moving))}. Tap where it should go. Tapping another Pok\u00e9mon swaps the two.</p><div class="row"><button class="btn" type="button" onclick="ClassicEditor.ui.cancelMove()">Cancel</button>${here === 'party' ? `<button class="btn" type="button" onclick="UI.go('boxes')">Open PC Boxes</button>` : `<button class="btn" type="button" onclick="UI.go('party')">Open Party</button>`}</div>${party}</div>`;
 }

 function trainerCard(v, n) {
  let t = null; try { t = ed().trainer && ed().trainer.view(S.bytes); } catch {}
  const kv = `<div class="ft-kv"><span>Trainer ID</span><b>${E(v.trainer.tid)}</b><span>Party</span><b>${v.party.length}</b><span>PC Pok\u00e9mon</span><b>${n}</b></div>`;
  if (!t) return `<div class="ft-kv"><span>Name</span><b>${E(v.trainer.name)}</b></div>${kv}${globalThis.TrainerProfiles ? TrainerProfiles.button() : ''}`;
  return `<div class="row g3-inline"><label>Name <input id="ceTrName" maxlength="${Number(t.maxName) || 7}" value="${E(t.name)}" aria-label="Trainer name"></label>${t.hasGender ? `<label>Player <select id="ceTrGender" aria-label="Player character"><option value="male"${t.gender === 'male' ? ' selected' : ''}>Boy</option><option value="female"${t.gender === 'female' ? ' selected' : ''}>Girl</option></select></label>` : ''}<button class="btn primary" type="button" onclick="ClassicEditor.ui.setTrainer()">Save trainer card</button>${globalThis.TrainerProfiles ? TrainerProfiles.button() : ''}</div>${kv}<p class="muted-note">Pok\u00e9mon you already caught keep the trainer name they were caught with, just as in the game. Your ID never changes, so they still count as yours.</p>`;
 }
 function boxNameInput(v) {
  let t = null; try { t = ed().trainer && ed().trainer.view(S.bytes); } catch {}
  if (!t || !t.boxNamesEditable) return '';
  return `<input class="g3-boxname" maxlength="${Number(t.maxBoxName) || 8}" value="${E((t.boxNames || [])[sel.box - 1] || '')}" aria-label="Box name" title="Rename this box" onchange="ClassicEditor.ui.renameBox(${sel.box}, this.value)">`;
 }

 /* Every evolution this Pokémon can do in this game, from the generation's module (GenNInspect.editor.evolutions). */
 function evolveHTML(m, kind) {
  if (!ed().evolutions || m.isEgg) return '';
  let list = []; try { list = ed().evolutions(S.bytes, kind === 'party' ? { party: sel.party } : { box: sel.box, slot: sel.slot }) || []; } catch { return ''; }
  if (!list.length) return '';
  const why = x => x.problem || x.reason || x.why || x.blocked || '';
  return `<h3>Evolve</h3><p class="muted-note">Trade evolutions work without a second player: this does exactly what the trade does in the game.</p><div class="ce-evo">${list.map(x => `<div class="ce-evo-row"><button class="btn${x.ready !== false ? ' primary' : ''}" type="button" onclick="ClassicEditor.ui.evolve('${kind}', ${Number(x.toSpecies)})" ${x.ready === false ? 'disabled' : ''}>Evolve into ${E(speciesName(x.toSpecies))}</button><small class="muted-note">${E(x.needs || '')}${x.ready === false && why(x) ? ` · ${E(why(x))}` : ''}</small></div>`).join('')}</div>`;
 }

 /* ---------- pages ---------- */
 const hero = (id, title, text) => { try { return pageHero(id, title, text, `<span class="pill verified">${E(view().game)}</span>`); } catch { return `<h1>${E(title)}</h1><p>${E(text)}</p>`; } };
 const bar = () => `<div class="card g3-bar"><span><b>${E(S.name)}</b> · ${E(view().game)}${pending() ? ` · <span class="pill">${pending()} change${pending() === 1 ? '' : 's'} not downloaded yet</span>` : S.changes.length ? ' · all changes downloaded' : ' · no changes yet'}</span><span class="g3-bar-btns"><button class="btn primary" type="button" onclick="ClassicEditor.ui.download()"${S.changes.length ? '' : ' disabled'}>Download edited save</button><button class="btn" type="button" onclick="UI.go('manager')">Save Manager</button></span></div>`;
 const tile = (m, onclick, on, lifted) => `<button type="button" class="ce-tile${on ? ' on' : ''}${lifted ? ' lifted' : ''}${m ? '' : ' empty'}" onclick="${onclick}">${m ? `${sprite(m)}<b>${E(m.nickname || speciesName(m.nationalId))}</b><small>${m.isEgg ? 'Egg' : `${String(m.nickname || '').toUpperCase() === String(speciesName(m.nationalId)).toUpperCase() ? '' : E(speciesName(m.nationalId)) + ' · '}Lv.${m.level}`}${m.shiny ? ' ★ shiny' : ''}</small>` : '<small>Empty</small>'}</button>`;
 const P = {};
 P.overview = () => { const v = view(), n = v.boxes.flat().filter(Boolean).length; return `${hero('overview', v.game, 'Your save is open. Edit your team and PC Pokémon, add new ones and download the edited save. Your original file is never changed.')}${bar()}
  <div class="widegrid"><div class="card"><h3 class="ce-trainer-h">Trainer</h3>${trainerCard(v, n)}</div>
  <div class="card"><h3>Pages for this save</h3><div class="row g3-inline">${[['party', 'Party'], ['boxes', 'PC Boxes'], ['creation', 'Pokémon Creation'], ['manager', 'Save Manager'], ['story', 'Story Progress'], ['converter', 'Transfer Hub'], ['cards', 'Card Import']].map(([r, t]) => `<button class="btn" type="button" onclick="UI.go('${r}')">${t}</button>`).join('')}</div></div></div>`; };
 P.party = () => { const v = view(), m = v.party[sel.party - 1]; return `${hero('party', 'Party', 'Pick a Pokémon to change its level, moves, IVs, EVs and more. Every change is checked before it is saved.')}${bar()}${movingHTML('party')}
  <div class="card"><div class="ce-grid">${v.party.map((p, i) => tile(p, `ClassicEditor.ui.pickParty(${i + 1})`, !sel.moving && sel.party === i + 1, sel.moving && sel.moving.party === i + 1)).join('')}${sel.moving && v.party.length < 6 ? tile(null, `ClassicEditor.ui.drop({party:${v.party.length + 1}})`, false) : ''}${v.party.length ? '' : '<p class="muted-note">Your party is empty.</p>'}</div></div>${m && !sel.moving ? form(m, 'party') : ''}`; };
 P.boxes = () => { const v = view(), box = v.boxes[sel.box - 1] || [], m = box[sel.slot - 1];
  return `${hero('boxes', 'PC Boxes', 'Browse every box. Pick a Pokémon to edit, move or release it.')}${bar()}${movingHTML('boxes')}
  <div class="card"><div class="row g3-boxhead"><button class="btn${sel.multi ? ' primary' : ''} ce-multi-btn" type="button" onclick="ClassicEditor.ui.multiToggle()">${sel.multi ? 'Done selecting' : 'Select several'}</button>${boxNameInput(v)}<select aria-label="Box" onchange="ClassicEditor.ui.pickBox(Number(this.value))">${v.boxes.map((b, i) => `<option value="${i + 1}" ${sel.box === i + 1 ? 'selected' : ''}>${E((v.boxNames || [])[i] || 'Box ' + (i + 1))} (${b.filter(Boolean).length})</option>`).join('')}</select></div>
  ${sharedBox(v, box)}</div>${sel.multi ? multiHTML(v) : sel.moving ? '' : m ? form(m, 'box') : '<p class="muted-note">Pick a Pokémon in this box.</p>'}`; };
 /* The PC box every editor shares (pc-box.js): wallpaper, ◀ ▶, drag and drop, the party row. */
 const monHTML = m => m ? sprite(m) : '';
 // Box wallpapers for Gen IV / V (5-hour loop, round 58; offsets from PKHeX, research round 57): one byte per box, in the
 // storage block (DP/Pt +0x121B4, HGSS +0x122D8) or at 0x3C4 (BW/B2W2). Wallpapers 0–15 share Gen III's themes and use its
 // art; the game-specific specials (16+) show the plain one. Gen I/II have no wallpapers.
 function wallArt(boxNo) {
  try {
   if (typeof wallpaperArtUrl !== 'function' || !S.bytes) return '';
   let at = -1;
   const p4 = globalThis.Gen4Inspect && S.mod === Gen4Inspect && Gen4Inspect.profile(S.bytes);
   if (p4 && p4.storage) at = p4.storage.base + ({ dp: 0xC100, pt: 0xCF2C, hgss: 0xF700 })[p4.id] + (p4.id === 'hgss' ? 0x122D8 : 0x121B4) + boxNo - 1;
   else if (globalThis.Gen5Inspect && S.mod === Gen5Inspect) at = 0x3C4 + boxNo - 1;
   if (at < 0 || at >= S.bytes.length) return '';
   const id = S.bytes[at]; return wallpaperArtUrl(id <= 15 ? id : 15);
  } catch { return ''; }
 }
 function sharedBox(v, box) {
  if (!globalThis.PcBox) return `<div class="ce-grid">${box.map((p, i) => tile(p, `ClassicEditor.ui.pickSlot(${i + 1})`, sel.slot === i + 1)).join('')}</div>`;
  const cell = (p, on, picked) => ({ html: monHTML(p), empty: !p, on, picked, label: p ? `${p.nickname || speciesName(p.nationalId)}${p.isEgg ? ' (Egg)' : ` Lv.${p.level}`}` : 'Empty' });
  return PcBox.html({ ed: 'classic', art: wallArt(sel.box), box: sel.box, boxCount: v.boxes.length, name: (v.boxNames || [])[sel.box - 1] || `Box ${sel.box}`, cols: box.length === 20 ? 5 : 6,
   slots: box.map((p, i) => cell(p, sel.multi ? false : sel.moving ? (sel.moving.box === sel.box && sel.moving.slot === i + 1) : sel.slot === i + 1, sel.multi ? sel.multi.has(`${sel.box}:${i + 1}`) : false)),
   party: v.party.map((p, i) => cell(p, sel.moving && sel.moving.party === i + 1, false)), noDrag: !ed().move || !!sel.multi,
   pick: 'ClassicEditor.ui.pickSlot({n})', pickParty: "ClassicEditor.ui.pickParty({n});UI.go('party')", go: 'ClassicEditor.ui.pickBox({b})' });
 }
 if (globalThis.MonInfo) MonInfo.use('classic', w => { // the info box (mon-info.js)
  const m = monAt(w); if (!m) return null; const gb = view().limits.ivMax <= 15;
  return { nickname: m.nickname, species: speciesName(m.nationalId), level: m.level, shiny: m.shiny, egg: m.isEgg, nature: m.natureId != null ? NATURES[m.natureId] : '', item: m.itemId ? (items().get(m.itemId) || '') : '', ot: m.otName || (m.ot && m.ot.name) || '',
   moves: (m.moves || []).map(id => id ? moveName(id) : ''), ivs: m.ivs, evs: m.evs, ivName: gb ? 'DVs' : 'IVs', evName: gb ? 'Stat exp.' : 'EVs', where: label(w) };
 });
 if (globalThis.PcBox) PcBox.use('classic', { move(from, to) { if (!ed().move) throw new Error('Moving Pokémon isn’t available for this game yet.'); const v = view(); if (to.party && to.party > v.party.length + 1) to = { party: v.party.length + 1 }; sel.moving = from; A.drop(to); } });
 function multiHTML(v) {
  const n = sel.multi.size, names = v.boxes.map((b, i) => [i + 1, (v.boxNames || [])[i] || 'Box ' + (i + 1), b.filter(Boolean).length, b.length]);
  return `<div class="card ce-multi"><h3>${n} selected</h3><p class="muted-note">Tap Pok\u00e9mon to add or remove them. You can switch boxes and keep going.</p><div class="ce-move"><button class="btn" type="button" onclick="ClassicEditor.ui.multiAll()">Select all in this box</button><button class="btn" type="button" onclick="ClassicEditor.ui.multiClear()" ${n ? '' : 'disabled'}>Clear</button></div><div class="ce-move">${ed().move ? `<select aria-label="Move the selected Pok\u00e9mon to a box" onchange="ClassicEditor.ui.multiMove(this.value)" ${n ? '' : 'disabled'}><option value="">Move them to a box\u2026</option>${names.map(([i, t, c, cap]) => `<option value="${i}"${c >= cap ? ' disabled' : ''}>${E(t)} (${c}/${cap})</option>`).join('')}</select>` : ''}<button class="btn danger" type="button" onclick="ClassicEditor.ui.multiRelease()" ${n ? '' : 'disabled'}>Release ${n || ''}</button></div></div>`;
 }
 const progressLevel = () => { try { const p = SaveProgress.of(S.bytes, S.name); return Math.max(1, Math.min(100, (p && p.level) || 5)); } catch { return 5; } };
 P.creation = () => { const list = Array.from({ length: maxSpecies() }, (_, i) => [i + 1, speciesName(i + 1)]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  return `${hero('creation', 'Pokémon Creation', 'Add a new Pokémon to your PC. It gets level-up moves for its level and you as its trainer.')}${bar()}
  <div class="card"><div class="editor"><div class="field"><label>Pokémon</label><select id="ceSpecies"><option value="">Choose…</option>${list.map(([id, n]) => `<option value="${id}">${E(n)} (#${id})</option>`).join('')}</select></div>
  <div class="field"><label>Level</label><input id="ceLevel" type="number" min="1" max="100" value="${progressLevel()}"></div><div class="field"><label>Nickname (optional)</label><input id="ceNick" maxlength="10"></div>
  <div class="field"><label><input id="ceShiny" type="checkbox"> Shiny</label></div></div>
  <label class="ce-legal"><input id="ceLegal" type="checkbox" checked> <b>Give it a real origin</b> <span class="muted-note">PKHeX builds it from an encounter this game really has (a wild catch, gift or egg) with you as its trainer, raises it to the level above, gives it the moves it would know by then, and checks it. The level starts at your save’s progress. The first time, PKHeX downloads into this browser (about 5 MB).</span></label>${globalThis.PKHeXCheck ? PKHeXCheck.choiceHTML() : ''}
  <button class="btn primary" type="button" onclick="ClassicEditor.ui.create()">Create Pokémon</button></div>`; };
 P.manager = () => `${hero('manager', 'Save Manager', 'Review your changes, step back one at a time, then download the edited save.')}
  <div class="card"><h3>${E(S.name)}</h3><p class="muted-note">${E(view().game)} · ${S.bytes.length.toLocaleString()} bytes</p>
   <div class="g3-actions"><button class="btn primary" type="button" onclick="ClassicEditor.ui.download()"${S.changes.length ? '' : ' disabled'}>Download edited save (.sav)</button><button class="btn" type="button" onclick="ClassicEditor.ui.undo()"${S.changes.length ? '' : ' disabled'}>Undo last change</button><button class="btn" type="button" onclick="ClassicEditor.ui.reset()"${S.changes.length ? '' : ' disabled'}>Undo all changes</button></div>
   <p class="muted-note">Downloads are named <b>${E(String(S.name).replace(/\.[^.]+$/, ''))}PEP</b> (your working copy) so they never replace your original.</p></div>
  <div class="card"><h3>Changes this session</h3>${S.changes.length ? `<ol class="g3-log">${S.changes.map(c => `<li>${E(c.text)} <small>${E(c.at)}</small></li>`).join('')}</ol>` : '<p class="muted-note">No changes yet.</p>'}${S.downloads.length ? `<p class="muted-note">Downloaded: ${S.downloads.map(E).join(', ')}</p>` : ''}</div>`;
 P.hex = () => {
  const b = S.bytes, start = Math.max(0, Math.min(b.length - 16, hex.off)) - (Math.max(0, Math.min(b.length - 16, hex.off)) % 16), end = Math.min(start + 1024, b.length);
  let out = ''; for (let a = start; a < end; a += 16) { const row = Array.from(b.slice(a, a + 16)), ch = row.some((v, i) => v !== S.input[a + i]); out += `<span${ch ? ' class="g3-hex-changed"' : ''}>${a.toString(16).padStart(6, '0')}  ${row.map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(47)}  ${E(row.map(x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join(''))}</span>\n`; }
  return `${hero('hex', 'Raw Hex Viewer', 'Read-only view of the file you would download. Rows you changed are highlighted.')}${bar()}
  <div class="ft-toolbar"><input class="ft-search" value="0x${start.toString(16)}" onchange="ClassicEditor.ui.hexJump(this.value)" aria-label="Hex offset"><button class="btn" type="button" onclick="ClassicEditor.ui.hexJump(${Math.max(0, start - 1024)})">Previous</button><button class="btn" type="button" onclick="ClassicEditor.ui.hexJump(${Math.min(b.length - 16, start + 1024)})">Next</button><button class="btn" type="button" onclick="ClassicEditor.ui.hexNextChange()">Next change</button></div><pre class="ft-hex">${out}</pre>`;
 };
 P.diagnostics = () => { let ok = '', v = null; try { S.mod.parse(S.bytes); v = view(); ok = '<div class="notice good">The file you would download reads back correctly and its checksums are right.</div>'; } catch (e) { ok = `<div class="notice warn">${E(e.message || e)}</div>`; }
  let diff = 0; for (let i = 0; i < S.bytes.length; i++) if (S.bytes[i] !== S.input[i]) diff++;
  return `${hero('diagnostics', 'Diagnostics', 'Whether the edited save is healthy.')}${bar()}${ok}<div class="card"><div class="ft-kv"><span>Game</span><b>${E(v ? v.game : S.profile)}</b><span>Format</span><b>${E(S.profile)}</b><span>Size</span><b>${S.bytes.length.toLocaleString()} bytes</b><span>Bytes changed</span><b>${diff}</b><span>Changes</span><b>${S.changes.length}</b><span>Party</span><b>${v ? v.party.length : '?'}</b><span>PC Pokémon</span><b>${v ? v.boxes.flat().filter(Boolean).length : '?'}</b></div></div>`; };
 P.inventory = () => {
  if (!ed().bag) return notYet('inventory');
  const b = bagView(), pk = b.pockets.find(p => p.id === sel.pocket) || b.pockets[0]; sel.pocket = pk.id;
  if (globalThis.BagPage) return `${hero('inventory', 'Inventory', 'Your bag, items stored in your PC, and your money.')}${bar()}${BagPage.html({ ed: 'classic', money: { value: b.money, max: b.moneyMax },
   pockets: b.pockets.map(p => ({ id: p.id, name: p.name, slots: p.slots, maxQty: p.maxQty, hasQty: p.hasQty !== false, items: p.items.map(r => ({ item: r.item, name: r.name, qty: r.qty })), allowed: p.allowed })), current: pk.id })}`;
  const tabs = b.pockets.map(p => `<button class="btn${p.id === pk.id ? ' primary' : ''}" type="button" onclick="ClassicEditor.ui.bagPocket('${E(p.id)}')">${E(p.name)} (${p.items.length})</button>`).join('');
  const qtyUI = r => pk.hasQty === false ? '' : `<div class="ft-qty"><button type="button" aria-label="One fewer" onclick="ClassicEditor.ui.bagSet('${E(pk.id)}',${r.item},${r.qty - 1})">−</button><b>${r.qty}</b><button type="button" aria-label="One more" onclick="ClassicEditor.ui.bagSet('${E(pk.id)}',${r.item},${Math.min(pk.maxQty, r.qty + 1)})">+</button></div>`;
  return `${hero('inventory', 'Inventory', 'Your bag, items stored in your PC, and your money.')}${bar()}
  <div class="card"><h3>Money</h3><div class="row"><input id="ceMoney" type="number" min="0" max="${b.moneyMax}" value="${b.money}" style="max-width:12rem" aria-label="Money"><button class="btn" type="button" onclick="ClassicEditor.ui.money()">Set money</button></div></div>
  <div class="card"><div class="row g3-inline">${tabs}</div><p class="muted-note">${E(pk.name)}: ${pk.items.length} of ${pk.slots} slots used${pk.hasQty === false ? '' : ` · up to ${pk.maxQty} each`}.</p>
   <div class="ft-item-grid">${pk.items.map(r => `<div class="ft-item-card"><div><b>${E(r.name)}</b><small>#${r.item}</small></div>${qtyUI(r)}<div class="row">${pk.hasQty === false ? '' : `<button class="btn" type="button" onclick="ClassicEditor.ui.bagSet('${E(pk.id)}',${r.item},${pk.maxQty})">Max</button>`}<button class="btn danger" type="button" onclick="ClassicEditor.ui.bagSet('${E(pk.id)}',${r.item},0)">Remove</button></div></div>`).join('') || '<div class="notice">This pocket is empty.</div>'}</div>
   <div class="row" style="margin-top:10px"><input id="ceBagItem" list="ceBagChoices" placeholder="Add an item…" style="max-width:16rem" aria-label="Item to add"><datalist id="ceBagChoices">${pk.allowed.map(a => `<option value="${E(a[1])}"></option>`).join('')}</datalist>${pk.hasQty === false ? '' : `<input id="ceBagQty" type="number" min="1" max="${pk.maxQty}" value="1" style="max-width:6rem" aria-label="How many">`}<button class="btn primary" type="button" onclick="ClassicEditor.ui.bagAdd('${E(pk.id)}')">Add / set</button></div></div>`;
 };
 const wOf = key => key[0] === 'p' ? { party: Number(key.slice(1)) } : (([b, sl]) => ({ box: Number(b), slot: Number(sl) }))(key.slice(1).split(':'));
 if (globalThis.TrainPage) TrainPage.use('classic', { // the Training page every editor shares (train-page.js)
  list() { const v = view(), out = [];
   v.party.forEach((m, i) => { if (m && !m.isEgg) out.push({ key: 'p' + (i + 1), html: sprite(m), name: m.nickname || speciesName(m.nationalId), line: `Lv.${m.level}`, where: `Party slot ${i + 1}` }); });
   v.boxes.forEach((bx, bi) => bx.forEach((m, si) => { if (m && !m.isEgg) out.push({ key: `b${bi + 1}:${si + 1}`, html: sprite(m), name: m.nickname || speciesName(m.nationalId), line: `Lv.${m.level}`, where: `${(v.boxNames || [])[bi] || 'Box ' + (bi + 1)}, slot ${si + 1}` }); }));
   return out; },
  mon(key) { const m = monAt(wOf(key)), lim = view().limits;
   return { nickname: m.nickname || speciesName(m.nationalId), level: m.level, natureId: Number(m.natureId) || 0, ivs: m.ivs, evs: m.evs, friendship: m.friendship,
    lim: { keys: KEYS, ivMax: lim.ivMax, evMax: lim.evMax, evTotal: lim.evTotal || null, hasNature: !!lim.hasNature, natureEditable: lim.natureEditable, natureWhy: 'In Diamond, Pearl, Platinum, HeartGold and SoulSilver the nature is tied to the Pokémon’s personality value, so it can’t be changed safely.', hasFriendship: !!lim.hasFriendship, level: true, natures: NATURES.map((n, i) => [i, natureFx(i)]) } }; },
  apply(key, ch) { const w = wOf(key), m = monAt(w), c = { ...ch };
   if (view().limits.ivMax <= 15 && c.ivs) c.ivs.HP = ((c.ivs.Atk & 1) << 3) | ((c.ivs.Def & 1) << 2) | ((c.ivs.Spe & 1) << 1) | (c.ivs.SpA & 1);
   const r = ed().edit(S.bytes, w, c); apply(r.bytes, `Training: ${m.nickname || speciesName(m.nationalId)} (${label(w)})`); },
  extra: key => `<div class="row"><button class="btn" type="button" onclick="${key[0] === 'p' ? `ClassicEditor.ui.pickParty(${Number(key.slice(1))});UI.go('party')` : `ClassicEditor.ui.pickBox(${Number(key.slice(1).split(':')[0])});ClassicEditor.ui.pickSlot(${Number(key.split(':')[1])});UI.go('boxes')`}">Full editor (evolve, moves…)</button></div>`
 });
 P.strength = () => globalThis.TrainPage ? `${hero('strength', 'Training', 'Pick a Pokémon and use a quick action. Each one is checked before it is saved.')}${bar()}${TrainPage.html('classic')}` : `${hero('strength', 'Training', 'Level, IVs, EVs and moves are changed from each Pokémon’s edit panel.')}${bar()}<div class="card"><p>Pick a Pokémon in <button class="btn" type="button" onclick="UI.go('party')">Party</button> or <button class="btn" type="button" onclick="UI.go('boxes')">PC Boxes</button> to change its level, moves, IVs and EVs.</p></div>`;
 const notYet = id => `${hero(id, 'Not available yet', 'This page works with Unbound and Gen III saves for now.')}${bar()}<div class="card"><div class="notice">This page isn't available for ${E(view().game)} yet. These are: <span class="g3-inline">${[['party', 'Party'], ['boxes', 'PC Boxes'], ['creation', 'Creation'], ['strength', 'Training'], ...(ed().bag ? [['inventory', 'Inventory']] : []), ['manager', 'Save Manager'], ['hex', 'Hex'], ['diagnostics', 'Diagnostics']].map(([r, t]) => `<button class="btn" type="button" onclick="UI.go('${r}')">${t}</button>`).join('')}</span></div></div>`;

 /* Battle Lab for Gen I / II / IV / V (5-hour loop, round 74; research round 73): the next gym (leader, type, level cap) from
    the badges in the save, each team member's types and level against the cap, how the gym's type hits it, and the attack
    types that hit two or more of the team hard. Types and the type chart from battle-data.js (Showdown data); Fairy didn't
    exist before Gen VI, so it's folded back (Fairy alone -> Normal, Fairy + another type -> the other type). */
 const GYMS = {
  kanto: [['Brock', 'Rock', 14], ['Misty', 'Water', 21], ['Lt. Surge', 'Electric', 24], ['Erika', 'Grass', 29], ['Koga', 'Poison', 43], ['Sabrina', 'Psychic', 43], ['Blaine', 'Fire', 47], ['Giovanni', 'Ground', 50]],
  yellow: [['Brock', 'Rock', 12], ['Misty', 'Water', 21], ['Lt. Surge', 'Electric', 28], ['Erika', 'Grass', 32], ['Koga', 'Poison', 50], ['Sabrina', 'Psychic', 50], ['Blaine', 'Fire', 54], ['Giovanni', 'Ground', 55]],
  johto: [['Falkner', 'Flying', 9], ['Bugsy', 'Bug', 16], ['Whitney', 'Normal', 20], ['Morty', 'Ghost', 25], ['Chuck', 'Fighting', 30], ['Jasmine', 'Steel', 35], ['Pryce', 'Ice', 31], ['Clair', 'Dragon', 40]],
  hgss: [['Falkner', 'Flying', 13], ['Bugsy', 'Bug', 17], ['Whitney', 'Normal', 19], ['Morty', 'Ghost', 25], ['Chuck', 'Fighting', 31], ['Jasmine', 'Steel', 35], ['Pryce', 'Ice', 34], ['Clair', 'Dragon', 41]],
  dp: [['Roark', 'Rock', 14], ['Gardenia', 'Grass', 22], ['Maylene', 'Fighting', 30], ['Crasher Wake', 'Water', 30], ['Fantina', 'Ghost', 36], ['Byron', 'Steel', 39], ['Candice', 'Ice', 42], ['Volkner', 'Electric', 49]],
  pt: [['Roark', 'Rock', 14], ['Gardenia', 'Grass', 22], ['Fantina', 'Ghost', 26], ['Maylene', 'Fighting', 32], ['Crasher Wake', 'Water', 37], ['Byron', 'Steel', 41], ['Candice', 'Ice', 44], ['Volkner', 'Electric', 50]],
  bw: [['Cilan, Chili or Cress', '', 14], ['Lenora', 'Normal', 20], ['Burgh', 'Bug', 23], ['Elesa', 'Electric', 27], ['Clay', 'Ground', 31], ['Skyla', 'Flying', 35], ['Brycen', 'Ice', 39], ['Drayden or Iris', 'Dragon', 43]],
  b2w2: [['Cheren', 'Normal', 13], ['Roxie', 'Poison', 18], ['Burgh', 'Bug', 24], ['Elesa', 'Electric', 30], ['Clay', 'Ground', 33], ['Skyla', 'Flying', 39], ['Drayden', 'Dragon', 48], ['Marlon', 'Water', 51]]
 };
 function gymSet() {
  const g = String(view().game || '').toLowerCase();
  if (/yellow/.test(g)) return GYMS.yellow; if (/red|blue|green/.test(g)) return GYMS.kanto;
  if (/heartgold|soulsilver/.test(g)) return GYMS.hgss; if (/gold|silver|crystal/.test(g)) return GYMS.johto;
  if (/platinum/.test(g)) return GYMS.pt; if (/diamond|pearl/.test(g)) return GYMS.dp;
  if (/black 2|white 2/.test(g)) return GYMS.b2w2; if (/black|white/.test(g)) return GYMS.bw; return null;
 }
 function typesOf(nat) {
  const BD = globalThis.BattleData; if (!BD) return [];
  const slug = String(speciesName(nat)).toLowerCase().replace(/\u2640/g, 'f').replace(/\u2642/g, 'm').replace(/[^a-z0-9]/g, '');
  let t = (BD.species[slug] || []).slice(); if (t.includes('Fairy')) { t = t.filter(x => x !== 'Fairy'); if (!t.length) t = ['Normal']; }
  return t;
 }
 const effOn = (atk, ts) => ts.reduce((m, t) => m * (((globalThis.BattleData.eff[atk] || {})[t]) ?? 1), 1);
 P.battle = () => {
  const v = view(), set = gymSet(), team = v.party.filter(Boolean).filter(m => !m.isEgg);
  let badges = null; try { if (ed().badges) { const m = ed().badges.view(S.bytes); badges = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => (m >> i) & 1).length; } } catch {}
  const next = set && badges != null && badges < 8 ? set[badges] : null;
  const chip = t => `<span class="pill">${E(t)}</span>`;
  const rows = team.map(m => { const ts = typesOf(m.nationalId), e = next && next[1] ? effOn(next[1], ts) : null, over = next && m.level > next[2];
   return `<tr><td>${sprite(m)} <b>${E(m.nickname || speciesName(m.nationalId))}</b>${m.nickname && String(m.nickname).toUpperCase() !== String(speciesName(m.nationalId)).toUpperCase() ? `<br><small>${E(speciesName(m.nationalId))}</small>` : ''}</td><td>${ts.map(chip).join(' ') || '-'}</td><td>Lv. ${m.level}${over ? ' <b class="ce-over">over the cap</b>' : ''}</td><td>${e == null ? '-' : e > 1 ? `<b class="ce-weak">weak x${e}</b>` : e === 0 ? '<span class="ce-res">immune</span>' : e < 1 ? `<span class="ce-res">resists x${e}</span>` : 'x1'}</td></tr>`; }).join('');
  const types = globalThis.BattleData ? BattleData.types.filter(t => t !== 'Fairy') : [];
  const weak = types.map(t => ({ t, n: team.filter(m => effOn(t, typesOf(m.nationalId)) > 1).length })).filter(x => x.n >= 2).sort((a, b) => b.n - a.n);
  const head = !set ? '<p class="muted-note">This game\u2019s gyms aren\u2019t known here.</p>' : badges == null ? '' : badges >= 8 ? '<p><b>All eight badges earned.</b> On to the Elite Four.</p>'
   : `<div class="card"><small class="muted-note">Next gym \u00b7 badge ${badges + 1} of 8</small><h3>${E(next[0])}${next[1] ? ` \u00b7 ${E(next[1])}` : ''}</h3><p>Level cap <b>Lv. ${next[2]}</b> (their strongest Pok\u00e9mon).</p></div>`;
  return `${hero('battle', 'Battle Lab', 'Your team against the next gym: types, levels and weak spots. Nothing in your save changes.')}${bar()}${head}
   <div class="card"><h3>Your team${next && next[1] ? ` against ${E(next[1])}` : ''}</h3><div class="rx-tablewrap"><table class="rx-table"><tr><th>Pok\u00e9mon</th><th>Types</th><th>Level</th><th>${next && next[1] ? `${E(next[1])} hits it` : 'Gym type'}</th></tr>${rows || '<tr><td colspan="4">No team yet.</td></tr>'}</table></div></div>
   <div class="card"><h3>Weak spots</h3>${weak.length ? `<p>${weak.map(x => `${chip(x.t)} hits ${x.n} of your team hard`).join(' \u00b7 ')}</p>` : '<p class="muted-note">No attack type hits two or more of your team super-effectively.</p>'}<p class="muted-note">Types as in today\u2019s games, with Fairy folded back for this generation.</p></div>`;
 };
 { const st = document.createElement('style'); st.textContent = '.ce-weak{color:#f87171}.ce-res{color:#4ade80}.ce-over{color:#f87171}'; document.head.appendChild(st); }
 const ROUTES = ['overview', 'party', 'boxes', 'creation', 'strength', 'inventory', 'battle', 'hex', 'manager', 'diagnostics'];
 for (const id of ROUTES) {
  const base = Views[id]; if (typeof base !== 'function') continue;
  Views[id] = function (...a) { if (!active()) return base.apply(this, a); try { return (P[id] || (() => notYet(id)))(); } catch (e) { return `<div class="card"><div class="notice warn">${E(e.message || e)}</div></div>`; } };
 }
 const render = UI.render;
 UI.render = function (...a) { const r = render.apply(this, a); if (active()) { const b = document.getElementById('saveBadge'); if (b) { b.textContent = S.changes.length ? `EDITED • ${S.changes.length}` : 'SAVE LOADED'; b.className = 'pill verified'; } } return r; };
 try { ProgramEvents.on('saveLoaded', () => { if (S.active && pending()) keepClassic(); S.active = false; }); } catch {}
 window.addEventListener('beforeunload', e => { if (S.active && pending()) { e.preventDefault(); e.returnValue = ''; } });

 // Save Files page: kept edits of these games.
 const main = document.getElementById('main');
 if (main) {
  let q = false;
  new MutationObserver(() => {
   if (q || document.body.dataset.route !== 'structure') return; q = true;
   requestAnimationFrame(() => {
    q = false; const list = shelf(), old = main.querySelector('#ceShelfCard');
    const html = `<div class="card" id="ceShelfCard"><h3>Kept edits (Gen I, II, IV, V)</h3>${list.length ? list.map(r => `<div class="lb-library-row"><div><b>${E(r.name)}</b><small>${E(r.game || '')} · ${(r.changes || []).length} change${(r.changes || []).length === 1 ? '' : 's'} · kept ${E(new Date(r.savedAt).toLocaleString())}</small></div><div class="row"><button class="btn primary" type="button" onclick="ClassicEditor.ui.openShelf(${E(JSON.stringify(r.name))})">Open with my edits</button><button class="btn" type="button" onclick="ClassicEditor.ui.forgetShelf(${E(JSON.stringify(r.name))})">Forget</button></div></div>`).join('') : '<p class="muted-note">When you switch away from one of these saves with changes you haven’t downloaded, they’re kept here.</p>'}</div>`;
    if (old) { if (old.outerHTML !== html) old.outerHTML = html; return; }
    const d = document.createElement('div'); d.innerHTML = html; const hero = main.querySelector('.page-hero, .hero, header');
    if (hero && hero.parentNode) hero.parentNode.insertBefore(d.firstChild, hero.nextSibling); else main.prepend(d.firstChild);
   });
  }).observe(main, { childList: true, subtree: true });
 }

 { const KANTO = ['Boulder', 'Cascade', 'Thunder', 'Rainbow', 'Soul', 'Marsh', 'Volcano', 'Earth'], JOHTO = ['Zephyr', 'Hive', 'Plain', 'Fog', 'Storm', 'Mineral', 'Glacier', 'Rising'];
   const SINNOH = ['Coal', 'Forest', 'Cobble', 'Fen', 'Relic', 'Mine', 'Icicle', 'Beacon'];
   const BW = ['Trio', 'Basic', 'Insect', 'Bolt', 'Quake', 'Jet', 'Freeze', 'Legend'], B2W2 = ['Basic', 'Toxic', 'Insect', 'Bolt', 'Quake', 'Jet', 'Legend', 'Wave'];
   const names = () => { if (globalThis.Gen5Inspect && S.mod === Gen5Inspect) { try { return Gen5Inspect.profile(S.bytes).id === 'bw' ? BW : B2W2; } catch { return BW; } } if (globalThis.Gen2Inspect && S.mod === Gen2Inspect) return JOHTO; if (globalThis.Gen4Inspect && S.mod === Gen4Inspect) { try { return Gen4Inspect.profile(S.bytes).id === 'hgss' ? JOHTO : SINNOH; } catch { return SINNOH; } } return KANTO; };
   globalThis.__ceBadgeNames = names;
   const base = typeof Views !== 'undefined' && Views.story;
   if (base) Views.story = function (...a) {
    const h = base.apply(this, a);
    let tc = ''; // the trainer card (name, gender), which the rebuilt Home no longer shows for these games (round 68)
    try { if (S.active && S.mod && S.mod.editor && S.mod.editor.trainer) { const v = view(), n = v.boxes.flat().filter(Boolean).length; tc = `<section class="card"><h3 class="ce-trainer-h">Trainer · ${E(S.name)}</h3>${trainerCard(v, n)}</section>`; } } catch {}
    if (tc && !(S.mod && S.mod.editor && S.mod.editor.badges)) return h + tc;
    try { if (!S.active || !S.mod || !S.mod.editor || !S.mod.editor.badges) return h; const m = ed().badges.view(S.bytes);
     const cards = names().map((n, i) => `<label class="ce-badge${(m >> i) & 1 ? ' on' : ''}"><input type="checkbox" ${(m >> i) & 1 ? 'checked' : ''} onchange="ClassicEditor._badge(${i}, this.checked)"><b>${n} Badge</b></label>`).join('');
     return h + tc + `<section class="card ce-badges"><h3>Badge case · ${S.name}</h3><p class="muted-note">Tick a badge to give it, untick to take it away. The game's checksum is fixed and nothing else in the save changes.</p><div class="ce-badge-grid">${cards}</div></section>`; } catch { return h; }
   };
   const st = document.createElement('style'); st.textContent = '.ce-badge-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.ce-badge{display:flex;gap:8px;align-items:center;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);cursor:pointer}.ce-badge.on{border-color:#ffcb05;background:rgba(255,203,5,.12)}'; document.head.appendChild(st); }
 globalThis.ClassicEditor = Object.freeze({
  supports, open, openArchive, close, ui: A,
  receiveGift(r) { if (!S.active) throw new Error('Open a save first.'); apply(r.bytes, `${r.via || 'Mystery Gift'}: ${r.name} (${r.encounter}) in Box ${r.box} slot ${r.slot}`); return { box: r.box, slot: r.slot }; },
  // badge case (round 60): games whose writer supports badges (Gen I so far); Story Progress shows it
  badges: Object.freeze({ get available() { return !!(S.active && S.mod && S.mod.editor && S.mod.editor.badges); }, view: () => ed().badges.view(S.bytes),
   set(mask, text) { try { const r = ed().badges.set(S.bytes, mask); apply(r.bytes, text || 'Badges changed'); return true; } catch (e) { try { UI.toast(e.message || String(e), true); } catch {} return false; } } }),
  dex: Object.freeze({ get available() { return !!(S.active && S.mod && S.mod.editor && S.mod.editor.dex); }, view: () => ed().dex.view(S.bytes), set: (seen, caught, text) => A.dexSet(seen, caught, text) }),
  _badge(i, on) { try { const KN = globalThis.__ceBadgeNames ? __ceBadgeNames() : []; const m = ed().badges.view(S.bytes), n = on ? m | (1 << i) : m & ~(1 << i); if (n === m) return; const ok = ClassicEditor.badges.set(n, `${KN[i]} Badge ${on ? 'given' : 'taken away'}`); if (ok && typeof UI !== 'undefined') UI.render(); } catch {} },
  get active() { return active(); }, get name() { return S.active ? S.name : ''; },
  unsaved() { if (!S.active || !pending()) return null; try { S.mod.parse(S.bytes); return S.bytes.slice(); } catch { return null; } }, get changes() { return S.changes.length; },
  _test: { S, sel, view: () => view(), keepClassic, shelf }
 });
})();
