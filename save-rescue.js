/* save-rescue.js — Save Rescue (new page): rebuild a damaged Ruby / Sapphire / Emerald / FireRed / LeafGreen save.
 *
 * A Gen III save keeps two copies of 14 parts ("sections"): trainer, the world (party, bag, flags…), and the PC boxes.
 * Each part has its own checksum. The game gives up ("The save file is corrupted. The previous save file will be
 * loaded." / "save data was erased") when a copy has a broken part. Here every part is taken from the newest copy
 * where it is intact, otherwise from the older copy, and only as a last resort from a brand-new game of the same
 * version (New Save templates). The result is written as a clean save (both copies identical, the newest marked
 * newest), read back with the site's own reader, and the page says exactly where every part came from.
 * The original file is never changed.
 */
(() => {
 'use strict';
 const routes = globalThis.PxRoutes;
 if (!routes || typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
 const w16 = (b, o, v) => { b[o] = v & 255; b[o + 1] = v >>> 8 & 255; }, w32 = (b, o, v) => { b[o] = v & 255; b[o + 1] = v >>> 8 & 255; b[o + 2] = v >>> 16 & 255; b[o + 3] = v >>> 24 & 255; };
 const SIG = 0x08012025, SECT = 0x1000;
 /* Bytes covered by each part's checksum, per game family (pret: SaveBlock2/SaveBlock1/PokemonStorage sizes). */
 const LEN = {
  emerald: [0xF2C, 0xF80, 0xF80, 0xF80, 0xF08, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0x7D0],
  frlg: [0xF24, 0xF80, 0xF80, 0xF80, 0xEE8, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0x7D0],
  rs: [0x890, 0xF80, 0xF80, 0xF80, 0xC40, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0xF80, 0x7D0]
 };
 const PART = id => id === 0 ? 'Trainer (name, ID, play time, Pokédex)' : id <= 4 ? `World ${id} of 4 (party, bag, money, story flags)` : `PC boxes, part ${id - 4} of 9`;
 const GAME_FAMILY = { ruby: 'rs', sapphire: 'rs', emerald: 'emerald', firered: 'frlg', leafgreen: 'frlg' };
 function cksum(b, o, n) { let s = 0; for (let i = 0; i < n; i += 4) s = (s + u32(b, o + i)) >>> 0; return ((s >>> 16) + (s & 0xffff)) & 0xffff; }

 /* Every sector of both copies: which part it holds, its save counter, and whether its checksum is right. */
 function analyze(bytes, family) {
  const b = bytes.subarray(0, Math.min(bytes.length, 0x20000)), sectors = [];
  for (let s = 0; s < 28 && (s + 1) * SECT <= b.length; s++) {
   const o = s * SECT, sig = u32(b, o + 0xff8) === SIG, id = u16(b, o + 0xff4), counter = u32(b, o + 0xffc);
   let fam = family, valid = false;
   if (sig && id < 14) {
    const fams = family ? [family] : Object.keys(LEN);
    for (const f of fams) if (cksum(b, o, LEN[f][id]) === u16(b, o + 0xff6)) { valid = true; fam = f; break; }
   }
   sectors.push({ s, slot: s < 14 ? 'A' : 'B', sig, id: sig ? id : null, counter, valid, fam });
  }
  // Which game family: the one the valid trainer / world-4 parts agree on.
  const votes = {}; for (const x of sectors) if (x.valid && (x.id === 0 || x.id === 4)) votes[x.fam] = (votes[x.fam] || 0) + 1;
  const famGuess = family || Object.keys(votes).sort((a, z) => votes[z] - votes[a])[0] || null;
  const newest = Math.max(0, ...sectors.filter(x => x.valid).map(x => x.counter));
  const parts = [];
  for (let id = 0; id < 14; id++) {
   const c = sectors.filter(x => x.valid && x.id === id && (!famGuess || x.fam === famGuess)).sort((a, z) => ((z.counter - a.counter) | 0));
   parts.push({ id, name: PART(id), pick: c[0] || null, from: !c[0] ? 'missing' : c[0].counter === newest ? 'newest' : 'older' });
  }
  const counters = [...new Set(sectors.filter(x => x.valid).map(x => x.counter))].sort((x, y) => (y - x) | 0);
  const olderCounter = counters.length > 1 ? counters[1] : null;
  const olderParts = olderCounter == null ? [] : Array.from({ length: 14 }, (_, id) => sectors.find(x => x.valid && x.id === id && x.counter === olderCounter && (!famGuess || x.fam === famGuess)) || null);
  const olderComplete = olderParts.length === 14 && olderParts.every(Boolean);
  return { sectors, parts, family: famGuess, newest, olderCounter, olderParts: olderComplete ? olderParts : null, healthy: parts.every(p => p.from === 'newest') && sectors.filter(x => x.valid).length >= 28 };
 }

 /* When the trainer part is lost: the player's name and IDs are still written in every Pokémon they caught (OT), so the
    most common original trainer among the intact PC and party Pokémon is the player. */
 function owner(bytes, a) {
  const votes = new Map();
  try {
   const T = Gen3Editor._test, rec = r => { const d = T.decrypt(r); if (!d || !d.ok) return; const ot = u32(d.plain, 4), name = Gen3Classic.decode(d.plain.slice(0x14, 0x1b), d.plain[0x12] || 2); if (!name) return; const k = ot + '|' + name; votes.set(k, (votes.get(k) || 0) + 1); };
   const store = new Uint8Array(9 * 0xf80); for (let id = 5; id <= 13; id++) { const p = a.parts[id].pick; if (p) store.set(bytes.subarray(p.s * SECT, p.s * SECT + 0xf80).slice(0, id === 13 ? 0x7d0 : 0xf80), (id - 5) * 0xf80); }
   for (let i = 0; i < 420; i++) { const o = 4 + i * 80; if (store.subarray(o, o + 80).some(Boolean)) rec(store.slice(o, o + 80)); }
  } catch {}
  const best = [...votes].sort((x, y) => y[1] - x[1])[0];
  if (!best) return { name: 'RESCUE', tid: 0, sid: 0 };
  const [ot, name] = best[0].split('|'), id = Number(ot) >>> 0;
  return { name: name.slice(0, 7), tid: id & 0xffff, sid: id >>> 16 };
 }
 /* Rebuild: newest intact part > older intact part > the same part of a brand-new game (gameId: 'emerald', 'firered'...). */
 async function rebuild(bytes, gameId, opts) {
  const family = GAME_FAMILY[gameId]; if (!family) throw new Error('Choose which game this save is from.');
  const a = analyze(bytes, family);
  if (opts && opts.older) {
   if (!a.olderParts) throw new Error('This save has no complete earlier copy to go back to.');
   a.parts = a.parts.map((p, id) => ({ ...p, pick: a.olderParts[id], from: 'previous' }));
  }
  const missing = a.parts.filter(p => !p.pick);
  let tpl = null;
  if (missing.length) {
   if (!globalThis.NewSave) throw new Error('New Save isn’t loaded, so missing parts can’t be replaced.');
   tpl = await NewSave.make(gameId, missing.some(p => p.id === 0) ? owner(bytes, a) : { name: 'RESCUE', tid: 0, sid: 0 });
  }
  const t = tpl ? analyze(tpl, family) : null;
  const out = new Uint8Array(0x20000).fill(0xff);
  out.set(bytes.subarray(0x1c000, Math.min(bytes.length, 0x20000)), 0x1c000); // Hall of Fame and extra data (not part of the two copies)
  const counter = (a.newest + 1) >>> 0, report = [];
  for (const p of a.parts) {
   let srcBytes = bytes, sec = p.pick, from = p.from;
   if (!sec) { sec = t.parts[p.id].pick; srcBytes = tpl; from = 'new game'; if (!sec) throw new Error(`Part ${p.id} couldn’t be rebuilt.`); }
   for (const slot of [0, 1]) {
    const o = (slot * 14 + p.id) * SECT;
    out.set(srcBytes.subarray(sec.s * SECT, sec.s * SECT + 0xff4), o);
    w16(out, o + 0xff4, p.id); w16(out, o + 0xff6, cksum(out, o, LEN[family][p.id])); w32(out, o + 0xff8, SIG);
    w32(out, o + 0xffc, slot === 0 ? counter : (counter - 1) >>> 0);
   }
   report.push({ id: p.id, name: p.name, from });
  }
  // Read it back the way the site (and the game) will.
  const info = globalThis.SaveSniff ? SaveSniff.identify(out) : null;
  if (globalThis.Gen3Compat) Gen3Compat.parse(out, gameId === 'firered' || gameId === 'leafgreen' ? gameId : gameId);
  if (bytes.length > 0x20000) { const full = new Uint8Array(bytes.length); full.set(out); full.set(bytes.subarray(0x20000), 0x20000); return { bytes: full, report, info }; }
  return { bytes: out, report, info };
 }

 /* ---------- page ---------- */
 const ui = { name: '', bytes: null, an: null, game: '', result: null, busy: false };
 routes.rescue = { name: 'Save Rescue', group: 'Advanced', desc: 'Rebuild a damaged Ruby, Sapphire, Emerald, FireRed or LeafGreen save.', mode: 'Repair', icon: 'spark', steps: [['Choose the damaged save', 'The original file is never changed.'], ['See what’s intact', 'Every part of the save is checked.'], ['Rebuild and download', 'The newest intact copy of each part is used.']], related: ['diagnostics', 'structure'] };
 const FROM = { previous: ['From the previous save', 'moved'], newest: ['Intact (newest save)', 'found'], older: ['From the backup copy (older save)', 'changed'], missing: ['Damaged in both copies', 'made'], 'new game': ['Replaced from a new game', 'made'] };
 Views.rescue = function () {
  let hero = ''; try { hero = pageHero('rescue', 'Save Rescue', 'Rebuild a damaged Gen III save from the parts that are still intact.'); } catch {}
  const pick = `<div class="card"><div class="row"><button class="btn primary" type="button" onclick="SaveRescue.choose()">Choose a damaged save</button>${ui.name ? `<span class="muted-note">${E(ui.name)}</span>` : ''}</div><p class="muted-note">For Ruby, Sapphire, Emerald, FireRed and LeafGreen. Use this when the game says the save is corrupted or was erased, or when the site can’t open your save. Your original file is never changed.</p></div>`;
  if (!ui.an) return hero + pick;
  const a = ui.an, cnt = k => a.parts.filter(p => p.from === k).length;
  const games = [['emerald', 'Emerald'], ['firered', 'FireRed'], ['leafgreen', 'LeafGreen'], ['ruby', 'Ruby'], ['sapphire', 'Sapphire']].filter(([id]) => !a.family || GAME_FAMILY[id] === a.family);
  const rows = (ui.result ? ui.result.report : a.parts).map(p => { const [label, cls] = FROM[p.from]; return `<div class="pp-row"><div class="pp-head"><span class="pp-pill pp-${cls}">${E(label)}</span><b>${E(p.name)}</b><small>Part ${p.id}</small></div></div>`; }).join('');
  const summary = a.healthy ? '<div class="notice good">Every part of this save is intact. It doesn’t need rescuing.</div>'
   : `<div class="notice ${cnt('missing') ? 'warn' : ''}">${cnt('newest')} of 14 parts are intact in the newest save, ${cnt('older')} come from the older backup copy${cnt('missing') ? `, and ${cnt('missing')} are damaged in both copies and would be replaced with the same part of a brand-new game` : ''}.${cnt('older') ? ' Parts from the backup copy are from your previous save, so anything done just before it may be missing.' : ''}${a.parts.some(p => p.from === 'missing' && p.id >= 5) ? ' A replaced PC part means the Pokémon stored in that part of the boxes are lost.' : ''}${a.parts.some(p => p.from === 'missing' && p.id === 0) ? ' The trainer part is rebuilt with your name and ID read from your own Pokémon, so they still count as yours; your play time and Pokédex start over.' : ''}</div>`;
  return `${hero}${pick}<div class="card"><h3>${E(ui.name)}</h3>${summary}
   ${a.healthy ? '' : `<div class="row" style="margin:8px 0"><label>Game <select id="srGame" onchange="SaveRescue.game(this.value)">${games.map(([id, n]) => `<option value="${id}" ${ui.game === id ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button class="btn primary" type="button" onclick="SaveRescue.run()" ${ui.busy ? 'disabled' : ''}>${ui.result ? 'Download again' : 'Rebuild and download'}</button></div>`}
   <div class="pp-list">${rows}</div></div>${a.olderParts ? `<div class="card"><h3>Go back to your previous save</h3><p>The game keeps the save before your last one as a backup, and here it is complete. Going back undoes everything since that earlier save, like loading an older save file. Your original file is unchanged.</p><div class="row"><button class="btn" type="button" onclick="SaveRescue.previous()" ${ui.busy ? 'disabled' : ''}>Download the previous save</button></div></div>` : ''}`;
 };
 function save(bytes, name) {
  const m = String(name).match(/^(.*?)(\.[^.]*)?$/), file = `${m[1]}_rescued${m[2] || '.sav'}`;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })), el = Object.assign(document.createElement('a'), { href: url, download: file });
  document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); return file;
 }
 globalThis.SaveRescue = Object.freeze({
  analyze, rebuild,
  choose() {
   const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.sav,.srm,.sa1,.fla,.dat,*/*' });
   input.onchange = async () => { const f = input.files[0]; if (!f) return; SaveRescue.load(new Uint8Array(await f.arrayBuffer()), f.name); };
   input.click();
  },
  load(bytes, name) {
   if (bytes.length < 0x1c000) return toast(`${name} is too small to be a Ruby, Sapphire, Emerald, FireRed or LeafGreen save.`, true);
   ui.name = name; ui.bytes = bytes; ui.an = analyze(bytes); ui.result = null;
   ui.game = ({ emerald: 'emerald', frlg: 'firered', rs: 'ruby' })[ui.an.family] || 'emerald';
   if (!ui.an.sectors.some(x => x.valid)) { ui.an = null; return toast(`Nothing in ${name} reads as a Gen III save: no part has a valid checksum. It may be empty or from another game.`, true); }
   try { UI.go('rescue'); } catch {} UI.render();
  },
  game(v) { ui.game = v; ui.result = null; UI.render(); },
  async previous() {
   ui.busy = true; UI.render();
   try { const r = await rebuild(ui.bytes, ui.game, { older: true }), m = String(ui.name).match(/^(.*?)(\.[^.]*)?$/), file = `${m[1]}_previous${m[2] || '.sav'}`;
    const url = URL.createObjectURL(new Blob([r.bytes], { type: 'application/octet-stream' })), el = Object.assign(document.createElement('a'), { href: url, download: file });
    document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(`Saved ${file}: your save from before the last time you saved. Your original file is unchanged.`); }
   catch (e) { toast(`Couldn\u2019t go back: ${e.message || e}`, true); }
   ui.busy = false; UI.render();
  },
  async run() {
   ui.busy = true; UI.render();
   try { ui.result = await rebuild(ui.bytes, ui.game); const file = save(ui.result.bytes, ui.name); toast(`Saved ${file}. Open it in your emulator or on the site. Your original file is unchanged.`); }
   catch (e) { toast(`The save couldn’t be rebuilt: ${e.message || e}`, true); }
   ui.busy = false; UI.render();
  }
 });
})();
