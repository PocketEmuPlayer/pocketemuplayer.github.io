/* PKHeX's own legality check, run in this browser: pkhex/ holds PKHeX.Core (GPL-3.0, see third-party/) compiled to
 * WebAssembly. It is only downloaded (about 5 MB) the first time someone asks for a check, and runs in a hidden frame
 * that this page talks to by message. Nothing is uploaded. PKHeX covers the official games (Red to Scarlet/Violet);
 * it can't read Pokémon Unbound saves.
 * PKHeXCheck.check(bytes, name) -> { ok, game, checksums, mons: [{ where, species, nickname, level, legal, reasons }] }
 */
(() => {
 'use strict';
 let frame = null, ready = null, n = 0, warming = false;
 const waiting = new Map();
 addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || !e.data.pklegal) return;
  if (e.data.pklegal === 'ready' && ready) ready.resolve();
  if (e.data.pklegal === 'result') { const w = waiting.get(e.data.id); if (w) { waiting.delete(e.data.id); w(e.data.result); } }
 });
 function boot() {
  if (ready) return ready.promise;
  let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; });
  ready = { promise, resolve };
  frame = Object.assign(document.createElement('iframe'), { src: 'pkhex/index.html?v=13', title: 'PKHeX legality check', hidden: true });
  frame.setAttribute('aria-hidden', 'true'); frame.style.display = 'none';
  document.body.appendChild(frame);
  setTimeout(() => reject(new Error('PKHeX took too long to start. Check your connection and try again.')), 120000);
  if (!warming && globalThis.Loading) Loading.task('Loading PKHeX', promise, 'The legality checker, first time only (about 5 MB).');
  return promise;
 }
 const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
 async function check(bytes, name) {
  await boot();
  const id = ++n;
  return new Promise(ok => { waiting.set(id, ok); frame.contentWindow.postMessage({ pklegalCheck: { id, b64: b64(new Uint8Array(bytes)), name } }, location.origin); });
 }
 /* The open save's current bytes (with edits), or null with the reason. */
 function openSave() {
  try { if (typeof state !== 'undefined' && state && state.raw) return { unsupported: 'PKHeX can’t read Pokémon Unbound saves (Unbound is a ROM hack with its own save layout). Passports and the site’s own checks still cover it.' }; } catch {}
  if (globalThis.Gen3Editor && Gen3Editor.active) return { bytes: Gen3Editor._test.build(), name: Gen3Editor.name };
  if (globalThis.ClassicEditor && ClassicEditor.active) return { bytes: ClassicEditor._test.S.bytes, name: ClassicEditor.name };
  return null;
 }
 /* A Pokémon with a real origin: PKHeX picks an encounter this game has for the species (your own catch, gift or
    egg first; trades and events last), builds it for the save's trainer, checks it and puts it in the first empty PC
    slot. Returns { ok, bytes, box, slot, level, encounter, shiny } or { ok:false, error }. */
 /* level: the level wanted (the save's progress level by default). The Pokémon comes from an encounter at or below it
    and is raised to it, which stays legal. If every encounter in the game is higher, the remembered choice decides:
    'legal' (default) keeps it legal at the encounter's level; 'mine' uses the wanted level and PKHeX will flag it. */
 async function make(bytes, name, species, shiny, level) {
  await boot();
  const r = await frame.contentWindow.DotNet.invokeMethodAsync('PkLegal', 'Make', b64(new Uint8Array(bytes)), name || 'save.sav', Number(species) | 0, !!shiny, Number(level) | 0, abovePref() === 'mine');
  const o = JSON.parse(r);
  if (o.ok) o.bytes = Uint8Array.from(atob(o.b64), c => c.charCodeAt(0));
  return o;
 }
 /* Mystery Gift: the official events PKHeX knows for this save's game, and receiving one (or a gift file). */
 async function events(bytes, name) {
  await boot();
  return JSON.parse(await frame.contentWindow.DotNet.invokeMethodAsync('PkLegal', 'Events', b64(new Uint8Array(bytes)), name || 'save.sav'));
 }
 async function gift(bytes, name, pick) {
  await boot();
  const r = JSON.parse(await frame.contentWindow.DotNet.invokeMethodAsync('PkLegal', 'Gift', b64(new Uint8Array(bytes)), name || 'save.sav', pick.file ? -1 : Number(pick.index), pick.file ? b64(new Uint8Array(pick.file.bytes)) : '', pick.file ? pick.file.name : ''));
  if (r.ok) r.bytes = Uint8Array.from(atob(r.b64), c => c.charCodeAt(0));
  return r;
 }
 /* Single Pokémon files (.pk3, .pk4 ...) and gift files (.pgt, .pcd, .pgf, .wc6 ...): read, put into the save, write.
    Files out come back as { b64, fileName }; save(file) downloads one. */
 const call = async (m, ...a) => { await boot(); return JSON.parse(await frame.contentWindow.DotNet.invokeMethodAsync('PkLegal', m, ...a)); };
 const readFile = f => call('ReadFile', b64(new Uint8Array(f.bytes)), f.name);
 async function importPk(bytes, name, f) { const r = await call('ImportPk', b64(new Uint8Array(bytes)), name || 'save.sav', b64(new Uint8Array(f.bytes)), f.name); if (r.ok) r.bytes = Uint8Array.from(atob(r.b64), c => c.charCodeAt(0)); return r; }
 const exportPk = (bytes, name, where) => call('ExportPk', b64(new Uint8Array(bytes)), name || 'save.sav', where);
 const giftFile = (bytes, name, index) => call('GiftFile', b64(new Uint8Array(bytes)), name || 'save.sav', Number(index) | 0);
 const saveGifts = (bytes, name) => call('SaveGifts', b64(new Uint8Array(bytes)), name || 'save.sav');
 async function showdown(bytes, name, text) { const r = await call('Showdown', b64(new Uint8Array(bytes)), name || 'save.sav', String(text || '')); if (r.ok && r.b64) r.bytes = Uint8Array.from(atob(r.b64), c => c.charCodeAt(0)); return r; }
 /* Bag and held items (Mega Stones included) for X/Y, ORAS, Sun/Moon, Ultra Sun/Moon and Let's Go (gen67-items.js).
    items -> { ok, game, pouches:[{type,name,max,slots,items:[{id,count}],legal:[id]}], held:[id], canHold, mons:[{where,
    species,name,nickname,level,egg,item,stones:[id]}], megas:[{item,itemName,species,name,form}], names:{id:name}, money, maxMoney }
    setItems(bytes, name, { bag?:[{type,items:[{id,count}]}], held?:[{where,item}], money? }) -> { ok, bytes, notes } */
 const items = (bytes, name) => call('Items', b64(new Uint8Array(bytes)), name || 'save.sav');
 async function setItems(bytes, name, change) { const r = await call('SetItems', b64(new Uint8Array(bytes)), name || 'save.sav', JSON.stringify(change)); if (r.ok) r.bytes = Uint8Array.from(atob(r.b64), c => c.charCodeAt(0)); return r; }
 const giftToPk = (f, save) => call('GiftToPk', b64(new Uint8Array(f.bytes)), f.name, save ? b64(new Uint8Array(save.bytes)) : '', save ? save.name : '');
 function save(file) {
  const u = Uint8Array.from(atob(file.b64), c => c.charCodeAt(0));
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([u], { type: 'application/octet-stream' })), download: file.fileName });
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
 }
 const PREF = 'pssl-real-origin-above';
 function abovePref(v) { try { if (v) localStorage.setItem(PREF, v); return localStorage.getItem(PREF) || 'legal'; } catch { return v || 'legal'; } }
 /* One sentence about what was made, e.g. "caught wild at Lv.3, now Lv.25". */
 function describe(r, speciesName) {
  const how = /Egg/.test(r.encounter) ? 'hatched from an Egg' : /Wild|Grass|Surf|Fish|Rock|Encounter \(/.test(r.encounter) ? 'caught in the wild' : /Static|Gift/.test(r.encounter) ? 'received or met in the game' : /Trade/.test(r.encounter) ? 'from an in-game trade' : /Event|Gift \(/.test(r.encounter) ? 'from an event' : 'from a real encounter';
  let s = r.metLevel ? `${speciesName}: ${how} at Lv.${r.metLevel}${r.level !== r.metLevel ? `, now Lv.${r.level}` : ''}` : `${speciesName}: ${how}, now Lv.${r.level}`; // Gen I/II don't record a met level
  if (r.above) s += `. Its lowest level in this game is Lv.${r.lowest}, above the Lv.${r.target} you asked for, so it stays legal at Lv.${r.level}`;
  if (!r.legal) s += `. Made at Lv.${r.level} as you chose: it works in the game, but PKHeX will flag it`;
  return s + '.';
 }
 /* The shared control: the level hint and what to do when every encounter is higher. */
 function choiceHTML() {
  const p = abovePref();
  return `<span class="ce-above">If this game only has it above that level: <label><input type="radio" name="ceAbove" value="legal" ${p === 'legal' ? 'checked' : ''} onchange="PKHeXCheck.abovePref('legal')"> keep it legal at its lowest level</label> <label><input type="radio" name="ceAbove" value="mine" ${p === 'mine' ? 'checked' : ''} onchange="PKHeXCheck.abovePref('mine')"> use my level anyway (works in the game, PKHeX will flag it)</label></span>`;
 }
 // started early, unseen (loader.js after a first visit), so the first check doesn't wait
 function warm() { if (ready) return; warming = true; boot().catch(() => { ready = null; }); warming = false; }
 globalThis.PKHeXCheck = Object.freeze({ warm, check, make, events, gift, readFile, importPk, exportPk, giftFile, saveGifts, giftToPk, showdown, items, setItems, save, openSave, describe, abovePref, choiceHTML, started: () => !!ready });
})();
