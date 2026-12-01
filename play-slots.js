/* play-slots.js — named save slots for Play, so a save is never lost or overwritten.
 * - Every game (known by its checksum, not its file name) has slots: Slot 1, Slot 2 … each with its own save, its own
 *   history (the last 15 autosaves, play-backups.js) and its own save file inside the emulator. A new game always gets a
 *   new slot, so it can't load or overwrite another slot's save.
 * - Deleting a slot moves it to Trash for 30 days (with its history); it can be restored until then.
 * - A copy of the save is kept before anything replaces it: loading a different save, a new game, putting edits in,
 *   switching hacks, leaving the page.
 * - Export everything: one .zip of every slot's save, named Game - Slot - Trainer - date.sav.
 * Storage: IndexedDB "pssl-play-slots" (slots) on this device only; nothing is uploaded.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || typeof Views === 'undefined') return;
 const P = PlayPage._state;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const MAX = 10, TRASH_DAYS = 30, DAY = 864e5;

 /* ---------- storage ---------- */
 let dbp = null;
 const db = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('pssl-play-slots', 1); r.onupgradeneeded = () => { const s = r.result.createObjectStore('slots', { keyPath: 'id' }); s.createIndex('game', 'game'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
 const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
 const store = async mode => (await db()).transaction('slots', mode).objectStore('slots');
 const S = {
  all: async () => (await req((await store('readonly')).getAll())) || [],
  get: async id => req((await store('readonly')).get(id)),
  put: async s => { await req((await store('readwrite')).put(s)); bump(); return s; },
  drop: async id => { await req((await store('readwrite')).delete(id)); bump(); }
 };
 const T = { list: null, ver: 0 }; // what the views show (refreshed after every change)
 function bump() { T.ver++; T.list = null; }
 async function slots() { if (!T.list) T.list = await S.all(); return T.list; }
 const keyOf = g => (g && g.pk && g.pk.crc) || (g && g.id) || '';
 const live = (list, key) => list.filter(s => s.game === key && !s.deleted).sort((a, b) => a.n - b.n);
 const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
 const extOf = g => ((g.fileName || '').match(/\.([a-z0-9]+)$/i) || [, g.system === 'nds' ? 'nds' : g.system || 'gba'])[1].toLowerCase();
 const bytesOf = async s => (s && s.save ? new Uint8Array(await s.save.arrayBuffer()) : null);

 /* ---------- what's in a save: trainer, play time, badges, team ---------- */
 const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
 const utf16 = (b, o, n) => { let s = ''; for (let i = 0; i < n * 2; i += 2) { const c = u16(b, o + i); if (!c || c === 0xFFFF) break; s += String.fromCharCode(c); } return s; };
 const g4char = c => c >= 0x12B && c <= 0x144 ? String.fromCharCode(65 + c - 0x12B) : c >= 0x145 && c <= 0x15E ? String.fromCharCode(97 + c - 0x145) : c >= 0x121 && c <= 0x12A ? String.fromCharCode(48 + c - 0x121) : c === 0x1DE ? ' ' : '';
 const g4name = (b, o) => { let s = ''; for (let i = 0; i < 16; i += 2) { const c = u16(b, o + i); if (!c || c === 0xFFFF) break; s += g4char(c); } return s; };
 // Gen III: the newest copy of a section (two copies of 14 sections, each 4 KB with its id and save counter at the end)
 function gen3Section(b, want) {
  let best = null;
  for (const base of [0, 0xE000]) for (let i = 0; i < 14; i++) {
   const o = base + i * 0x1000; if (o + 0x1000 > b.length) continue;
   const sig = u32(b, o + 0xFF8); if ((sig !== 0x08012025 && sig !== 0x01121999) || u16(b, o + 0xFF4) !== want) continue; // 0x01121999: Complete FireRed Upgrade hacks
   const n = u32(b, o + 0xFFC); if (!best || n > best.n) best = { n, o };
  }
  return best ? b.subarray(best.o, best.o + 0x1000) : null;
 }
 // Gen III text: A–Z 0xBB…, a–z 0xD5…, 0–9 0xA1…, 0xFF ends
 const g3text = b => { let s = ''; for (const c of b) { if (c === 0xFF) break; s += c >= 0xBB && c <= 0xD4 ? String.fromCharCode(65 + c - 0xBB) : c >= 0xD5 && c <= 0xEE ? String.fromCharCode(97 + c - 0xD5) : c >= 0xA1 && c <= 0xAA ? String.fromCharCode(48 + c - 0xA1) : c === 0 ? ' ' : c === 0xAB ? '!' : c === 0xAC ? '?' : c === 0xAD ? '.' : c === 0xAE ? '-' : ''; } return s.trim(); };
 const species = (id, name, level) => ({ id: id || 0, name: name || '', ...(level > 0 && level <= 100 ? { level } : {}) });
 // the team: FireRed/LeafGreen keep it at 0x34 of section 1, Ruby/Sapphire/Emerald at 0x234; the one that decodes wins
 function gen3Party(b) {
  const sec = gen3Section(b, 1); if (!sec || !globalThis.Gen3Compat) return [];
  let best = [];
  for (const at of [0x34, 0x234]) {
   const n = u32(sec, at); if (n < 1 || n > 6) continue;
   const out = [];
   for (let i = 0; i < n; i++) {
    try { const plain = Gen3Compat.decryptRecord(Uint8Array.from(sec.subarray(at + 4 + i * 100, at + 4 + i * 100 + 80))); if (!plain) continue; const nat = Gen3Compat.internalToNational(u16(plain, 32)); if (nat) out.push(species(nat, Gen3Compat.nationalName(nat), sec[at + 4 + i * 100 + 84])); } catch {}
   }
   if (out.length > best.length) best = out;
  }
  return best;
 }
 // Gen IV/V party records: the level is in the battle block after the 136-byte box record (offset 0x8C), scrambled by a
 // generator seeded with the PID (x = x * 0x41C64E6D + 0x6073, each u16 XOR x >> 16).
 function partyLevel45(r) {
  if (!r || r.length < 0x90) return 0;
  let x = (r[0] | r[1] << 8 | r[2] << 16 | r[3] << 24) >>> 0, w = 0;
  for (let o = 0x88; o <= 0x8C; o += 2) { x = (Math.imul(x, 0x41C64E6D) + 0x6073) >>> 0; if (o === 0x8C) w = (r[o] | r[o + 1] << 8) ^ (x >>> 16); }
  return w & 0xFF;
 }
 function g45Party(b, at, size, decode) {
  const n = Math.min(6, u32(b, at)), out = [];
  for (let i = 0; i < n; i++) { try { const r = b.subarray(at + 4 + i * size, at + 4 + i * size + size), m = decode(r); const id = m && (m.nationalId || m.species); if (id) out.push(species(id, m.speciesName || (typeof m.species === 'string' ? m.species : '') || nameOfNat(id), m.level || partyLevel45(r))); } catch {} }
  return out;
 }
 const nameOfNat = id => { try { return (globalThis.CardNames && CardNames.species && CardNames.species[id]) || (globalThis.Gen3Compat && Gen3Compat.nationalName(id)) || ''; } catch { return ''; } };
 async function summarize(b) {
  const out = { trainer: '', hours: null, minutes: null, badges: null, of: 8, party: [] };
  if (!b || !b.length) return out;
  try {
   const i = SaveSniff.identify(b);
   if (i.blank) { out.blank = true; return out; }
   let profile = '';
   if (i.family === 'vanilla-gen3' || i.family === 'unbound' || i.family === 'radicalred') {
    profile = i.family === 'vanilla-gen3' ? (i.game || 'gen3') : i.family;
    const s0 = gen3Section(b, 0);
    if (s0) { out.trainer = g3text(s0.subarray(0, 8)); out.hours = u16(s0, 0x0E); out.minutes = s0[0x10]; }
    if (i.family === 'vanilla-gen3') out.party = gen3Party(b);
    else { try { const st = SaveEngine.parse(b.slice(), 'slot.sav'); out.party = (st.party || []).filter(Boolean).map(m => species(m.nationalId || 0, m.species, m.level)); } catch {} }
   } else if (globalThis.Gen1Inspect && Gen1Inspect.profile(b)) {
    profile = 'gen1'; out.trainer = Gen1Inspect.decodeName(b.subarray(0x2598, 0x2598 + 11)); out.hours = b[0x2CED]; out.minutes = b[0x2CEF];
    try { out.party = Gen1Inspect.parse(b).party.map(m => species(m.nationalId, nameOfNat(m.nationalId), m.level)); } catch {}
   } else if (globalThis.Gen2Inspect && Gen2Inspect.profile(b)) {
    const p = Gen2Inspect.profile(b), c = /gen2-c/.test(p.profile || p), t = c ? 0x2052 : 0x2053;
    profile = 'gen2'; out.trainer = Gen2Inspect.decodeName(b.subarray(0x200B, 0x200B + 11)); out.hours = b[t] << 8 | b[t + 1]; out.minutes = b[t + 2];
    try { out.party = Gen2Inspect.parse(b).party.map(m => species(m.nationalId, nameOfNat(m.nationalId), m.level)); } catch {}
   } else if (b.length >= 0x80000) {
    // Gen IV: the profile says which copy of the general block is current, and where the team is
    let g4 = null; try { g4 = globalThis.Gen4Inspect && Gen4Inspect.profile(b); } catch {}
    let g5 = null; if (!g4) { try { g5 = globalThis.Gen5Inspect && Gen5Inspect.profile(b); } catch {} }
    if (g4 && /^(dp|pt|hgss)$/.test(g4.id)) {
     profile = g4.id; const base = (g4.general && g4.general.base) || 0, t1 = base + (profile === 'pt' ? 0x68 : 0x64);
     out.trainer = g4name(b, t1); out.hours = u16(b, t1 + 0x22); out.minutes = b[t1 + 0x24];
     if (g4.party) out.party = g45Party(b, base + g4.party - 4, 236, r => Gen4Inspect.decodeRecord(r));
    } else if (g5 && g5.id) {
     profile = g5.id; const base = g5.base || 0;
     out.trainer = utf16(b, base + 0x19404, 8); out.hours = u16(b, base + 0x19424); out.minutes = b[base + 0x19426];
     out.party = g45Party(b, base + 0x18E04, 220, r => Gen5Inspect.decodeRecord(r));
    }
   }
   if (profile && globalThis.StoryProgress) { try { const r = await StoryProgress.read(b, profile.startsWith('gen1') || profile.startsWith('gen2') ? profile : profile, 'slot.sav'); if (r) { out.badges = r.count != null ? r.count : (r.badges || []).filter(x => x.got).length; out.of = r.of || 8; } } catch {} }
   out.profile = profile;
  } catch {}
  for (const m of out.party) if (!m.name && m.id) m.name = nameOfNat(m.id);
  return out;
 }

 /* ---------- does this save belong to this game? ---------- */
 // '' when it fits (or we can't tell); otherwise a sentence saying what it looks like.
 function mismatch(g, b) {
  try {
   const i = SaveSniff.identify(b), k = g.pk || {}, hackName = displayName(g).toLowerCase();
   if (i.blank) return '';
   const gen = i.family === 'vanilla-gen3' || i.family === 'unbound' || i.family === 'radicalred' ? 3 : globalThis.Gen1Inspect && Gen1Inspect.profile(b) ? 1 : globalThis.Gen2Inspect && Gen2Inspect.profile(b) ? 2 : b.length >= 0x80000 ? (k.gen >= 4 ? k.gen : 4) : 0;
   if (gen && k.gen && (gen <= 3 || k.gen <= 3) && gen !== k.gen) return `This save looks like a Generation ${gen} save, but ${displayName(g)} is a Generation ${k.gen} game.`;
   const unnamed = isHack(g) && !hackOf(g) && !g.name;
   if (i.family === 'unbound' && !unnamed && !/unbound/.test(hackName)) return `This save looks like a Pokémon Unbound save, but this game is ${displayName(g)}.`;
   if (i.family === 'radicalred' && !unnamed && !/radical/.test(hackName)) return `This save looks like a Pokémon Radical Red save, but this game is ${displayName(g)}.`;
   if (i.family === 'vanilla-gen3' && (/unbound|radical/.test(hackName))) return `This save looks like a save from the original ${i.game ? 'Pokémon ' + i.game.replace(/^./, c => c.toUpperCase()) : 'game'}, but this game is the ROM hack ${displayName(g)}.`;
   if (i.family === 'vanilla-gen3' && i.game && k.game && k.clean) { const want = String(k.game).toLowerCase().replace(/\s/g, ''); if (!want.includes(i.game) && !(i.game === 'firered' && want.includes('leafgreen')) && !(i.game === 'leafgreen' && want.includes('firered'))) return `This save looks like a Pokémon ${i.game.replace(/^./, c => c.toUpperCase())} save, but this game is ${displayName(g)}.`; }
  } catch {}
  return '';
 }

 /* ---------- names: never the file name's tags ---------- */
 const norm = s => String(s || '').toLowerCase().replace(/pok[eé]mon/g, '').replace(/[^a-z0-9]/g, '');
 const HACKS = () => ((globalThis.PlayCatalogData && PlayCatalogData.hacks) || []).filter(h => !h.notRom);
 // a file name without its extension and its (…) / […] tags, nested ones too
 const stripTags = n => { let s = String(n || '').replace(/\.[^.]+$/, ''), p; do { p = s; s = s.replace(/[[(][^[\]()]*[\])]/g, ' '); } while (s !== p); return s.replace(/^\s*\d{3,5}\s*-\s*/, ''); };
 // A dump of the real game that isn't on the list of known clean copies (another revision, a DSi-enhanced dump) is still
 // that game when its file name is just the game's name ("Pokemon - Black Version (USA, Europe) (NDSi Enhanced)").
 // Known ROM hacks by checksum (the file as made from the official patch): they keep the base game's header, and some
 // files are named like the base game ("Fire Red (patched)").
 const HACK_CRC = { 'FBA55DD8': 'Radical Red 4.1', '4B3D4957': 'Unbound 2.1.1' };
 // Official Game Boy Advance Pokémon games are 16 MB; a bigger one is always a hack.
 const tooBig = g => g.system === 'gba' && (g.size || 0) > 0x1000000;
 const officialish = g => { const k = g.pk || {}; if (!k.game || g.patch || g.hack || HACK_CRC[k.crc] || tooBig(g)) return false; return norm(stripTags(g.fileName || g.title).replace(/(version|edition|special|pikachu)/gi, '')) === norm(k.game); };
 function cleanFileName(n) {
  let s = stripTags(n).replace(/_/g, ' ');
  s = s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
  return s;
 }
 function hackOf(g) {
  if (g.hack) return g.hack;
  if (g.pk && HACK_CRC[g.pk.crc]) return HACK_CRC[g.pk.crc];
  const names = [g.patch && g.patch.name, g.fileName, g.title].filter(Boolean).map(norm);
  const h = HACKS().slice().sort((a, b) => b.name.length - a.name.length).find(x => names.some(n => n.includes(norm(x.name))));
  return h ? h.name : '';
 }
 function displayName(g) {
  if (g.name) return g.name; // renamed by the player
  const k = g.pk || {};
  if ((k.clean || officialish(g)) && k.game) return `Pokémon ${k.game}`;
  if (k.spinoff && k.name) return String(k.name).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const h = hackOf(g); if (h) { const v = g.patch && (String(g.patch.name).match(/\d+(\.\d+)+/) || [])[0]; return v ? `${h} ${v}` : h; }
  const c = cleanFileName(g.fileName || g.title); return /pok[eé]mon/i.test(c) ? c.replace(/pokemon/i, 'Pokémon') : c || k.name || 'Game';
 }
 // A ROM hack whose file name doesn't say which it is (Unbound and Radical Red both say POKEMON FIRE inside) is named
 // from its own saves: their layout is Unbound's or Radical Red's.
 async function learnHack(gameId, bytes) {
  try {
   const fam = SaveSniff.identify(bytes).family, name = fam === 'unbound' ? 'Unbound' : fam === 'radicalred' ? 'Radical Red' : '';
   if (!name) return;
   const all = await PlayPage._lib.list(), g = all.find(x => x.id === gameId);
   if (!g || g.name || g.hack || hackOf(g) || !isHack(g)) return;
   g.hack = name; await PlayPage._lib.put(g); P.games = null; if (P.game && P.game.id === gameId) { P.game.hack = name; const b = document.querySelector('.pl-head b'); if (b) b.textContent = displayName(P.game); }
  } catch {}
 }
 const isHack = g => { const k = g.pk || {}; return (!k.clean || !!HACK_CRC[k.crc] || tooBig(g)) && !k.spinoff && !!k.game && !officialish(g); };
 const baseName = g => (g.pk && g.pk.game) || '';

 /* ---------- the slots ---------- */
 function nextName(list) { let n = 1; const used = new Set(list.map(s => s.name)); while (used.has(`Slot ${n}`)) n++; return `Slot ${n}`; }
 async function create(g, { save = null, name = '', legacy = false } = {}) {
  const list = live(await slots(), keyOf(g));
  const s = { id: newId(), game: keyOf(g), gameId: g.id, n: (list.length ? Math.max(...list.map(x => x.n)) : 0) + 1, name: name || nextName(list), created: Date.now(), updated: save ? Date.now() : 0, played: 0,
   save: save ? new Blob([save]) : null, meta: save ? await summarize(save) : null, romName: legacy ? g.fileName : `${newId()}.${extOf(g)}`, legacy: !!legacy, deleted: 0 };
  await S.put(s);
  return s;
 }
 // the newest save goes into the slot (and its history, kept by play-backups.js)
 async function keepIn(slotId, bytes, why) {
  if (!bytes || !bytes.length) return false;
  const s = await S.get(slotId); if (!s) return false;
  const old = await bytesOf(s);
  // same save (also when the kept file only adds a short clock/footer trailer the emulator doesn't hand back)
  if (old && old.length >= bytes.length && old.length - bytes.length <= 512 && bytes.every((v, i) => v === old[i])) return false;
  const meta = await summarize(bytes);
  if (meta.blank && (!old || !(await summarize(old)).blank)) return false; // an empty save never replaces a real one
  s.save = new Blob([bytes]); s.updated = Date.now(); s.meta = meta; if (why) s.why = why;
  await S.put(s);
  learnHack(s.gameId, bytes);
  if (globalThis.PlayBackups) { try { await PlayBackups.keep(slotId, s.name, bytes); } catch {} }
  return true;
 }
 /* Old saves (before slots): each game's newest kept save becomes its Slot 1, its history moves with it, and the slot uses
    the emulator's old save file for that game, so a save that only the emulator had is still there. */
 let migrated = null;
 function migrate() {
  return migrated || (migrated = (async () => {
   const games = await PlayPage._lib.list();
   for (const g of games) {
    const list = await slots();
    if (list.some(s => s.game === keyOf(g) || s.gameId === g.id)) continue;
    let save = null; try { save = globalThis.PlayBackups ? await PlayBackups.latest(g.id) : null; } catch {}
    const s = await create(g, { save, legacy: true });
    try { if (globalThis.PlayBackups) await PlayBackups.rekey(g.id, s.id, s.name); } catch {}
   }
   // Trash older than 30 days is emptied
   for (const s of await slots()) if (s.deleted && Date.now() - s.deleted > TRASH_DAYS * DAY) { await S.drop(s.id); try { await PlayBackups.forget(s.id); } catch {} }
   T.ready = true;
  })().catch(e => { migrated = null; throw e; }));
 }

 /* ---------- before something replaces the running game's save: keep a copy ---------- */
 function frameSave() { // the game's save right now (straight from the emulator: also works while the page closes)
  try { const w = P.frame && P.frame.contentWindow, g = w && w.EJS_emulator && w.EJS_emulator.gameManager; if (!g) return null; let b = g.getSaveFile(); if (!b) return null; b = new Uint8Array(b); if (g.EJS && w.EJS_core === 'desmume' && b.length > 122) { const t = String.fromCharCode(...b.subarray(b.length - 16)); if (t === '|-DESMUME SAVE-|') b = b.slice(0, b.length - 122); } return b; } catch { return null; }
 }
 async function backupNow(why) { if (!P.slot || !P.frame) return false; const b = frameSave(); return b ? keepIn(P.slot.id, b, why) : false; }
 addEventListener('visibilitychange', () => { if (document.hidden) backupNow('Left the page').catch(() => {}); });
 addEventListener('pagehide', () => { backupNow('Closed the tab').catch(() => {}); });

 /* ---------- starting a slot ---------- */
 async function gameRec(id) { const all = await PlayPage._lib.list(); return all.find(x => x.id === id) || null; }
 async function start(slotId) {
  await migrate();
  const s = await S.get(slotId); if (!s || s.deleted) return toast('That slot isn’t there any more.', true);
  const all = await PlayPage._lib.list(); let g = all.find(x => x.id === s.gameId) || all.find(x => keyOf(x) === s.game);
  if (!g) return toast('The game file for this slot isn’t on this device any more. Add the game again: its slots come back with it.', true);
  if (!g.blob) return globalThis.PlayFolder ? PlayFolder.missing(g) : toast('The game file for this slot isn’t on this device any more.', true);
  if (P.frame && P.slot) await backupNow('Switched to another slot');
  if (!g.pk) { const b = new Uint8Array(await g.blob.arrayBuffer()), k = RomPatch.identify(b); if (!k || !k.pokemon) return toast(`${g.title} isn’t a Pokémon game.`, true); }
  g.played = Date.now(); PlayPage._lib.put(g).catch(() => {}); P.games = null;
  s.played = Date.now(); s.gameId = g.id; await S.put(s);
  try { localStorage.setItem('pssl-play-last', s.id); } catch {}
  // A save that doesn't fit this game: the game would say it was deleted. Offer the game it fits, else ask.
  const sv = await bytesOf(s);
  if (sv && sv.length) {
   try { SaveSniff.hint(sv, /radical/i.test(displayName(g)) ? 'radicalred' : null); } catch {} // an early Radical Red save looks like FireRed's: the game it plays in decides
   const why = mismatch(g, sv);
   if (why) {
    const fit = all.find(x => x.id !== g.id && x.blob && (x.pk || {}).gen === (g.pk || {}).gen && !mismatch(x, sv) && !isHack(x)) || all.find(x => x.id !== g.id && x.blob && !mismatch(x, sv) && (x.pk || {}).gen);
    // handled for you: it moves to the game it fits (and says so); with no such game it plays here and says why it may not load
    if (fit) { s.game = keyOf(fit); s.gameId = fit.id; await S.put(s); g = fit; toast(`${s.name}’s save is from ${displayName(fit)}, so it plays there now.`); }
    else toast(`${why} The game may start as if there were no save; the file stays in this slot either way.`, true);
   }
  }
  const { blob, ...game } = g;
  P.slot = { id: s.id, name: s.name, at: s.updated };
  PlayPage._boot(game, new File([blob], s.romName || `${s.id}.${extOf(g)}`), sv);
 }
 // The emulator's own copy of the slot's save, from before the slot's save was put in: kept if it's different.
 addEventListener('message', async e => {
  if (e.origin !== location.origin || !e.data || e.data.play !== 'started' || !P.frame || e.source !== P.frame.contentWindow || !P.slot) return;
  const prior = e.data.prior; if (!prior || !prior.length) return;
  const s = await S.get(P.slot.id); const cur = await bytesOf(s);
  if (cur && cur.length === prior.length && cur.every((v, i) => v === prior[i])) return;
  if (!cur) { await keepIn(P.slot.id, prior, 'Kept by the emulator'); P.slot.at = (await S.get(P.slot.id)).updated || 0; return; }
  if ((await summarize(prior)).blank) return;
  if (globalThis.PlayBackups) { try { await PlayBackups.keep(P.slot.id, s.name, prior); } catch {} }
 });

 /* ---------- library helpers for play-console.js ---------- */
 async function lastSlot() {
  const list = await slots(); let id = ''; try { id = localStorage.getItem('pssl-play-last') || ''; } catch {}
  const live1 = list.filter(s => !s.deleted);
  return live1.find(s => s.id === id) || live1.slice().sort((a, b) => (b.played || 0) - (a.played || 0))[0] || null;
 }
 const ago = t => { if (!t) return ''; const s = Math.round((Date.now() - t) / 1000); if (s < 60) return `${Math.max(1, s)}s ago`; const m = Math.round(s / 60); if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} h ago`; const d = Math.round(h / 24); return d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString(); };
 const timeText = m => m && m.hours != null ? `${m.hours}:${String(m.minutes || 0).padStart(2, '0')}` : '';

 /* ---------- the game page: its slots ---------- */
 const V = { game: '', trash: false, history: '', hist: null, picking: null };
 function sprite(m) { try { if (typeof spriteUrl === 'function' && m.name) return `<img src="${spriteUrl({ species: m.name })}" alt="${E(m.name)}" title="${E(m.name)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'sl-mon-x',textContent:'${E(m.name.slice(0, 2))}'}))">`; } catch {} return `<span class="sl-mon-x" title="${E(m.name)}">${E((m.name || '?').slice(0, 2))}</span>`; }
 function slotCard(s, running) {
  const m = s.meta || {}, t = timeText(m), info = [m.trainer ? `<b>${E(m.trainer)}</b>` : '', t ? `${t} played` : '', m.badges != null ? `${m.badges}/${m.of || 8} badges` : ''].filter(Boolean).join(' · ');
  const empty = !s.save && !s.legacy;
  return `<div class="sl-card${running ? ' on' : ''}" data-slot="${E(s.id)}">
   <div class="sl-top"><h4>${E(s.name)}</h4>${running ? '<span class="sl-tag">Playing</span>' : ''}</div>
   <p class="sl-info">${empty ? 'Empty: a new game starts here' : info || (s.legacy && !s.save ? 'The save the emulator kept (details after you play)' : 'Save kept')}</p>
   <div class="sl-team">${(m.party || []).slice(0, 6).map(sprite).join('')}</div>
   <p class="sl-when">${s.updated ? `Saved ${ago(s.updated)}` : s.played ? `Played ${ago(s.played)}` : 'Never played'}</p>
   <div class="sl-btns"><button class="btn primary" type="button" onclick="PlaySlots.start('${E(s.id)}')">${empty ? 'Start' : 'Continue'}</button>
    <button class="btn" type="button" onclick="PlaySlots.rename('${E(s.id)}')">Rename</button><button class="btn" type="button" onclick="PlaySlots.duplicate('${E(s.id)}')"${s.save ? '' : ' disabled'}>Duplicate</button>
    <button class="btn" type="button" onclick="PlaySlots.exportOne('${E(s.id)}')"${s.save ? '' : ' disabled'}>Export</button><button class="btn" type="button" onclick="PlaySlots.history('${E(s.id)}')">History</button>
    <button class="btn sl-del" type="button" onclick="PlaySlots.remove('${E(s.id)}')">Delete</button></div></div>`;
 }
 function gamePage(g, list, all) {
  const key = keyOf(g), mine = live(list, key), trashN = list.filter(s => s.game === key && s.deleted).length;
  const k = g.pk || {}, sys = { gb: 'Game Boy', gbc: 'Game Boy Color', gba: 'Game Boy Advance', nds: 'Nintendo DS', n64: 'Nintendo 64' }[g.system] || '';
  const extra = [(g.system === 'gba' || g.system === 'gbc') && !k.spinoff && globalThis.RomDexPage ? `<button class="btn" type="button" onclick="RomDexPage.stored('${E(g.id)}');UI.go('romdex')">Game Pokédex</button>` : '', k.gen ? `<button class="btn" type="button" onclick="UI.go('converter')">Transfers</button>` : ''].join('');
  const hist = V.history && mine.find(s => s.id === V.history);
  return `<div class="card sl-page" id="slGame" data-game="${E(g.id)}">
   <div class="sl-head"><button class="btn" type="button" onclick="PlaySlots.back()">← Library</button>
    <div class="sl-title">${g.cover ? `<img src="${g.cover}" alt="">` : ''}<div><h2>${E(displayName(g))} <button class="sl-ren" type="button" onclick="PlaySlots.renameGame('${E(g.id)}')" title="Rename this game" aria-label="Rename this game">✎</button></h2><small>${E([sys, isHack(g) ? `ROM hack of Pokémon ${baseName(g)}` : k.name, k.clean ? 'clean copy' : ''].filter(Boolean).join(' · '))}</small></div></div>
    <div class="row">${extra}<button class="btn" type="button" onclick="PlayPage.forget('${E(g.id)}')">Remove game</button></div></div>
   <div class="row sl-new"><button class="btn primary" type="button" onclick="PlaySlots.newGame('${E(g.id)}')">New game</button><label class="btn">Load a save file into a new slot<input type="file" hidden onchange="PlaySlots.importFile('${E(g.id)}',this)"></label>${trashN ? `<button class="btn" type="button" onclick="PlaySlots.trash(true)">Trash (${trashN})</button>` : ''}</div>
   <p class="muted-note">New game always starts in a new slot, so it never touches another slot’s save. Every slot keeps its last 15 saves (History), and deleted slots stay in Trash for ${TRASH_DAYS} days.</p>
   ${V.picking ? pickFull(mine) : ''}
   <div class="sl-grid">${mine.map(s => slotCard(s, P.slot && P.slot.id === s.id && P.game)).join('')}${mine.length < MAX ? `<button class="sl-card sl-add" type="button" onclick="PlaySlots.addSlot('${E(g.id)}')"><span>+</span>Add slot</button>` : ''}</div>
   ${hist ? histView(hist) : ''}</div>`;
 }
 function pickFull(mine) {
  return `<div class="sl-pick" role="dialog" aria-label="All slots are used"><h3>All ${MAX} slots are used</h3><p>Choose a slot for the new game. That slot moves to Trash first (with its history), so you can still get it back for ${TRASH_DAYS} days.</p>
   <div class="sl-pick-list">${mine.map(s => `<button class="btn" type="button" onclick="PlaySlots.useFull('${E(s.id)}')">${E(s.name)}${s.meta && s.meta.trainer ? ` · ${E(s.meta.trainer)}` : ''}${s.updated ? ` · saved ${ago(s.updated)}` : ''}</button>`).join('')}</div>
   <button class="btn" type="button" onclick="PlaySlots.cancelPick()">Cancel</button></div>`;
 }
 function histView(s) {
  if (!V.hist || V.hist.slot !== s.id) { V.hist = { slot: s.id, rows: null }; PlayBackups.listFor(s.id).then(r => { V.hist = { slot: s.id, rows: r }; repaint(); }); }
  const rows = V.hist.rows;
  return `<div class="card sl-hist" id="slHist"><div class="sl-head"><h3>History of ${E(s.name)}</h3><button class="btn" type="button" onclick="PlaySlots.history('')">Close</button></div>
   <p class="muted-note">The last 15 different saves of this slot, newest first. Putting one back keeps the slot’s current save in this list too.</p>
   ${rows == null ? '<p class="muted-note">Loading…</p>' : rows.length ? `<div class="gf-list">${rows.map((r, i) => `<div class="gf-row"><div><b>${new Date(r.at).toLocaleString()}${i === 0 ? ' · newest' : ''}</b><small>${Math.round(r.size / 1024)} KB</small></div><div class="row"><button class="btn" type="button" onclick="PlaySlots.restore('${E(s.id)}',${r.key})"${i === 0 ? ' disabled' : ''}>Put back in this slot</button><button class="btn" type="button" onclick="PlayBackups.download(${r.key})">Download</button></div></div>`).join('')}</div>` : '<p class="muted-note">Nothing yet: saves appear here as you play.</p>'}</div>`;
 }
 function trashView(list, games) {
  const rows = list.filter(s => s.deleted).sort((a, b) => b.deleted - a.deleted);
  const gname = s => { const g = games.find(x => keyOf(x) === s.game); return g ? displayName(g) : 'A game no longer on this device'; };
  return `<div class="card sl-page" id="slTrash"><div class="sl-head"><button class="btn" type="button" onclick="PlaySlots.trash(false)">← Back</button><h2>Trash</h2></div>
   <p class="muted-note">Deleted slots stay here for ${TRASH_DAYS} days, with their history. After that they are removed.</p>
   ${rows.length ? `<div class="gf-list">${rows.map(s => { const left = Math.max(0, Math.ceil((s.deleted + TRASH_DAYS * DAY - Date.now()) / DAY)); return `<div class="gf-row"><div><b>${E(gname(s))} · ${E(s.name)}</b><small>${s.meta && s.meta.trainer ? E(s.meta.trainer) + ' · ' : ''}deleted ${ago(s.deleted)} · ${left} day${left === 1 ? '' : 's'} left</small></div><div class="row"><button class="btn primary" type="button" onclick="PlaySlots.undelete('${E(s.id)}')">Restore</button><button class="btn" type="button" onclick="PlaySlots.exportOne('${E(s.id)}')"${s.save ? '' : ' disabled'}>Export</button></div></div>`; }).join('')}</div>` : '<p class="muted-note">Trash is empty.</p>'}</div>`;
 }
 function repaint() { if (document.body.dataset.route === 'emulation') { try { UI.render(); } catch {} } }

 // Play's page: the game page (or Trash) replaces the library while one is open and no game is running
 const base = Views.emulation;
 Views.emulation = function (...a) {
  const h = base.apply(this, a);
  if (!T.ready) { migrate().then(repaint).catch(() => {}); }
  if (P.game || (!V.game && !V.trash)) return h;
  if (!T.list) { slots().then(repaint); return h; }
  const games = P.games || []; if (!P.games) return h;
  const page = V.trash ? trashView(T.list, games) : (() => { const g = games.find(x => x.id === V.game); return g ? gamePage(g, T.list, games) : ''; })();
  if (!page) { V.game = ''; return h; }
  return h.replace(/<!--library-->[\s\S]*<!--\/library-->/, page);
 };

 /* ---------- zip (stored, no compression) for Export everything ---------- */
 function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  const dt = new Date(), dosT = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1), dosD = ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
  for (const f of files) {
   const name = enc.encode(f.name), crc = parseInt(RomPatch.hex8(RomPatch.crc32(f.bytes)), 16), h = new DataView(new ArrayBuffer(30));
   h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true); h.setUint32(18, f.bytes.length, true); h.setUint32(22, f.bytes.length, true); h.setUint16(26, name.length, true);
   parts.push(new Uint8Array(h.buffer), name, f.bytes);
   const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(12, dosT, true); c.setUint16(14, dosD, true); c.setUint32(16, crc, true); c.setUint32(20, f.bytes.length, true); c.setUint32(24, f.bytes.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
   dir.push(new Uint8Array(c.buffer), name); off += 30 + name.length + f.bytes.length;
  }
  const size = dir.reduce((a, x) => a + x.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...dir, new Uint8Array(end.buffer)], { type: 'application/zip' });
 }
 const safe = s => String(s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
 const day = t => new Date(t || Date.now()).toISOString().slice(0, 10);
 // the site's own copies end in PEP, like every download the editors make (owner 2026-11-25: casual.sav -> casualPEP.sav)
 const fileName = (g, s) => `${safe(g ? displayName(g) : 'Game')} - ${safe(s.name)}${s.meta && s.meta.trainer ? ' - ' + safe(s.meta.trainer) : ''} - ${day(s.updated)} PEP.sav`;
 function download(blob, name) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000); }

 /* ---------- storage used / kept ---------- */
 const ST = { used: 0, quota: 0, kept: null };
 async function storage(askToKeep) {
  try { if (navigator.storage) { if (navigator.storage.estimate) { const e = await navigator.storage.estimate(); ST.used = e.usage || 0; ST.quota = e.quota || 0; } ST.kept = navigator.storage.persisted ? await navigator.storage.persisted() : null; if (!ST.kept && askToKeep && navigator.storage.persist) ST.kept = await navigator.storage.persist(); } } catch {}
  return ST;
 }

 async function withGame(id) { const g = await gameRec(id); if (!g) toast('That game isn’t on this device any more.', true); return g; }
 globalThis.PlaySlots = Object.freeze({
  open(id) { V.game = id; V.trash = false; V.history = ''; V.picking = null; repaint(); scrollTo({ top: 0 }); },
  back() { V.game = ''; V.trash = false; V.history = ''; V.picking = null; repaint(); },
  trash(on) { V.trash = !!on; V.history = ''; repaint(); },
  start: id => start(id),
  async continueLast() { const s = await lastSlot(); if (s) start(s.id); },
  async newGame(gameId) {
   const g = await withGame(gameId); if (!g) return;
   const mine = live(await slots(), keyOf(g));
   if (mine.length >= MAX) { V.picking = { game: g.id }; return repaint(); }
   const s = await create(g); repaint(); start(s.id);
  },
  async useFull(slotId) {
   const s = await S.get(slotId), g = s && await gameRec(s.gameId); if (!s || !g) return;
   s.deleted = Date.now(); await S.put(s); V.picking = null;
   const n = await create(g); toast(`${s.name} is in Trash (restore it there for ${TRASH_DAYS} days). The new game starts in ${n.name}.`); repaint(); start(n.id);
  },
  cancelPick() { V.picking = null; repaint(); },
  async addSlot(gameId) { const g = await withGame(gameId); if (!g) return; if (live(await slots(), keyOf(g)).length >= MAX) return toast(`A game can have ${MAX} slots. Delete one first (it goes to Trash).`, true); await create(g); repaint(); },
  async importFile(gameId, input) {
   const f = input.files && input.files[0]; input.value = ''; if (!f) return;
   const g = await withGame(gameId); if (!g) return;
   let b = new Uint8Array(await f.arrayBuffer()); try { const u = SaveSniff.unwrapSharkPort && SaveSniff.unwrapSharkPort(b); if (u && u.length) b = u; } catch {}
   const why = mismatch(g, b); if (why) toast(`${why} It’s kept in the new slot; the game may start as if there were no save.`, true);
   if (live(await slots(), keyOf(g)).length >= MAX) return toast(`A game can have ${MAX} slots. Delete one first (it goes to Trash).`, true);
   const s = await create(g, { save: b, name: safe(f.name.replace(/\.[^.]+$/, '')).slice(0, 40) || '' });
   if (globalThis.PlayBackups) { try { await PlayBackups.keep(s.id, s.name, b); } catch {} }
   toast(`${f.name} is in a new slot: ${s.name}.`); repaint();
  },
  async renameGame(id) { const g = await gameRec(id); if (!g) return; const n = prompt('Name this game', displayName(g)); if (n == null) return; g.name = n.trim().slice(0, 60); await PlayPage._lib.put(g); P.games = null; repaint(); },
  async rename(id) { const s = await S.get(id); if (!s) return; const n = prompt('Name this slot', s.name); if (n == null || !n.trim()) return; s.name = n.trim().slice(0, 40); await S.put(s); if (P.slot && P.slot.id === id) P.slot.name = s.name; repaint(); },
  async duplicate(id) {
   const s = await S.get(id), g = s && await gameRec(s.gameId); if (!s || !s.save || !g) return;
   if (live(await slots(), s.game).length >= MAX) return toast(`A game can have ${MAX} slots. Delete one first (it goes to Trash).`, true);
   const b = (P.slot && P.slot.id === id && frameSave()) || await bytesOf(s);
   const c = await create(g, { save: b, name: `Copy of ${s.name}`.slice(0, 40) }); if (globalThis.PlayBackups) { try { await PlayBackups.keep(c.id, c.name, b); } catch {} } repaint();
  },
  async exportOne(id) { const s = await S.get(id); if (!s || !s.save) return; const g = await gameRec(s.gameId) || (P.games || []).find(x => keyOf(x) === s.game); download(s.save, fileName(g, s)); },
  async remove(id) {
   const s = await S.get(id); if (!s) return;
   if (P.slot && P.slot.id === id && P.game) return toast('This slot is playing. Stop the game first.', true);
   if (!confirm(`Move ${s.name} to Trash? You can restore it from Trash for ${TRASH_DAYS} days, with its history.`)) return;
   s.deleted = Date.now(); await S.put(s); toast(`${s.name} moved to Trash.`); repaint();
  },
  async undelete(id) { const s = await S.get(id); if (!s) return; if (live(await slots(), s.game).length >= MAX) return toast(`That game already has ${MAX} slots. Delete one first.`, true); s.deleted = 0; await S.put(s); toast(`${s.name} is back.`); repaint(); },
  history(id) { V.history = id; V.hist = null; repaint(); },
  async restore(slotId, key) {
   const s = await S.get(slotId); if (!s) return;
   const b = await PlayBackups.bytes(key); if (!b) return;
   // no question: the save it replaces stays in History, so this can always be undone
   if (P.slot && P.slot.id === slotId && P.frame) { await backupNow('Before putting an earlier save back'); await keepIn(slotId, b, 'Earlier save put back'); const r = await PlayPage._cmd('putSave', { save: b }); if (r.ok) { P.paused = false; toast('That save is in the game. It restarted: choose Continue.'); } else toast(r.error || 'The game didn’t take the save.', true); }
   else { await keepIn(slotId, b, 'Earlier save put back'); toast(`${s.name} now has that save. Continue to play it.`); }
   V.hist = null; repaint();
  },
  async exportAll() {
   const list = (await slots()).filter(s => !s.deleted && s.save), games = await PlayPage._lib.list();
   if (!list.length) return toast('No saves yet.', true);
   const used = new Set(), files = [];
   for (const s of list) { const g = games.find(x => keyOf(x) === s.game); let n = fileName(g, s), i = 2; while (used.has(n.toLowerCase())) n = fileName(g, s).replace(/ PEP\.sav$/, ` (${i++}) PEP.sav`); used.add(n.toLowerCase()); files.push({ name: n, bytes: await bytesOf(s) }); }
   download(zip(files), `Play saves ${day()}.zip`); toast(`${files.length} saves in one .zip, in your downloads.`);
  },
  // for emulation-page.js and others
  backupNow: why => backupNow(why), keepIn: (id, b, why) => keepIn(id, b, why), create: (g, o) => create(g, o), lastSlot, slots: () => slots(), live: (list, key) => live(list, key), keyOf, displayName, isHack, baseName,
  summarize: b => summarize(b), mismatch: (g, b) => mismatch(g, b), storage: a => storage(a), ago, timeText, migrate: () => migrate(), _V: V, _S: S, _zip: zip, _T: T
 });

 const st = document.createElement('style');
 st.textContent = `.sl-page{display:grid;gap:12px}.sl-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between}.sl-head h2,.sl-head h3{margin:0}
.sl-title{display:flex;align-items:center;gap:12px;flex:1;min-width:220px}.sl-title img{width:96px;height:64px;object-fit:cover;border-radius:8px;image-rendering:pixelated}.sl-title small{color:var(--th-muted)}
.sl-ren{background:none;border:0;color:var(--th-muted);cursor:pointer;font-size:16px;padding:0 4px}.sl-ren:hover{color:#ffcb05}.sl-new{gap:8px;flex-wrap:wrap}.sl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.sl-card{display:grid;gap:6px;align-content:start;padding:14px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.035);text-align:left;color:inherit;font:inherit}
.sl-card.on{border-color:#ffcb05;box-shadow:0 0 0 1px rgba(255,203,5,.35) inset}.sl-top{display:flex;justify-content:space-between;align-items:center;gap:8px}.sl-top h4{margin:0;font-size:17px}
.sl-tag{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:#ffcb05;color:#1a1300}.sl-info{margin:0;font-size:13px}.sl-when{margin:0;font-size:12px;color:var(--th-muted)}
.sl-team{display:flex;gap:2px;min-height:40px;align-items:center}.sl-team img{width:40px;height:40px;object-fit:contain;image-rendering:pixelated}.sl-mon-x{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:50%;background:rgba(255,255,255,.08);font-size:11px}
.sl-btns{display:flex;flex-wrap:wrap;gap:6px}.sl-btns .btn{padding:6px 10px;font-size:13px}.sl-del{color:#ffb4b4}
.sl-add{place-items:center;align-content:center;min-height:150px;border-style:dashed;cursor:pointer;font-weight:700;color:var(--th-muted)}.sl-add span{font-size:30px;line-height:1}.sl-add:hover{color:inherit;border-color:#ffcb05}
.sl-pick{padding:14px;border-radius:14px;border:1px solid #ffcb05;background:rgba(255,203,5,.08)}.sl-pick h3{margin:0 0 4px}.sl-pick-list{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}`;
 document.head.appendChild(st);
})();
