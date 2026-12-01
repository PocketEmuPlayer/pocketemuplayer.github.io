/* rom-patch.js — applies ROM hack patches to the player's own game file, entirely in this browser (nothing is uploaded).
 * Formats, written from their published descriptions:
 *   IPS  — offset/size records (plus RLE runs and the optional truncate size after EOF). No checksums.
 *   UPS  — byteuu's format: XOR runs, with CRC32 of the source, the result and the patch itself.
 *   BPS  — byuu's format: source/target read and copy actions, with the same three CRC32s.
 *   VCDIFF / xdelta3 — RFC 3284 with its default code table and address cache, xdelta3's Adler-32 per window, its
 *          application header (the file names the patch was made from) and its default secondary compression (LZMA:
 *          each compressed section is an .xz stream, read by the xz / LZMA2 decoder below, written from the LZMA
 *          specification). xdelta3's rarer djw and fgk compressors aren't supported: such a patch is refused with a message.
 * Also: CRC32, SHA-1 (browser crypto) and the identity of Pokémon game files (game, region, revision) from their headers,
 * with the CRC32s of known clean dumps so a patch can say which revision it needs.
 */
(root => {
 'use strict';
 /* ---------- checksums ---------- */
 const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
 function crc32(b, start = 0, end = b.length) { let c = 0xFFFFFFFF; for (let i = start; i < end; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
 function adler32(b, start, end) { let a = 1, s = 0; for (let i = start; i < end; i++) { a = (a + b[i]) % 65521; s = (s + a) % 65521; } return ((s << 16) | a) >>> 0; }
 const hex8 = n => (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
 async function sha1(b) { try { const d = await crypto.subtle.digest('SHA-1', b); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch { return ''; } }
 const u32le = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
 const fail = m => { const e = new Error(m); e.patch = true; throw e; };

 /* ---------- Pokémon game files ---------- */
 // Main-series games by header. GB/GBC: title (11 chars when the Game Boy Color flag is set); GBA and DS: game code.
 const GAMES = {
  gb: [[/^POKEMON RED/, 'Red', 1], [/^POKEMON BLUE/, 'Blue', 1], [/^POKEMON GREEN/, 'Green', 1], [/^POKEMON YEL/, 'Yellow', 1], [/^POKEMON_GLD/, 'Gold', 2], [/^POKEMON_SLV/, 'Silver', 2], [/^PM_CRYSTAL/, 'Crystal', 2]],
  gba: { AXV: ['Ruby', 3], AXP: ['Sapphire', 3], BPR: ['FireRed', 3], BPG: ['LeafGreen', 3], BPE: ['Emerald', 3] },
  nds: { ADA: ['Diamond', 4], APA: ['Pearl', 4], CPU: ['Platinum', 4], IPK: ['HeartGold', 4], IPG: ['SoulSilver', 4], IRB: ['Black', 5], IRA: ['White', 5], IRE: ['Black 2', 5], IRD: ['White 2', 5] }
 };
 const REGION = { E: 'USA', P: 'Europe', J: 'Japan', D: 'Germany', F: 'France', I: 'Italy', S: 'Spain', K: 'Korea', U: 'Australia' };
 // CRC32s of clean dumps (the first four checked against real files here; the rest are the commonly published values).
 const KNOWN = {
  '84EE4776': 'FireRed (USA) v1.1', 'DD88761C': 'FireRed (USA) v1.0', '1F1C08FB': 'Emerald (USA)', '3358E30A': 'Crystal (USA) v1.1', '9B8752FF': 'Pearl (USA) Rev 5',
  'D69C96CC': 'LeafGreen (USA) v1.0', 'DAFFECEC': 'LeafGreen (USA) v1.1', 'F0815EE7': 'Ruby (USA) v1.0', '61641576': 'Ruby (USA) v1.1', 'AEAC73E6': 'Ruby (USA) v1.2',
  '554DEDC4': 'Sapphire (USA) v1.0', 'EE6F5188': 'Crystal (USA) v1.0', '9F7FDD53': 'Red (USA)', 'D6DA8A1A': 'Blue (USA)', '7D527D62': 'Yellow (USA)', '6BDE3C3E': 'Gold (USA)', '8AD48636': 'Silver (USA)'
 };
 const asc = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n)).replace(/\0.*$/s, '').replace(/[^\x20-\x7e]/g, '').trim();
 // A GBA game whose header was changed (some hacks): the main series' species name table, 11 bytes a name, in its text code.
 const ENC = s => [...s].map(c => c.charCodeAt(0) - 65 + 0xBB);
 function hasSpeciesTable(b) {
  const a = ENC('BULBASAUR'), v = ENC('IVYSAUR');
  outer: for (let i = 0; i + 30 < b.length; i++) { if (b[i] !== a[0]) continue; for (let k = 1; k < a.length; k++) if (b[i + k] !== a[k]) continue outer; for (let k = 0; k < v.length; k++) if (b[i + 11 + k] !== v[k]) continue outer; return true; }
  return false;
 }
 // Spin-offs (Pinball, Trading Card Game, Mystery Dungeon, Ranger, Stadium, Snap…): a header title that names Pokémon but
 // isn't one of the main games above. Play runs them; the site's save tools don't read their saves.
 const SPIN = /POK[EÉ](?!R)|PKMN|PIKACHU/i; // (not POKER: World Championship Poker says WCPOKER)
 const nice = t => t.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/Pokemon/g, 'Pokémon');
 // N64 headers come in three byte orders: .z64 (as is), .v64 (bytes swapped in pairs), .n64 (each 4 bytes reversed).
 function n64(b) {
  const o = b[0] === 0x80 && b[1] === 0x37 ? 'z64' : b[0] === 0x37 && b[1] === 0x80 ? 'v64' : b[0] === 0x40 && b[1] === 0x12 ? 'n64' : '';
  if (!o || b.length < 0x40) return null;
  const at = i => o === 'z64' ? b[i] : o === 'v64' ? b[i ^ 1] : b[(i & ~3) + 3 - (i & 3)];
  let title = ''; for (let i = 0x20; i < 0x34; i++) { const c = at(i); title += c >= 0x20 && c < 0x7F ? String.fromCharCode(c) : ' '; }
  let code = ''; for (let i = 0x3B; i < 0x3F; i++) code += String.fromCharCode(at(i));
  title = title.trim();
  return { system: 'n64', code, title, rev: at(0x3F), region: REGION[code[3]] || '', order: o, game: SPIN.test(title) ? nice(title) : '', gen: 0, pokemon: SPIN.test(title), spinoff: SPIN.test(title) };
 }
 /* What a game file is: { system, game, gen, region, rev, code, title, pokemon, spinoff } (pokemon: a main-series game,
    a hack of one, or a Pokémon spin-off; spinoff: not a main-series game). */
 function identify(b) {
  const n = n64(b); if (n) return n;
  if (b.length > 0xC0 && b[0xB2] === 0x96) {
   const code = asc(b, 0xAC, 4), title = asc(b, 0xA0, 12), g = GAMES.gba[code.slice(0, 3)];
   const out = { system: 'gba', code, title, rev: b[0xBC], region: REGION[code[3]] || '' };
   if (g) return { ...out, game: g[0], gen: g[1], pokemon: true };
   const table = b.length > 0x100000 && hasSpeciesTable(b);
   if (!table && SPIN.test(title)) return { ...out, game: nice(title), gen: 0, pokemon: true, spinoff: true };
   return { ...out, game: '', gen: 3, pokemon: table, changedHeader: true };
  }
  if (b.length > 0x150 && b[0x104] === 0xCE && b[0x105] === 0xED) {
   const cgb = b[0x143] & 0x80, title = asc(b, 0x134, cgb ? 11 : 16), g = GAMES.gb.find(([re]) => re.test(title));
   const sp = !g && SPIN.test(title);
   return { system: cgb ? 'gbc' : 'gb', code: asc(b, 0x13F, 4), title, rev: b[0x14C], region: b[0x14A] ? 'International' : 'Japan', game: g ? g[1] : sp ? nice(title) : '', gen: g ? g[2] : 0, pokemon: !!g || sp, spinoff: sp };
  }
  if (b.length > 0x200 && b[0x15C] === 0x56 && b[0x15D] === 0xCF) {
   const code = asc(b, 0x0C, 4), g = GAMES.nds[code.slice(0, 3)];
   const t = asc(b, 0, 12), sp = !g && SPIN.test(t);
   return { system: 'nds', code, title: t, rev: b[0x1E], region: REGION[code[3]] || '', game: g ? g[0] : sp ? nice(t) : '', gen: g ? g[1] : 0, pokemon: !!g || sp, spinoff: sp };
  }
  return null;
 }
 const describe = id => id && !id.pokemon ? `${id.title || id.code || 'Unknown game'}` : id && id.spinoff ? `${id.game || id.title}${id.region ? ` (${id.region})` : ''}` : id ? `Pokémon ${id.game || id.title}${id.region ? ` (${id.region})` : ''}${id.rev ? (id.system === 'nds' ? ` Rev ${id.rev}` : ` v1.${id.rev}`) : ''}` : 'Unknown file';

 /* ---------- patch formats ---------- */
 function kind(p) {
  const s = String.fromCharCode(...p.subarray(0, 5));
  if (s === 'PATCH') return 'ips';
  if (s.startsWith('UPS1')) return 'ups';
  if (s.startsWith('BPS1')) return 'bps';
  if (p[0] === 0xD6 && p[1] === 0xC3 && p[2] === 0xC4) return 'vcdiff';
  return '';
 }
 const NAMES = { ips: 'IPS', ups: 'UPS', bps: 'BPS', vcdiff: 'xdelta (VCDIFF)' };
 // byuu's variable-length numbers (UPS, BPS)
 function vlq(p, at) { let v = 0, sh = 1; for (;;) { if (at.i >= p.length) fail('The patch ends early (damaged file).'); const x = p[at.i++]; v += (x & 0x7F) * sh; if (x & 0x80) break; sh *= 128; v += sh; } return v; }

 function ips(src, p) {
  let i = 5, size = src.length; const recs = [];
  for (;;) {
   if (i + 3 > p.length) fail('The IPS patch has no end marker (damaged file).');
   if (p[i] === 0x45 && p[i + 1] === 0x4F && p[i + 2] === 0x46) { i += 3; break; } // "EOF"
   const off = p[i] << 16 | p[i + 1] << 8 | p[i + 2], n = p[i + 3] << 8 | p[i + 4]; i += 5;
   if (n) { recs.push([off, p.subarray(i, i + n)]); i += n; size = Math.max(size, off + n); }
   else { const r = p[i] << 8 | p[i + 1], v = p[i + 2]; i += 3; recs.push([off, r, v]); size = Math.max(size, off + r); }
  }
  let trunc = 0; if (i + 3 <= p.length) trunc = p[i] << 16 | p[i + 1] << 8 | p[i + 2];
  const out = new Uint8Array(trunc || size); out.set(trunc ? src.subarray(0, trunc) : src);
  for (const r of recs) { if (r.length === 2) { if (r[0] < out.length) out.set(r[1].subarray(0, out.length - r[0]), r[0]); } else out.fill(r[2], r[0], Math.min(out.length, r[0] + r[1])); }
  return { out, checked: false };
 }

 function footer(p, src, label) {
  const n = p.length, want = u32le(p, n - 12), made = u32le(p, n - 8), self = u32le(p, n - 4);
  if (crc32(p, 0, n - 4) !== self) fail(`The ${label} patch file is damaged (its own checksum doesn’t match). Download it again.`);
  return { want, made, srcOk: crc32(src) === want };
 }
 function ups(src, p) {
  const f = footer(p, src, 'UPS'), at = { i: 4 }, aSize = vlq(p, at), bSize = vlq(p, at);
  if (!f.srcOk) return { mismatch: true, want: f.want, have: crc32(src), wantSize: aSize };
  const out = new Uint8Array(bSize); out.set(src.subarray(0, bSize));
  let pos = 0; const end = p.length - 12;
  while (at.i < end) { pos += vlq(p, at); for (;;) { const x = p[at.i++]; if (x === 0) { pos++; break; } if (pos < bSize) out[pos] ^= x; pos++; } }
  if (crc32(out) !== f.made) fail('The patched game didn’t come out as the patch expects. The patch may be damaged.');
  return { out, checked: true };
 }
 function bps(src, p) {
  const f = footer(p, src, 'BPS'), at = { i: 4 }, sSize = vlq(p, at), tSize = vlq(p, at), mSize = vlq(p, at);
  const meta = new TextDecoder().decode(p.subarray(at.i, at.i + mSize)); at.i += mSize;
  if (!f.srcOk) return { mismatch: true, want: f.want, have: crc32(src), wantSize: sSize, meta };
  const out = new Uint8Array(tSize), end = p.length - 12; let o = 0, sRel = 0, tRel = 0;
  while (at.i < end) {
   const d = vlq(p, at), len = Math.floor(d / 4) + 1, c = d & 3;
   if (o + len > tSize) fail('The BPS patch writes past the end of the game (damaged file).');
   if (c === 0) { for (let k = 0; k < len; k++, o++) out[o] = src[o]; }
   else if (c === 1) { out.set(p.subarray(at.i, at.i + len), o); at.i += len; o += len; }
   else if (c === 2) { const x = vlq(p, at); sRel += (x & 1 ? -1 : 1) * Math.floor(x / 2); for (let k = 0; k < len; k++) out[o++] = src[sRel++]; }
   else { const x = vlq(p, at); tRel += (x & 1 ? -1 : 1) * Math.floor(x / 2); for (let k = 0; k < len; k++) out[o++] = out[tRel++]; }
  }
  if (crc32(out) !== f.made) fail('The patched game didn’t come out as the patch expects. The patch may be damaged.');
  return { out, checked: true, meta };
 }

 /* ---------- .xz (LZMA2) decoder: one stream, LZMA2 filter only (what xdelta3 writes) ---------- */
 /* An .xz stream that can be fed in parts. xdelta3 keeps one LZMA stream per kind of section (data, instructions,
    addresses) running through the whole patch and flushes it at the end of each window without ending it: the first
    part holds the .xz stream and block headers, later parts carry on with LZMA2 chunks, and the dictionary, the
    probabilities and the LZMA state all carry over. feed(bytes, want) returns the next `want` bytes of output. */
 function xzStream() {
  let started = false, checkLen = 0, cap = 1 << 16, out = new Uint8Array(cap), pos = 0, dictStart = 0, L = null, ended = false;
  const grow = n => { if (pos + n <= cap) return; while (pos + n > cap) cap *= 2; const o = new Uint8Array(cap); o.set(out.subarray(0, pos)); out = o; };
  function header(b, i) {
   if (!(b[0] === 0xFD && b[1] === 0x37 && b[2] === 0x7A && b[3] === 0x58 && b[4] === 0x5A && b[5] === 0)) fail('A compressed part of the xdelta patch isn’t in the expected format.');
   const check = b[7] & 0x0F; checkLen = check === 0 ? 0 : check === 1 ? 4 : check === 4 ? 8 : check === 10 ? 32 : 4 << ((check - 1) / 3 | 0);
   return block(b, 12);
  }
  function block(b, i) { // a block header; returns where its LZMA2 data starts (or -1 at the index)
   if (i >= b.length || b[i] === 0) return -1;
   const hStart = i, hSize = (b[i] + 1) * 4, flags = b[i + 1]; i += 2;
   const mb = () => { let v = 0, sh = 1; for (;;) { const x = b[i++]; v += (x & 0x7F) * sh; if (!(x & 0x80)) return v; sh *= 128; } };
   if (flags & 0x40) mb(); if (flags & 0x80) mb();
   for (let f = 0; f < (flags & 3) + 1; f++) { const id = mb(), ps = mb(); if (id !== 0x21) fail('A compressed part of the xdelta patch uses a filter this page can’t read.'); i += ps; }
   return hStart + hSize;
  }
  function feed(b, want = Infinity) {
   const start = pos; let i = 0;
   if (!started) { started = true; i = header(b, 0); if (i < 0) ended = true; }
   while (!ended && i < b.length && pos - start < want) {
    const c = b[i++];
    if (c === 0) { // end of this block: padding, check, then another block or the index
     let k = i; while (k & 3) k++; // (padding is counted from the block start in .xz; the stream starts aligned)
     i = block(b, k + checkLen); if (i < 0) { ended = true; break; } continue;
    }
    if (c === 1 || c === 2) { const n = (b[i] << 8 | b[i + 1]) + 1; i += 2; if (c === 1) dictStart = pos; grow(n); out.set(b.subarray(i, i + n), pos); pos += n; i += n; continue; }
    if (c < 0x80) fail('A compressed part of the xdelta patch is damaged.');
    const unpacked = ((c & 0x1F) << 16) + (b[i] << 8 | b[i + 1]) + 1, packed = (b[i + 2] << 8 | b[i + 3]) + 1, reset = (c >> 5) & 3; i += 4;
    if (reset === 3) dictStart = pos;
    if (reset >= 2) { const d = b[i++]; L = lzmaState(d % 9, ((d / 9) | 0) % 5, (d / 45) | 0); }
    else if (reset === 1) L = lzmaState(L.lc, L.lp, L.pb);
    if (!L) fail('A compressed part of the xdelta patch is damaged (no settings).');
    grow(unpacked); lzmaRun(L, b, i, out, pos, pos + unpacked, dictStart);
    pos += unpacked; i += packed;
   }
   return out.slice(start, pos);
  }
  return { feed };
 }
 // One whole .xz stream (tests; ordinary .xz files).
 const xzDecode = b => xzStream().feed(b);
 function lzmaState(lc, lp, pb) {
  const P = n => new Uint16Array(n).fill(1024), len = () => ({ c: P(2), low: P(16 << 3), mid: P(16 << 3), high: P(256) });
  return { lc, lp, pb, state: 0, reps: [0, 0, 0, 0], isMatch: P(12 << 4), isRep: P(12), g0: P(12), g1: P(12), g2: P(12), rep0Long: P(12 << 4), lit: P(0x300 << (lc + lp)), slot: P(4 << 6), spec: P(115), align: P(16), len: len(), repLen: len() };
 }
 function lzmaRun(L, b, i, out, pos, end, dictStart) {
  // range decoder
  let range = 0xFFFFFFFF, code = 0; i++; for (let k = 0; k < 4; k++) code = (code * 256 + b[i++]) >>> 0;
  const bit = (pr, k) => {
   const bound = (range >>> 11) * pr[k]; let r;
   if (code < bound) { pr[k] += (2048 - pr[k]) >> 5; range = bound; r = 0; } else { pr[k] -= pr[k] >> 5; code = (code - bound) >>> 0; range = (range - bound) >>> 0; r = 1; }
   if (range < 0x1000000) { range = (range * 256) >>> 0; code = (code * 256 + (b[i++] | 0)) >>> 0; } return r;
  };
  const direct = n => { let r = 0; while (n--) { range >>>= 1; let t = 0; if (code >= range) { code = (code - range) >>> 0; t = 1; } r = r * 2 + t; if (range < 0x1000000) { range = (range * 256) >>> 0; code = (code * 256 + b[i++]) >>> 0; } } return r; };
  const tree = (pr, base, n) => { let m = 1; for (let k = 0; k < n; k++) m = (m << 1) | bit(pr, base + m); return m - (1 << n); };
  const rtree = (pr, base, n) => { let m = 1, s = 0; for (let k = 0; k < n; k++) { const x = bit(pr, base + m); m = (m << 1) | x; s |= x << k; } return s; };
  const lenDec = (d, ps) => !bit(d.c, 0) ? tree(d.low, ps << 3, 3) : !bit(d.c, 1) ? 8 + tree(d.mid, ps << 3, 3) : 16 + tree(d.high, 0, 8);
  const pbMask = (1 << L.pb) - 1, lpMask = (1 << L.lp) - 1, lc = L.lc, R = L.reps;
  let st = L.state;
  while (pos < end) {
   const ps = pos & pbMask;
   if (!bit(L.isMatch, (st << 4) + ps)) {
    const prev = pos > dictStart ? out[pos - 1] : 0, base = 0x300 * (((pos & lpMask) << lc) + (prev >> (8 - lc)));
    let s = 1;
    if (st >= 7) { let mbyte = out[pos - R[0] - 1]; while (s < 0x100) { const mbit = (mbyte >> 7) & 1; mbyte <<= 1; const x = bit(L.lit, base + ((1 + mbit) << 8) + s); s = (s << 1) | x; if (mbit !== x) break; } }
    while (s < 0x100) s = (s << 1) | bit(L.lit, base + s);
    out[pos++] = s & 0xFF; st = st < 4 ? 0 : st < 10 ? st - 3 : st - 6; continue;
   }
   let len;
   if (bit(L.isRep, st)) {
    if (pos === dictStart) fail('A compressed part of the xdelta patch is damaged.');
    if (!bit(L.g0, st)) { if (!bit(L.rep0Long, (st << 4) + ps)) { st = st < 7 ? 9 : 11; out[pos] = out[pos - R[0] - 1]; pos++; continue; } }
    else { let d; if (!bit(L.g1, st)) d = R[1]; else { if (!bit(L.g2, st)) d = R[2]; else { d = R[3]; R[3] = R[2]; } R[2] = R[1]; } R[1] = R[0]; R[0] = d; }
    len = lenDec(L.repLen, ps); st = st < 7 ? 8 : 11;
   } else {
    R[3] = R[2]; R[2] = R[1]; R[1] = R[0];
    len = lenDec(L.len, ps); st = st < 7 ? 7 : 10;
    const slot = tree(L.slot, Math.min(len, 3) << 6, 6);
    let d;
    if (slot < 4) d = slot;
    else { const nd = (slot >> 1) - 1; d = (2 | (slot & 1)) * 2 ** nd; if (slot < 14) d += rtree(L.spec, d - slot, nd); else d += direct(nd - 4) * 16 + rtree(L.align, 0, 4); }
    if (d === 0xFFFFFFFF) break; // end marker
    R[0] = d;
   }
   len += 2; const from = pos - R[0] - 1;
   if (from < dictStart || pos + len > end) fail('A compressed part of the xdelta patch is damaged (bad distance).');
   for (let k = 0; k < len; k++) out[pos + k] = out[from + k];
   pos += len;
  }
  L.state = st;
 }

 /* VCDIFF (RFC 3284) as written by xdelta3. */
 const CODE_TABLE = (() => {
  const t = [], E = (t1, s1, m1, t2 = 0, s2 = 0, m2 = 0) => t.push([t1, s1, m1, t2, s2, m2]); // types: 0 none, 1 ADD, 2 RUN, 3 COPY
  E(2, 0, 0);
  for (let s = 0; s <= 17; s++) E(1, s, 0);
  for (let m = 0; m <= 8; m++) { E(3, 0, m); for (let s = 4; s <= 18; s++) E(3, s, m); }
  for (let m = 0; m <= 5; m++) for (let a = 1; a <= 4; a++) for (let s = 4; s <= 6; s++) E(1, a, 0, 3, s, m);
  for (let m = 6; m <= 8; m++) for (let a = 1; a <= 4; a++) E(1, a, 0, 3, 4, m);
  for (let m = 0; m <= 8; m++) E(3, 4, m, 1, 1, 0);
  return t;
 })();
 function vcdiff(src, p) {
  let i = 4; const vint = () => { let v = 0; for (;;) { if (i >= p.length) fail('The xdelta patch ends early (damaged file).'); const x = p[i++]; v = v * 128 + (x & 0x7F); if (!(x & 0x80)) return v; } };
  const hi = p[i++]; let sec = 0;
  if (hi & 1) {
   sec = p[i++];
   // xdelta3's own ids: 1 djw, 2 LZMA (its default since 3.0), 16 fgk. LZMA sections are .xz streams, read by xzDecode.
   if (sec !== 2) fail('This xdelta patch was made with ' + (sec === 1 ? 'djw' : sec === 16 ? 'fgk' : 'an unknown') + ' secondary compression, which this page can’t read (it reads xdelta’s default LZMA, and patches without it). Ask for a patch made with xdelta3’s default settings or -S none.');
  }
  if (hi & 2) fail('This xdelta patch uses its own code table, which this page can’t read.');
  let app = '';
  if (hi & 4) { const n = vint(); app = new TextDecoder().decode(p.subarray(i, i + n)); i += n; }
  const parts = []; let total = 0; const outAt = () => total;
  const xs = [xzStream(), xzStream(), xzStream()]; // data, instructions, addresses
  // Target bytes are kept in chunks; a window's own output is built in one array.
  const tgtByte = pos => { let k = 0; while (pos >= parts[k].length) { pos -= parts[k].length; k++; } return parts[k][pos]; };
  while (i < p.length) {
   const wi = p[i++]; let seg = null;
   if (wi & 3) { const len = vint(), pos = vint(); if (wi & 1) { if (pos + len > src.length) return { mismatch: true, app, have: crc32(src) }; seg = src.subarray(pos, pos + len); } else { seg = new Uint8Array(len); for (let k = 0; k < len; k++) seg[k] = tgtByte(pos + k); } }
   vint(); const tLen = vint(), di = p[i++];
   if (di && !sec) fail('This xdelta patch marks sections as compressed without saying how (damaged file).');
   const dLen = vint(), iLen = vint(), aLen = vint();
   let ad = null; if (wi & 4) { ad = (p[i] << 24 | p[i + 1] << 16 | p[i + 2] << 8 | p[i + 3]) >>> 0; i += 4; }
   // The three sections; a compressed one is "decompressed size" then an .xz stream.
   const section = (start, len, packed, which) => {
    const raw = p.subarray(start, start + len); if (!packed) return raw;
    let k = 0, size = 0; for (;;) { const x = raw[k++]; size = size * 128 + (x & 0x7F); if (!(x & 0x80)) break; }
    const d = xs[which].feed(raw.subarray(k), size); if (d.length !== size) fail('A compressed part of the xdelta patch came out the wrong size (damaged file).'); return d;
   };
   const D = section(i, dLen, di & 1, 0), I = section(i + dLen, iLen, di & 2, 1), A = section(i + dLen + iLen, aLen, di & 4, 2);
   i += dLen + iLen + aLen;
   let dp = 0, ip = 0, ap = 0; const iEnd = I.length;
   const out = new Uint8Array(tLen); let o = 0;
   const near = [0, 0, 0, 0], same = new Uint32Array(768); let nx = 0;
   const aint = () => { let v = 0; for (;;) { const x = A[ap++]; v = v * 128 + (x & 0x7F); if (!(x & 0x80)) return v; } };
   const iint = () => { let v = 0; for (;;) { const x = I[ip++]; v = v * 128 + (x & 0x7F); if (!(x & 0x80)) return v; } };
   const sLen = seg ? seg.length : 0;
   const addr = (here, m) => {
    let a;
    if (m === 0) a = aint(); else if (m === 1) a = here - aint(); else if (m < 6) a = near[m - 2] + aint(); else a = same[(m - 6) * 256 + A[ap++]];
    near[nx] = a; nx = (nx + 1) % 4; same[a % 768] = a; return a;
   };
   const run = (t, size, m) => {
    if (!t) return; if (!size) size = iint();
    if (o + size > tLen) fail('The xdelta patch writes past its window (damaged file).');
    if (t === 1) { out.set(D.subarray(dp, dp + size), o); dp += size; o += size; }
    else if (t === 2) { out.fill(D[dp++], o, o + size); o += size; }
    else { const a = addr(sLen + o, m); for (let k = 0; k < size; k++) { const x = a + k; out[o++] = x < sLen ? seg[x] : out[x - sLen]; } }
   };
   while (ip < iEnd) { const e = CODE_TABLE[I[ip++]]; run(e[0], e[1], e[2]); run(e[3], e[4], e[5]); }
   if (o !== tLen) fail('The xdelta patch is damaged (a window came out the wrong size).');
   if (ad !== null && adler32(out, 0, tLen) !== ad) {
    // A wrong base file is the usual reason: the first window is built from it.
    if (!total) return { mismatch: true, app, have: crc32(src) };
    fail('The patched game didn’t come out as the patch expects (checksum). The patch or your game file may be damaged.');
   }
   parts.push(out); total += tLen; outAt();
  }
  const out = new Uint8Array(total); let k = 0; for (const x of parts) { out.set(x, k); k += x.length; }
  return { out, checked: true, app };
 }

 /* Apply a patch. Returns { out, format, checked } or { mismatch, format, want?, have, needs? } when the patch was made for
    a different game file (UPS/BPS say exactly which; xdelta notices when the result's checksum fails). */
 function apply(src, patch) {
  const k = kind(patch); if (!k) fail('This isn’t a patch file this page knows (IPS, UPS, BPS or xdelta).');
  const r = k === 'ips' ? ips(src, patch) : k === 'ups' ? ups(src, patch) : k === 'bps' ? bps(src, patch) : vcdiff(src, patch);
  r.format = NAMES[k];
  if (r.mismatch && r.want != null) r.needs = KNOWN[hex8(r.want)] || '';
  if (r.app) { const m = r.app.split('/'); r.madeFrom = m[2] || m[0] || ''; }
  return r;
 }
 // What a patch says about the game it needs, without applying it.
 function info(patch) {
  const k = kind(patch); if (!k) return null;
  const n = patch.length, r = { format: NAMES[k] };
  if (k === 'ups' || k === 'bps') { r.want = u32le(patch, n - 12); r.needs = KNOWN[hex8(r.want)] || ''; }
  if (k === 'vcdiff' && patch[4] & 4) { let i = 5 + (patch[4] & 1), v = 0; for (;;) { const x = patch[i++]; v = v * 128 + (x & 0x7F); if (!(x & 0x80)) break; } const m = new TextDecoder().decode(patch.subarray(i, i + v)).split('/'); r.madeFrom = m[2] || m[0] || ''; }
  return r;
 }

 /* ---------- zip (a game or patch inside a .zip): stored and deflated entries, via the browser's own inflater ---------- */
 async function unzip(bytes) {
  const out = []; let i = 0;
  while (i + 30 <= bytes.length && u32le(bytes, i) === 0x04034B50) {
   const flags = bytes[i + 6] | bytes[i + 7] << 8, method = bytes[i + 8] | bytes[i + 9] << 8, nLen = bytes[i + 26] | bytes[i + 27] << 8, xLen = bytes[i + 28] | bytes[i + 29] << 8;
   let cSize = u32le(bytes, i + 18); const name = new TextDecoder().decode(bytes.subarray(i + 30, i + 30 + nLen)), at = i + 30 + nLen + xLen;
   if (flags & 8) { // sizes after the data: take them from the central directory
    const cd = findCentral(bytes, name); if (cd == null) break; cSize = cd;
   }
   const data = bytes.subarray(at, at + cSize);
   if (!name.endsWith('/')) {
    if (method === 0) out.push({ name, bytes: data.slice() });
    else if (method === 8 && typeof DecompressionStream !== 'undefined') out.push({ name, bytes: new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
   }
   i = at + cSize + (flags & 8 ? (u32le(bytes, at + cSize) === 0x08074B50 ? 16 : 12) : 0);
  }
  return out;
 }
 function findCentral(b, name) {
  for (let i = b.length - 22; i >= 0; i--) if (u32le(b, i) === 0x02014B50) { const nLen = b[i + 28] | b[i + 29] << 8; if (new TextDecoder().decode(b.subarray(i + 46, i + 46 + nLen)) === name) return u32le(b, i + 20); }
  return null;
 }

 const api = { apply, info, kind, identify, describe, crc32, sha1, hex8, unzip, KNOWN, _xz: b => xzDecode(b) };
 if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RomPatch = Object.freeze(api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
