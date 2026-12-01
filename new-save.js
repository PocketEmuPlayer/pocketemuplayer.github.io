/* New save maker.
 * Builds a brand-new, just-started save for a mainline game from a real template (a save made by
 * playing the game's intro in an emulator and saving at home: no Pokémon, no Pokédex; data in
 * new-save-templates.js). Only the player's name, Trainer ID / Secret ID and (where the game asks)
 * gender are changed, in every place the game keeps them; every checksum the game checks is then
 * recomputed and the result is read back with the site's own readers before it is handed out.
 *
 *   NewSave.games                       [{id, label, gen, maxName, gender, ext}]
 *   await NewSave.make(id, {name, gender?, tid?, sid?})  -> Uint8Array (the .sav file)
 *   NewSave.info(bytes, id)             {name, tid, sid, gender} as stored in a made save
 *
 * Needs (loaded before use): gen1-inspect.js, gen2-inspect.js, gen3-classic.js, save-sniff.js,
 * gen4-inspect.js, gen5-inspect.js, new-save-templates.js. Rival names stay the template defaults.
 */
(() => {
 'use strict';
 const G = globalThis;
 const u16 = (b, o) => b[o] | b[o + 1] << 8;
 const u32 = (b, o) => (u16(b, o) | u16(b, o + 2) << 16) >>> 0;
 const w16 = (b, o, v) => { b[o] = v & 255; b[o + 1] = v >>> 8 & 255; };
 const be16 = (b, o) => b[o] << 8 | b[o + 1];
 const wbe16 = (b, o, v) => { b[o] = v >>> 8 & 255; b[o + 1] = v & 255; };
 const fail = msg => { throw new Error(msg); };

 /* ---------------- games ---------------- */
 // gender: false = the game never asks; 'templates' = one template per gender, both made in-game
 // (Crystal and Gen III keep gender-specific state such as the overworld sprite or, in Ruby/Sapphire/
 // Emerald, which house you live in); 'byte' = the gender value is written (Gen IV/V rebuild the
 // player sprite from it on load; checked in-game).
 const GAMES = [
  { id: 'red', label: 'Pokémon Red', gen: 1, gender: false },
  { id: 'blue', label: 'Pokémon Blue', gen: 1, gender: false },
  { id: 'yellow', label: 'Pokémon Yellow', gen: 1, gender: false },
  { id: 'gold', label: 'Pokémon Gold', gen: 2, gender: false, kind: 'gs' },
  { id: 'silver', label: 'Pokémon Silver', gen: 2, gender: false, kind: 'gs' },
  { id: 'crystal', label: 'Pokémon Crystal', gen: 2, gender: 'templates', kind: 'c' },
  { id: 'ruby', label: 'Pokémon Ruby', gen: 3, gender: 'templates', kind: 'rs' },
  { id: 'sapphire', label: 'Pokémon Sapphire', gen: 3, gender: 'templates', kind: 'rs' },
  { id: 'emerald', label: 'Pokémon Emerald', gen: 3, gender: 'templates', kind: 'emerald' },
  { id: 'firered', label: 'Pokémon FireRed', gen: 3, gender: 'templates', kind: 'frlg' },
  { id: 'leafgreen', label: 'Pokémon LeafGreen', gen: 3, gender: 'templates', kind: 'frlg' },
  { id: 'diamond', label: 'Pokémon Diamond', gen: 4, gender: 'byte', kind: 'dp' },
  { id: 'pearl', label: 'Pokémon Pearl', gen: 4, gender: 'byte', kind: 'dp' },
  { id: 'platinum', label: 'Pokémon Platinum', gen: 4, gender: 'byte', kind: 'pt' },
  { id: 'heartgold', label: 'Pokémon HeartGold', gen: 4, gender: 'byte', kind: 'hgss' },
  { id: 'soulsilver', label: 'Pokémon SoulSilver', gen: 4, gender: 'byte', kind: 'hgss' },
  { id: 'black', label: 'Pokémon Black', gen: 5, gender: 'byte', kind: 'bw' },
  { id: 'white', label: 'Pokémon White', gen: 5, gender: 'byte', kind: 'bw' },
  { id: 'black2', label: 'Pokémon Black 2', gen: 5, gender: 'byte', kind: 'b2w2' },
  { id: 'white2', label: 'Pokémon White 2', gen: 5, gender: 'byte', kind: 'b2w2' }
 ];
 const BY_ID = Object.fromEntries(GAMES.map(g => [g.id, g]));

 /* ---------------- templates ---------------- */
 const cache = new Map();
 const b64 = s => { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
 async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
 }
 async function template(key) {
  if (!cache.has(key)) {
   const T = G.NewSaveTemplates; if (!T || !T[key]) fail('New-save template data is missing (new-save-templates.js).');
   cache.set(key, gunzip(b64(T[key].gz)).then(raw => {
    if (raw.length !== T[key].size) fail('New-save template is damaged.');
    return raw;
   }));
  }
  return (await cache.get(key)).slice();
 }

 /* ---------------- IDs ---------------- */
 function rand16() {
  const v = new Uint16Array(1);
  for (;;) { G.crypto.getRandomValues(v); if (v[0] !== 0) return v[0]; }
 }
 function idArg(v, what) {
  if (v === undefined || v === null || v === '') return rand16();
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 65535) fail(`${what} must be a whole number from 0 to 65535.`);
  return n;
 }
 function genderArg(v) {
  if (v === undefined || v === null || v === '') return 0;
  const s = String(v).toLowerCase();
  if (v === 0 || ['0', 'm', 'male', 'boy'].includes(s)) return 0;
  if (v === 1 || ['1', 'f', 'female', 'girl'].includes(s)) return 1;
  fail('Gender must be boy or girl.');
 }

 /* ---------------- text ---------------- */
 const G4 = { ' ': 0x1de, '!': 0x1ab, '?': 0x1ac, ',': 0x1ad, '.': 0x1ae, '-': 0x1be, "'": 0x1b3, '♂': 0x1bb, '♀': 0x1bc };
 for (let i = 0; i < 26; i++) { G4[String.fromCharCode(65 + i)] = 0x12b + i; G4[String.fromCharCode(97 + i)] = 0x145 + i; }
 for (let i = 0; i < 10; i++) G4[String(i)] = 0x121 + i;
 const G4R = Object.fromEntries(Object.entries(G4).map(([k, v]) => [v, k]));
 const ALLOWED = /^[A-Za-z0-9 !?,.'\-♂♀]+$/;
 function cleanName(name, game) {
  const s = String(name ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/’/g, "'");
  if (!s) fail('Enter a trainer name.');
  if ([...s].length > 7) fail(`${game.label} trainer names can be at most 7 characters.`);
  if (!ALLOWED.test(s)) fail('Use letters, numbers, spaces and . , ! ? \' - ♂ ♀ only.');
  return s;
 }
 function encode(game, s) {
  if (game.gen === 1 || game.gen === 2) {
   const t = s.replace(/'/g, '’'); // the GB games draw the apostrophe as ’
   const enc = game.gen === 1 ? G.Gen1Inspect.encodeName(t, false, 11) : G.Gen2Inspect.encodeName(t, 'en', 11);
   if (!enc) fail(`${game.label} can't show one of these characters.`);
   return Uint8Array.from(enc);
  }
  if (game.gen === 3) {
   const enc = G.Gen3Classic.encode(s, 7, 2);
   if (!enc) fail(`${game.label} can't show one of these characters.`);
   const out = new Uint8Array(8).fill(0xff); out.set(enc); return out;
  }
  const out = new Uint8Array(16); let at = 0;
  for (const ch of s) {
   const c = game.gen === 4 ? G4[ch] : ch === '♂' ? 0x246d : ch === '♀' ? 0x246e : ch.charCodeAt(0);
   if (c === undefined) fail(`${game.label} can't show one of these characters.`);
   w16(out, at, c); at += 2;
  }
  w16(out, at, 0xffff);
  return out;
 }
 function decode16(b, o, gen) {
  let s = '';
  for (let i = 0; i < 8; i++) {
   const v = u16(b, o + i * 2); if (v === 0xffff) return s;
   s += gen === 4 ? (G4R[v] ?? '�') : v === 0x246d ? '♂' : v === 0x246e ? '♀' : String.fromCharCode(v);
  }
  return s;
 }

 /* ---------------- Gen I ---------------- */
 const G1 = { name: 0x2598, tid: 0x2605, sumStart: 0x2598, sumEnd: 0x3522, sum: 0x3523 };
 const g1sum = b => { let s = 0; for (let i = G1.sumStart; i <= G1.sumEnd; i++) s += b[i]; return ~s & 255; };
 function gen1(b, game, o) {
  b.set(encode(game, o.name), G1.name); wbe16(b, G1.tid, o.tid);
  b[G1.sum] = g1sum(b);
 }
 function read1(b) { return { name: G.Gen1Inspect.decodeName(b.subarray(G1.name, G1.name + 11), false), tid: be16(b, G1.tid), sid: 0, gender: 0 }; }
 function check1(b) {
  const p = G.Gen1Inspect.profile(b); if (!p || p.id !== 'gen1-int') fail('Gen I reader did not accept the save.');
  if (b[G1.sum] !== g1sum(b)) fail('Gen I checksum mismatch.');
  const r = G.Gen1Inspect.parse(b); if (r.party.length || r.invalidRecords.length) fail('Gen I reader found unexpected data.');
 }

 /* ---------------- Gen II ---------------- */
 // Player data starts at 0x2009 (TID, then name); the backup copy of that data starts at 0x15C7 (GS) / 0x1209 (Crystal).
 const G2 = { gs: { profile: 'gen2-gs-int', copy: 0x15c7, end: 0x2d68, sum: 0x2d69, sum2: 0x7e6d }, c: { profile: 'gen2-c-int', copy: 0x1209, end: 0x2b82, sum: 0x2d0d, sum2: 0x1f0d } };
 const g2sum = (b, end) => { let s = 0; for (let i = 0x2009; i <= end; i++) s += b[i]; return s & 0xffff; };
 function gen2(b, game, o) {
  const L = G2[game.kind], name = encode(game, o.name);
  for (const at of [0x2009, L.copy]) { wbe16(b, at, o.tid); b.set(name, at + 2); }
  const s = g2sum(b, L.end); w16(b, L.sum, s); w16(b, L.sum2, s);
 }
 function read2(b, game) {
  const L = G2[game.kind];
  for (let i = 0; i < 13; i++) if (b[0x2009 + i] !== b[L.copy + i]) fail('Gen II backup copy differs.');
  return { name: G.Gen2Inspect.decodeName(b.subarray(0x200b, 0x200b + 11), 'en'), tid: be16(b, 0x2009), sid: 0, gender: game.kind === 'c' ? b[0x3e3d] : null };
 }
 function check2(b, game) {
  const L = G2[game.kind], p = G.Gen2Inspect.profile(b);
  if (!p || p.id !== L.profile) fail('Gen II reader did not accept the save.');
  if (u16(b, L.sum) !== g2sum(b, L.end) || u16(b, L.sum2) !== g2sum(b, L.end)) fail('Gen II checksum mismatch.');
  const r = G.Gen2Inspect.parse(b); if (r.party.length || r.invalidRecords.length || r.warnings.some(w => /checksum/i.test(w) && !/not covered/.test(w))) fail('Gen II reader found unexpected data.');
 }

 /* ---------------- Gen III ---------------- */
 const SECTOR_SIZE0 = 3884;
 const g3sum = (b, o, n) => { let s = 0; for (let i = 0; i < n; i += 4) s = (s + u32(b, o + i)) >>> 0; return ((s >>> 16) + (s & 0xffff)) & 0xffff; };
 // every saved copy of section 0 (trainer info: name 0x00, gender 0x08, TID 0x0A, SID 0x0C)
 function g3sections(b) {
  const out = [];
  for (let s = 0; s < 32; s++) { const o = s * 0x1000; if (u32(b, o + 0xff8) === 0x08012025 && u16(b, o + 0xff4) === 0) out.push(o); }
  if (!out.length) fail('Template has no Gen III trainer section.');
  return out;
 }
 function newest3(b) { let best = -1, at = -1; for (const o of g3sections(b)) { const n = u32(b, o + 0xffc); if (n > best) { best = n; at = o; } } return at; }
 function gen3(b, game, o) {
  const name = encode(game, o.name);
  for (const at of g3sections(b)) {
   b.set(name, at); if (game.gender === 'byte') b[at + 8] = o.gender;
   w16(b, at + 10, o.tid); w16(b, at + 12, o.sid);
   w16(b, at + 0xff6, g3sum(b, at, SECTOR_SIZE0));
  }
 }
 function read3(b) { const at = newest3(b); return { name: G.Gen3Classic.decode(b.subarray(at, at + 8), 2), tid: u16(b, at + 10), sid: u16(b, at + 12), gender: b[at + 8] }; }
 function check3(b, game) {
  const info = G.SaveSniff.identify(b);
  if (info.family !== 'vanilla-gen3' || info.gen3 !== game.kind) fail('Gen III reader did not recognise the save.');
  if (typeof G.__gen3Body === 'function' && !G.__gen3Body(b)) fail('Gen III sector checksum mismatch.');
  for (const at of g3sections(b)) if (u16(b, at + 0xff6) !== g3sum(b, at, SECTOR_SIZE0)) fail('Gen III sector checksum mismatch.');
 }

 /* ---------------- Gen IV ---------------- */
 // General block (two partitions, 0 and 0x40000); trainer info: name, TID, SID, gender.
 const G4L = {
  dp: { profile: 'dp', len: 0xc100, foot: 0x14, name: 0x64, tid: 0x74, sid: 0x76, gender: 0x7c },
  pt: { profile: 'pt', len: 0xcf2c, foot: 0x14, name: 0x68, tid: 0x78, sid: 0x7a, gender: 0x80 },
  hgss: { profile: 'hgss', len: 0xf628, foot: 0x10, name: 0x64, tid: 0x74, sid: 0x76, gender: 0x7c }
 };
 function crc16(b, start, len) { let c = 0xffff; for (let i = start; i < start + len; i++) { c ^= b[i] << 8; for (let j = 0; j < 8; j++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff; } return c; }
 const g4valid = (b, base, L) => [0x20060623, 0x20070903].includes(u32(b, base + L.len - 8)) && u32(b, base + L.len - 12) === L.len && crc16(b, base, L.len - L.foot) === u16(b, base + L.len - 2);
 function gen4(b, game, o) {
  const L = G4L[game.kind], name = encode(game, o.name); let n = 0;
  for (const base of [0, 0x40000]) {
   if (!g4valid(b, base, L)) continue;
   b.set(name, base + L.name); w16(b, base + L.tid, o.tid); w16(b, base + L.sid, o.sid);
   if (game.gender === 'byte') b[base + L.gender] = o.gender;
   w16(b, base + L.len - 2, crc16(b, base, L.len - L.foot)); n++;
  }
  if (!n) fail('Template has no valid Gen IV general block.');
 }
 function read4(b, game) {
  const L = G4L[game.kind], p = G.Gen4Inspect.profile(b); if (!p) fail('Gen IV reader did not accept the save.');
  const base = p.general.base;
  return { name: decode16(b, base + L.name, 4), tid: u16(b, base + L.tid), sid: u16(b, base + L.sid), gender: b[base + L.gender] };
 }
 function check4(b, game) {
  const L = G4L[game.kind], r = G.Gen4Inspect.parse(b);
  if (r.profile !== L.profile || r.party.length || r.invalidRecords.length || r.warnings.some(w => /damaged|ambiguous/.test(w))) fail('Gen IV reader found unexpected data.');
 }

 /* ---------------- Gen V ---------------- */
 // Primary partition at 0, backup at +0x24000 (BW) / +0x26000 (B2W2). Each block has its CRC right
 // after it (+2) and again in the checksum table; the table has its own CRC.
 // Trainer block 0x19400: name 0x04, TID 0x14, SID 0x16, gender 0x21.
 // Black/White also keep the player in block 0x1FA00 (Black City / White Forest records: TID+SID, and in
 // Black a name after each); those are found by the template's own TID+SID and name.
 const G5L = {
  bw: { profile: 'bw', backup: 0x24000, table: 0x23f00, tableLen: 0x8c, blocks: [[0x19400, 0x68, 27], [0x1fa00, 0x2dc, 43]] },
  b2w2: { profile: 'b2w2', backup: 0x26000, table: 0x25f00, tableLen: 0x94, blocks: [[0x19400, 0xb0, 27]] }
 };
 const g5tableOk = (b, base, L) => crc16(b, base + L.table, L.tableLen) === u16(b, base + L.table + L.tableLen + 14);
 function gen5(b, game, o) {
  const L = G5L[game.kind], name = encode(game, o.name); let n = 0;
  for (const base of [0, L.backup]) {
   if (!g5tableOk(b, base, L)) continue;
   const t = base + 0x19400, oldId = u32(b, t + 0x14), oldName = b.slice(t + 4, t + 20);
   for (const [start, len, idx] of L.blocks) {
    const s = base + start;
    if (crc16(b, s, len) !== u16(b, s + len + 2)) fail('Template Gen V block checksum mismatch.');
    if (start === 0x19400) {
     b.set(name, t + 4); w16(b, t + 0x14, o.tid); w16(b, t + 0x16, o.sid);
     if (game.gender === 'byte') b[t + 0x21] = o.gender;
    } else {
     for (let i = s; i + 4 <= s + len; i += 2) {
      if (u32(b, i) !== oldId) continue;
      w16(b, i, o.tid); w16(b, i + 2, o.sid);
      // Black's records: TID+SID, 4 bytes, then the 16-byte name
      if (i + 24 <= s + len && oldName.every((v, k) => b[i + 8 + k] === v)) b.set(name, i + 8);
     }
    }
    const c = crc16(b, s, len); w16(b, s + len + 2, c); w16(b, base + L.table + idx * 2, c);
   }
   w16(b, base + L.table + L.tableLen + 14, crc16(b, base + L.table, L.tableLen)); n++;
  }
  if (!n) fail('Template has no valid Gen V save.');
 }
 function read5(b, game) {
  const L = G5L[game.kind], t = 0x19400;
  if (g5tableOk(b, L.backup, L)) for (let i = 0; i < 0x30; i++) if (b[t + i] !== b[L.backup + t + i]) fail('Gen V backup copy differs.');
  return { name: decode16(b, t + 4, 5), tid: u16(b, t + 0x14), sid: u16(b, t + 0x16), gender: b[t + 0x21] };
 }
 function check5(b, game) {
  const L = G5L[game.kind], r = G.Gen5Inspect.parse(b);
  if (r.profile !== L.profile || r.copy !== 'primary' || r.writeBlocked || r.party.length || r.invalidRecords.length) fail('Gen V reader found unexpected data.');
  for (const base of [0, L.backup]) {
   if (!g5tableOk(b, base, L)) { if (base === 0) fail('Gen V checksum table mismatch.'); continue; }
   for (const [start, len, idx] of L.blocks) { const c = crc16(b, base + start, len); if (c !== u16(b, base + start + len + 2) || c !== u16(b, base + L.table + idx * 2)) fail('Gen V block checksum mismatch.'); }
  }
 }

 const WRITE = { 1: gen1, 2: gen2, 3: gen3, 4: gen4, 5: gen5 };
 const READ = { 1: read1, 2: read2, 3: read3, 4: read4, 5: read5 };
 const CHECK = { 1: check1, 2: check2, 3: check3, 4: check4, 5: check5 };

 function info(bytes, id) { const game = BY_ID[id] || fail('Unknown game.'); return READ[game.gen](new Uint8Array(bytes), game); }

 async function make(id, opts = {}) {
  const game = BY_ID[id] || fail('Unknown game: ' + id);
  const name = cleanName(opts.name, game);
  const gender = game.gender ? genderArg(opts.gender) : 0;
  const tid = idArg(opts.tid, 'Trainer ID');
  const sid = game.gen >= 3 ? idArg(opts.sid, 'Secret ID') : 0;
  const key = game.gender === 'templates' && gender === 1 ? id + '_f' : id;
  const b = await template(key);
  WRITE[game.gen](b, game, { name, gender, tid, sid });
  // read the result back with the site's readers and our own field reader
  CHECK[game.gen](b, game);
  const got = READ[game.gen](b, game);
  if (got.name.replace(/’/g, "'") !== name || got.tid !== tid || got.sid !== sid) fail(`Check failed: the new save reads back as ${got.name} ${got.tid}/${got.sid}.`);
  if (game.gender && got.gender !== null && got.gender !== gender) fail('Check failed: gender reads back wrong.');
  return b;
 }

 G.NewSave = Object.freeze({
  games: Object.freeze(GAMES.map(g => Object.freeze({ id: g.id, label: g.label, gen: g.gen, maxName: 7, gender: !!g.gender, ext: '.sav' }))),
  make, info,
  preload: () => Promise.all(Object.keys(G.NewSaveTemplates || {}).map(template)).then(() => true)
 });
})();
