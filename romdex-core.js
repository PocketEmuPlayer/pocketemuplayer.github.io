/* romdex-core.js — read a Game Boy Advance Pokémon game (official Ruby/Sapphire/Emerald/FireRed/LeafGreen or a ROM hack
 * built on them: Complete FireRed Upgrade hacks such as Radical Red and Unbound, Dynamic Pokémon Expansion, binary hacks)
 * into a Pokédex: species (names, base stats, types, abilities, growth, sprites), moves, abilities, items, level-up
 * learnsets, evolutions, trainers and wild Pokémon. Runs in the browser (and in Node for tests); nothing is uploaded.
 *
 * How tables are found, for each one: the pointer in the game's own header (the "GF ROM header" at 0x100, in FireRed,
 * LeafGreen, Emerald and the hacks built on them), checked against what the table must contain (Bulbasaur, Pound, ...);
 * when the header has no pointer or it doesn't check out (Ruby/Sapphire have no such header; some hacks move a table
 * without updating it), the table is found by its content. Every table is read until its entries stop making sense.
 * RomDex.read(bytes) -> { game, base, species[], moves[], abilities[], items[], types[], trainers[], wild[], notes[] }
 */
(function (root) {
 'use strict';
 const P0 = 0x08000000;
 const CH = { 0: ' ', 0x1B: 'é', 0xAB: '!', 0xAC: '?', 0xAD: '.', 0xAE: '-', 0xAF: '·', 0xB0: '…', 0xB1: '“', 0xB2: '”', 0xB3: '‘', 0xB4: '’', 0xB5: '♂', 0xB6: '♀', 0xB8: ',', 0xBA: '/', 0x2D: '&', 0x5C: '(', 0x5D: ')', 0xF0: ':', 0x35: '=', 0x36: ';', 0x51: '¿', 0x52: '¡', 0x53: 'PK', 0x54: 'MN', 0x55: 'PO', 0x56: 'Ké', 0x57: 'BL', 0x58: 'OC', 0x59: 'K', 0x79: '↑', 0x7A: '↓', 0x7B: '←', 0x7C: '→', 0x84: 'ᵉ', 0x85: '<', 0x86: '>', 0xB7: '$', 0xB9: '×' };
 const ENC = {}; for (let i = 0; i < 26; i++) { ENC[String.fromCharCode(65 + i)] = 0xBB + i; ENC[String.fromCharCode(97 + i)] = 0xD5 + i; } for (let i = 0; i < 10; i++) ENC[String(i)] = 0xA1 + i; ENC[' '] = 0; ENC['-'] = 0xAE; ENC['.'] = 0xAD;
 const enc = s => Uint8Array.from([...s].map(c => ENC[c] ?? 0));

 function Rom(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length;
  const r = {
   b, n,
   u8: o => b[o] | 0, u16: o => (o >= 0 && o + 2 <= n ? dv.getUint16(o, true) : 0), u32: o => (o >= 0 && o + 4 <= n ? dv.getUint32(o, true) : 0), s8: o => (o >= 0 && o < n ? dv.getInt8(o) : 0),
   isPtr: v => v >= P0 && v < P0 + n, ptr: o => { if (o < 0 || o + 4 > n) return -1; const v = dv.getUint32(o, true); return v >= P0 && v < P0 + n ? v - P0 : -1; },
   text(o, max, lenient) {
    let s = '';
    for (let i = 0; i < max && o + i < n; i++) {
     const x = b[o + i];
     if (x === 0xFF) break;
     if (x >= 0xBB && x <= 0xD4) s += String.fromCharCode(65 + x - 0xBB);
     else if (x >= 0xD5 && x <= 0xEE) s += String.fromCharCode(97 + x - 0xD5);
     else if (x >= 0xA1 && x <= 0xAA) s += String(x - 0xA1);
     else if (CH[x] !== undefined) s += CH[x];
     else if (lenient) s += '?';
     else return null; // not text
    }
    return s;
   },
   find(pat, from = 0, step = 1) { // all offsets of a byte pattern
    const out = [], f = pat[0];
    for (let i = from; i <= n - pat.length; i += step) { if (b[i] !== f) continue; let ok = true; for (let j = 1; j < pat.length; j++) if (b[i + j] !== pat[j]) { ok = false; break; } if (ok) out.push(i); }
    return out;
   },
   refsTo(off) { const v = off + P0, out = []; for (let i = 0; i + 4 <= n; i += 4) if (dv.getUint32(i, true) === v) out.push(i); return out; }
  };
  return r;
 }
 const titleCase = s => (/^[A-Z0-9 .'’\-♂♀é]+$/.test(s) && /[A-Z]{2}/.test(s) ? s.toLowerCase().replace(/(^|[\s\-.])([a-zé])/g, (m, a, c) => a + c.toUpperCase()) : s);

 /* ---------- names tables: fixed-stride text with a known start ---------- */
 // Find a names table whose entries `first` and `second` are consecutive (entry 1 and 2, entry 0 being "-" or "??????????").
 function namesTable(R, hdrOff, first, second, strides) {
  const tryAt = (base, st) => { const a = R.text(base + st, st), c = R.text(base + 2 * st, st); return a && c && a.toLowerCase() === first.toLowerCase() && c.toLowerCase() === second.toLowerCase(); };
  if (hdrOff != null) { const p = R.ptr(hdrOff); if (p >= 0) for (const st of strides) if (tryAt(p, st)) return { base: p, stride: st, via: 'header' }; }
  let best = null;
  for (const variant of [first, first.toUpperCase()]) {
   for (const hit of R.find(enc(variant))) {
    if (R.b[hit + variant.length] !== 0xFF) continue;
    for (const st of strides) { const base = hit - st; if (base >= 0 && tryAt(base, st)) { const len = countNames(R, base, st, 4000); if (!best || len > best.len) best = { base, stride: st, via: 'search', len }; } }
   }
  }
  return best;
 }
 function countNames(R, base, st, max) { let i = 1; while (i < max && base + (i + 1) * st <= R.n) { const t = R.text(base + i * st, st); if (t == null || (t === '' && R.text(base + (i + 1) * st, st) == null)) break; i++; } return i; }
 function readNames(R, t, max) { const out = []; if (!t) return out; const cnt = countNames(R, t.base, t.stride, max || 4000); for (let i = 0; i < cnt; i++) out.push(titleCase(R.text(t.base + i * t.stride, t.stride) || '')); return out; }

 /* ---------- LZ77 (GBA BIOS format) and sprites ---------- */
 function lz77(R, o, maxOut = 0x10000) {
  if (o < 0 || R.b[o] !== 0x10) return null;
  const size = R.b[o + 1] | R.b[o + 2] << 8 | R.b[o + 3] << 16; if (!size || size > maxOut) return null;
  const out = new Uint8Array(size); let s = o + 4, d = 0;
  while (d < size && s < R.n) {
   const flags = R.b[s++];
   for (let bit = 7; bit >= 0 && d < size; bit--) {
    if (flags >> bit & 1) { const x = R.b[s] << 8 | R.b[s + 1]; s += 2; const len = (x >> 12) + 3, back = (x & 0xFFF) + 1; if (back > d) return null; for (let k = 0; k < len && d < size; k++, d++) out[d] = out[d - back]; }
    else out[d++] = R.b[s++];
   }
  }
  return out;
 }
 /* 64x64 4bpp front sprite -> RGBA (transparent colour 0). */
 function spriteRGBA(tiles, pal) {
  const px = new Uint8ClampedArray(64 * 64 * 4); if (!tiles || !pal) return null;
  for (let t = 0; t < 64; t++) {
   const tx = (t % 8) * 8, ty = Math.floor(t / 8) * 8;
   for (let i = 0; i < 32; i++) {
    const v = tiles[t * 32 + i]; if (v === undefined) return px;
    for (let h = 0; h < 2; h++) {
     const c = h ? v >> 4 : v & 15, x = tx + (i % 4) * 2 + h, y = ty + Math.floor(i / 4), q = (y * 64 + x) * 4;
     if (!c) continue; const col = pal[c * 2] | pal[c * 2 + 1] << 8;
     px[q] = (col & 31) * 255 / 31; px[q + 1] = (col >> 5 & 31) * 255 / 31; px[q + 2] = (col >> 10 & 31) * 255 / 31; px[q + 3] = 255;
    }
   }
  }
  return px;
 }

 /* ---------- base stats (28-byte entries) ---------- */
 const BULBA = [45, 49, 49, 45, 65, 65];
 function statsTable(R, hdr) {
  const ok = base => { for (let i = 0; i < 6; i++) if (R.b[base + 28 + i] !== BULBA[i]) return false; return R.b[base + 28 + 6] <= 0x20; };
  if (hdr) { const p = R.ptr(0x1BC); if (p >= 0 && ok(p)) return { base: p, via: 'header' }; }
  // Some hacks rebalance Bulbasaur: accept the header pointer if Ivysaur..Venusaur look like stats too.
  if (hdr) { const p = R.ptr(0x1BC); if (p >= 0 && R.b[p + 28] > 0 && R.b[p + 28 + 0x13] <= 5 && R.b[p + 56 + 0x13] <= 5 && R.b[p + 84] > R.b[p + 28]) return { base: p, via: 'header (rebalanced)' }; }
  for (const hit of R.find(Uint8Array.from(BULBA))) if (hit >= 28 && ok(hit - 28)) return { base: hit - 28, via: 'search' };
  return null;
 }

 /* ---------- moves (12-byte battle data) ---------- */
 function movesTable(R, hdr) {
  // Pound: effect 0, power 40, type 0 (Normal), accuracy 100, PP 35.
  const ok = base => R.b[base + 12] === 0 && R.b[base + 13] === 40 && R.b[base + 14] === 0 && R.b[base + 15] === 100 && R.b[base + 16] === 35;
  if (hdr) { const p = R.ptr(0x1CC); if (p >= 0 && ok(p)) return { base: p, via: 'header' }; }
  for (const hit of R.find(Uint8Array.from([0, 40, 0, 100, 35]))) if (hit >= 12 && ok(hit - 12) && R.b[hit - 12 + 24 + 1] === 50) return { base: hit - 12, via: 'search' }; // Karate Chop power 50
  return null;
 }
 /* ---------- items (44-byte entries) ---------- */
 function itemsTable(R, hdr) {
  const ok = base => { const t = R.text(base + 44, 14); return t && /^master ball$/i.test(t); };
  if (hdr) { const p = R.ptr(0x1C8); if (p >= 0 && ok(p)) return { base: p, via: 'header' }; }
  for (const v of ['MASTER BALL', 'Master Ball']) for (const hit of R.find(enc(v))) if (hit >= 44 && ok(hit - 44)) return { base: hit - 44, via: 'search' };
  return null;
 }
 /* ---------- type names (7-byte entries) ---------- */
 function typeNames(R) {
  // Every type-name table in the game; expanded games keep the original 18-type one too, so the longest wins (it has Fairy).
  const FULL = { Fight: 'Fighting', Electr: 'Electric', Psychc: 'Psychic' }; let best = null;
  for (const v of ['NORMAL', 'Normal']) for (const hit of R.find(enc(v))) {
   for (const st of [7, 8, 9, 13]) {
    const t = R.text(hit + st, st); if (!t || !/^fight/i.test(t)) continue;
    const out = []; for (let i = 0; i < 40; i++) { const s = R.text(hit + i * st, st); if (s == null || (s === '' && i > 18)) break; const tc = titleCase(s); out.push(FULL[tc] || tc); }
    const fy = out.findIndex(x => /^fairy$/i.test(x)); out.length = fy >= 0 ? fy + 1 : Math.min(out.length, 18); // stop at the last type
    if (!best || out.length > best.length) best = out;
   }
  }
  return best || ['Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel', '???', 'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark'];
 }

 /* ---------- type chart: the battle engine's list of {attacker, defender, x10} matchups (0xFE = Foresight line, 0xFF end) ---------- */
 function typeChart(R) {
  for (const h of R.find(Uint8Array.from([0, 5, 5, 0, 8, 5]))) {
   const out = []; let i = h, ok = true;
   while (i + 3 <= R.n && R.b[i] !== 0xFF && out.length < 500) { if (R.b[i] === 0xFE) { i += 3; continue; } if (R.b[i] > 30 || R.b[i + 1] > 30 || ![0, 5, 10, 20].includes(R.b[i + 2])) { ok = false; break; } out.push([R.b[i], R.b[i + 1], R.b[i + 2] / 10]); i += 3; }
   if (ok && out.length >= 100) return out;
  }
  return null;
 }

 /* ---------- level-up learnsets ---------- */
 // A pointer table (one pointer per species) to lists in one of two formats: vanilla u16 (level << 9 | move, ends 0xFFFF)
 // or expanded {u16 move, u8 level} (CFRU / DPE, ends level 0xFF or move 0xFFFF).
 function parseLearn(R, o, fmt, maxMove) {
  const out = [];
  for (let i = 0; i < 120; i++) {
   if (fmt === 2) { const x = R.u16(o + i * 2); if (x === 0xFFFF) return out; const mv = x & 0x1FF, lv = x >> 9; if (!mv || mv > maxMove || lv > 100) return null; out.push([lv, mv]); }
   else { const mv = R.u16(o + i * 3), lv = R.b[o + i * 3 + 2]; if (lv === 0xFF || mv === 0xFFFF) return out; if (!mv || mv > maxMove || lv > 100) return null; out.push([lv, mv]); }
  }
  return null;
 }
 function learnTable(R, count, maxMove) {
  let best = null;
  for (let i = 0; i + 4 * 400 <= R.n; i += 4) {
   if (!R.isPtr(R.u32(i)) || !R.isPtr(R.u32(i + 4)) || !R.isPtr(R.u32(i + 4 * 200))) continue;
   let j = i; while (j + 4 <= R.n && R.isPtr(R.u32(j))) j += 4;
   const len = (j - i) / 4;
   if (len >= 380) for (const fmt of [2, 3]) {
    let good = 0;
    for (const k of [1, 2, 3, 4, 7, 25, 133, 150]) { const l = parseLearn(R, R.ptr(i + 4 * k), fmt, maxMove); if (l && l.length) good++; }
    if (good >= 7 && (!best || len > best.len)) best = { base: i, len: Math.min(len, count + 1), fmt };
   }
   i = j - 4 + 4 * 0; i = Math.max(i, j - 4);
  }
  return best;
 }

 /* ---------- evolutions ---------- */
 function evoTable(R) {
  // Bulbasaur (1) -> Ivysaur (2), Charmander (4) -> Charmeleon (5), Squirtle (7) -> Wartortle (8): each species' first entry.
  for (const st of [40, 64, 80, 128, 160]) {
   for (let p = 0; p + 8 * st + 8 <= R.n; p += 2) {
    if (R.u16(p + 4) !== 2 || R.u16(p + st + 4 + 0) === undefined) continue;
    const base = p - st;
    if (base < 0) continue;
    if (R.u16(base + 4 * st + 4) === 5 && R.u16(base + 7 * st + 4) === 8 && R.u16(base + 2 * st + 4) === 3 && R.u16(base + st) > 0 && R.u16(base + st) < 0x100) return { base, stride: st };
   }
  }
  return null;
 }
 const EVO = ['', 'Friendship', 'Friendship (day)', 'Friendship (night)', 'Level', 'Trade', 'Trade holding item', 'Use item', 'Level, Attack > Defense', 'Level, Attack = Defense', 'Level, Attack < Defense', 'Level (personality)', 'Level (personality)', 'Level (Ninjask)', 'Level (Shedinja)', 'Beauty',
  'Level in rain or fog', 'Knows a move of type', 'Level with a type in party', 'Level at a place', 'Level (male)', 'Level (female)', 'Level at night', 'Level during the day', 'Hold item at night', 'Hold item during the day', 'Knows move', 'With another Pokémon in party', 'Level at a time', 'Story flag', 'Critical hits', 'Level (nature)', 'Level (nature)', 'Damage then place', 'Item at a place', 'Level holding item', 'Use item while holding item', 'Knows move (male)', 'Knows move (female)', 'Use item at night'];

 /* ---------- trainers (40-byte entries) ---------- */
 function trainerTable(R, speciesCount, itemCount, moveCount) {
  const okEntry = o => { const fl = R.b[o], sz = R.b[o + 0x20]; if (fl > 3 || sz < 1 || sz > 6) return false; const p = R.ptr(o + 0x24); if (p < 0) return false; const st = fl & 1 ? 16 : 8, sp = R.u16(p + 4), lv = R.u16(p + 2); return sp > 0 && sp < speciesCount && lv >= 1 && lv <= 100 && R.text(o + 4, 12) != null; };
  let best = null;
  for (let i = 0; i + 40 * 50 <= R.n; i += 4) {
   if (!okEntry(i) || !okEntry(i + 40) || !okEntry(i + 80)) continue;
   let j = i; while (j + 40 <= R.n && (okEntry(j) || (R.text(j + 4, 12) === '' ))) j += 40;
   const len = (j - i) / 40;
   if (len >= 100 && (!best || len > best.len)) {
    // Trainer numbers as the game uses them: walk back over entries that are trainers without a usable team, down to
    // entry 0 (the empty "no trainer" entry).
    let start = i; const loose = o => o >= 0 && R.b[o] <= 3 && R.text(o + 4, 12) != null && (R.u32(o + 0x24) === 0 || R.isPtr(R.u32(o + 0x24)));
    const empty = o => { for (let k = 0; k < 40; k++) if (R.b[o + k] && k !== 1 && k < 0x20) return false; return true; };
    for (let k = 0; k < 8 && loose(start - 40) && !empty(start - 40); k++) start -= 40;
    const base = empty(start - 40) ? start - 40 : start; // stopped on entry 0 itself, or just after an empty entry 0
    best = { base, len: (j - base) / 40 };
   }
   i = j;
  }
  return best;
 }
 function classNames(R) {
  for (const v of ['YOUNGSTER', 'Youngster']) for (const hit of R.find(enc(v))) {
   for (const st of [13, 14]) { const arr = []; let base = hit; while (base - st >= 0 && R.text(base - st, st) != null && R.text(base - st, st) !== '' && arr.length < 200) base -= st; for (let i = 0; i < 120; i++) { const t = R.text(base + i * st, st); if (t == null) break; arr.push(titleCase(t)); } if (arr.length > 40 && arr.some(x => /leader/i.test(x))) return arr; }
  }
  return [];
 }

 /* ---------- wild Pokémon: map headers {group, map, pad2, land, water, rock, fish}, ends with group 0xFF ---------- */
 function wildTable(R, speciesCount) {
  const okInfo = (o, slots) => { const p = R.ptr(o + 4); if (p < 0) return false; for (let i = 0; i < slots; i++) { const mn = R.b[p + i * 4], mx = R.b[p + i * 4 + 1], sp = R.u16(p + i * 4 + 2); if (!mn || mn > 100 || mx < mn || mx > 100 || !sp || sp >= speciesCount) return false; } return true; };
  const okHdr = o => { if (R.b[o] > 60 || R.b[o + 1] > 120) return false; let any = false; for (const [k, slots] of [[4, 12], [8, 5], [12, 5], [16, 10]]) { const v = R.u32(o + k); if (!v) continue; if (!R.isPtr(v) || !okInfo(v - P0, slots)) return false; any = true; } return any; };
  let best = null;
  for (let i = 0; i + 20 * 20 <= R.n; i += 4) {
   if (!okHdr(i) || !okHdr(i + 20) || !okHdr(i + 40)) continue;
   let j = i; while (j + 20 <= R.n && okHdr(j)) j += 20;
   const len = (j - i) / 20; if (len >= 30 && (!best || len > best.len)) best = { base: i, len }; i = j;
  }
  return best;
 }

 /* ---------- map names: region map section of each map ---------- */
 function mapNames(R, wanted) {
  // Map group table: pointers to tables of pointers to 28-byte map headers (layout ptr, events ptr, scripts ptr, connections, music u16, layout id u16, mapsec u8 at 0x14).
  const okMap = o => o >= 0 && o + 28 <= R.n && R.isPtr(R.u32(o)) && R.isPtr(R.u32(o + 4)) && (R.u32(o + 8) === 0 || R.isPtr(R.u32(o + 8))) && (R.u32(o + 12) === 0 || R.isPtr(R.u32(o + 12))) && R.u16(o + 18) > 0 && R.u16(o + 18) < 0x1000 && R.b[o + 0x17] <= 0x10 && R.b[o + 0x16] <= 0x40;
  // Hacks can keep the original table and add a bigger one: every candidate is scored by how many of the maps the game
  // actually needs (its wild Pokémon areas) it holds, and the best one is used.
  let groups = null, bestScore = -1;
  const holds = (gs, gr, mp) => { const g = gs[gr]; if (g == null) return false; return okMap(R.ptr(g + 4 * mp)); };
  for (let i = 0; i + 4 * 20 <= R.n; i += 4) {
   const g0 = R.ptr(i); if (g0 < 0) continue;
   const m0 = R.ptr(g0); if (m0 < 0 || !okMap(m0)) continue;
   const g1 = R.ptr(i + 4); if (g1 < 0 || !okMap(R.ptr(g1))) continue;
   if (i >= 4 && R.ptr(i - 4) >= 0 && okMap(R.ptr(R.ptr(i - 4)))) continue; // only the start of a table
   let k = 0; const gs = []; while (k < 64) { const g = R.ptr(i + 4 * k); if (g < 0 || !okMap(R.ptr(g))) break; gs.push(g); k++; }
   if (k < 15) continue;
   const score = (wanted || []).reduce((n, [gr, mp]) => n + (holds(gs, gr, mp) ? 1 : 0), 0) * 100 + k;
   if (score > bestScore) { bestScore = score; groups = gs; }
  }
  if (!groups) return null;
  const mapsecOf = (gr, mp) => { const g = groups[gr]; if (g == null) return -1; const m = R.ptr(g + 4 * mp); return okMap(m) ? R.b[m + 0x14] : -1; };
  // Map section names: FireRed keeps a table of name pointers from section 0x58 (Pallet Town); RSE a table of 8-byte {x,y,w,h,name} from 0.
  let secName = null;
  const isName = (p, re) => p >= 0 && re.test(R.text(p, 30) || '');
  for (const [txt, first, nextRe] of [['PALLET TOWN', 0x58, /^viridian/i], ['LITTLEROOT TOWN', 0, /^oldale/i]]) {
   for (const v of [txt, titleCase(txt)]) for (const hit of R.find(enc(v))) {
    if (secName) break;
    for (const ref of R.refsTo(hit)) {
     // FR: pointer table, the reference is entry (0x58 - 0x58) = 0; RSE: entry 0 of 8-byte records (name ptr at +4).
     if (first === 0x58 && isName(R.ptr(ref + 4), nextRe)) { secName = s => { const p = R.ptr(ref + 4 * (s - 0x58)); return s >= 0x58 && p >= 0 ? R.text(p, 30) : null; }; break; }
     if (first === 0 && isName(R.ptr(ref + 8), nextRe)) { const base = ref - 4; secName = s => { const p = R.ptr(base + 8 * s + 4); return p >= 0 ? R.text(p, 30) : null; }; break; }
    }
   }
  }
  // A game with its own region (Unbound's Borrius) has no Pallet Town or Littleroot to anchor the names: its areas are
  // listed by map number. (A shape-based guess was tried and gave wrong names for Unbound, so it isn't used.)
  return { name: (gr, mp) => { const s = mapsecOf(gr, mp); const t = s >= 0 && secName ? secName(s) : null; return t ? titleCase(t) : null; },
   // A region map section by number (a Pokémon's met location is one of these in Gen III).
   section: s => { const t = secName ? secName(s) : null; return t ? titleCase(t) : null; } };
 }

 /* ---------- Game Boy Color (Gen II: Gold, Silver, Crystal and hacks built on them) ---------- */
 // Text: A-Z 0x80-0x99, a-z 0xA0-0xB9, 0-9 0xF6-0xFF, space 0x7F, ends with 0x50. Tables are found by their content.
 const GB_CH = { 0x54: 'POKé', 0x4A: 'PKMN', 0x7F: ' ', 0xE3: '-', 0xE6: '?', 0xE7: '!', 0xE8: '.', 0xF4: ',', 0xE0: '’', 0xE1: 'PK', 0xE2: 'MN', 0xEF: '♂', 0xF5: '♀', 0xEA: 'é', 0x9C: ':', 0x9A: '(', 0x9B: ')', 0xF3: '/', 0xD4: '’s', 0xD5: '’t', 0xD0: '’d', 0xD1: '’l', 0xD2: '’m', 0xD3: '’r', 0xD6: '’v', 0xBA: 'é' };
 function gbText(b, o, max) { let s = ''; for (let i = 0; i < max; i++) { const x = b[o + i]; if (x === 0x50 || x === undefined) return { s, len: i + 1 }; if (x >= 0x80 && x <= 0x99) s += String.fromCharCode(65 + x - 0x80); else if (x >= 0xA0 && x <= 0xB9) s += String.fromCharCode(97 + x - 0xA0); else if (x >= 0xF6) s += String(x - 0xF6); else if (GB_CH[x] !== undefined) s += GB_CH[x]; else return null; } return null; }
 const gbEnc = s => Uint8Array.from([...s].map(c => c >= 'A' && c <= 'Z' ? 0x80 + c.charCodeAt(0) - 65 : c >= 'a' && c <= 'z' ? 0xA0 + c.charCodeAt(0) - 97 : c === ' ' ? 0x7F : c === '-' ? 0xE3 : 0));
 const GB2_TYPES = []; Object.entries({ 0: 'Normal', 1: 'Fighting', 2: 'Flying', 3: 'Poison', 4: 'Ground', 5: 'Rock', 7: 'Bug', 8: 'Ghost', 9: 'Steel', 19: '???', 20: 'Fire', 21: 'Water', 22: 'Grass', 23: 'Electric', 24: 'Psychic', 25: 'Ice', 26: 'Dragon', 27: 'Dark' }).forEach(([k, v]) => { GB2_TYPES[Number(k)] = v; });
 /* ---------- Gen II: sprites, trainers and wild Pokémon (Gold, Silver, Crystal) ----------
    Table places from pret's symbol files (pokegold / pokesilver / pokecrystal, the same for Crystal 1.0 and 1.1), as
    bank:address. Hacks that keep the original header but move these tables fail the checks below and are left out. */
 const GB2_SYM = {
  crystal: { pics: [0x48, 0x4000], unown: [0x49, 0x4000], pal: [0x02, 0x68ce], groups: [0x0e, 0x5999], classes: [0x0b, 0x41ef], maps: [0x25, 0x4000], marks: [0x72, 0x68c3],
   wild: [['Johto', 'grass', 0x0a, 0x65e9], ['Johto', 'water', 0x0a, 0x711d], ['Kanto', 'grass', 0x0a, 0x7274], ['Kanto', 'water', 0x0a, 0x77f7]], picBank: b => b + 0x36 },
  gs: { pics: [0x12, 0x4000], unown: [0x1f, 0x4000], pal: [0x02, 0x6d3d], groups: [0x0e, 0x593e], classes: [0x6c, 0x4955], maps: [0x25, 0x40ed], marks: [0x24, 0x6382],
   wild: [['Johto', 'grass', 0x0a, 0x6b35], ['Johto', 'water', 0x0a, 0x7669], ['Kanto', 'grass', 0x0a, 0x77c0], ['Kanto', 'water', 0x0a, 0x7d43]], picBank: b => (b === 0x13 ? 0x1f : b === 0x14 ? 0x20 : b === 0x1f ? 0x2e : b) }
 };
 const gbA = (bank, addr) => bank * 0x4000 + (addr >= 0x4000 ? addr - 0x4000 : addr);
 // pokecrystal's picture compression (Gold, Silver and Crystal use the same)
 function gbLZ(b, o, limit) {
  const out = []; let guard = 0;
  while (o < b.length && guard++ < 100000) {
   const c = b[o++]; if (c === 0xFF) return Uint8Array.from(out);
   let cmd, n; if ((c & 0xE0) === 0xE0) { cmd = (c >> 2) & 7; n = ((c & 3) << 8) + b[o++] + 1; } else { cmd = c >> 5; n = (c & 0x1F) + 1; }
   if (cmd === 0) { for (let i = 0; i < n; i++) out.push(b[o++]); }
   else if (cmd === 1) { const v = b[o++]; for (let i = 0; i < n; i++) out.push(v); }
   else if (cmd === 2) { const x = b[o++], y = b[o++]; for (let i = 0; i < n; i++) out.push(i & 1 ? y : x); }
   else if (cmd === 3) { for (let i = 0; i < n; i++) out.push(0); }
   else {
    const x = b[o++]; let src; if (x & 0x80) src = out.length - (x & 0x7F) - 1; else src = (x << 8) | b[o++];
    for (let i = 0; i < n; i++) {
     const k = cmd === 6 ? src - i : src + i; if (k < 0 || k >= out.length) return null;
     const v = out[k]; out.push(cmd === 5 ? parseInt(v.toString(2).padStart(8, '0').split('').reverse().join(''), 2) : v);
    }
   }
   if (out.length > limit) return Uint8Array.from(out);
  }
  return null;
 }
 // a 2bpp picture (tiles column by column) in the four GBC shades, white as see-through, centred in 64x64
 function gb2Sprite(R, sp) {
  const { off, w, h, pal } = sp, need = w * h * 16, d = gbLZ(R.b, off, need); if (!d || d.length < need) return null;
  const px = new Uint8ClampedArray(64 * 64 * 4), ox = (64 - w * 8) >> 1, oy = 64 - h * 8;
  const shade = [null, pal[0], pal[1], [16, 16, 24]];
  for (let t = 0; t < w * h; t++) {
   const tx = Math.floor(t / h), ty = t % h;
   for (let r = 0; r < 8; r++) {
    const lo = d[t * 16 + r * 2], hi = d[t * 16 + r * 2 + 1];
    for (let c = 0; c < 8; c++) {
     const v = ((lo >> (7 - c)) & 1) | (((hi >> (7 - c)) & 1) << 1); if (!v) continue;
     const x = ox + tx * 8 + c, y = oy + ty * 8 + r, i = (y * 64 + x) * 4, col = shade[v];
     px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = 255;
    }
   }
  }
  return px;
 }
 // text with the few control characters the tables use (line breaks, <RIVAL>…) read as spaces
 function gbLoose(b, o, max) { let s = ''; for (let i = 0; i < max; i++) { const x = b[o + i]; if (x === 0x50 || x === undefined) return { s: s.replace(/\s+/g, ' ').trim(), len: i + 1 }; if (x >= 0x80 && x <= 0x99) s += String.fromCharCode(65 + x - 0x80); else if (x >= 0xA0 && x <= 0xB9) s += String.fromCharCode(97 + x - 0xA0); else if (x >= 0xF6) s += String(x - 0xF6); else if (GB_CH[x] !== undefined) s += GB_CH[x]; else s += ' '; } return null; }
 function gb2Extras(R, title, st, species, items, notes) {
  const g = /PM_CRYSTAL/.test(title) ? GB2_SYM.crystal : /POKEMON_(GLD|SLV)/.test(title) ? GB2_SYM.gs : null;
  const out = { trainers: [], wild: [] }; if (!g) { notes.push('Sprites, trainers and wild Pokémon are read from Gold, Silver and Crystal; this game’s tables weren’t recognised.'); return out; }
  const b = R.b, ptr2 = o => b[o] | b[o + 1] << 8, n = species.length;
  // sprites + colours
  let pics = 0;
  for (const sp of species) {
   const id = sp.id; if (!id || id > 251 || st == null) continue;
   const size = b[st + (id - 1) * 32 + 17], w = size >> 4, h = size & 15; if (!w || !h || w > 7 || h > 7) continue;
   const e = id === 201 ? gbA(...g.unown) : gbA(...g.pics) + (id - 1) * 6, bank = g.picBank(b[e]), off = gbA(bank, ptr2(e + 1));
   const po = gbA(...g.pal) + id * 8, c = v => [((v & 31) * 255 / 31) | 0, (((v >> 5) & 31) * 255 / 31) | 0, (((v >> 10) & 31) * 255 / 31) | 0];
   if (off >= R.n) continue;
   sp.sprite = { gb2: true, off, w, h, pal: [c(ptr2(po)), c(ptr2(po + 2))] };
   if (id <= 3 && gbLZ(b, off, w * h * 16)) pics++;
  }
  if (!pics) { for (const sp of species) delete sp.sprite; notes.push('Sprites weren’t found where this game keeps them.'); }
  // place names: map header (9 bytes, landmark at +5) -> landmark (x, y, name pointer)
  const mapsBank = g.maps[0], marksBank = g.marks[0];
  const place = (grp, map) => {
   try {
    const gp = ptr2(gbA(...g.maps) + (grp - 1) * 2); const hdr = gbA(mapsBank, gp) + (map - 1) * 9, lm = b[hdr + 5];
    const np = ptr2(gbA(...g.marks) + lm * 4 + 2), t = gbLoose(b, gbA(marksBank, np), 40);
    return t && t.s ? titleCase(t.s) : null;
   } catch { return null; }
  };
  // wild Pokémon: grass = map, 3 rates, 7 x 3 (level, species) for morning / day / night; water = map, rate, 3 x (level, species)
  for (const [region, kind, bank, addr] of g.wild) {
   let o = gbA(bank, addr), guard = 0;
   while (b[o] !== 0xFF && guard++ < 200) {
    const grp = b[o], map = b[o + 1]; if (!grp || grp > 40) break;
    if (kind === 'grass') {
     const areas = ['Morning', 'Day', 'Night'].map((t, k) => ({ kind: `Grass (${t.toLowerCase()})`, rate: b[o + 2 + k], mons: Array.from({ length: 7 }, (_, i) => { const q = o + 5 + k * 14 + i * 2; return { min: b[q], max: b[q], species: b[q + 1] }; }) }));
     out.wild.push({ group: grp, map, name: place(grp, map) || `${region} map ${grp}.${map}`, areas }); o += 47;
    } else {
     const mons = Array.from({ length: 3 }, (_, i) => ({ min: b[o + 3 + i * 2], max: b[o + 3 + i * 2], species: b[o + 4 + i * 2] }));
     const w = { group: grp, map, name: place(grp, map) || `${region} map ${grp}.${map}`, areas: [{ kind: 'Surfing', rate: b[o + 2], mons }] };
     const same = out.wild.find(x => x.group === grp && x.map === map); if (same) same.areas.push(...w.areas); else out.wild.push(w); o += 9;
    }
   }
  }
  if (out.wild.some(w => w.areas.some(a => a.mons.some(m => !m.species || m.species > 251 || !m.min || m.min > 100)))) { out.wild = []; notes.push('Wild Pokémon weren’t found where this game keeps them.'); }
  // trainers: classes -> list of trainers (name, kind, party until 0xFF)
  const classNames = ['']; { let o = gbA(...g.classes); for (let i = 0; i < 70; i++) { const t = gbLoose(b, o, 20); if (!t) break; classNames.push(titleCase(t.s)); o += t.len; } }
  const gBase = gbA(...g.groups), gBank = g.groups[0], starts = [];
  for (let c = 0; c < classNames.length - 1; c++) starts.push(gbA(gBank, ptr2(gBase + c * 2)));
  let tid = 0, bad = 0;
  for (let c = 0; c < starts.length; c++) {
   let o = starts[c]; const end = c + 1 < starts.length && starts[c + 1] > o ? starts[c + 1] : o + 0x400;
   let guard = 0;
   while (o < end && guard++ < 80) {
    const nm = gbLoose(b, o, 12); if (!nm) break; o += nm.len;
    const type = b[o++]; if (type > 3) { bad++; break; }
    const team = [];
    while (b[o] !== 0xFF && team.length < 6) {
     const m = { level: b[o], species: b[o + 1], iv: 16 }; o += 2;
     if (type & 2) { m.item = b[o++]; }
     if (type & 1) { m.moves = [b[o], b[o + 1], b[o + 2], b[o + 3]].filter(Boolean); o += 4; }
     if (!m.species || m.species > 251 || !m.level || m.level > 100) { bad++; break; }
     team.push(m);
    }
    o++; // end of party
    if (team.length) out.trainers.push({ id: ++tid, name: titleCase(nm.s), cls: classNames[c + 1] || '', double: false, team });
   }
  }
  if (bad > 5 || !out.trainers.length) { out.trainers = []; notes.push('Trainers weren’t found where this game keeps them.'); }
  return out;
 }

 function readGB2(R, notes) {
  const title = String.fromCharCode(...R.b.subarray(0x134, 0x143)).replace(/\0.*$/, '').trim();
  const nameList = (start, count) => { const out = [''], seen = []; let o = start; for (let i = 0; i < count; i++) { const t = gbText(R.b, o, 30); if (!t) break; out.push(titleCase(t.s)); o += t.len; } return out; };
  // species names: fixed 10-byte entries starting at Bulbasaur
  const nHit = R.find(Uint8Array.from([...gbEnc('BULBASAUR'), 0x50])).find(h => gbText(R.b, h + 10, 10) && /^ivysaur/i.test(gbText(R.b, h + 10, 10).s));
  if (nHit == null) throw new Error('No Pokémon names found in this Game Boy Color game.');
  // fixed 10-byte names; a 10-letter name (CHARMANDER) has no end marker
  const fixed = o => { const b10 = new Uint8Array(11); b10.set(R.b.subarray(o, o + 10)); b10[10] = 0x50; const t = gbText(b10, 0, 11); return t && t.s ? t.s : null; };
  const names = ['']; for (let i = 0; i < 400; i++) { const t = fixed(nHit + i * 10); if (!t) break; names.push(titleCase(t)); }
  // base stats: 32-byte entries starting with the species number
  const st = R.find(Uint8Array.from([1, 45, 49, 49, 45, 65, 65]))[0];
  // the names table runs on into other text: species end where the base-stats table stops counting 1, 2, 3 ...
  if (st != null) for (let i = 1; i < names.length; i++) if (R.b[st + (i - 1) * 32] !== i) { names.length = i; break; }
  const typeAt = i => GB2_TYPES[i] || `Type ${i}`;
  // moves: 7-byte entries {animation (= move id), effect, power, type, accuracy /255, PP, effect chance}
  const mvHit = R.find(Uint8Array.from([1, 0, 40, 0, 255, 35, 0]))[0];
  const mnHit = R.find(Uint8Array.from([...gbEnc('POUND'), 0x50, ...gbEnc('KARATE CHOP'), 0x50]))[0];
  const moveNames = mnHit != null ? nameList(mnHit, 400) : [];
  const moves = [];
  for (let i = 1; i < moveNames.length; i++) {
   const o = mvHit + (i - 1) * 7, m = { id: i, name: moveNames[i] };
   if (mvHit != null && R.b[o] === i) { m.power = R.b[o + 2]; m.type = typeAt(R.b[o + 3]); m.accuracy = Math.round(R.b[o + 4] * 100 / 255); m.pp = R.b[o + 5]; m.priority = 0; m.split = !m.power ? 'Status' : R.b[o + 3] >= 20 ? 'Special' : 'Physical'; }
   moves.push(m);
  }
  const itHit = R.find(Uint8Array.from([...gbEnc('MASTER BALL'), 0x50, ...gbEnc('ULTRA BALL')]))[0];
  const items = itHit != null ? nameList(itHit, 255).map((n, i) => ({ id: i, name: n, price: 0, pocket: 0, desc: '' })) : [];
  // evolutions + level-up moves: a table of 2-byte (same bank) pointers, one per species
  const evHit = R.find(Uint8Array.from([1, 16, 2, 0, 1, 33]))[0];
  let evT = -1;
  if (evHit != null) { const bank = Math.floor(evHit / 0x4000), want = 0x4000 + evHit % 0x4000; for (let o = bank * 0x4000; o + 502 <= (bank + 1) * 0x4000; o += 1) if (R.u16(o) === want && R.u16(o + 2) >= 0x4000 && R.u16(o + 2) < 0x8000 && R.u16(o + 4) >= 0x4000 && R.u16(o + 4) < 0x8000) { evT = o; break; } }
  const bankOf = evT >= 0 ? Math.floor(evT / 0x4000) : 0;
  const species = [];
  for (let i = 1; i < names.length; i++) {
   const s = { id: i, name: names[i] };
   if (st != null) { const o = st + (i - 1) * 32; if (R.b[o] === i) { s.stats = [R.b[o + 1], R.b[o + 2], R.b[o + 3], R.b[o + 4], R.b[o + 5], R.b[o + 6]]; s.types = [...new Set([R.b[o + 7], R.b[o + 8]])].map(typeAt); s.catchRate = R.b[o + 9]; s.expYield = R.b[o + 10]; s.items = [R.b[o + 11], R.b[o + 12]].filter(Boolean).map(x => (items[x] || {}).name || `Item ${x}`); s.gender = R.b[o + 13]; s.growth = R.b[o + 22]; s.eggGroups = [R.b[o + 23] >> 4, R.b[o + 23] & 15]; s.abilities = []; s.total = s.stats.reduce((a, c) => a + c, 0); } }
   if (evT >= 0) {
    let p = bankOf * 0x4000 + R.u16(evT + (i - 1) * 2) - 0x4000; const ev = [], learn = [];
    for (let k = 0; k < 8 && R.b[p]; k++) {
     const m = R.b[p];
     if (m === 1) { ev.push({ to: R.b[p + 2], kind: 'Level', level: R.b[p + 1] }); p += 3; }
     else if (m === 2) { ev.push({ to: R.b[p + 2], kind: 'Use item', item: (items[R.b[p + 1]] || {}).name }); p += 3; }
     else if (m === 3) { ev.push({ to: R.b[p + 2], kind: R.b[p + 1] === 0xFF ? 'Trade' : 'Trade holding item', item: R.b[p + 1] === 0xFF ? undefined : (items[R.b[p + 1]] || {}).name }); p += 3; }
     else if (m === 4) { ev.push({ to: R.b[p + 2], kind: ['', 'Friendship', 'Friendship (day)', 'Friendship (night)'][R.b[p + 1]] || 'Friendship' }); p += 3; }
     else if (m === 5) { ev.push({ to: R.b[p + 3], kind: ['', 'Level, Attack < Defense', 'Level, Attack > Defense', 'Level, Attack = Defense'][R.b[p + 2]] || 'Level', level: R.b[p + 1] }); p += 4; }
     else break;
    }
    p++; // end of evolutions
    for (let k = 0; k < 60 && R.b[p]; k++, p += 2) learn.push([R.b[p], R.b[p + 1]]);
    if (ev.length) s.evo = ev.filter(e => e.to > 0 && e.to < names.length);
    if (learn.length) s.learn = learn;
   }
   species.push(s);
  }
  for (const s of species) for (const e of s.evo || []) { const t = species[e.to - 1]; if (t) (t.from = t.from || []).push(s.id); }
  // type chart: list of {attacker, defender, x10} (Gen II type numbers), 0xFE = Foresight line, 0xFF end
  let chart = null;
  for (const h of R.find(Uint8Array.from([0, 5, 5, 0, 9, 5]))) { const out = []; let i = h, ok = true; while (R.b[i] !== 0xFF && out.length < 300) { if (R.b[i] === 0xFE) { i++; continue; } if (R.b[i] > 30 || R.b[i + 1] > 30 || ![0, 5, 10, 20].includes(R.b[i + 2])) { ok = false; break; } out.push([R.b[i], R.b[i + 1], R.b[i + 2] / 10]); i += 3; } if (ok && out.length > 80) { chart = out; break; } }
  const base = /CRYSTAL/i.test(title) ? 'Crystal' : /SLV|SILVER/i.test(title) ? 'Silver' : /GLD|GOLD/i.test(title) ? 'Gold' : 'Gold/Silver/Crystal';
  if (st == null) notes.push('Base stats not found.'); if (evT < 0) notes.push('Evolutions and level-up moves not found.');
  const ex = gb2Extras(R, String.fromCharCode(...R.b.subarray(0x134, 0x13F)), st, species, items, notes);
  return { chart, gen: 2, game: { title, code: title, base, size: R.n, expanded: false }, species, moves, abilities: [''], items, types: GB2_TYPES.map(t => t || ''), trainers: ex.trainers, wild: ex.wild, notes, _rom: R };
 }

 /* ---------- the whole read ---------- */
 function read(bytes, progress) {
  const R = Rom(bytes), notes = [], say = s => { try { progress && progress(s); } catch {} };
  if (R.n > 0x150 && R.b[0x104] === 0xCE && R.b[0x105] === 0xED) {
   if (R.b[0x143] & 0x80 || /GOLD|SILVER|CRYSTAL|GLD|SLV/i.test(String.fromCharCode(...R.b.subarray(0x134, 0x143)))) return readGB2(R, notes);
   throw new Error('Game Boy games (Red, Blue, Yellow) aren’t readable yet. Game Boy Color (Gold, Silver, Crystal) and Game Boy Advance games are.');
  }
  if (R.n < 0x1000 || R.b[0xB2] !== 0x96) throw new Error('This isn’t a Game Boy Advance game file.');
  const code = String.fromCharCode(...R.b.subarray(0xAC, 0xB0)), title = String.fromCharCode(...R.b.subarray(0xA0, 0xAC)).replace(/\0.*$/, '');
  const hdr = R.u32(0x100) < 16 && R.isPtr(R.u32(0x144));
  const base = { BPR: 'FireRed', BPG: 'LeafGreen', BPE: 'Emerald', AXV: 'Ruby', AXP: 'Sapphire' }[code.slice(0, 3)] || 'unknown';
  if (base === 'unknown') notes.push(`Game code ${code} isn’t a Pokémon game the reader knows; it tries anyway.`);
  say('Pokémon names');
  const spT = namesTable(R, hdr ? 0x144 : null, 'Bulbasaur', 'Ivysaur', [11, 12, 13]);
  if (!spT) throw new Error('No Pokémon names found: this doesn’t look like a Gen III Pokémon game (or its data is laid out in a way the reader doesn’t know yet, like games built with pokeemerald-expansion).');
  const names = readNames(R, spT, 2000);
  say('base stats');
  const stT = statsTable(R, hdr);
  if (!stT) notes.push('Base stats not found.');
  const types = typeNames(R);
  say('moves');
  const mnT = namesTable(R, hdr ? 0x148 : null, 'Pound', 'Karate Chop', [13, 17, 15]);
  const moveNames = readNames(R, mnT, 3000);
  const mvT = movesTable(R, hdr);
  const anT = namesTable(R, hdr ? 0x1C0 : null, 'Stench', 'Drizzle', [13, 17, 15]);
  const abilities = readNames(R, anT, 1000);
  say('items');
  const itT = itemsTable(R, hdr);
  const items = [];
  if (itT) for (let i = 0; i < 4000; i++) { const o = itT.base + i * 44; if (o + 44 > R.n) break; const nm = R.text(o, 14, true); if (i > 400 && (R.text(o, 14) == null || !nm)) break; const dp = R.ptr(o + 20); items.push({ id: i, name: titleCase(nm), price: R.u16(o + 16), pocket: R.b[o + 26], desc: dp >= 0 ? (R.text(dp, 200) || '').replace(/\s+/g, ' ') : '' }); }
  // How many species and moves there really are: the names tables run on into other text, so the level-up table (one
  // pointer per species) gives the species count, and move names stop at the first blank or "-" past the classic 354.
  say('learnsets');
  const lT = learnTable(R, 4000, Math.max(moveNames.length, 354));
  if (!lT) notes.push('Level-up moves not found.');
  if (lT && lT.len > 400 && lT.len < names.length) names.length = lT.len; else if (!lT && names.length > 412) names.length = 412;
  for (let i = 355; i < moveNames.length; i++) if (!moveNames[i] || moveNames[i] === '-') { moveNames.length = i; break; }
  const cfru = (lT && lT.fmt === 3) || names.length > 440; // expanded games (CFRU / DPE) keep a physical/special split per move
  const moves = [];
  for (let i = 0; i < moveNames.length; i++) {
   const o = mvT ? mvT.base + i * 12 : -1; const m = { id: i, name: moveNames[i] };
   if (o >= 0 && o + 12 <= R.n) { m.power = R.b[o + 1]; m.type = types[R.b[o + 2]] || `Type ${R.b[o + 2]}`; m.accuracy = R.b[o + 3]; m.pp = R.b[o + 4]; m.priority = R.s8(o + 7); if (cfru) m.split = ['Physical', 'Special', 'Status'][R.b[o + 10]] || ''; else m.split = m.power ? ([10, 11, 12, 13, 14, 15, 16, 17].includes(R.b[o + 2]) ? 'Special' : 'Physical') : 'Status'; }
   moves.push(m);
  }
  say('evolutions');
  const eT = evoTable(R);
  if (!eT) notes.push('Evolutions not found.');
  // sprites (front, normal palette): header pointers 0x128 / 0x130
  // Sprite tables: {pointer, size, species} per species (pictures) and {pointer, species} (palettes); from the header, or
  // found by those species numbers (Ruby/Sapphire have no header).
  const spriteTab = (hdrOff, isPic) => {
   const ok = t => t >= 0 && R.u16(t + 8 + (isPic ? 6 : 4)) === 1 && R.u16(t + 16 + (isPic ? 6 : 4)) === 2 && R.b[R.ptr(t + 8)] === 0x10;
   if (hdr) { const p = R.ptr(hdrOff); if (ok(p)) return p; }
   for (let i = 0; i + 24 <= R.n; i += 4) if (R.isPtr(R.u32(i + 8)) && R.isPtr(R.u32(i + 16)) && ok(i) && (!isPic || R.u16(i + 12) === 0x800)) return i;
   return -1;
  };
  const fpT = spriteTab(0x128, true), palT = spriteTab(0x130, false);
  say('Pokémon');
  const species = [];
  for (let i = 1; i < names.length; i++) {
   const s = { id: i, name: names[i] };
   if (stT) {
    const o = stT.base + i * 28;
    if (o + 28 <= R.n) {
     s.stats = [0, 1, 2, 3, 4, 5].map(k => R.b[o + k]);
     s.types = [...new Set([R.b[o + 6], R.b[o + 7]])].map(t => types[t] || `Type ${t}`);
     s.catchRate = R.b[o + 8]; s.expYield = R.b[o + 9]; s.growth = R.b[o + 0x13];
     s.gender = R.b[o + 0x10]; s.eggGroups = [R.b[o + 0x14], R.b[o + 0x15]];
     s.abilities = [R.b[o + 0x16], R.b[o + 0x17]].filter((a, k, arr) => a && arr.indexOf(a) === k).map(a => abilities[a] || `Ability ${a}`);
     if (cfru && R.b[o + 0x1A]) s.hidden = abilities[R.b[o + 0x1A]] || '';
     s.items = [R.u16(o + 0x0C), R.u16(o + 0x0E)].filter(Boolean).map(x => (items[x] || {}).name || `Item ${x}`);
     s.total = s.stats.reduce((a, c) => a + c, 0);
    }
   }
   if (lT && i < lT.len) { const l = parseLearn(R, R.ptr(lT.base + 4 * i), lT.fmt, Math.max(moveNames.length, 354)); if (l) s.learn = l; }
   if (eT) {
    const ev = [];
    for (let k = 0; k < eT.stride / 8; k++) {
     const o = eT.base + i * eT.stride + k * 8; if (o + 8 > R.n) break;
     const m = R.u16(o), prm = R.u16(o + 2), to = R.u16(o + 4);
     if (!m || !to || to >= names.length) continue;
     const kind = m === 0xFE ? 'Mega Evolution' : m === 0xFD ? 'Gigantamax' : EVO[m] || `Method ${m}`;
     const item = /item|Mega/i.test(kind) ? (items[prm] || {}).name : null, move = /move\b|Knows move/i.test(kind) && !/type/.test(kind) ? (moves[prm] || {}).name : null;
     ev.push({ to, kind, level: /Level/.test(kind) && prm <= 100 ? prm : undefined, item: item || undefined, move: move || undefined, type: /type/.test(kind) ? types[prm] : undefined });
    }
    if (ev.length) s.evo = ev;
   }
   if (fpT >= 0) s.sprite = [fpT + i * 8, palT >= 0 ? palT + i * 8 : -1]; // CompressedSpriteSheet / palette entries
   species.push(s);
  }
  // back-links: what each species evolves from
  for (const s of species) for (const e of s.evo || []) { const t = species[e.to - 1]; if (t) (t.from = t.from || []).push(s.id); }
  say('trainers');
  const tT = trainerTable(R, names.length, items.length, moves.length);
  const classes = classNames(R);
  const trainers = [];
  if (tT) for (let i = 1; i < tT.len; i++) {
   const o = tT.base + i * 40, fl = R.b[o], sz = R.b[o + 0x20], p = R.ptr(o + 0x24); if (p < 0 || !sz) continue;
   const st = fl & 1 ? 16 : 8, team = [];
   for (let k = 0; k < sz; k++) { const e = p + k * st, sp = R.u16(e + 4); if (!sp || sp >= names.length) continue; const mon = { species: sp, level: R.u16(e + 2), iv: Math.round(Math.min(255, R.u16(e)) * 31 / 255) }; if (fl & 2) { const it = R.u16(e + 6); if (it) mon.item = it; } if (fl & 1) mon.moves = [0, 1, 2, 3].map(m => R.u16(e + (fl & 2 ? 8 : 6) + m * 2)).filter(Boolean); team.push(mon); }
   if (!team.length) continue;
   trainers.push({ id: i, name: titleCase(R.text(o + 4, 12) || ''), cls: classes[R.b[o + 1]] || '', double: !!R.b[o + 0x18], team });
  }
  say('wild Pokémon');
  const wT = wildTable(R, names.length), wild = [];
  const maps = wT ? mapNames(R, Array.from({ length: wT.len }, (_, i) => [R.b[wT.base + i * 20], R.b[wT.base + i * 20 + 1]])) : null;
  if (wT) for (let i = 0; i < wT.len; i++) {
   const o = wT.base + i * 20, gr = R.b[o], mp = R.b[o + 1], areas = [];
   for (const [k, slots, kind] of [[4, 12, 'Grass'], [8, 5, 'Surfing'], [12, 5, 'Rock Smash'], [16, 10, 'Fishing']]) {
    const v = R.ptr(o + k); if (v < 0) continue; const p = R.ptr(v + 4); if (p < 0) continue;
    const mons = []; for (let s = 0; s < slots; s++) mons.push({ min: R.b[p + s * 4], max: R.b[p + s * 4 + 1], species: R.u16(p + s * 4 + 2) });
    areas.push({ kind, rate: R.b[v], mons });
   }
   wild.push({ group: gr, map: mp, name: (maps && maps.name(gr, mp)) || `Map ${gr}.${mp}`, areas });
  }
  if (!tT) notes.push('Trainers not found.');
  if (!wT) notes.push('Wild Pokémon not found.');
  // Expanded engines (CFRU / DPE) battle with the modern chart (Fairy, Gen 6+ changes) built into their code; the list left
  // in the ROM is the original one, so it is only used for games that aren't expanded.
  const chart = cfru ? null : typeChart(R);
  if (!cfru && !chart) notes.push('Type chart not found.');
  return { chart, game: { title, code, base, size: R.n, expanded: cfru }, place: s => (maps && maps.section(s)) || null, species, moves: moves.slice(1), abilities, items, types, trainers, wild, notes, _rom: R, lz77: o => lz77(R, o) };
 }
 /* The front sprite of a species as RGBA 64x64 (null if the game has none the reader can find). */
 function sprite(dex, s) {
  if (!s || !s.sprite) return null; const R = dex._rom;
  if (s.sprite.gb2) return gb2Sprite(R, s.sprite);
  const [pic, pal] = s.sprite; if (pic < 0) return null;
  const tiles = lz77(R, R.ptr(pic), 0x4000), cols = pal >= 0 ? lz77(R, R.ptr(pal), 0x200) : null;
  return tiles && cols ? spriteRGBA(tiles, cols) : null;
 }
 const api = { read, sprite, _lz77: lz77, _mapNames: mapNames, _Rom: Rom };
 if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RomDex = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
