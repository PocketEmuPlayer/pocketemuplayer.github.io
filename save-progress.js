/* Save progress: how far the player is in a save, and the level a Pokémon arrives at there.
 *
 * Progress level = the highest level in the player's party (eggs left out); if the party is empty,
 * the highest level in the PC; with no Pokémon at all, 5 (a new game).
 * A Pokémon above the progress level arrives at the progress level, but never below the lowest
 * level its species can have in that game (CardNames.minLevel: Electrode stays Lv.30). Pokémon at
 * or below the progress level are never changed. Used by Card Import and the Transfer Hub (Gen I–V).
 *
 * Reads only; nothing here opens the Gen III editor or changes the site's loaded save.
 */
(() => {
 'use strict';
 const GEN3 = ['firered', 'leafgreen', 'ruby', 'sapphire', 'emerald'];
 const GEN3_FROM_SNIFF = { rs: 'ruby', frlg: 'firered', emerald: 'emerald' };
 const ok = n => Number.isInteger(n) && n >= 1 && n <= 100;

 function result(party, pc, gen, game) {
  party = party.filter(ok); pc = pc.filter(ok);
  if (party.length) return { level: Math.max(...party), from: 'party', gen, game };
  if (pc.length) return { level: Math.max(...pc), from: 'pc', gen, game };
  return { level: 5, from: 'new', gen, game };
 }

 /* ---------- EXP and growth ---------- */
 const C = () => globalThis.Gen4Inspect && Gen4Inspect.creation;
 /* Gen I/II growth as the Gen I/II writers use it (gen3-data.js, national #1-251 = internal IDs). */
 function gbGrowthRow(nat) {
  const G = globalThis.Gen3Data, row = { MEDIUM_FAST: 0, MEDIUM_SLOW: 3, FAST: 4, SLOW: 5 }[G && G.species[nat] && G.species[nat][5]];
  if (row == null) throw Error(`Growth data for Pokémon #${nat} is missing.`);
  return row;
 }
 function expFor(gen, nat, level, unboundSpecies) {
  let exp;
  if (gen === 1 || gen === 2) exp = Gen3Data.exp[gbGrowthRow(nat)][level];
  else if (gen === 3 && unboundSpecies) exp = UnboundData.exp(UnboundData.growthRate(unboundSpecies), level);
  else if (gen === 3) exp = UnboundData.exp(Gen3Classic.growth(nat), level);
  else exp = C().experience(C().speciesInfo(nat).growth, level);
  if (!Number.isInteger(exp) || exp < 0) throw Error(`Growth data for Pokémon #${nat} is missing.`);
  return exp;
 }
 const levelFromExp45 = (nat, exp) => C().levelFromExp(C().speciesInfo(nat).growth, exp);

 /* ---------- progress of a save ---------- */
 function gen3Progress(bytes, game) {
  const st = Gen3Compat.parse(bytes, game), poff = (game === 'firered' || game === 'leafgreen') ? 0x34 : 0x234;
  const party = [], pc = [];
  // Party level is the stored level byte (0x54 of each 100-byte party record).
  st.party.forEach((m, i) => { if (m && !m.isEgg && !m.isBadEgg) party.push(st.large[poff + 4 + i * 100 + 0x54]); });
  // PC level comes from EXP and the growth rate (as the game does when it shows the box).
  for (const m of st.boxes.flat()) if (m && !m.isEgg && !m.isBadEgg) pc.push(m.level);
  return result(party, pc, 3, game);
 }
 function of(input, name, hint) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  // Game Boy Advance (vanilla and Unbound): identified first, read without the editor.
  let info = null;
  try { info = globalThis.SaveSniff && SaveSniff.identify(bytes); } catch {}
  if (info && info.family === 'vanilla-gen3' && typeof Gen3Compat !== 'undefined') {
   const raw = info.raw.length > 0x20000 && info.raw.length <= 0x20400 ? info.raw.slice(0, 0x20000) : info.raw;
   const game = GEN3.includes(hint) ? hint : info.game && GEN3.includes(info.game) ? info.game : GEN3_FROM_SNIFF[info.gen3];
   if (game) { try { return gen3Progress(raw, game); } catch {} }
   return null;
  }
  if (info && info.family === 'unbound' && typeof SaveEngine !== 'undefined') {
   try {
    const st = SaveEngine.parse(bytes, name || 'save.sav');
    return result((st.party || []).filter(m => m && !m.isEgg).map(m => m.level), (st.boxes || []).flat().filter(m => m && !m.isEgg).map(m => m.level), 3, 'unbound');
   } catch { return null; }
  }
  // Game Boy: party level byte; box level byte (what the PC shows).
  try {
   const p = globalThis.Gen1Inspect && Gen1Inspect.profile(bytes);
   if (p) { const s = Gen1Inspect.parse(bytes); return result(s.party.map(m => m.level), s.boxes.flat().filter(Boolean).map(m => m.raw[3]), 1, p.id); }
  } catch {}
  try {
   const p = globalThis.Gen2Inspect && Gen2Inspect.profile(bytes);
   if (p) { const s = Gen2Inspect.parse(bytes); return result(s.party.filter(m => !m.isEgg).map(m => m.level), s.boxes.flat().filter(m => m && !m.isEgg).map(m => m.raw[31]), 2, p.id); }
  } catch {}
  // DS: level from EXP and the species' growth rate.
  for (const [R, gen] of [[globalThis.Gen4Inspect, 4], [globalThis.Gen5Inspect, 5]]) {
   try {
    const s = R && R.parse(bytes, name);
    if (!s || !s.profile) continue;
    const lv = m => levelFromExp45(m.nationalId, m.exp);
    return result(s.party.filter(m => m && !m.isEgg).map(lv), s.boxes.flat().filter(m => m && !m.isEgg).map(lv), gen, s.profile);
   } catch {}
  }
  return null;
 }

 /* ---------- the cap ---------- */
 const minLevel = (gen, nat) => ((globalThis.CardNames && CardNames.minLevel && CardNames.minLevel[gen]) || [])[nat] || 1;
 /* Level the Pokémon arrives at: unchanged at or below progress; otherwise the progress level, or the species' lowest possible level in that game if that is higher.
    metLevel (optional): the level this individual was met at (Gen II Crystal caught data, Gen III+ met level). A Pokémon is never put below it:
    the games never hold one below its met level, and PKHeX rejects it ("Current Level below Mystery Gift level"). */
 function cap(level, gen, nationalId, progress, metLevel) {
  const lv = Number(level), p = typeof progress === 'object' && progress ? Number(progress.level) : Number(progress);
  if (!ok(lv) || !ok(p) || !(gen >= 1 && gen <= 5)) return lv;
  const top = Math.min(100, Math.max(p, minLevel(gen, nationalId), Number(metLevel) || 0));
  return lv > top ? top : lv;
 }

 /* ---------- rewriting one record the game's own way ---------- */
 const PERM = [[0,1,2,3],[0,1,3,2],[0,2,1,3],[0,3,1,2],[0,2,3,1],[0,3,2,1],[1,0,2,3],[1,0,3,2],[2,0,1,3],[3,0,1,2],[2,0,3,1],[3,0,2,1],[1,2,0,3],[1,3,0,2],[2,1,0,3],[3,1,0,2],[2,3,0,1],[3,2,0,1],[1,2,3,0],[1,3,2,0],[2,1,3,0],[3,1,2,0],[2,3,1,0],[3,2,1,0]];
 const u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;
 /* Gen IV/V 136-byte box record: checksum, block shuffle by PID, PRNG XOR keyed by the checksum. */
 function encrypt45(plain) {
  const b = Uint8Array.from(plain), pid = u32(b, 0);
  let sum = 0; for (let i = 8; i < 136; i += 2) sum = (sum + u16(b, i)) & 65535;
  b[6] = sum & 255; b[7] = sum >>> 8;
  const clear = b.slice(8, 136), order = PERM[((pid >>> 13) & 31) % 24];
  for (let i = 0; i < 4; i++) b.set(clear.subarray(i * 32, i * 32 + 32), 8 + order[i] * 32);
  let seed = sum;
  for (let i = 8; i < 136; i += 2) { seed = (Math.imul(seed, 0x41c64e6d) + 0x6073) >>> 0; const v = u16(b, i) ^ (seed >>> 16); b[i] = v & 255; b[i + 1] = v >>> 8; }
  return b;
 }
 /* Gen I max HP as the game computes it: ((Base + DV) * 2 + ceil(sqrt(stat exp)) / 4) * L / 100 + L + 10, sqrt capped at 255. */
 function gen1MaxHp(nat, raw, level) {
  const dv = (raw[27] << 8) | raw[28], hpDv = (((dv >>> 12) & 1) << 3) | (((dv >>> 8) & 1) << 2) | (((dv >>> 4) & 1) << 1) | (dv & 1);
  const se = (raw[17] << 8) | raw[18]; let r = 0; while (r < 255 && r * r < se) r++;
  const base = Gen3Data.species[nat][1][0];
  return Math.floor(((base + hpDv) * 2 + Math.floor(r / 4)) * level / 100) + level + 10;
 }
 /* Current level of a record the writers are about to place (Gen I box form: raw[3]; Gen II: raw[31]; Gen IV/V: EXP). */
 /* EXP a capped Pokémon arrives with: the first EXP of its new level. One point more when it lands exactly on its met level
    and has more than 100 EVs in a stat: it clearly battled after it was met, and the games (and PKHeX) never show EVs above 100
    on a Pokémon whose EXP is still the met level's EXP. The level is the same either way. */
 function arrivalExp(gen, nat, to, atMet, evs, unboundSpecies) {
  const exp = expFor(gen, nat, to, unboundSpecies);
  if (!atMet || !(gen >= 3) || !Array.isArray(evs) || !evs.some(v => Number(v) > 100) || to >= 100) return exp;
  const next = expFor(gen, nat, to + 1, unboundSpecies);
  return exp + 1 < next ? exp + 1 : exp;
 }
 function levelOf(gen, m) {
  if (!m) return 0;
  if (gen === 1) return m.raw.length > 33 ? m.raw[33] : m.raw[3];
  if (gen === 2) return m.raw[31];
  if (gen === 4 || gen === 5) return levelFromExp45(m.nationalId, m.exp);
  return Number(m.level) || 0;
 }
 const PAL_PARK = 55, POKE_TRANSFER = [30001, 30010, 30012];
 /* Met level of a record. `moves` is true when the met level is just the level it was moved at through Pal Park
    (Gen III -> IV, met location 55) or Poké Transfer (Gen IV -> V, locations 30001/30010/30012): the game writes the current level
    there, so a capped Pokémon gets the capped level there too, as if moved at that level. Otherwise the met level is a floor. */
 function metOf(gen, m, from) {
  if (!m) return { level: 0, moves: false };
  if (gen === 2) return { level: m.raw.length >= 31 ? m.raw[29] & 0x3f : 0, moves: false };
  if (gen === 4 || gen === 5) {
   const p = (gen === 4 ? Gen4Inspect : Gen5Inspect).decryptRecord(Uint8Array.from(m.raw)), loc = u16(p, 0x80), level = p[0x84] & 0x7f;
   const moves = level === from && (gen === 4 ? loc === PAL_PARK : POKE_TRANSFER.includes(loc));
   return { level, moves };
  }
  return { level: 0, moves: false };
 }
 /* Original met level of a source record BEFORE it is converted to another generation (Pal Park III->IV, Poké Transfer
    IV->V, Crystal -> Gen I). The conversion rewrites or drops the met level, but the owner's rule is that event and
    legendary Pokémon arrive at least at the level they were met at (a Groudon met at Lv.45 arrives at Lv.45, not 5). */
 function metFloor(gen, m) {
  if (!m || m.isEgg) return 0;
  try {
   if (gen === 2) return m.raw && m.raw.length >= 31 ? m.raw[29] & 0x3f : 0;
   if (gen === 3) return (Number(m.originInfo) || 0) & 0x7f;
   if (gen === 4 || gen === 5) return (gen === 4 ? Gen4Inspect : Gen5Inspect).decryptRecord(Uint8Array.from(m.raw))[0x84] & 0x7f;
  } catch {}
  return 0;
 }
 /* What happens to one record: {from, to, met} (to < from when it is capped). floor: metFloor() of the record before conversion. */
 function plan(gen, m, progress, floor) {
  if (!m || m.isEgg) return null;
  const from = levelOf(gen, m), met = metOf(gen, m, from), to = cap(from, gen, m.nationalId, progress, Math.max(met.moves ? 0 : met.level, Number(floor) || 0));
  return { from, to, met: met.level, metMoves: met.moves };
 }
 /* ---------- moves after a level drop ----------
    A move the species only learns by level-up ABOVE the new level (in every game it could have learned it in)
    could not be known yet, so the games' rules (and PKHeX) reject it. Such a move is replaced by the newest
    level-up move the species knows by the new level in the destination game; moves from TMs, tutors, eggs,
    events or a pre-evolution are kept.
    src = { fill: [[level, move], ...] (destination game), all: [[level, move], ...] lists from every game that counts }. */
 function fixMoves(moves, src, to) {
  if (Array.isArray(src)) src = { fill: src[0] || [], all: src };
  const lists = (src.all || []).filter(l => Array.isArray(l) && l.length);
  if (!lists.length) return null;
  const minLv = new Map();
  for (const l of lists) for (const [lv, mv] of l) if (mv) minLv.set(mv, Math.min(minLv.has(mv) ? minLv.get(mv) : 999, lv));
  const old = moves.map(m => Number(m) || 0);
  const tooHigh = m => m && minLv.has(m) && minLv.get(m) > to;
  if (!old.some(tooHigh)) return null;
  const known = new Set(old.filter(m => m && !tooHigh(m)));
  const order = [];
  for (const [lv, mv] of (src.fill || []).slice().sort((a, b) => a[0] - b[0])) if (mv && lv <= to && !tooHigh(mv)) { const i = order.indexOf(mv); if (i >= 0) order.splice(i, 1); order.push(mv); }
  const spare = order.filter(m => !known.has(m)).reverse();
  const out = old.map(m => tooHigh(m) ? (spare.shift() || 0) : m);
  const moved = out.filter(Boolean);
  while (moved.length < 4) moved.push(0);
  return { moves: moved, replaced: old.filter(tooHigh) };
 }
 const minCache = {};
 function learnMin(gen, nat) {
  const packed = globalThis.LearnMin && LearnMin[gen];
  if (!packed) return [];
  let t = minCache[gen];
  if (!t) { const b = Uint8Array.from(atob(packed), c => c.charCodeAt(0)); t = [[]]; for (let o = 0; o < b.length;) { const n = b[o++], l = []; for (let i = 0; i < n; i++, o += 3) l.push([b[o + 2], b[o] | (b[o + 1] << 8)]); t.push(l); } minCache[gen] = t; }
  return t[nat] || [];
 }
 /* The level-up lists that count for a species in a generation: its own list(s) plus every pre-evolution's
    (a Milotic can know Tackle from when it was a Feebas). Gen I/II have no Move Relearner, so a species can't
    know its own moves listed below the lowest level it can exist at (a Hitmonlee is at least Lv.20 in Gen II,
    so its Lv.11 Rolling Kick is out of reach); its Lv.1 starting moves still count. */
 function ownLists(gen, nat) {
  if (gen === 1) return [Gen1Inspect.levelUp('rb', nat), Gen1Inspect.levelUp('y', nat)];
  if (gen === 2) return [Gen2Inspect.levelUp('c', nat), Gen2Inspect.levelUp('gs', nat), ...(nat <= 151 && globalThis.Gen1Inspect ? [Gen1Inspect.levelUp('rb', nat), Gen1Inspect.levelUp('y', nat)] : [])];
  if (gen === 3) { const C = globalThis.Gen3Compat, id = C && C.nationalToInternal ? C.nationalToInternal(nat) : 0; return [(id && globalThis.Gen3Data && Gen3Data.learn[id]) || [], learnMin(3, nat)]; } // gen3-data is keyed by the game's internal species number
  if (gen === 4) return [Gen4Inspect.creation.levelUp(nat), learnMin(4, nat)];
  if (gen === 5) return [Gen5Inspect.levelUp(nat), learnMin(5, nat)];
  return [];
 }
 function learnsetsFor(gen, nat) {
  try {
   const reach = (g, n, l) => g <= 2 ? l.filter(([lv]) => lv <= 1 || lv >= minLevel(g, n)) : l;
   const own = ownLists(gen, nat).map(l => reach(gen, nat, l || []));
   const pre = ((globalThis.LearnMin && LearnMin.pre && LearnMin.pre[nat]) || []).flatMap(p => ownLists(gen, p).map(l => reach(gen, p, l || [])));
   // Replacements come from the destination game's own list; Gen I/II may also use the pre-evolution's (no relearner there).
   const fill = gen <= 2 ? [...(own[0] || []), ...((LearnMin.pre && LearnMin.pre[nat]) || []).flatMap(p => reach(gen, p, ownLists(gen, p)[0] || []))] : own[0] || [];
   return { fill, all: [...own, ...pre] };
  } catch {}
  return { fill: [], all: [] };
 }
 const ppOf = (gen, mv) => gen >= 4 ? Gen4Inspect.creation.movePp(gen, mv) : ((globalThis.Gen3Data && Gen3Data.moves[mv]) || [])[1] || 0;
 /* Returns m unchanged when no cap applies (byte-identical output); otherwise a copy at the capped level.
    Kept: moves, PP, DVs/IVs, stat exp/EVs, nature, ability, shininess, OT, nickname, item, met data (except a Pal Park transfer level, see metOf). */
 function capMon(gen, m, progress, floor) {
  if (!m || m.isEgg || progress == null || progress === false) return m;
  const pl = plan(gen, m, progress, floor), from = pl.from, to = pl.to;
  if (!(to < from)) return m;
  const nat = m.nationalId;
  let exp = expFor(gen, nat, to);
  if (gen === 1) {
   const raw = Array.from(m.raw.slice(0, 33));
   raw[3] = to; raw[14] = exp >>> 16; raw[15] = (exp >>> 8) & 255; raw[16] = exp & 255;
   const hp = gen1MaxHp(nat, raw, to); raw[1] = hp >>> 8; raw[2] = hp & 255; raw[4] = 0;
   const fx = fixMoves(raw.slice(8, 12), learnsetsFor(1, nat), to);
   if (fx) { const oldMv = raw.slice(8, 12), oldPp = raw.slice(29, 33); fx.moves.forEach((mv, i) => { const j = oldMv.indexOf(mv); raw[8 + i] = mv; raw[29 + i] = !mv ? 0 : j >= 0 ? oldPp[j] : ppOf(1, mv); }); }
   return { ...m, raw, exp, level: m.level == null ? null : to, cappedFrom: from, movesFixed: fx ? fx.replaced : null };
  }
  if (gen === 2) {
   const raw = Array.from(m.raw.slice(0, 32));
   raw[31] = to; raw[8] = exp >>> 16; raw[9] = (exp >>> 8) & 255; raw[10] = exp & 255;
   const fx = fixMoves(raw.slice(2, 6), learnsetsFor(2, nat), to);
   if (fx) { const oldMv = raw.slice(2, 6), oldPp = raw.slice(23, 27); fx.moves.forEach((mv, i) => { const j = oldMv.indexOf(mv); raw[2 + i] = mv; raw[23 + i] = !mv ? 0 : j >= 0 ? oldPp[j] : ppOf(2, mv); }); }
   return { ...m, raw, exp, level: m.level == null ? null : to, cappedFrom: from, movesFixed: fx ? fx.replaced : null };
  }
  if (gen === 4 || gen === 5) {
   const R = gen === 4 ? Gen4Inspect : Gen5Inspect, src = Uint8Array.from(m.raw);
   const plain = R.decryptRecord(src);
   // Round-trip guard: re-encrypting the untouched record must give the same bytes.
   if (!encrypt45(plain).every((v, i) => v === src[i])) throw Error('A Pokémon record could not be re-encrypted safely; nothing was written.');
   exp = arrivalExp(gen, nat, to, pl.metMoves || to === pl.met, Array.from(plain.slice(0x18, 0x1e)));
   plain[16] = exp & 255; plain[17] = (exp >>> 8) & 255; plain[18] = (exp >>> 16) & 255; plain[19] = exp >>> 24;
   if (pl.metMoves) plain[0x84] = (plain[0x84] & 0x80) | to;
   const oldMv = [0, 1, 2, 3].map(i => plain[0x28 + i * 2] | (plain[0x29 + i * 2] << 8)), fx = fixMoves(oldMv, learnsetsFor(gen, nat), to);
   if (fx) {
    const oldPp = Array.from(plain.slice(0x30, 0x34)), oldUp = Array.from(plain.slice(0x34, 0x38));
    fx.moves.forEach((mv, i) => { const j = oldMv.indexOf(mv); plain[0x28 + i * 2] = mv & 255; plain[0x29 + i * 2] = mv >>> 8; plain[0x30 + i] = !mv ? 0 : j >= 0 ? oldPp[j] : ppOf(gen, mv); plain[0x34 + i] = j >= 0 && mv ? oldUp[j] : 0; });
   }
   const raw = encrypt45(plain), back = R.decodeRecord(raw);
   if (!back || back.exp !== exp || back.pid !== m.pid || back.nationalId !== nat || levelFromExp45(nat, back.exp) !== to) throw Error('A capped Pokémon did not read back correctly; nothing was written.');
   return { ...m, raw: Array.from(raw), exp, cappedFrom: from, movesFixed: fx ? fx.replaced : null };
  }
  return m;
 }

 /* ---------- outputs kept above progress (for the leaderboard) ---------- */
 const KEY = 'overProgressOutputs';
 async function sha256(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const d = await crypto.subtle.digest('SHA-256', b);
  return [...new Uint8Array(d)].map(n => n.toString(16).padStart(2, '0')).join('');
 }
 function readList() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
 /* Records a save built with "Keep original levels". Never throws: a failure must not block the download. */
 async function recordBoosted(bytesOrHash, game, count) {
  try {
   const hash = typeof bytesOrHash === 'string' ? bytesOrHash : await sha256(bytesOrHash);
   const list = readList().filter(x => x && x.sha256 !== hash);
   list.push({ sha256: hash, game: String(game || ''), date: new Date().toISOString(), count: Number(count) || 0 });
   localStorage.setItem(KEY, JSON.stringify(list.slice(-1000)));
   return true;
  } catch { return false; }
 }
 async function wasBoosted(bytes) {
  try { const hash = await sha256(bytes); return readList().some(x => x && x.sha256 === hash); } catch { return false; }
 }

 globalThis.SaveProgress = Object.freeze({ fixMoves, learnsetsFor, ppOf, of, cap, minLevel, expFor, levelOf, plan, capMon, metFloor, arrivalExp, recordBoosted, wasBoosted, _test: { encrypt45, gen1MaxHp } });
})();
