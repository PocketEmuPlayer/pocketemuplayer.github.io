/* Save identification guard.
 * Identifies what a loaded file actually is (blank, vanilla Gen III game, or Unbound)
 * before the Unbound editor or the Transfer Hub guesses.
 *  - Blank saves (never written by the game) get a clear message instead of
 *    "Unsupported save container" / "No current adapter could decode".
 *  - Vanilla FireRed / LeafGreen / Ruby / Sapphire / Emerald saves are no longer loaded
 *    into the Unbound editor (which showed "Pokémon Unbound • INTEGRITY FAIL").
 *  - Transfer Hub auto-detect uses the SharkPort game code and the Gen III section
 *    signature, so vanilla saves are no longer labelled "Pokémon Unbound" on a tie.
 *  - SharkPort (.sps) files can be unwrapped to a raw 128 KiB .sav for emulators.
 */
(() => {
 'use strict';
 const VANILLA_SIG = 0x08012025, UNBOUND_SIG = 0x01121999;
 const CODES = { BPRE: 'firered', BPGE: 'leafgreen', BPEE: 'emerald', AXVE: 'ruby', AXPE: 'sapphire' };
 const GEN3_KIND = { rs: ['ruby', 'sapphire'], frlg: ['firered', 'leafgreen'], emerald: ['emerald'] };
 const gameLabel = info => NAMES[info.game] || (info.gen3 === 'rs' ? 'Pokémon Ruby or Sapphire' : info.gen3 === 'frlg' ? 'Pokémon FireRed or LeafGreen' : 'mainline Gen III (Ruby, Sapphire, Emerald, FireRed or LeafGreen)');
 const NAMES = { firered: 'Pokémon FireRed', leafgreen: 'Pokémon LeafGreen', emerald: 'Pokémon Emerald', ruby: 'Pokémon Ruby', sapphire: 'Pokémon Sapphire', unbound: 'Pokémon Unbound' };
 const u32 = (b, p) => (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0;
 const ascii = (b, p, n) => String.fromCharCode(...b.subarray(p, p + n)).replace(/\0+$/, '');

 /* SharkPort layout: u32 13, "SharkPortSave", u32 platform, then three length-prefixed
    strings (title, date, notes), u32 payload length, payload = 28-byte GBA header + save, u32 checksum. */
 function unwrapSharkPort(b) {
  if (b.length < 32 || ascii(b, 4, 13) !== 'SharkPortSave') return null;
  let p = 21;
  for (let i = 0; i < 3; i++) { const n = u32(b, p); p += 4 + n; if (p > b.length) return null; }
  const len = u32(b, p); p += 4;
  if (len < 28 || p + len > b.length) return null;
  return { code: ascii(b, p + 12, 4), title: ascii(b, p, 12), raw: b.slice(p + 28, p + len) };
 }

 function isRadicalRed(body) {
  const newest = {};
  for (let s = 0; s * 0x1000 + 0x1000 <= Math.min(body.length, 0x1c000); s++) {
   const o = s * 0x1000; if (u32(body, o + 0xff8) !== VANILLA_SIG) continue;
   const id = body[o + 0xff4] | body[o + 0xff5] << 8, n = u32(body, o + 0xffc);
   if (id < 14 && (!newest[id] || n > newest[id].n)) newest[id] = { o, n };
  }
  if (!newest[1] || !newest[4]) return false;
  const sum = (o, len) => { let t = 0; for (let i = 0; i < len; i += 4) t = (t + u32(body, o + i)) >>> 0; return ((t >>> 16) + (t & 0xffff)) & 0xffff; };
  const ok = (id, len) => sum(newest[id].o, len) === (body[newest[id].o + 0xff6] | body[newest[id].o + 0xff7] << 8);
  if (!ok(1, 0xff0) || !ok(4, 0xd98)) return false;
  if (!ok(1, 0xf80) && !ok(4, 0xee8) && !ok(4, 0xf08) && !ok(4, 0xc40)) return true;
  return 'maybe'; // early in a Radical Red game its extra bytes are still blank: the file alone can't tell it from FireRed
 }
 /* "maybe" saves: the game they came from decides (Play knows it). Remembered per trainer (name + ID in section 0),
    which edits don't change, in this browser. */
 const HINT_KEY = 'pssl-save-hints';
 function trainerKey(body) {
  let best = null;
  for (let s = 0; s * 0x1000 + 0x1000 <= Math.min(body.length, 0x1c000); s++) { const o = s * 0x1000; if (u32(body, o + 0xff8) !== VANILLA_SIG || (body[o + 0xff4] | body[o + 0xff5] << 8) !== 0) continue; const n = u32(body, o + 0xffc); if (!best || n > best.n) best = { o, n }; }
  if (!best) return '';
  return Array.from(body.subarray(best.o, best.o + 7)).join('.') + ':' + u32(body, best.o + 0xa);
 }
 const hints = () => { try { return JSON.parse(localStorage.getItem(HINT_KEY) || '{}'); } catch { return {}; } };
 function hint(bytes, family) {
  const k = trainerKey(bytes); if (!k) return;
  const h = hints(); if (family) h[k] = family; else delete h[k];
  try { localStorage.setItem(HINT_KEY, JSON.stringify(h)); } catch {}
 }

 function identify(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const shark = unwrapSharkPort(input);
  const raw = shark ? shark.raw : input;
  const info = { shark, raw, game: shark && CODES[shark.code] || '', blank: false, family: '' };
  if (raw.length >= 0x10000) {
   const first = raw[0];
   if ((first === 0xff || first === 0x00) && raw.every(x => x === first)) { info.blank = true; return info; }
  }
  /* Emulators often append a small footer (e.g. 103 bytes of RTC/metadata, 131,175 bytes total);
     classify the 128 KiB body and ignore up to 1 KiB of trailing data. */
  const body = raw.length > 0x20000 && raw.length <= 0x20000 + 0x400 ? raw.subarray(0, 0x20000) : raw;
  info.footer = raw.length - body.length;
  if (body.length === 0x20000 || body.length === 0x10000) {
   let vanilla = 0, unbound = 0;
   for (let s = 0; s < 32 && (s + 1) * 0x1000 <= body.length; s++) {
    const sig = u32(body, s * 0x1000 + 0xff8);
    if (sig === VANILLA_SIG) vanilla++; else if (sig === UNBOUND_SIG) unbound++;
   }
   info.family = unbound > vanilla ? 'unbound' : vanilla ? 'vanilla-gen3' : '';
   if (info.family === 'unbound') info.game = 'unbound';
   if (info.family === 'vanilla-gen3') {
    /* Section 0 of the newest save slot stores a game code at 0xAC: 0 = Ruby/Sapphire,
       1 = FireRed/LeafGreen, anything else = Emerald's security key (as PKHeX reads it).
       The save alone cannot tell Ruby from Sapphire or FireRed from LeafGreen. */
    let best = -1, at = -1;
    for (let s = 0; s * 0x1000 + 0x1000 <= body.length; s++) {
     const o = s * 0x1000;
     if (u32(body, o + 0xff8) !== VANILLA_SIG || (body[o + 0xff4] | body[o + 0xff5] << 8) !== 0) continue;
     const idx = u32(body, o + 0xffc);
     if (best < 0 || idx > best) { best = idx; at = o; }
    }
    if (at >= 0) {
     const code = u32(body, at + 0xac);
     info.gen3 = code === 0 ? 'rs' : code === 1 ? 'frlg' : 'emerald';
     if (!info.game && info.gen3 === 'emerald') info.game = 'emerald';
    }
   }
   /* Pokémon Radical Red keeps FireRed's save signature, but its checksums only add up with its own lengths:
      section 1 over 0xFF0 bytes (FireRed: 0xF80) and section 4 over 0xD98 (FireRed 0xEE8, Emerald 0xF08,
      Ruby/Sapphire 0xC40). Real Gen III saves never match that (checked on every test save), so it names the game. */
   if (info.family === 'vanilla-gen3') {
    const rr = isRadicalRed(body);
    if (rr === 'maybe') info.maybe = 'radicalred';
    if (rr === true || (rr === 'maybe' && hints()[trainerKey(body)] === 'radicalred')) { info.family = 'radicalred'; info.game = 'radicalred'; info.gen3 = ''; }
   }
  }
  return info;
 }

 /* Gen 3 body check: trim to 128 KiB and require every saved sector's checksum to be correct. */
 const SECTOR_SIZES = [3884, 3968, 3968, 3968, 3848, 3968, 3968, 3968, 3968, 3968, 3968, 3968, 3968, 2000];
 function gen3Body(bytes) {
  if (!bytes || bytes.length < 0x20000) return null;
  const b = bytes.slice(0, 0x20000), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let sectors = 0;
  for (let s = 0; s < 32; s++) {
   const o = s * 0x1000, sig = dv.getUint32(o + 0xff8, true);
   if (sig !== 0x08012025) continue;
   const id = dv.getUint16(o + 0xff4, true); if (id > 13) return null;
   let sum = 0; for (let i = 0; i < SECTOR_SIZES[id]; i += 4) sum = (sum + dv.getUint32(o + i, true)) >>> 0;
   if ((((sum >>> 16) + (sum & 0xffff)) & 0xffff) !== dv.getUint16(o + 0xff6, true)) return null;
   sectors++;
  }
  return sectors >= 14 ? b : null;
 }
 globalThis.__gen3Body = gen3Body;

 /* Gen III games keep two copies of the save and write them in turn. The readers silently fall back to
    the older copy when the newest one is damaged, and refuse a save with no good copy with a sector
    message. This says both in plain words: {ok:false, error} when no copy can be read, {ok:true, note}
    when the newest copy is damaged and the older one is used (what-if A8). */
 function gen3Check(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const info = identify(b);
  if (info.family !== 'vanilla-gen3' || !globalThis.Gen3Compat) return { ok: true, note: '' };
  const game = info.game || (GEN3_KIND[info.gen3] || ['firered'])[0];
  const raw = info.shark ? info.raw : b;
  let st;
  try { st = Gen3Compat.parse(raw, game); }
  catch { return { ok: false, error: 'it is damaged or incomplete (its checksums don\'t match), so it can\'t be read. Export the save again from your emulator or device.' }; }
  if (raw.length < 0x1c000) return { ok: true, note: '' };
  const a = st.activeSlot, o = 1 - a, other = raw.subarray(o * 0xe000, o * 0xe000 + 0xe000);
  if (other.every(x => x === 0xff) || other.every(x => x === 0)) return { ok: true, note: '' };
  const test = raw.slice(0, 0x20000); test.fill(0xff, a * 0xe000, a * 0xe000 + 0xe000);
  try { Gen3Compat.parse(test, game); return { ok: true, note: '' }; } catch {}
  // The other copy is damaged. Only worth saying when it was the newer one (the game's save counter).
  const counter = slot => { const n = new Map(); for (let s = 0; s < 14; s++) { const o2 = slot * 0xe000 + s * 0x1000; if (u32(raw, o2 + 0xff8) === VANILLA_SIG) { const c = u32(raw, o2 + 0xffc); n.set(c, (n.get(c) || 0) + 1); } } return [...n].sort((x, y) => y[1] - x[1])[0]?.[0]; };
  const ca = counter(a), co = counter(o);
  if (co === undefined || co === ca || ((co - ca) >>> 0) >= 0x80000000) return { ok: true, note: '' };
  return { ok: true, note: 'The newest copy inside this save is damaged, so the older copy the game keeps as a backup was read instead (the game will load that copy too). Anything from your last save may be missing.' };
 }
 function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
 }
 const rawName = name => String(name || 'save').replace(/\.[^.]+$/, '') + '.sav';
 const toast = (msg, bad) => { try { UI.toast(msg, bad); } catch { alert(msg); } };

 /* Names a Game Boy, DS or 3DS save using the Transfer Hub readers, or '' when none of them accepts it. */
 const LATER = { dp: 'Pokémon Diamond or Pearl', pt: 'Pokémon Platinum', hgss: 'Pokémon HeartGold or SoulSilver', bw: 'Pokémon Black or White', b2w2: 'Pokémon Black 2 or White 2', xy: 'Pokémon X or Y', oras: 'Pokémon Omega Ruby or Alpha Sapphire', sm: 'Pokémon Sun or Moon', usum: 'Pokémon Ultra Sun or Ultra Moon', lgpe: 'Pokémon Let’s Go, Pikachu! or Let’s Go, Eevee!' };
 function laterGen(bytes, name) {
  // Game Boy saves (32 KiB, sometimes with an emulator clock footer).
  try {
   const g1 = globalThis.Gen1Inspect && Gen1Inspect.profile(bytes);
   if (g1) return 'Pokémon Red, Blue or Yellow';
   const g2 = globalThis.Gen2Inspect && Gen2Inspect.profile(bytes);
   if (g2) return /-c-/.test(g2.id) ? 'Pokémon Crystal' : 'Pokémon Gold or Silver';
  } catch {}
  if (bytes.length < 0x40000) return '';
  for (const R of [globalThis.Gen4Inspect, globalThis.Gen5Inspect, globalThis.Gen6Inspect, globalThis.Gen7Inspect, globalThis.Gen7bInspect]) {
   if (!R || typeof R.parse !== 'function') continue;
   try { const p = R.parse(bytes, name); if (p && p.profile) return LATER[p.profile] || `Pokémon (${p.profile})`; } catch {}
  }
  return '';
 }

 /* True when it is fine to close the Gen III editor: nothing undownloaded, or the user said continue. */
 function gen3DropOk(nextName) {
  try {
   const e = globalThis.Gen3Editor && Gen3Editor._test.S, n = e && e.active ? e.changes.length - (e.dlChanges || 0) : 0;
   if (!(n > 0)) return true;
   if (globalThis.Gen3Shelf) return Gen3Shelf.keepBeforeLeaving(nextName); // kept on Save Files instead of dropped
   return confirm(`You have ${n} change${n === 1 ? '' : 's'} to ${e.name} that you haven't downloaded. Opening ${nextName} will drop them. Continue?`);
  } catch { return true; }
 }
 globalThis.Gen3DropOk = gen3DropOk;

 /* Unbound editor: stop blank and vanilla saves before the Unbound loader sees them. */
 function guardEditor() {
  const pick = document.getElementById('filePick');
  if (!pick) return;
  document.addEventListener('change', async e => {
   if (e.target !== pick || pick.__sniffPass) return;
   const f = pick.files && pick.files[0];
   if (!f) return;
   const asked = !!pick.__g3Asked; // read before any await: the switcher clears it right after dispatching
   e.stopImmediatePropagation();
   const info = identify(new Uint8Array(await f.arrayBuffer()));
   if (info.blank) {
    pick.value = '';
    return toast(`${f.name} is a blank save: the game has never saved to this file, so there is nothing to load. Save in-game first, then export the save again.`, true);
   }
   if (info.family === 'vanilla-gen3' && globalThis.Gen3Editor && Gen3Editor.supports(info)) {
    pick.value = '';
    // Plain words for a damaged save, and a note when the older backup copy had to be read (gen3Check).
    const chk = gen3Check(new Uint8Array(await f.arrayBuffer()));
    if (!chk.ok) { if (globalThis.SaveRescue) { SaveRescue.load(new Uint8Array(await f.arrayBuffer()), f.name); return toast(`${f.name} is damaged, so it opened in Save Rescue: see which parts are intact and rebuild it.`, true); } return toast(`${f.name} couldn't be opened: ${chk.error} Nothing was changed.`, true); }
    // Opening a save replaces the editor's working copy. Load Save used to drop edits that were never
    // downloaded without asking (what-if D1); Card Import already asked.
    try {
     const e = Gen3Editor._test.S, n = e.active ? e.changes.length - (e.dlChanges || 0) : 0;
     if (n > 0 && !gen3DropOk(f.name)) return;
    } catch {}
    try { Gen3Editor.open(new Uint8Array(await f.arrayBuffer()), f.name, info); toast(`Opened ${f.name} (${Gen3Editor.label}). ${chk.note ? chk.note + ' ' : ''}Your original file stays unchanged.${globalThis.Gen3Shelf && Gen3Shelf.has(f.name) ? ' You also have kept edits to this save on the Save Files page.' : ''}`, !!chk.note); }
    catch (err) { toast(`${f.name} couldn't be opened: ${err && err.message || err}. Nothing was changed.`, true); }
    return;
   }
   if (info.family === 'vanilla-gen3') {
    pick.value = '';
    const game = gameLabel(info);
    const msg = `${f.name} is a ${game} save. The editor supports Pokémon Unbound, Ruby, Sapphire, FireRed, LeafGreen and Emerald; open this file in Transfer Hub to read its Pokémon.`;
    if (info.shark && confirm(`${msg}\n\nThis file is a SharkPort backup. Download it as a raw .sav for emulators (mGBA, VBA) now?`)) {
     const body = gen3Body(info.raw);
     if (!body) return toast(`The save inside ${f.name} failed its checksum check, so it was not converted. Your original file is unchanged.`, true);
     download(body, rawName(f.name));
     return toast(`Saved ${rawName(f.name)} (raw 128 KiB ${game} save). The original file is unchanged.`);
    }
    return toast(msg, true);
   }
   // Game Boy, DS and 3DS saves: name the game in plain words instead of a container error.
   const later = info.family === 'radicalred' ? '' : laterGen(new Uint8Array(await f.arrayBuffer()), f.name);
   if (later) {
    pick.value = '';
    if (globalThis.ClassicEditor && globalThis.HomeGallery) return HomeGallery.loadFiles([f]); // opens in the editor pages too (classic-editor.js)
    return toast(`${f.name} is a ${later} save. The editor opens Pokémon Unbound, Ruby, Sapphire, FireRed, LeafGreen and Emerald; open this file in Transfer Hub to read its Pokémon and copy them to another game.`, true);
   }
   // Unbound or unrecognised: hand the same file to the original loader. Opening it closes the Gen III
   // editor, so ask before dropping Gen III edits that were never downloaded (same question as above).
   if (!asked && !gen3DropOk(f.name)) { pick.value = ''; return; }
   try { if (globalThis.CFRUProfile) CFRUProfile.use(info.family === 'radicalred' ? 'radicalred' : 'unbound'); } catch (err) { return toast(err.message || String(err), true); }
   pick.__sniffPass = true;
   try { pick.dispatchEvent(new Event('change', { bubbles: true })); } finally { pick.__sniffPass = false; }
  }, true);
 }

 /* Transfer Hub: prefer the real game over the first profile in the list. */
 function guardTransferHub() {
  const H = globalThis.TransferHub;
  if (!H || typeof H.detectProfile !== 'function' || H.detectProfile.__sniffed) return;
  const base = H.detectProfile;
  const wrapped = function (bytes, name, preferred = 'auto') {
   const info = identify(bytes);
   if (info.family === 'radicalred') return { profile: 'unknown', decoded: null, mode: 'unsupported', candidates: [], confidence: 'none', error: 'Pokémon Radical Red save: it opens in the editor (Load a save). Transfer Hub can’t move Pokémon in or out of Radical Red yet.' };
   if (preferred === 'auto' && info.blank) {
    return { profile: 'unknown', decoded: null, mode: 'blank', candidates: [], confidence: 'none', error: 'Blank save: the game has never saved to this file. It can be archived, but it holds no Pokémon.' };
   }
   const det = base.call(this, bytes, name, preferred);
   if (preferred !== 'auto' || !det || !det.decoded) return det;
   const kind = GEN3_KIND[info.gen3];
   const allowed = (det.candidates || []).filter(id => info.family === 'vanilla-gen3' ? id !== 'unbound' && (!kind || kind.includes(id)) : info.family === 'unbound' ? id === 'unbound' : true);
   const want = info.game && allowed.includes(info.game) ? info.game : allowed.includes(det.profile) ? det.profile : allowed.length === 1 ? allowed[0] : '';
   if (!want) return info.family === 'vanilla-gen3' && det.profile === 'unbound' ? { ...det, mode: 'ambiguous', confidence: 'ambiguous', candidates: allowed } : det;
   // No game code in a header and two games share the layout (FR/LG, R/S): say so instead of guessing.
   if (!info.game && allowed.length > 1) return { ...det, profile: allowed.includes(det.profile) ? det.profile : allowed[0], decoded: allowed.includes(det.profile) ? det.decoded : FullTreeConverter.decode(bytes, allowed[0], name), mode: 'ambiguous', confidence: 'ambiguous', candidates: allowed };
   if (want === det.profile) return info.game === want ? { ...det, mode: 'detected', confidence: 'game header + structure' } : { ...det, candidates: allowed };
   try {
    return { profile: want, decoded: FullTreeConverter.decode(bytes, want, name), mode: 'detected', candidates: allowed, confidence: info.game === want ? 'game header + structure' : 'structure' };
   } catch { return det; }
  };
  // Transfer Hub shows det.error as the save's warning: add the damaged-newest-copy note there too.
  const noted = function (bytes, name, preferred = 'auto') {
   const det = wrapped.call(this, bytes, name, preferred);
   try { const n = det && det.decoded ? gen3Check(bytes).note : ''; if (n) return { ...det, error: [det.error, n].filter(Boolean).join(' ') }; } catch {}
   try { if (det && !det.decoded && identify(bytes).family === 'vanilla-gen3') { const c = gen3Check(bytes); if (!c.ok) return { ...det, error: `This is a Gen III save, but ${c.error}` }; } } catch {}
   return det;
  };
  noted.__sniffed = true;
  H.detectProfile = noted;
 }

 /* Gen III readers accept only exact 64/128 KiB images. Let them read the body of a save
    that carries a short emulator footer. Read-only: this does not change what writers accept. */
 function guardDecode() {
  const C = globalThis.FullTreeConverter;
  if (!C || typeof C.decode !== 'function' || C.decode.__sniffed) return;
  const base = C.decode;
  const wrapped = function (bytes, ...rest) {
   const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
   if (b.length > 0x20000 && b.length <= 0x20000 + 0x400 && ascii(b, 4, 13) !== 'SharkPortSave') {
    const info = identify(b);
    if (info.family) return base.call(this, b.slice(0, 0x20000), ...rest);
   }
   return base.call(this, bytes, ...rest);
  };
  wrapped.__sniffed = true;
  try { C.decode = wrapped; } catch {}
 }

 globalThis.SaveSniff = Object.freeze({ identify, unwrapSharkPort, gen3Check, hint });
 guardDecode();
 guardEditor();
 guardTransferHub();
})();
