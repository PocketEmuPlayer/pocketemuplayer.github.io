/* Ruby / Sapphire / FireRed / LeafGreen / Emerald editor.
 * Opens vanilla Gen III saves in the same workspace as Unbound: Party, PC Boxes, Pokémon Creation,
 * Training, Battle Lab (Kanto / Hoenn gyms), Story Progress and Save Manager.
 * Reading and writing the save file itself uses the site's Gen III adapter (Gen3Compat): sector
 * checksums, active slot, party and box layout. Game numbers (stats, PP, items, level-up moves) come
 * from gen3-data.js. Every change goes through one validated path, and a download is only offered
 * after the finished file is re-read and every changed Pokémon passes the checks below. */
(() => {
 'use strict';
 const D = globalThis.Gen3Data, C = globalThis.Gen3Compat;
 if (!D || !C) return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
 const w16 = (b, o, v) => { b[o] = v & 255; b[o + 1] = v >>> 8 & 255; };
 const w32 = (b, o, v) => { b[o] = v & 255; b[o + 1] = v >>> 8 & 255; b[o + 2] = v >>> 16 & 255; b[o + 3] = v >>> 24 & 255; };
 const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
 const KEYS = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD'];
 const STAT_LABEL = { HP: 'HP', Atk: 'Attack', Def: 'Defense', Spe: 'Speed', SpA: 'Sp. Atk', SpD: 'Sp. Def' };
 const NATURE = globalThis.NATURES || ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky'];
 const BALLS = ['', 'Master Ball', 'Ultra Ball', 'Great Ball', 'Poké Ball', 'Safari Ball', 'Net Ball', 'Dive Ball', 'Nest Ball', 'Repeat Ball', 'Timer Ball', 'Luxury Ball', 'Premier Ball'];
 const GROWTH = { MEDIUM_FAST: 0, ERRATIC: 1, FLUCTUATING: 2, MEDIUM_SLOW: 3, FAST: 4, SLOW: 5 };
 const BOXES = 14, SLOTS = 30, STORED = 80, PARTY = 100;
 const ITEM = new Map(D.items.map(([id, name]) => [id, name]));
 const MOVE = id => D.moves[id] ? { id, name: D.moves[id][0], pp: D.moves[id][1], bp: D.moves[id][2], type: D.moves[id][3] } : null;
 const MOVE_LIST = Object.keys(D.moves).map(Number).sort((a, b) => D.moves[a][0].localeCompare(D.moves[b][0]));
 const ITEM_LIST = D.items.slice().sort((a, b) => a[1].localeCompare(b[1]));
 const PHYSICAL = new Set(['Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel']);

 /* ---------- Gyms (badge order) ---------- */
 const KANTO = [
  ['Brock', 'Pewter City Gym', ['Rock'], [['Geodude', 12], ['Onix', 14]]],
  ['Misty', 'Cerulean City Gym', ['Water'], [['Staryu', 18], ['Starmie', 21]]],
  ['Lt. Surge', 'Vermilion City Gym', ['Electric'], [['Voltorb', 21], ['Pikachu', 18], ['Raichu', 24]]],
  ['Erika', 'Celadon City Gym', ['Grass'], [['Victreebel', 29], ['Tangela', 24], ['Vileplume', 29]]],
  ['Koga', 'Fuchsia City Gym', ['Poison'], [['Koffing', 37], ['Muk', 39], ['Koffing', 37], ['Weezing', 43]]],
  ['Sabrina', 'Saffron City Gym', ['Psychic'], [['Kadabra', 38], ['Mr. Mime', 37], ['Venomoth', 38], ['Alakazam', 43]]],
  ['Blaine', 'Cinnabar Island Gym', ['Fire'], [['Growlithe', 42], ['Ponyta', 40], ['Rapidash', 42], ['Arcanine', 47]]],
  ['Giovanni', 'Viridian City Gym', ['Ground'], [['Rhyhorn', 45], ['Dugtrio', 42], ['Nidoqueen', 44], ['Nidoking', 45], ['Rhydon', 50]]]
 ];
 const HOENN = [
  ['Roxanne', 'Rustboro City Gym', ['Rock'], [['Geodude', 12], ['Geodude', 12], ['Nosepass', 15]]],
  ['Brawly', 'Dewford Town Gym', ['Fighting'], [['Machop', 16], ['Meditite', 16], ['Makuhita', 19]]],
  ['Wattson', 'Mauville City Gym', ['Electric'], [['Voltorb', 20], ['Electrike', 20], ['Magneton', 22], ['Manectric', 24]]],
  ['Flannery', 'Lavaridge Town Gym', ['Fire'], [['Numel', 24], ['Slugma', 24], ['Camerupt', 26], ['Torkoal', 29]]],
  ['Norman', 'Petalburg City Gym', ['Normal'], [['Spinda', 27], ['Vigoroth', 27], ['Linoone', 29], ['Slaking', 31]]],
  ['Winona', 'Fortree City Gym', ['Flying'], [['Swablu', 29], ['Tropius', 29], ['Pelipper', 30], ['Skarmory', 31], ['Altaria', 33]]],
  ['Tate & Liza', 'Mossdeep City Gym (double battle)', ['Psychic'], [['Claydol', 41], ['Xatu', 41], ['Lunatone', 42], ['Solrock', 42]]],
  ['Juan', 'Sootopolis City Gym', ['Water'], [['Luvdisc', 41], ['Whiscash', 41], ['Sealeo', 43], ['Crawdaunt', 43], ['Kingdra', 46]]]
 ];
 const BADGES_KANTO = ['Boulder', 'Cascade', 'Thunder', 'Rainbow', 'Soul', 'Marsh', 'Volcano', 'Earth'];
 const BADGES_HOENN = ['Stone', 'Knuckle', 'Dynamo', 'Heat', 'Balance', 'Feather', 'Mind', 'Rain'];
 /* Ruby and Sapphire gym teams differ from Emerald's (pret pokeruby trainer_parties.h). */
 const HOENN_RS = [
  ['Roxanne', 'Rustboro City Gym', ['Rock'], [['Geodude', 14], ['Nosepass', 15]]],
  ['Brawly', 'Dewford Town Gym', ['Fighting'], [['Machop', 17], ['Makuhita', 18]]],
  ['Wattson', 'Mauville City Gym', ['Electric'], [['Magnemite', 22], ['Voltorb', 20], ['Magneton', 23]]],
  ['Flannery', 'Lavaridge Town Gym', ['Fire'], [['Slugma', 26], ['Slugma', 26], ['Torkoal', 28]]],
  ['Norman', 'Petalburg City Gym', ['Normal'], [['Slaking', 28], ['Vigoroth', 30], ['Slaking', 31]]],
  ['Winona', 'Fortree City Gym', ['Flying'], [['Swellow', 31], ['Pelipper', 30], ['Skarmory', 32], ['Altaria', 33]]],
  ['Tate & Liza', 'Mossdeep City Gym (double battle)', ['Psychic'], [['Lunatone', 42], ['Solrock', 42]]],
  ['Wallace', 'Sootopolis City Gym', ['Water'], [['Luvdisc', 40], ['Whiscash', 42], ['Sealeo', 40], ['Seaking', 42], ['Milotic', 43]]]
 ];
 /* Flag numbers from pret: badges, game clear, and "has a Pokémon" (the flag that shows the POKéMON menu). */
 const KANTO_G = { origin: 4, met: 88, party: 0x34, flags: 0xEE0, badge: 0x820, clear: 0x82C, hasMon: 0x828, gyms: KANTO, badges: BADGES_KANTO, region: 'Kanto' };
 const RS_G = { origin: 2, met: 0, party: 0x234, flags: 0x1220, badge: 0x807, clear: 0x804, hasMon: 0x800, gyms: HOENN_RS, badges: BADGES_HOENN, region: 'Hoenn' };
 const GAMES = {
  firered: { ...KANTO_G, label: 'Pokémon FireRed', theme: 'firered', layout: 'firered' },
  leafgreen: { ...KANTO_G, label: 'Pokémon LeafGreen', theme: 'leafgreen', layout: 'leafgreen', origin: 5 },
  frlg: { ...KANTO_G, label: 'Pokémon FireRed or LeafGreen', theme: 'firered', layout: 'firered' },
  emerald: { label: 'Pokémon Emerald', theme: 'emerald', layout: 'emerald', origin: 3, met: 0, party: 0x234, flags: 0x1270, badge: 0x867, clear: 0x864, hasMon: 0x860, gyms: HOENN, badges: BADGES_HOENN, region: 'Hoenn' },
  ruby: { ...RS_G, label: 'Pokémon Ruby', theme: 'ruby', layout: 'ruby' },
  sapphire: { ...RS_G, label: 'Pokémon Sapphire', theme: 'sapphire', layout: 'sapphire', origin: 1 },
  rs: { ...RS_G, label: 'Pokémon Ruby or Sapphire', theme: 'ruby', layout: 'ruby' }
 };

 /* ---------- Species helpers (internal Gen III IDs) ---------- */
 const nat = sp => C.internalToNational(sp) || 0;
 const spName = sp => C.nationalName(nat(sp));
 const spInfo = sp => D.species[sp] || null;
 const growthOf = sp => GROWTH[spInfo(sp)?.[5]] ?? 0;
 /* The games' own EXP tables (level 1 = 1 EXP); level lookup works exactly like the game's. */
 const expFor = (sp, lv) => D.exp[growthOf(sp)][clamp(lv, 1, 100)];
 const levelOf = (sp, exp) => { const t = D.exp[growthOf(sp)]; let l = 1; while (l <= 100 && t[l] <= exp) l++; return l - 1; };
 const typesOf = sp => spInfo(sp)?.[2] || [];
 const abilitiesOf = sp => (spInfo(sp)?.[3] || []).filter(a => a && !/^-+$/.test(a));
 const threshold = sp => spInfo(sp)?.[4] ?? 127;
 const genderOf = (sp, pid) => { const t = threshold(sp); return t === 255 ? '' : t === 254 ? 'F' : t === 0 ? 'M' : (pid & 255) >= t ? 'M' : 'F'; };
 const isShiny = (ot, pid) => (((ot & 0xffff) ^ (ot >>> 16) ^ (pid & 0xffff) ^ (pid >>> 16)) >>> 0) < 8;
 const unownLetter = pid => ((((pid >>> 24) & 3) << 6) | (((pid >>> 16) & 3) << 4) | (((pid >>> 8) & 3) << 2) | (pid & 3)) % 28;
 const wurmple = pid => ((pid >>> 16) % 10) < 5;
 const UNOWN = 201, WURMPLE = C.nationalToInternal(265), SHEDINJA = C.nationalToInternal(292);
 const slug = sp => spName(sp).toLowerCase().replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, '');
 const sprite = (m, cls = 'pc-mon-img') => {
  if (!m || m.empty) return '';
  // Showdown has no gen3/egg.png (404 in the console for every Egg); the gen4 Egg sprite is the closest match.
  if (m.egg) return `<img class="${cls}" src="https://play.pokemonshowdown.com/sprites/gen4/egg.png" alt="Egg" onerror="this.style.display='none'">`;
  const s = slug(m.species), a = `https://play.pokemonshowdown.com/sprites/${m.shiny ? 'gen3-shiny' : 'gen3'}/${s}.png`, b = `https://play.pokemonshowdown.com/sprites/${m.shiny ? 'gen5-shiny' : 'gen5'}/${s}.png`;
  return `<img class="${cls}" src="${a}" alt="${E(spName(m.species))}" onerror="if(!this.dataset.t){this.dataset.t=1;this.src='${b}'}else{this.style.display='none'}">`;
 };

 /* ---------- Gen III Pokémon record: decrypt / encrypt ---------- */
 const ORDERS = ['GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME', 'AEGM', 'AEMG', 'AMGE', 'AMEG', 'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG', 'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG'];
 const sum16 = p => { let s = 0; for (let i = 0x20; i < 0x50; i += 2) s = (s + u16(p, i)) & 0xffff; return s; };
 function decrypt(stored) {
  if (!stored.some(Boolean)) return null;
  const p = stored.slice(0, 80), key = (u32(p, 0) ^ u32(p, 4)) >>> 0, enc = p.slice(0x20, 0x50);
  for (let i = 0; i < 48; i += 4) w32(enc, i, u32(enc, i) ^ key);
  const order = ORDERS[u32(p, 0) % 24];
  for (let i = 0; i < 4; i++) p.set(enc.subarray(i * 12, i * 12 + 12), 0x20 + 'GAEM'.indexOf(order[i]) * 12);
  return { plain: p, ok: sum16(p) === u16(p, 0x1c) };
 }
 function encrypt(plain) {
  const p = plain.slice(0, 80);
  w16(p, 0x1c, sum16(p));
  const key = (u32(p, 0) ^ u32(p, 4)) >>> 0, order = ORDERS[u32(p, 0) % 24], out = p.slice();
  for (let i = 0; i < 4; i++) out.set(p.subarray(0x20 + 'GAEM'.indexOf(order[i]) * 12, 0x20 + 'GAEM'.indexOf(order[i]) * 12 + 12), 0x20 + i * 12);
  for (let i = 0x20; i < 0x50; i += 4) w32(out, i, u32(out, i) ^ key);
  return out;
 }
 /* Readable view of one record. `where` is {party:i} or {box,slot}. */
 function view(stored, where, extra) {
  const d = decrypt(stored);
  if (!d) return { empty: true, where };
  const p = d.plain, sp = u16(p, 0x20), ivw = u32(p, 0x48), lang = p[0x12] || 2;
  const m = { where, raw: stored, plain: p, ok: d.ok, pid: u32(p, 0), ot: u32(p, 4), species: sp, lang };
  m.badEgg = !!(p[0x13] & 1);
  m.valid = d.ok && !m.badEgg && !!spInfo(sp);
  if (!m.valid) return m;
  m.egg = !!(ivw & 0x40000000);
  m.nickname = Gen3Classic.decode(p.slice(8, 18), lang) || spName(sp);
  m.itemId = u16(p, 0x22); m.exp = u32(p, 0x24); m.level = levelOf(sp, m.exp); m.ppUps = p[0x28]; m.friendship = p[0x29];
  m.moves = [0, 1, 2, 3].map(i => u16(p, 0x2c + i * 2)); m.pp = [0, 1, 2, 3].map(i => p[0x34 + i]);
  m.evs = Object.fromEntries(KEYS.map((k, i) => [k, p[0x38 + i]]));
  m.ivs = Object.fromEntries(KEYS.map((k, i) => [k, (ivw >>> (i * 5)) & 31]));
  m.ability = ivw >>> 31; const origin = u16(p, 0x46); m.ball = (origin >>> 11) & 15; m.originGame = (origin >>> 7) & 15;
  m.nature = m.pid % 25; m.shiny = isShiny(m.ot, m.pid); m.gender = genderOf(sp, m.pid);
  if (extra) { m.extra = extra; m.partyLevel = extra[4]; m.hp = u16(extra, 6); m.maxHp = u16(extra, 8); }
  return m;
 }
 function calcStats(sp, level, ivs, evs, nature) {
  const b = spInfo(sp)[1], out = {}, up = Math.floor(nature / 5) + 1, dn = nature % 5 + 1;
  KEYS.forEach((k, i) => {
   const core = Math.floor((2 * b[i] + ivs[k] + Math.floor(evs[k] / 4)) * level / 100);
   if (i === 0) { out.HP = sp === SHEDINJA ? 1 : core + level + 10; return; }
   let v = core + 5;
   if (up !== dn) { if (i === up) v = Math.floor(v * 110 / 100); if (i === dn) v = Math.floor(v * 90 / 100); }
   out[k] = v;
  });
  return out;
 }
 /* 20-byte party tail (status, level, mail, HP, stats) for a plain record. */
 function partyTail(plain, old) {
  const m = view(encrypt(plain), {}), t = new Uint8Array(20), st = calcStats(m.species, m.level, m.ivs, m.evs, m.nature);
  if (m.egg) { t[4] = m.level; t[5] = 0xff; return t; }
  t[4] = m.level; t[5] = old ? old[5] : 0xff;
  w16(t, 6, st.HP); w16(t, 8, st.HP); w16(t, 10, st.Atk); w16(t, 12, st.Def); w16(t, 14, st.Spe); w16(t, 16, st.SpA); w16(t, 18, st.SpD);
  return t;
 }

 /* PID that gives the wanted nature and shiny state while keeping gender, Unown letter and
    Wurmple's evolution (all decided by the PID in Gen III). */
 function findPid(sp, ot, nature, shiny, keep) {
  const tsv = ((ot & 0xffff) ^ (ot >>> 16)) & 0xffff;
  const ok = p => p % 25 === nature && isShiny(ot, p) === shiny
   && (keep.gender == null || genderOf(sp, p) === keep.gender)
   && (keep.unown == null || sp !== UNOWN || unownLetter(p) === keep.unown)
   && (keep.wurmple == null || sp !== WURMPLE || wurmple(p) === keep.wurmple)
   && (keep.ability == null || (p & 1) === keep.ability); // Gen III: the ability slot is the PID's lowest bit
  if (shiny) {
   const start = (keep.seed >>> 0) & 0xffff;
   for (let n = 0; n < 0x10000; n++) { const lo = (start + n) & 0xffff; for (let k = 0; k < 8; k++) { const p = ((((tsv ^ lo ^ k) & 0xffff) << 16) | lo) >>> 0; if (ok(p)) return p; } }
  } else {
   let x = (keep.seed >>> 0) || 0x9e3779b9;
   for (let n = 0; n < 4000000; n++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; if (ok(x)) return x; }
  }
  throw new Error('No personality value fits these choices. Try a different nature.');
 }
 const keepOf = m => ({ gender: genderOf(m.species, m.pid) || null, unown: unownLetter(m.pid), wurmple: wurmple(m.pid), seed: m.pid });

 /* ---------- Session ---------- */
 const S = { active: false };
 const game = () => GAMES[S.game];
 const partyCount = () => Math.min(6, S.st.large[game().party] || 0);
 const partyAt = i => { const o = game().party + 4 + i * PARTY, r = S.st.large.slice(o, o + PARTY); return view(r.slice(0, 80), { party: i }, r.slice(80)); };
 const boxOff = (b, s) => 4 + ((b - 1) * SLOTS + (s - 1)) * STORED;
 const boxAt = (b, s) => view(S.st.storage.slice(boxOff(b, s), boxOff(b, s) + STORED), { box: b, slot: s });
 const party = () => Array.from({ length: partyCount() }, (_, i) => partyAt(i));
 const boxName = b => { try { const o = 4 + BOXES * SLOTS * STORED + (b - 1) * 9, n = Gen3Classic.decode(S.st.storage.slice(o, o + 9), 2); return n && n.trim() ? n : `Box ${b}`; } catch { return `Box ${b}`; } };
 const all = () => { const out = party(); for (let b = 1; b <= BOXES; b++) for (let s = 1; s <= SLOTS; s++) { const m = boxAt(b, s); if (!m.empty) out.push(m); } return out; };
 const at = w => w.party != null ? partyAt(w.party) : boxAt(w.box, w.slot);
 const label = w => w.party != null ? `Party slot ${w.party + 1}` : `${boxName(w.box)}, slot ${w.slot}`;
 const firstFree = () => { for (let b = 1; b <= BOXES; b++) for (let s = 1; s <= SLOTS; s++) if (boxAt(b, s).empty) return { box: b, slot: s }; return null; };
 const flag = id => { const o = game().flags + (id >> 3); return !!(S.st.large[o] & (1 << (id & 7))); };
 /* Event islands. Each needs its ticket in Key Items and the flag that lets the ferry sail there (flags.h / harbor
    scripts in pret's pokeruby, pokeemerald, pokefirered). Hoenn ferries also need the Hall of Fame (game().clear). */
 const ISLANDS = {
  rs: [{ id: 'eon', name: 'Southern Island', mons: 'Latias (Ruby) / Latios (Sapphire)', item: 275, ticket: 'Eon Ticket', flag: 0x853, where: 'Lilycove City harbor' }],
  emerald: [
   { id: 'eon', name: 'Southern Island', mons: 'Latias or Latios', item: 275, ticket: 'Eon Ticket', flag: 0x8B3, where: 'Lilycove City harbor' },
   { id: 'birth', name: 'Birth Island', mons: 'Deoxys', item: 371, ticket: 'Aurora Ticket', flag: 0x8D5, where: 'Lilycove City harbor' },
   { id: 'faraway', name: 'Faraway Island', mons: 'Mew', item: 376, ticket: 'Old Sea Map', flag: 0x8D6, where: 'Lilycove City harbor' },
   { id: 'navel', name: 'Navel Rock', mons: 'Lugia and Ho-Oh', item: 370, ticket: 'Mystic Ticket', flag: 0x8E0, where: 'Lilycove City harbor' }],
  frlg: [
   { id: 'navel', name: 'Navel Rock', mons: 'Lugia and Ho-Oh', item: 370, ticket: 'Mystic Ticket', flag: 0x84A, where: 'Vermilion City harbor' },
   { id: 'birth', name: 'Birth Island', mons: 'Deoxys', item: 371, ticket: 'Aurora Ticket', flag: 0x84B, where: 'Vermilion City harbor' }]
 };
 const islands = () => ISLANDS[/^(firered|leafgreen|frlg)$/.test(S.game) ? 'frlg' : S.game === 'emerald' ? 'emerald' : 'rs'];
 const setFlag = id => { const o = game().flags + (id >> 3); S.st.large[o] |= 1 << (id & 7); };
 const islandFlagBytes = () => islands().map(x => game().flags + (x.flag >> 3));
 /* Trainer card, box names and Pokédex (pret pokeruby / pokeemerald / pokefirered):
    SaveBlock2: name 0x00 (7 letters + 0xFF), gender 0x08, Pokédex at 0x18 (owned flags +0x10, seen flags +0x44, 52 bytes,
    bit n-1 = national dex n). SaveBlock1 keeps two more copies of the seen flags. PC: box names after the 420 Pokémon,
    14 x 9 bytes (8 letters + 0xFF). */
 const DEX_OWNED = 0x28, DEX_SEEN = 0x5C, DEX_LEN = 52, NAME_LEN = 7, BOXNAME_LEN = 8;
 const SEEN_COPIES = { rs: [0x938, 0x3A8C], emerald: [0x988, 0x3B24], frlg: [0x5F8, 0x3A18] };
 const fam = () => (/^(firered|leafgreen|frlg)$/.test(S.game) ? 'frlg' : S.game === 'emerald' ? 'emerald' : 'rs');
 const BOXNAMES = 4 + BOXES * SLOTS * STORED;
 const bit = (a, o, n) => !!(a[o + ((n - 1) >> 3)] & (1 << ((n - 1) & 7)));
 const setBit = (a, o, n, on) => { const i = o + ((n - 1) >> 3), m = 1 << ((n - 1) & 7); a[i] = on ? a[i] | m : a[i] & ~m; };
 function dexView(st = S.st) {
  const seen = [], caught = [];
  for (let n = 1; n <= 386; n++) { if (bit(st.small, DEX_SEEN, n)) seen.push(n); if (bit(st.small, DEX_OWNED, n)) caught.push(n); }
  return { size: 386, seen, caught };
 }
 function dexWrite(seenList, caughtList) {
  const caught = new Set(caughtList.map(Number)), seen = new Set(seenList.map(Number));
  for (const n of caught) seen.add(n);
  for (const n of seen) if (!(n >= 1 && n <= 386)) throw new Error(`#${n} isn\u2019t in this game\u2019s Pok\u00e9dex.`);
  for (let n = 1; n <= 386; n++) {
   setBit(S.st.small, DEX_OWNED, n, caught.has(n)); setBit(S.st.small, DEX_SEEN, n, seen.has(n));
   for (const o of SEEN_COPIES[fam()]) setBit(S.st.large, o, n, seen.has(n));
  }
 }
 const trainerName = () => Gen3Classic.decode(S.st.small.slice(0, NAME_LEN + 1), 2) || '';
 function encodeName(v, max, what) {
  const t = String(v || '').trim();
  if (!t) throw new Error(`The ${what} can\u2019t be empty.`);
  if ([...t].length > max) throw new Error(`The ${what} can be at most ${max} letters.`);
  const bad = [...t].find(ch => !Gen3Classic.encode(ch, 1, 2));
  if (bad) throw new Error(`The game can\u2019t show \u201c${bad}\u201d in the ${what}.`);
  const enc = Gen3Classic.encode(t, max + 1, 2); if (!enc) throw new Error(`The game can\u2019t show that ${what}.`);
  return enc;
 }
 const trainerRanges = () => { const r = new Set(); for (let i = 0; i <= NAME_LEN + 1; i++) r.add(i); for (let i = 0; i < DEX_LEN; i++) { r.add(DEX_OWNED + i); r.add(DEX_SEEN + i); } return r; };
 const seenCopyBytes = () => { const r = new Set(); for (const o of SEEN_COPIES[fam()]) for (let i = 0; i < DEX_LEN; i++) r.add(o + i); return r; };
 const badges = () => game().badges.map((_, i) => flag(game().badge + i));
 const trainer = () => ({ ot: u32(S.st.small, 0x0a), name: S.st.small.slice(0, 7), gender: S.st.small[8] & 1, label: Gen3Classic.decode(S.st.small.slice(0, 8), 2) || 'Player' });

 function writeParty(list) { // list of {plain, tail} (already validated)
  const base = game().party;
  if (list.length > 6) throw new Error('A party holds at most six Pokémon.');
  S.st.large[base] = list.length;
  if (list.length) { const g = game(), o = g.flags + (g.hasMon >> 3); S.st.large[o] |= 1 << (g.hasMon & 7); } // shows the POKéMON menu on a save that had none yet
  for (let i = 0; i < 6; i++) {
   const o = base + 4 + i * PARTY;
   if (i < list.length) { S.st.large.set(encrypt(list[i].plain), o); S.st.large.set(list[i].tail, o + 80); }
   else S.st.large.fill(0, o, o + PARTY);
  }
 }
 const partyRecs = () => party().map(m => ({ plain: m.plain ? m.plain.slice() : null, tail: m.extra ? m.extra.slice() : new Uint8Array(20), raw: m.raw, m }));
 function writeBox(b, s, plain) { const o = boxOff(b, s); if (plain) S.st.storage.set(encrypt(plain), o); else S.st.storage.fill(0, o, o + STORED); }
 const stCopy = () => ({ small: S.st.small.slice(), large: S.st.large.slice(), storage: S.st.storage.slice() });
 const note = (text) => { S.changes.push({ text, at: new Date().toLocaleTimeString() }); (S.hist = S.hist || [S.orig]).push(stCopy()); if (S.hist.length > 201) S.hist.splice(1, 1); };
 const toast = (msg, bad) => { try { UI.toast(msg, bad); } catch { alert(msg); } };
 const refresh = () => { try { UI.render(); } catch {} };

 /* ---------- The one validated write path ---------- */
 function validate(p, label) {
  const sp = u16(p, 0x20), info = spInfo(sp), name = info ? spName(sp) : 'This Pokémon';
  if (!info) throw new Error(`${label}: species #${sp} doesn't exist in this game.`);
  const ivw = u32(p, 0x48), egg = !!(ivw & 0x40000000);
  const moves = [0, 1, 2, 3].map(i => u16(p, 0x2c + i * 2)), set = moves.filter(Boolean);
  if (!egg && !set.length) throw new Error(`${name} needs at least one move.`);
  if (new Set(set).size !== set.length) throw new Error(`${name} can't know the same move twice.`);
  for (const id of set) if (!MOVE(id)) throw new Error(`Move #${id} doesn't exist in this game.`);
  if (moves.findIndex(x => !x) !== -1 && moves.slice(moves.findIndex(x => !x)).some(Boolean)) throw new Error(`${name}'s moves must be filled from the top.`);
  moves.forEach((id, i) => { const pp = p[0x34 + i], max = id ? Math.floor(MOVE(id).pp * (5 + ((p[0x28] >> (i * 2)) & 3)) / 5) : 0; if (pp > max) throw new Error(`${name} has too much PP on move ${i + 1}.`); });
  const item = u16(p, 0x22);
  if (item && !ITEM.has(item)) throw new Error(`Item #${item} can't be held in this game.`);
  let evTotal = 0; for (let i = 0; i < 6; i++) evTotal += p[0x38 + i];
  if (evTotal > 510) throw new Error(`${name} has ${evTotal} EVs; the most a Pokémon can have is 510.`);
  const exp = u32(p, 0x24); if (exp > expFor(sp, 100)) throw new Error(`${name} has more EXP than level 100 allows.`);
  if (levelOf(sp, exp) < 1) throw new Error(`${name} needs at least level 1.`);
  const ball = (u16(p, 0x46) >>> 11) & 15; if (ball < 1 || ball > 12) throw new Error(`${name}'s Poké Ball isn't a real ball.`);
  if (!(p[0x13] & 2) || (p[0x13] & 1)) throw new Error(`${name}'s record is marked as damaged.`);
  const nick = Gen3Classic.decode(p.slice(8, 18), p[0x12] || 2); if (!nick) throw new Error(`${name}'s nickname can't be shown by the game.`);
  const d = decrypt(encrypt(p)); if (!d || !d.ok) throw new Error(`${name}'s record failed its checksum.`);
  return true;
 }

 /* Apply a field change object to a plain record copy. */
 function applyEdit(m, f) {
  const p = m.plain.slice(), sp = m.species, name = spName(sp);
  if (m.egg) throw new Error('Eggs can only be moved, not edited.');
  if (f.nickname != null) {
   const want = String(f.nickname).trim() || name.toUpperCase();
   if (want.length > 10) throw new Error('Nicknames can be at most 10 letters.');
   const enc = Gen3Classic.encode(want, 10, m.lang); if (!enc) throw new Error('That nickname uses a letter the game can\'t show.');
   p.fill(0xff, 8, 18); p.set(enc.slice(0, 10), 8);
  }
  if (f.level != null) w32(p, 0x24, expFor(sp, clamp(f.level, 1, 100)));
  if (f.moves) {
   const old = m.moves.map((id, i) => ({ id, pp: m.pp[i], up: (m.ppUps >> (i * 2)) & 3 }));
   const next = f.moves.map(Number).filter(Boolean).map(id => { const o = old.find(x => x.id === id); return o || { id, pp: MOVE(id)?.pp || 0, up: 0 }; });
   while (next.length < 4) next.push({ id: 0, pp: 0, up: 0 });
   let ups = 0; next.forEach((x, i) => { w16(p, 0x2c + i * 2, x.id); p[0x34 + i] = x.pp; ups |= (x.up & 3) << (i * 2); }); p[0x28] = ups;
  }
  if (f.item != null) w16(p, 0x22, Number(f.item) || 0);
  if (f.friendship != null) p[0x29] = clamp(f.friendship, 0, 255);
  if (f.evs) KEYS.forEach((k, i) => { p[0x38 + i] = clamp(f.evs[k], 0, 255); });
  let ivw = u32(p, 0x48);
  if (f.ivs) { ivw = (ivw & 0xc0000000) >>> 0; KEYS.forEach((k, i) => { ivw = (ivw | (clamp(f.ivs[k], 0, 31) << (i * 5))) >>> 0; }); }
  if (f.ability != null) { const two = abilitiesOf(sp).length > 1; ivw = two && Number(f.ability) ? (ivw | 0x80000000) >>> 0 : (ivw & 0x7fffffff) >>> 0; }
  w32(p, 0x48, ivw);
  if (f.ball != null) { const b = clamp(f.ball, 1, 12); w16(p, 0x46, (u16(p, 0x46) & ~(15 << 11)) | (b << 11)); }
  const nature = f.nature != null ? clamp(f.nature, 0, 24) : m.nature, shiny = f.shiny != null ? !!f.shiny : m.shiny;
  const twoAb = abilitiesOf(sp).length > 1, abBit = twoAb ? (ivw >>> 31) & 1 : null;
  if (nature !== m.nature || shiny !== m.shiny || (twoAb && (m.pid & 1) !== abBit)) {
   const pid = findPid(sp, m.ot, nature, shiny, { ...keepOf(m), ability: abBit });
   w32(p, 0, pid);
  }
  return p;
 }
 function commit(where, plain, text) {
  validate(plain, label(where));
  if (where.party != null) {
   const recs = partyRecs(); const old = recs[where.party];
   recs[where.party] = { plain, tail: partyTail(plain, old.tail) };
   writeParty(recs);
  } else writeBox(where.box, where.slot, plain);
  note(text); refresh();
 }

 /* A real-origin Pokémon from PKHeX (pkhex-check.js), written through the validated path. verb: 'Created' / 'Card Import'. */
 async function addLegal(nationalId, shiny, target, verb, level, party) {
  if (S.info && S.info.shark) throw new Error('Real origin works on raw .sav files. Download this one for emulators first, then open that.');
  const sp = C.nationalToInternal(nationalId);
  const r = await PKHeXCheck.make(build(), S.name, nationalId, shiny, level);
  if (!r.ok) throw new Error(r.error);
  const plain = Uint8Array.from(atob(r.pk), c => c.charCodeAt(0)).slice(0, 80);
  if (u16(plain, 0x20) !== sp) throw new Error('PKHeX returned a different Pokémon than asked for; nothing was added.');
  validate(plain, 'New Pokémon');
  // like a catch in the game: into the party when there's room (if that's where it was asked to go), else the PC
  if (party && partyCount() < 6) {
   const recs = partyRecs(); recs.push({ plain, tail: partyTail(plain, null) }); writeParty(recs.map(x => ({ plain: x.plain, tail: x.tail })));
   note(`Created: ${spName(sp)} (Lv.${r.level}) with a real origin (${r.encounter}) in your party`);
   return { ...r, where: 'your party' };
  }
  const spot = target && boxAt(target.box, target.slot).empty ? target : firstFree(); if (!spot) throw new Error('The PC boxes are full.');
  writeBox(spot.box, spot.slot, plain);
  note(`${verb === 'Card Import' ? 'Card Import' : 'Created'}: ${spName(sp)} (Lv.${r.level}) with a real origin (${r.encounter}) in ${label(spot)}`);
  return { ...r, box: spot.box, slot: spot.slot, where: label(spot) };
 }

 /* Trade evolutions in Ruby / Sapphire / Emerald / FireRed / LeafGreen (national dex numbers; item = Gen III item id,
    used up by the trade). Everything else about the Pokémon stays; an un-nicknamed one takes the new species name. */
 const TRADE_EVO = [[64, 65], [67, 68], [75, 76], [93, 94], [61, 186, 187], [79, 199, 187], [95, 208, 199], [123, 212, 199], [117, 230, 201], [137, 233, 218], [366, 367, 192], [366, 368, 193]];
 const tradeEvos = m => { if (!m || !m.valid || m.egg) return []; const n = nat(m.species); return TRADE_EVO.filter(e => e[0] === n).map(([, to, item]) => ({ to, item: item || 0 })); };
 const evoWhere = () => (document.body.dataset.route === 'party' ? { party: sel.party } : { box: sel.box, slot: sel.slot });
 function evolveHTML(m) {
  const ev = tradeEvos(m); if (!ev.length) return '';
  return `<div class="g3-evo"><h4>Evolve by trade</h4><p class="muted-note">No second player or link cable needed: this does exactly what a trade does in the game.</p><div class="g3-inline">${ev.map(e => { const held = !e.item || m.itemId === e.item, iname = e.item ? ((globalThis.Gen3Items && Gen3Items[e.item] && Gen3Items[e.item][0]) || 'its item') : ''; return `<button class="btn primary" type="button" onclick="G3E.evolve(${e.to})" ${held && m.itemId !== 195 ? '' : 'disabled'}>Evolve into ${E(C.nationalName ? C.nationalName(e.to) : '#' + e.to)}</button>${e.item ? `<small class="muted-note">${held ? `uses up its ${E(iname)}` : `needs it to hold a ${E(iname)}`}</small>` : ''}`; }).join('')}${m.itemId === 195 ? '<small class="muted-note">It\u2019s holding an Everstone, which stops evolution.</small>' : ''}</div></div>`;
 }

 /* ---------- Actions (called from the pages) ---------- */
 const sel = { party: 0, box: 1, slot: 1, train: '', multi: null };
 const A = {
  pickParty(i) { sel.party = i; refresh(); },
  pickBox(b) { sel.box = clamp(b, 1, BOXES); sel.slot = 1; refresh(); },
  pickSlot(s) {
   s = clamp(s, 1, SLOTS);
   if (sel.multi) { const k = `${sel.box}:${s}`; if (boxAt(sel.box, s).empty) return; if (sel.multi.has(k)) sel.multi.delete(k); else sel.multi.add(k); return refresh(); }
   sel.slot = s; refresh();
  },
  /* Select several: tap Pokémon in any box, then move them all to one box or release them. */
  multiToggle() { sel.multi = sel.multi ? null : new Set(); refresh(); },
  multiAll() { if (!sel.multi) return; for (let s = 1; s <= SLOTS; s++) if (!boxAt(sel.box, s).empty) sel.multi.add(`${sel.box}:${s}`); refresh(); },
  multiClear() { if (sel.multi) sel.multi.clear(); refresh(); },
  multiMove(target) {
   try {
    const b = clamp(Number(target), 1, BOXES); if (!sel.multi || !sel.multi.size || !target) return;
    const list = [...sel.multi].map(k => k.split(':').map(Number)).filter(([x]) => x !== b).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    let moved = 0, left = 0;
    for (const [x, s] of list) {
     const m = boxAt(x, s); if (m.empty) continue;
     let t = 1; while (t <= SLOTS && !boxAt(b, t).empty) t++;
     if (t > SLOTS) { left++; continue; }
     S.st.storage.set(m.raw, boxOff(b, t)); writeBox(x, s, null); moved++;
    }
    if (!moved) throw new Error(`${boxName(b)} is full.`);
    note(`Moved ${moved} Pok\u00e9mon to ${boxName(b)}`); sel.multi = new Set(); sel.box = b; refresh();
    toast(`Moved ${moved} Pok\u00e9mon to ${boxName(b)}.${left ? ` ${left} didn\u2019t fit: the box is full.` : ''}`, !!left);
   } catch (e) { toast(e.message || String(e), true); refresh(); }
  },
  multiRelease() {
   if (!sel.multi || !sel.multi.size) return;
   const list = [...sel.multi].map(k => k.split(':').map(Number)).filter(([x, s]) => !boxAt(x, s).empty);
   if (!confirm(`Release ${list.length} Pok\u00e9mon? They will be gone from the edited save (your original file keeps them).`)) return;
   for (const [x, s] of list) writeBox(x, s, null);
   note(`Released ${list.length} Pok\u00e9mon`); sel.multi = new Set(); refresh();
  },
  pickTrain(k) { sel.train = k; refresh(); },
  save(kind) {
   try {
    const w = kind === 'party' ? { party: sel.party } : kind === 'box' ? { box: sel.box, slot: sel.slot } : parseKey(sel.train);
    const m = at(w); if (m.empty || !m.valid) throw new Error('Choose a Pokémon first.');
    const f = readForm(m), plain = applyEdit(m, f);
    commit(w, plain, `Edited ${m.nickname} (${label(w)})`);
    toast(`Saved changes to ${f.nickname?.trim() || m.nickname}.`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  toBox() {
   try {
    const recs = partyRecs(), m = recs[sel.party]?.m; if (!m) return;
    const rest = recs.filter((_, i) => i !== sel.party);
    if (!rest.some(r => r.m.valid && !r.m.egg)) throw new Error('Keep at least one Pokémon that isn\'t an Egg in your party.');
    const spot = firstFree(); if (!spot) throw new Error('The PC boxes are full.');
    writeBox(spot.box, spot.slot, m.plain); writeParty(rest.map(r => ({ plain: r.plain, tail: r.tail })));
    note(`Moved ${m.nickname || 'Egg'} to ${label(spot)}`); sel.party = Math.max(0, Math.min(sel.party, rest.length - 1)); refresh();
    toast(`${m.nickname || 'Egg'} is now in ${label(spot)}.`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  toParty() {
   try {
    const m = boxAt(sel.box, sel.slot); if (m.empty) return;
    if (!m.valid) throw new Error('This record is damaged, so it stays where it is.');
    const recs = partyRecs(); if (recs.length >= 6) throw new Error('Your party is full. Move someone to the PC first.');
    validate(m.plain, label(m.where));
    recs.push({ plain: m.plain, tail: partyTail(m.plain, null) });
    writeParty(recs.map(r => ({ plain: r.plain, tail: r.tail }))); writeBox(sel.box, sel.slot, null);
    note(`Moved ${m.nickname || 'Egg'} to your party`); refresh(); toast(`${m.nickname || 'Egg'} joined your party.`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  moveUp() { const recs = partyRecs(); const i = sel.party; if (i < 1) return; [recs[i - 1], recs[i]] = [recs[i], recs[i - 1]]; writeParty(recs.map(r => ({ plain: r.plain, tail: r.tail }))); sel.party = i - 1; note('Changed party order'); refresh(); },
  moveToBox(target) {
   try {
    const b = clamp(target, 1, BOXES), m = boxAt(sel.box, sel.slot); if (m.empty) return;
    let s = 1; while (s <= SLOTS && !boxAt(b, s).empty) s++;
    if (s > SLOTS) throw new Error(`${boxName(b)} is full.`);
    S.st.storage.set(m.raw, boxOff(b, s)); writeBox(sel.box, sel.slot, null);
    note(`Moved ${m.nickname || 'Pokémon'} to ${boxName(b)}`); sel.box = b; sel.slot = s; refresh();
   } catch (e) { toast(e.message || String(e), true); }
  },
  release() {
   const m = boxAt(sel.box, sel.slot); if (m.empty) return;
   if (!confirm(`Release ${m.nickname || 'this Pokémon'}? It will be gone from the edited save (your original file keeps it).`)) return;
   writeBox(sel.box, sel.slot, null); note(`Released ${m.nickname || 'a Pokémon'} from ${label(m.where)}`); refresh();
  },
  train(kind, arg) {
   try {
    const w = parseKey(sel.train), m = at(w); if (m.empty || !m.valid) throw new Error('Choose a Pokémon first.');
    if (m.egg) throw new Error('Eggs can\'t be trained.');
    const z = Object.fromEntries(KEYS.map(k => [k, 0]));
    const spreads = { physical: { ...z, Atk: 252, Spe: 252, HP: 4 }, special: { ...z, SpA: 252, Spe: 252, HP: 4 }, tank: { ...z, HP: 252, Def: 128, SpD: 128 } };
    const f = kind === 'level' ? { level: clamp(document.getElementById('g3-train-level')?.value, 1, 100) }
     : kind === 'ivs' ? { ivs: Object.fromEntries(KEYS.map(k => [k, 31])) }
     : kind === 'evs' ? { evs: spreads[arg] || z }
     : kind === 'friend' ? { friendship: 255 }
     : kind === 'nature' ? { nature: clamp(document.getElementById('g3-train-nature')?.value, 0, 24) } : null;
    if (!f) return;
    // (lowering a level needs no question: Undo last change takes it back)
    const plain = applyEdit(m, f);
    const words = { level: `Set ${m.nickname} to level ${f.level}`, ivs: `Gave ${m.nickname} perfect IVs`, evs: `Set ${m.nickname}'s EV spread`, friend: `Maxed ${m.nickname}'s friendship`, nature: `Changed ${m.nickname}'s nature to ${NATURE[f.nature]}` };
    commit(w, plain, words[kind]); toast(words[kind] + '.');
   } catch (e) { toast(e.message || String(e), true); }
  },
  heal() {
   const recs = partyRecs();
   recs.forEach(r => { if (!r.m.valid || r.m.egg) return; const mv = r.m.moves; mv.forEach((id, i) => { if (id) r.plain[0x34 + i] = Math.floor(MOVE(id).pp * (5 + ((r.m.ppUps >> (i * 2)) & 3)) / 5); }); r.tail = partyTail(r.plain, r.tail); });
   writeParty(recs.map(r => ({ plain: r.plain, tail: r.tail }))); note('Healed the party and restored PP'); refresh(); toast('Your party is fully healed.');
  },
  cf(field, value) { if (document.getElementById('g3c-species')) { try { readCreate(); } catch {} } CF[field] = value; if (field === 'species') { CF.moves = null; CF.gender = ''; CF.ability = 0; CF.nickname = ''; } if (field === 'level') CF.moves = null; refresh(); },
  async create() {
   if (document.getElementById('g3c-legal')?.checked) return A.createLegal();
   try {
    if (!document.getElementById('g3c-species')) throw new Error('Open Pokémon Creation first.');
    const f = readCreate(), plain = buildNew(f), dest = f.dest === 'party' && partyCount() < 6 ? 'party' : 'pc';
    validate(plain, 'New Pokémon');
    if (dest === 'party') { const recs = partyRecs(); recs.push({ plain, tail: partyTail(plain, null) }); writeParty(recs.map(r => ({ plain: r.plain, tail: r.tail }))); note(`Created ${spName(f.species)} (Lv.${f.level}) in your party`); toast(`${spName(f.species)} joined your party.`); }
    else { const spot = CF.target && boxAt(CF.target.box, CF.target.slot).empty ? CF.target : firstFree(); if (!spot) throw new Error('The PC boxes are full.'); writeBox(spot.box, spot.slot, plain); note(`Created ${spName(f.species)} (Lv.${f.level}) in ${label(spot)}`); toast(`${spName(f.species)} was placed in ${label(spot)}.`); }
    CF.target = null; CF.dest = 'party'; CF.nickname = ''; refresh();
   } catch (e) { toast(e.message || String(e), true); }
  },
  /* Real origin: PKHeX builds the Pokémon from an encounter this game really has and checks it; the record goes into
     the PC through this editor's own validated write (so nothing else in the save changes). */
  async createLegal() {
   const sp = CF.species, shiny = !!document.getElementById('g3c-shiny')?.checked;
   const btn = [...document.querySelectorAll('#main .g3-actions button')][0]; if (btn) { btn.disabled = true; btn.textContent = 'Asking PKHeX…'; }
   try {
    const want = Number(document.getElementById('g3c-level')?.value) || CF.level;
    const toParty = (document.getElementById('g3c-dest')?.value || CF.dest) === 'party';
    const r = await addLegal(nat(sp), shiny, CF.target, 'Created', want, toParty);
    CF.target = null; CF.dest = 'party'; refresh();
    toast(`${PKHeXCheck.describe(r, spName(sp))} It\u2019s in ${r.where}.`, !r.legal);
   } catch (e) { toast(e.message || String(e), true); refresh(); }
  },
  createAt(b, s) { CF.target = { box: b, slot: s }; CF.dest = 'pc'; UI.go('creation'); },
  edit(key) { const w = parseKey(key); if (w.party != null) { sel.party = w.party; UI.go('party'); } else { sel.box = w.box; sel.slot = w.slot; UI.go('boxes'); } },
  badge(i, on) { const id = game().badge + i, o = game().flags + (id >> 3), before = S.st.large[o]; if (on) S.st.large[o] |= 1 << (id & 7); else S.st.large[o] &= ~(1 << (id & 7)); if (S.st.large[o] === before) return; note(`${on ? 'Gave' : 'Took'} the ${game().badges[i]} Badge`); refresh(); },
  allBadges(on) { let n = 0; game().badges.forEach((_, i) => { const id = game().badge + i, o = game().flags + (id >> 3), b = S.st.large[o]; if (on) S.st.large[o] |= 1 << (id & 7); else S.st.large[o] &= ~(1 << (id & 7)); if (S.st.large[o] !== b) n++; }); if (n) note(on ? 'Gave all badges' : 'Took all badges'); refresh(); toast(n ? (on ? 'All badges given.' : 'All badges taken away.') : 'Nothing to change.'); },
  releaseParty() {
   try {
    const recs = partyRecs(), m = recs[sel.party] && recs[sel.party].m; if (!m) return;
    const rest = recs.filter((_, i) => i !== sel.party);
    if (!rest.some(r => r.m.valid && !r.m.egg)) throw new Error('Keep at least one Pokémon that isn’t an Egg in your party.');
    writeParty(rest.map(r => ({ plain: r.plain, tail: r.tail }))); note(`Released ${m.nickname || 'a Pokémon'} from your party`); sel.party = Math.max(0, Math.min(sel.party, rest.length - 1)); refresh(); toast(`Released ${m.nickname || 'it'}. Undo last change brings it back.`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  gym(i) { try { localStorage.setItem('pssl-g3-gym-' + S.game, String(i)); } catch {} refresh(); },
  download(kind) { try { download(kind); } catch (e) { toast(e.message || String(e), true); } },
  reset() { if (!S.changes.length || confirm('Undo every change and go back to the file as it was loaded?')) { open(S.input, S.name, S.info); toast('Back to the file as it was loaded.'); } }
 };
 const keyOf = w => w.party != null ? `p${w.party}` : `b${w.box}-${w.slot}`;
 const parseKey = k => { const s = String(k || ''); if (/^p\d$/.test(s)) return { party: Number(s.slice(1)) }; const m = s.match(/^b(\d+)-(\d+)$/); if (m) return { box: Number(m[1]), slot: Number(m[2]) }; return { party: 0 }; };

 /* ---------- Forms ---------- */
 const opt = (v, text, on) => `<option value="${E(v)}"${on ? ' selected' : ''}>${E(text)}</option>`;
 const moveSel = (id, val, i) => `<select id="${id}" aria-label="Move ${i + 1}"><option value="0">—</option>${MOVE_LIST.map(m => opt(m, `${D.moves[m][0]} · ${D.moves[m][3]}`, m === val)).join('')}</select>`;
 const itemSel = (id, val) => `<select id="${id}" aria-label="Held item"><option value="0">No item</option>${ITEM_LIST.map(([i, n]) => opt(i, n, i === val)).join('')}</select>`;
 const natureSel = (id, val) => `<select id="${id}" aria-label="Nature">${NATURE.map((n, i) => opt(i, natureLabel(i), i === val)).join('')}</select>`;
 const natureLabel = i => { const up = Math.floor(i / 5) + 1, dn = i % 5 + 1; return up === dn ? `${NATURE[i]} (neutral)` : `${NATURE[i]} (+${STAT_LABEL[KEYS[up]]}, −${STAT_LABEL[KEYS[dn]]})`; };
 const ballSel = (id, val) => `<select id="${id}" aria-label="Poké Ball">${BALLS.map((b, i) => i ? opt(i, b, i === val) : '').join('')}</select>`;
 const num = (id, val, lo, hi, lbl) => `<input id="${id}" type="number" min="${lo}" max="${hi}" value="${E(val)}" aria-label="${E(lbl)}">`;
 const val = id => document.getElementById(id)?.value;
 function editor(m, kind) {
  if (m.egg) return `<div class="notice">This is an Egg. Eggs can be moved between your party and PC, but not edited.</div>`;
  const ab = abilitiesOf(m.species), st = calcStats(m.species, m.level, m.ivs, m.evs, m.nature);
  if (globalThis.MonForm) return MonForm.html({ ed: 'gen3', kind, // the form every editor shares (mon-form.js)
   nickname: { value: m.nickname, max: 10 }, level: { value: m.level, min: 1, max: 100 },
   nature: { value: m.nature, options: NATURE.map((n, i) => [i, natureLabel(i)]) },
   ability: { value: ab.length > 1 ? m.ability : 0, options: ab.map((a, i) => [i, a]) },
   item: { value: m.itemId || 0, options: [[0, 'No item'], ...ITEM_LIST.map(([i, n]) => [i, n])] },
   ball: { value: m.ball || 4, options: BALLS.map((b, i) => [i, b]).filter(x => x[0]) },
   friendship: { value: m.friendship, max: 255 }, shiny: { value: !!m.shiny },
   moves: { values: [0, 1, 2, 3].map(i => m.moves[i] || 0), options: [[0, '—'], ...MOVE_LIST.map(x => [x, `${D.moves[x][0]} · ${D.moves[x][3]}`])] },
   stats: { keys: KEYS, labels: STAT_LABEL, ivMax: 31, evMax: 255, evTotal: 510, ivs: m.ivs, evs: m.evs, calc: st },
   save: `G3E.save('${kind}')` });
  return `<div class="g3-form">
   <label>Nickname<input id="g3-nick" maxlength="10" value="${E(m.nickname)}"></label>
   <label>Level${num('g3-level', m.level, 1, 100, 'Level')}</label>
   <label>Nature${natureSel('g3-nature', m.nature)}</label>
   <label>Ability<select id="g3-ability">${ab.map((a, i) => opt(i, a, i === (ab.length > 1 ? m.ability : 0))).join('')}</select></label>
   <label>Held item${itemSel('g3-item', m.itemId)}</label>
   <label>Poké Ball${ballSel('g3-ball', m.ball || 4)}</label>
   <label>Friendship${num('g3-friend', m.friendship, 0, 255, 'Friendship')}</label>
   <label class="g3-check"><input id="g3-shiny" type="checkbox"${m.shiny ? ' checked' : ''}> Shiny</label>
  </div>
  <h4>Moves</h4><div class="g3-moves">${[0, 1, 2, 3].map(i => moveSel(`g3-move${i}`, m.moves[i], i)).join('')}</div>
  <div class="g3-stats"><div class="g3-stat-head"><span></span><b>IV (0–31)</b><b>EV (0–255)</b><b>Stat</b></div>${KEYS.map(k => `<div class="g3-stat-row"><span>${STAT_LABEL[k]}</span>${num('g3-iv-' + k, m.ivs[k], 0, 31, k + ' IV')}${num('g3-ev-' + k, m.evs[k], 0, 255, k + ' EV')}<b>${st[k]}</b></div>`).join('')}<small class="muted-note">EVs can add up to 510 in total. Stats update after you save.</small></div>
  <div class="g3-actions"><button class="btn primary" type="button" onclick="G3E.save('${kind}')">Save changes</button></div>`;
 }
 function readForm(m) {
  if (globalThis.MonForm && document.querySelector('.mf[data-mf-ed="gen3"]')) { const r = MonForm.read(); return { nickname: r.nickname, level: r.level, nature: r.natureId, ability: r.abilityIndex, item: r.itemId, ball: r.ballId, friendship: r.friendship, shiny: r.shiny, moves: r.moves, ivs: r.ivs, evs: r.evs }; }
  const f = { nickname: val('g3-nick'), level: val('g3-level'), nature: Number(val('g3-nature')), ability: Number(val('g3-ability')), item: Number(val('g3-item')), ball: Number(val('g3-ball')), friendship: val('g3-friend'), shiny: !!document.getElementById('g3-shiny')?.checked };
  f.moves = [0, 1, 2, 3].map(i => Number(val(`g3-move${i}`)) || 0);
  f.ivs = Object.fromEntries(KEYS.map(k => [k, Number(val('g3-iv-' + k))]));
  f.evs = Object.fromEntries(KEYS.map(k => [k, Number(val('g3-ev-' + k))]));
  for (const k of KEYS) { if (!(f.ivs[k] >= 0 && f.ivs[k] <= 31)) throw new Error(`${STAT_LABEL[k]} IV must be between 0 and 31.`); if (!(f.evs[k] >= 0 && f.evs[k] <= 255)) throw new Error(`${STAT_LABEL[k]} EV must be between 0 and 255.`); }
  const ev = KEYS.reduce((s, k) => s + f.evs[k], 0); if (ev > 510) throw new Error(`That's ${ev} EVs; the most a Pokémon can have is 510.`);
  if (!(Number(f.level) >= 1 && Number(f.level) <= 100)) throw new Error('Level must be between 1 and 100.');
  return f;
 }

 /* ---------- Creation ---------- */
 const CF = { species: C.nationalToInternal(25), level: 5, nature: 0, shiny: false, gender: '', ability: 0, item: 0, ball: 4, perfect: true, dest: 'party', nickname: '', moves: null, target: null };
 const SPECIES_LIST = Array.from({ length: 386 }, (_, i) => C.nationalToInternal(i + 1)).filter(sp => spInfo(sp));
 const defaultMoves = (sp, lv) => { const out = []; for (const [l, mv] of D.learn[sp] || []) if (l <= lv && !out.includes(mv)) { out.push(mv); if (out.length > 4) out.shift(); } return out.slice(-4); };
 function readCreate() {
  const sp = Number(val('g3c-species')) || CF.species;
  const f = { species: sp, level: clamp(val('g3c-level'), 1, 100), nature: Number(val('g3c-nature')) || 0, shiny: !!document.getElementById('g3c-shiny')?.checked, gender: val('g3c-gender') || '', ability: Number(val('g3c-ability')) || 0, item: Number(val('g3c-item')) || 0, ball: Number(val('g3c-ball')) || 4, perfect: !!document.getElementById('g3c-perfect')?.checked, dest: val('g3c-dest') || 'party', nickname: val('g3c-nick') || '' };
  f.moves = [0, 1, 2, 3].map(i => Number(val(`g3c-move${i}`)) || 0);
  Object.assign(CF, f);
  return f;
 }
 function buildNew(f) {
  const sp = f.species, info = spInfo(sp); if (!info) throw new Error('Choose a species.');
  const t = trainer(), p = new Uint8Array(80);
  const keep = { gender: threshold(sp) > 0 && threshold(sp) < 254 && f.gender ? f.gender : null, seed: (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0, ability: abilitiesOf(sp).length > 1 ? (f.ability ? 1 : 0) : null };
  w32(p, 4, t.ot);
  w32(p, 0, findPid(sp, t.ot, f.nature, f.shiny, keep));
  const nick = (f.nickname || '').trim() || spName(sp).toUpperCase();
  if (nick.length > 10) throw new Error('Nicknames can be at most 10 letters.');
  const enc = Gen3Classic.encode(nick, 10, 2); if (!enc) throw new Error('That nickname uses a letter the game can\'t show.');
  p.fill(0xff, 8, 18); p.set(enc.slice(0, 10), 8); p[0x12] = 2; p[0x13] = 2;
  p.fill(0xff, 0x14, 0x1b); p.set(t.name.slice(0, 7), 0x14);
  w16(p, 0x20, sp); w16(p, 0x22, f.item); w32(p, 0x24, expFor(sp, f.level)); p[0x28] = 0; p[0x29] = 70;
  const moves = f.moves.filter(Boolean);
  moves.forEach((id, i) => { w16(p, 0x2c + i * 2, id); p[0x34 + i] = MOVE(id)?.pp || 0; });
  w16(p, 0x46, (Math.min(100, f.level) & 0x7f) | (game().origin << 7) | (clamp(f.ball, 1, 12) << 11) | (t.gender << 15));
  p[0x45] = game().met;
  let ivw = 0; KEYS.forEach((k, i) => { ivw |= (f.perfect ? 31 : Math.floor(Math.random() * 32)) << (i * 5); });
  if (abilitiesOf(sp).length > 1 && f.ability) ivw |= 0x80000000;
  w32(p, 0x48, ivw >>> 0);
  if (nat(sp) === 151 || nat(sp) === 386) w32(p, 0x4c, 0x80000000); // event Pokémon must carry the "fateful encounter" mark to obey
  return p;
 }

 /* ---------- Download ---------- */
 function build() {
  const body = C.build(S.st);
  return S.footer && S.footer.length ? (() => { const o = new Uint8Array(body.length + S.footer.length); o.set(body); o.set(S.footer, body.length); return o; })() : body;
 }
 function wrapShark(body) {
  const w = SaveEngine.unwrap(S.input), out = S.input.slice();
  out.set(body.subarray(0, 0x20000), w.rawStart);
  let sum = 0; for (const v of w.payloadHeader) { const b = v > 127 ? v - 256 : v; sum = (sum + (b << ((sum >>> 0) % 24))) >>> 0; }
  for (let i = 0; i < 0x20000; i++) { const v = body[i], b = v > 127 ? v - 256 : v; sum = (sum + (b << ((sum >>> 0) % 24))) >>> 0; }
  w32(out, w.rawStart + 0x20000, sum);
  return out;
 }
 /* Re-read the finished file and check every Pokémon that changed. Throws with a plain message. */
 function verify(bytes) {
  const st = C.parse(bytes, game().layout), orig = S.orig;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const okSmall = trainerRanges();
  for (let i = 0; i < st.small.length; i++) if (st.small[i] !== orig.small[i] && !okSmall.has(i)) throw new Error('Trainer data changed unexpectedly.');
  if (st.small[8] > 1) throw new Error('The trainer\u2019s gender is broken.');
  if (!Gen3Classic.decode(st.small.slice(0, NAME_LEN + 1), 2)) throw new Error('The trainer name is broken.');
  const pb = game().party, pe = pb + 4 + 6 * PARTY;
  const hm = game().flags + (game().hasMon >> 3), hb = 1 << (game().hasMon & 7);
  const bagOk0 = bagRanges(), isl = new Set(islandFlagBytes()), seenC = seenCopyBytes(), bagOk = i => bagOk0(i) || isl.has(i) || seenC.has(i);
  for (const o of SEEN_COPIES[fam()]) for (let i = 0; i < DEX_LEN; i++) if (st.large[o + i] !== st.small[DEX_SEEN + i] && st.large[o + i] !== orig.large[o + i]) throw new Error('The Pok\u00e9dex copies don\u2019t agree.');
  for (let i = 0; i < st.large.length; i++) if ((i < pb || i >= pe) && st.large[i] !== orig.large[i] && !(i === hm && st.large[i] === (orig.large[i] | hb)) && !bagOk(i)) throw new Error('Game progress data changed unexpectedly.');
  checkBag(st);
  const boxEnd = 4 + BOXES * SLOTS * STORED;
  for (let i = 0; i < st.storage.length; i++) if ((i < 4 || i >= boxEnd) && st.storage[i] !== orig.storage[i] && !(i >= BOXNAMES && i < BOXNAMES + BOXES * 9)) throw new Error('PC box names or settings changed unexpectedly.');
  for (let b = 0; b < BOXES; b++) { const o = BOXNAMES + b * 9; if (!st.storage.subarray(o, o + 9).includes(0xff)) throw new Error(`Box ${b + 1}\u2019s name is broken.`); }
  const n = st.large[pb];
  if (n > 6) throw new Error('The party count is broken.');
  const before = orig.large[pb];
  if (before > 0 && n === 0) throw new Error('The party would be empty.');
  let fighters = 0;
  for (let i = 0; i < 6; i++) {
   const o = pb + 4 + i * PARTY, rec = st.large.slice(o, o + PARTY), oldRec = orig.large.slice(o, o + PARTY);
   if (i >= n) { if (rec.some(Boolean) && !same(rec, oldRec)) throw new Error(`Party slot ${i + 1} should be empty.`); continue; }
   const d = decrypt(rec.slice(0, 80)); if (!d) throw new Error(`Party slot ${i + 1} is empty but counted.`);
   if (!(d.plain[0x13] & 1) && d.ok && spInfo(u16(d.plain, 0x20)) && !(u32(d.plain, 0x48) & 0x40000000)) fighters++;
   if (same(rec, oldRec)) continue;
   const untouched = S.origRecords.has(key80(rec));
   if (!untouched) validate(d.plain, `Party slot ${i + 1}`);
   if (untouched && S.origParty.has(Array.from(rec).join(','))) continue; // an original party member, only reordered
   const m = view(rec.slice(0, 80), {}, rec.slice(80));
   if (!m.egg) { const s = calcStats(m.species, m.level, m.ivs, m.evs, m.nature); if (m.partyLevel !== m.level || m.maxHp !== s.HP || m.hp > m.maxHp) throw new Error(`${m.nickname}'s party stats don't match its level.`); }
  }
  if (n > 0 && fighters === 0) throw new Error('Your party needs at least one Pokémon that can battle.');
  for (let b = 1; b <= BOXES; b++) for (let s = 1; s <= SLOTS; s++) {
   const o = boxOff(b, s), rec = st.storage.slice(o, o + STORED);
   if (same(rec, orig.storage.slice(o, o + STORED)) || !rec.some(Boolean)) continue;
   if (S.origRecords.has(key80(rec))) continue; // an untouched Pokémon that was only moved
   const d = decrypt(rec); if (!d) throw new Error(`${boxName(b)} slot ${s} could not be read.`);
   validate(d.plain, `${boxName(b)} slot ${s}`);
  }
  return true;
 }
 const key80 = r => Array.from(r.slice(0, 80)).join(',');
 function download(kind) {
  const body = build();
  verify(body.length > 0x20010 ? body.subarray(0, 0x20000) : body);
  let bytes = body, ext = '.sav';
  if (kind === 'sps') { bytes = wrapShark(body); ext = '.sps'; const back = C.parse(bytes, game().layout); if (!back) throw new Error('The SharkPort copy failed its check.'); }
  const stem = String(S.name).replace(/\.[^.]+$/, '').replace(/(?:[_ -]+edited)(?:[_ -]*\d+)?$/i, '') || 'save';
  // Never the loaded file's own name, and never a name already downloaded in this tab's session (_edited, _edited_2, _edited_3, ...).
  let used = []; try { used = JSON.parse(sessionStorage.getItem('pssl-edited-names') || '[]'); } catch {}
  let name = `${stem.replace(/[_ -]?PEP$/, '')}PEP${ext}`; // the site's working copy: casual.sav -> casualPEP.sav
  used.push(name.toLowerCase()); try { sessionStorage.setItem('pssl-edited-names', JSON.stringify(used)); } catch {}
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  S.downloads.push(name); S.dlChanges = S.changes.length; /* edits made after this download still count as not downloaded (what-if D1/D3) */ refresh();
  toast(`Downloaded ${name}. Every changed Pokémon passed the safety check, and your original file is unchanged.`);
 }

 /* ---------- Open / close ---------- */
 function open(input, name, info) {
  const kind = info.game && GAMES[info.game] ? info.game : info.gen3 === 'emerald' ? 'emerald' : info.gen3 === 'rs' ? 'rs' : 'frlg';
  const g = GAMES[kind];
  let body = input, footer = null;
  if (!info.shark && input.length > 0x20000 && input.length !== 0x20010 && input.length <= 0x20000 + 0x400) { body = input.slice(0, 0x20000); footer = input.slice(0x20000); }
  const st = C.parse(body, g.layout);
  sel.multi = null;
  Object.assign(S, { active: true, game: kind, name, info, input: input.slice(), footer, st, changes: [], downloads: [], dlChanges: 0, orig: { small: st.small.slice(), large: st.large.slice(), storage: st.storage.slice() } });
  S.hist = [S.orig]; S.origRecords = new Set(); S.origParty = new Set();
  for (let i = 0; i < 6; i++) { const o = g.party + 4 + i * PARTY, r = st.large.slice(o, o + 80); if (r.some(Boolean)) { S.origRecords.add(key80(r)); S.origParty.add(Array.from(st.large.slice(o, o + PARTY)).join(',')); } }
  for (let b = 1; b <= BOXES; b++) for (let s = 1; s <= SLOTS; s++) { const o = boxOff(b, s), r = st.storage.slice(o, o + 80); if (r.some(Boolean)) S.origRecords.add(key80(r)); }
  sel.party = 0; sel.box = 1; sel.slot = 1; sel.train = ''; CF.target = null;
  try { state = null; } catch {}
  try { ThemeLayer.refresh(); } catch {}
  refresh();
 }
 function close() { if (!S.active) return; S.active = false; try { ThemeLayer.refresh(); } catch {} }

 /* ---------- Pages ---------- */
 const hero = (id, title, text) => { try { return pageHero(id, title, text, `<span class="pill verified">${E(game().label)}</span>`); } catch { return `<h1>${E(title)}</h1><p>${E(text)}</p>`; } };
 const saveBar = () => `<div class="card g3-bar"><span><b>${E(S.name)}</b> · ${E(game().label)}${S.changes.length ? ` · <span class="pill">${S.changes.length} change${S.changes.length === 1 ? '' : 's'} not downloaded yet</span>` : ' · no changes yet'}</span><span class="g3-bar-btns"><button class="btn primary" type="button" onclick="G3E.download('${S.info.shark ? 'sps' : 'sav'}')"${S.changes.length ? '' : ' disabled'}>Download edited save</button><button class="btn" type="button" onclick="UI.go('manager')">Save Manager</button></span></div>`;
 const monLine = m => m.empty ? '' : !m.valid ? '<small>Damaged record (left untouched)</small>' : m.egg ? '<small>Egg</small>' : `<small>${E(spName(m.species))}${m.gender ? ' ' + (m.gender === 'M' ? '♂' : '♀') : ''} · Lv.${m.level}${m.shiny ? ' · ★' : ''}${m.itemId ? ' · ' + E(ITEM.get(m.itemId) || '') : ''}</small>`;
 const typeChip = t => `<span class="bl-type t-${E(t.toLowerCase())}">${E(t)}</span>`;
 const summary = m => `<div class="g3-summary">${sprite(m, 'g3-big')}<div><h3>${E(m.nickname || 'Egg')}</h3><p>${m.egg ? 'Egg' : `#${String(C.internalToNational(m.species)).padStart(3, '0')} ${E(spName(m.species))} · Lv.${m.level} · ${E(NATURE[m.nature])}${(n => { const up = Math.floor(n / 5), dn = n % 5, K = ['Atk', 'Def', 'Spe', 'SpA', 'SpD']; return up === dn ? '' : ` (+${K[up]}, −${K[dn]})`; })(m.nature)}${m.gender ? ' · ' + (m.gender === 'M' ? 'Male' : 'Female') : ''}`}</p>${m.egg ? '' : `<div class="bl-types">${typesOf(m.species).map(typeChip).join('')}</div><p class="muted-note">Moves: ${m.moves.filter(Boolean).map(id => E(MOVE(id)?.name || '#' + id)).join(' / ') || 'none'}</p>`}</div></div>`;

 const P = {};
 P.overview = () => `${hero('overview', game().label, `Your ${game().region} save is open. Edit your team, organise the PC, create Pokémon and plan for the next gym. Nothing touches your original file.`)}${saveBar()}
  <div class="card g3-trainer"><h3>Trainer card</h3><div class="row g3-inline"><label>Name <input id="g3TrName" maxlength="${NAME_LEN}" value="${E(trainerName())}" aria-label="Trainer name"></label><label>Player <select id="g3TrGender" aria-label="Player character"><option value="0"${S.st.small[8] ? '' : ' selected'}>Boy</option><option value="1"${S.st.small[8] ? ' selected' : ''}>Girl</option></select></label><span class="muted-note">ID ${String(u16(S.st.small, 0x0a)).padStart(5, '0')}</span><button class="btn primary" type="button" onclick="G3E.setTrainer()">Save trainer card</button>${globalThis.TrainerProfiles ? TrainerProfiles.button() : ''}</div><p class="muted-note">Pok\u00e9mon you already caught keep the trainer name they were caught with, just as in the game. Your ID never changes, so they still count as yours.${/^(firered|leafgreen|frlg)$/.test(S.game) ? '' : ' Switching boy/girl changes your look from the next area you enter; your house stays the one you started in.'}</p></div>
  <div class="card"><h3>What you can do with this save</h3><div class="g3-tiles">${[['party', 'Party Pokémon', 'Edit moves, items, nature, IVs and EVs'], ['boxes', 'PC Boxes', 'Move, edit or release Pokémon'], ['creation', 'Pokémon Creation', 'Make any of the 386 Pokémon'], ['strength', 'Training', 'Levels, perfect IVs, EV spreads'], ['battle', 'Battle Lab', 'Who to bring to the next gym'], ['story', 'Story Progress', 'Badges earned so far'], ['manager', 'Save Manager', 'Check and download your edited save']].map(([r, t, d]) => `<button class="px-feature" type="button" onclick="UI.go('${r}')"><span class="px-feature-copy"><strong>${E(t)}</strong><span>${E(d)}</span></span></button>`).join('')}</div></div>`;
 P.party = () => {
  const list = party(), m = list[sel.party] || list[0];
  if (!list.length) return `${hero('party', 'Party Pokémon', 'Your team.')}${saveBar()}<div class="card"><div class="notice">This save has no party Pokémon yet. You can make one in <button class="btn" type="button" onclick="UI.go('creation')">Pokémon Creation</button>.</div></div>`;
  return `${hero('party', 'Party Pokémon', 'Pick a teammate, change what you like, then press Save changes.')}${saveBar()}
  <div class="g3-two"><div class="card g3-list"><h3>Your party</h3>${list.map((x, i) => `<button type="button" class="g3-row${i === sel.party ? ' on' : ''}" onclick="G3E.pickParty(${i})">${sprite(x)}<span><b>${E(x.nickname || 'Egg')}</b>${monLine(x)}</span></button>`).join('')}
  <div class="g3-actions"><button class="btn" type="button" onclick="G3E.moveUp()"${sel.party ? '' : ' disabled'}>Move up</button><button class="btn" type="button" onclick="G3E.toBox()">Move to PC</button><button class="btn danger" type="button" onclick="G3E.releaseParty()">Release</button><button class="btn" type="button" onclick="G3E.heal()">Heal party</button></div></div>
  <div class="card">${m.valid ? summary(m) + evolveHTML(m) + editor(m, 'party') : '<div class="notice warn">This party record is damaged, so it is left exactly as it is.</div>'}</div></div>`;
 };
 P.boxes = () => {
  const b = sel.box, m = boxAt(b, sel.slot);
  const grid = Array.from({ length: SLOTS }, (_, i) => { const x = boxAt(b, i + 1); return `<button type="button" class="g3-slot${sel.multi ? (sel.multi.has(`${b}:${i + 1}`) ? ' picked' : '') : i + 1 === sel.slot ? ' on' : ''}${x.empty ? ' empty' : ''}" data-g3b="${b}" data-g3s="${i + 1}" draggable="${x.empty || sel.multi ? 'false' : 'true'}" onclick="G3E.pickSlot(${i + 1})" aria-label="Slot ${i + 1}${x.empty ? ', empty' : ', ' + E(x.nickname || 'Egg')}">${x.empty ? '' : sprite(x)}</button>`; }).join('');
  const boxSel = `<select aria-label="Box" onchange="G3E.pickBox(this.value)">${Array.from({ length: BOXES }, (_, i) => opt(i + 1, `${boxName(i + 1)} (${Array.from({ length: SLOTS }, (_, s) => boxAt(i + 1, s + 1)).filter(x => !x.empty).length}/30)`, i + 1 === b)).join('')}</select>`;
  const boxMove = `<select aria-label="Move to box" onchange="if(this.value)G3E.moveToBox(this.value)"><option value="">Move to another box…</option>${Array.from({ length: BOXES }, (_, i) => i + 1 === b ? '' : opt(i + 1, boxName(i + 1))).join('')}</select>`;
  const multiSide = sel.multi ? `<h3>${sel.multi.size} selected</h3><p class="muted-note">Tap Pok\u00e9mon to add or remove them. You can switch boxes and keep going.</p><div class="g3-actions"><button class="btn" type="button" onclick="G3E.multiAll()">Select all in this box</button><button class="btn" type="button" onclick="G3E.multiClear()" ${sel.multi.size ? '' : 'disabled'}>Clear</button></div><div class="g3-actions"><select aria-label="Move the selected Pok\u00e9mon to a box" onchange="G3E.multiMove(this.value)" ${sel.multi.size ? '' : 'disabled'}><option value="">Move them to a box\u2026</option>${Array.from({ length: BOXES }, (_, i) => opt(i + 1, boxName(i + 1))).join('')}</select><button class="btn danger" type="button" onclick="G3E.multiRelease()" ${sel.multi.size ? '' : 'disabled'}>Release ${sel.multi.size || ''}</button></div>` : '';
  const side = sel.multi ? multiSide : m.empty ? `<div class="notice">Slot ${sel.slot} is empty.</div><div class="g3-actions"><button class="btn primary" type="button" onclick="G3E.createAt(${b},${sel.slot})">Create a Pokémon here</button></div>`
   : !m.valid ? '<div class="notice warn">This record is damaged, so it is left exactly as it is.</div>'
   : `${summary(m)}${evolveHTML(m)}<div class="g3-actions"><button class="btn" type="button" onclick="G3E.toParty()">Move to party</button>${boxMove}<button class="btn danger" type="button" onclick="G3E.release()">Release</button></div>${editor(m, 'box')}`;
  return `${hero('boxes', 'PC Boxes', 'Choose a box and a slot. Move Pokémon to your party, between boxes, edit them or release them.')}${saveBar()}
  <div class="g3-two"><div class="card"><div class="g3-boxhead">${boxSel}<button class="btn${sel.multi ? ' primary' : ''} g3-multi" type="button" onclick="G3E.multiToggle()">${sel.multi ? 'Done selecting' : 'Select several'}</button><input class="g3-boxname" maxlength="${BOXNAME_LEN}" value="${E(boxName(b))}" aria-label="Box name" onchange="G3E.renameBox(${b}, this.value)" title="Rename this box"></div>${sharedBox(b)}</div><div class="card">${side}</div></div>`;
 };
 /* The box as the game shows it (owner 2026-11-26): its wallpaper from the save, its name on top with ◀ ▶, the Pokémon on
    the 6×5 grid. Wallpaper art and frame are the site's own (index.html PC_WALLPAPER_ART, the Unbound editor's box). */
 const wallOf = b => { try { const v = S.st.storage[BOXNAMES + BOXES * 9 + (b - 1)]; return v < 16 ? v : 15; } catch { return 15; } };
 { const st = document.createElement('style'); st.textContent = `
html[data-th]:not(#_):not(#_) body.px-app .g3-wall .g3-slot,.g3-wall .g3-slot{aspect-ratio:auto!important;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;outline:0}
html[data-th]:not(#_):not(#_) body.px-app .g3-wall .g3-slot:hover,.g3-wall .g3-slot:hover{background:#ffffff18!important;box-shadow:inset 0 0 0 1px #ffffff99!important}
html[data-th]:not(#_):not(#_) body.px-app .g3-wall .g3-slot.on,.g3-wall .g3-slot.on{background:#ffffff24!important;box-shadow:inset 0 0 0 2px #fff,0 0 0 1px #4059a7!important}
html[data-th]:not(#_):not(#_) body.px-app .g3-wall .g3-slot.picked,.g3-wall .g3-slot.picked{background:rgba(245,197,66,.28)!important;box-shadow:inset 0 0 0 3px #f5c542!important}
.g3-wall .g3-slot img{width:88%!important;height:88%!important;max-width:none!important;max-height:none!important}
.g3-wall{margin-top:10px}
.g3-wall .g3-slot[draggable=true]{cursor:grab}.g3-wall .g3-slot.dragging{opacity:.4}
html[data-th]:not(#_):not(#_) body.px-app .g3-wall .g3-slot.drop-here,.g3-wall .g3-slot.drop-here{background:#6d91ff40!important;box-shadow:inset 0 0 0 2px #dbe5ff!important}.g3-wall .pc-wall-arrow.drop-here{background:#ffffff30}
html[data-th]:not(#_):not(#_) body.px-app .g3-two:has(.pcx),.g3-two:has(.pcx){grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)!important}
@media (max-width:900px){html[data-th]:not(#_):not(#_) body.px-app .g3-two:has(.pcx),.g3-two:has(.pcx){grid-template-columns:1fr!important}}`; document.head.appendChild(st); }
 /* The PC box every editor shares (pc-box.js): wallpaper from the save, ◀ ▶, drag and drop (box, other boxes, party). */
 function swapSlots(fb, fs, tb, ts) {
  if (fb === tb && fs === ts) return;
  const a = boxAt(fb, fs), z = boxAt(tb, ts); if (a.empty) return;
  if (!a.valid || (!z.empty && !z.valid)) throw new Error('A damaged record is left exactly where it is.');
  const ra = S.st.storage.slice(boxOff(fb, fs), boxOff(fb, fs) + STORED), rz = S.st.storage.slice(boxOff(tb, ts), boxOff(tb, ts) + STORED);
  S.st.storage.set(rz, boxOff(fb, fs)); S.st.storage.set(ra, boxOff(tb, ts));
  note(z.empty ? `Moved ${a.nickname || 'Pokémon'} to ${boxName(tb)}, slot ${ts}` : `Swapped ${a.nickname || 'Pokémon'} with ${z.nickname || 'Pokémon'}`);
  sel.box = tb; sel.slot = ts; refresh();
 }
 const eggOf = r => r.m ? (!r.m.valid || r.m.egg) : !!view(encrypt(r.plain), {}).egg;
 function moveAny(from, to) {
  const nm = m => m.nickname || 'Egg', keep = list => { if (!list.some(r => !eggOf(r))) throw new Error('Keep at least one Pokémon that isn’t an Egg in your party.'); };
  if (from.box && to.box) return swapSlots(from.box, from.slot, to.box, to.slot);
  const recs = partyRecs(), out = () => recs.map(r => ({ plain: r.plain, tail: r.tail }));
  if (from.party && to.party) {
   const i = from.party - 1, j = Math.min(to.party - 1, recs.length - 1); if (i === j || !recs[i]) return;
   [recs[i], recs[j]] = [recs[j], recs[i]]; writeParty(out()); sel.party = j; note('Changed party order'); return refresh();
  }
  if (from.box && to.party) {
   const m = boxAt(from.box, from.slot); if (m.empty) return;
   if (!m.valid) throw new Error('This record is damaged, so it stays where it is.');
   validate(m.plain, label(m.where));
   const j = to.party - 1;
   if (j < recs.length) {
    const p = recs[j]; if (!p.m.valid) throw new Error('A damaged record is left exactly where it is.');
    recs[j] = { plain: m.plain, tail: partyTail(m.plain, null) }; keep(recs);
    writeParty(out()); writeBox(from.box, from.slot, p.plain); note(`Swapped ${nm(m)} (PC) with ${nm(p.m)} (party)`);
   } else {
    if (recs.length >= 6) throw new Error('Your party is full. Drop it on a party Pokémon to swap them.');
    recs.push({ plain: m.plain, tail: partyTail(m.plain, null) }); writeParty(out()); writeBox(from.box, from.slot, null); note(`Moved ${nm(m)} to your party`);
   }
   return refresh();
  }
  if (from.party && to.box) {
   const i = from.party - 1, p = recs[i] && recs[i].m; if (!p) return;
   if (!p.valid) throw new Error('This record is damaged, so it stays where it is.');
   const z = boxAt(to.box, to.slot);
   if (!z.empty) { if (!z.valid) throw new Error('A damaged record is left exactly where it is.'); validate(z.plain, label(z.where)); recs[i] = { plain: z.plain, tail: partyTail(z.plain, null) }; }
   else recs.splice(i, 1);
   keep(recs);
   writeBox(to.box, to.slot, p.plain); writeParty(out());
   note(z.empty ? `Moved ${nm(p)} to ${boxName(to.box)}, slot ${to.slot}` : `Swapped ${nm(p)} (party) with ${nm(z)} (PC)`);
   sel.party = Math.max(0, Math.min(sel.party, party().length - 1)); sel.box = to.box; sel.slot = to.slot; return refresh();
  }
 }
 if (globalThis.PcBox) PcBox.use('gen3', { move: moveAny });
 if (globalThis.MonInfo) MonInfo.use('gen3', w => { // the info box (mon-info.js)
  const m = w.party ? party()[w.party - 1] : boxAt(w.box, w.slot); if (!m || m.empty || !m.valid) return null;
  const ab = abilitiesOf(m.species);
  return { nickname: m.nickname, species: spName(m.species), level: m.level, shiny: m.shiny, egg: m.egg, nature: NATURE[m.nature], ability: ab[ab.length > 1 ? m.ability : 0], item: m.itemId ? itemName(m.itemId) : '', ot: m.otName || '',
   moves: (m.moves || []).map(id => id ? (D.moves[id] || [`Move #${id}`])[0] : ''), ivs: m.ivs, evs: m.evs, where: w.party ? `Party slot ${w.party}` : `${boxName(w.box)}, slot ${w.slot}` };
 });
 function sharedBox(b) {
  const cellOf = (x, on, picked) => ({ html: x.empty ? '' : sprite(x), empty: !!x.empty, on, picked, label: x.empty ? 'Empty' : `${x.nickname || 'Egg'}${x.egg ? '' : ` Lv.${x.level}`}` });
  let art = ''; try { if (typeof wallpaperArtUrl === 'function') art = wallpaperArtUrl(wallOf(b)); } catch {}
  if (!globalThis.PcBox) return '';
  return PcBox.html({ ed: 'gen3', box: b, boxCount: BOXES, name: boxName(b), art,
   slots: Array.from({ length: SLOTS }, (_, i) => { const x = boxAt(b, i + 1); return cellOf(x, !sel.multi && i + 1 === sel.slot, !!(sel.multi && sel.multi.has(`${b}:${i + 1}`))); }),
   party: party().map((m, i) => cellOf(m, false, false)), noDrag: !!sel.multi,
   pick: 'G3E.pickSlot({n})', pickParty: "G3E.pickParty({n}-1);UI.go('party')", go: 'G3E.pickBox({b})' });
 }

 P.creation = () => {
  const sp = CF.species, info = spInfo(sp), lv = clamp(CF.level, 1, 100), ab = abilitiesOf(sp), t = threshold(sp);
  const mv = CF.moves || defaultMoves(sp, lv);
  const room = partyCount() < 6, free = firstFree();
  const preview = { species: sp, shiny: CF.shiny, valid: true };
  return `${hero('creation', 'Pokémon Creation', 'Pick any of the 386 Pokémon, choose its details, and add it to your party or PC.')}${saveBar()}
  <div class="g3-two"><div class="card"><div class="g3-summary">${sprite(preview, 'g3-big')}<div><h3>${E(spName(sp))}</h3><div class="bl-types">${typesOf(sp).map(typeChip).join('')}</div><p class="muted-note">Base stats ${info[1].join(' / ')} · ${E(ab.join(' or '))}</p></div></div>
   <div class="g3-form">
    <label>Pokémon<select id="g3c-species" onchange="G3E.cf('species',Number(this.value))">${SPECIES_LIST.map(s => opt(s, `#${String(nat(s)).padStart(3, '0')} ${spName(s)}`, s === sp)).join('')}</select></label>
    <label>Level<input id="g3c-level" type="number" min="1" max="100" value="${lv}" onchange="G3E.cf('level',Number(this.value))"></label>
    <label>Nickname (optional)<input id="g3c-nick" maxlength="10" value="${E(CF.nickname)}" placeholder="${E(spName(sp).toUpperCase())}"></label>
    <label>Nature${natureSel('g3c-nature', CF.nature)}</label>
    ${t > 0 && t < 254 ? `<label>Gender<select id="g3c-gender">${opt('', 'Any', !CF.gender)}${opt('M', 'Male', CF.gender === 'M')}${opt('F', 'Female', CF.gender === 'F')}</select></label>` : `<label>Gender<input disabled value="${t === 255 ? 'Genderless' : t === 254 ? 'Always female' : 'Always male'}"></label>`}
    <label>Ability<select id="g3c-ability">${ab.map((a, i) => opt(i, a, i === CF.ability)).join('')}</select></label>
    <label>Held item${itemSel('g3c-item', CF.item)}</label>
    <label>Poké Ball${ballSel('g3c-ball', CF.ball)}</label>
    <label class="g3-check"><input id="g3c-shiny" type="checkbox"${CF.shiny ? ' checked' : ''}> Shiny</label>
    <label class="g3-check"><input id="g3c-perfect" type="checkbox"${CF.perfect ? ' checked' : ''}> Perfect IVs (31 in every stat)</label>
   </div>
   <h4>Moves</h4><p class="muted-note">Filled with the moves ${E(spName(sp))} knows at level ${lv}. Change any of them.</p><div class="g3-moves">${[0, 1, 2, 3].map(i => moveSel(`g3c-move${i}`, mv[i] || 0, i)).join('')}</div>
   <label class="g3-dest">Put it in<select id="g3c-dest">${opt('party', room ? 'My party' : 'My party (full, so the PC instead)', CF.dest === 'party')}${opt('pc', CF.target ? `PC: ${label(CF.target)}` : free ? `PC: ${label(free)}` : 'PC (full)', CF.dest === 'pc')}</select></label>
   <label class="ce-legal"><input id="g3c-legal" type="checkbox"${CF.legal === false ? '' : ' checked'} onchange="G3E.cf('legal',this.checked)"> <b>Give it a real origin</b> <span class="muted-note">PKHeX builds it from an encounter this game really has (a wild catch, gift or egg) with you as its trainer, raises it to the level above, gives it the moves it would know by then, and checks it. Nature, ability and ball come from that encounter, and it goes to the PC. The first time, PKHeX downloads into this browser (about 5 MB).</span></label>${globalThis.PKHeXCheck ? PKHeXCheck.choiceHTML() : ''}
   <div class="g3-actions"><button class="btn primary" type="button" onclick="G3E.create()">Create ${E(spName(sp))}</button></div></div>
   <div class="card"><h3>How it will look in the game</h3><p class="muted-note">Your name (${E(trainer().label)}) and ID are its Original Trainer, so it always obeys you. It is met in ${E(game().region)} at the level you choose.${nat(sp) === 151 || nat(sp) === 386 ? ' It also gets the "fateful encounter" mark the game needs for this Pokémon to obey.' : ''}</p><p class="muted-note">Every new Pokémon is checked (moves, item, stats, checksum) before it is added.</p></div></div>`;
 };
 if (globalThis.TrainPage) TrainPage.use('gen3', { // the Training page every editor shares (train-page.js)
  list: () => all().filter(m => m.valid && !m.egg).map(x => ({ key: keyOf(x.where), html: sprite(x), name: x.nickname, line: `Lv.${x.level}`, where: label(x.where) })),
  mon(key) { const m = at(parseKey(key)); return { nickname: m.nickname, level: m.level, natureId: m.nature, ivs: m.ivs, evs: m.evs, friendship: m.friendship,
   lim: { keys: KEYS, ivMax: 31, evMax: 255, evTotal: 510, hasNature: true, hasFriendship: true, level: true, natures: NATURE.map((n, i) => [i, natureLabel(i)]) } }; },
  apply(key, ch) { const w = parseKey(key), m = at(w), f = {}; if (ch.level != null) f.level = ch.level; if (ch.natureId != null) f.nature = ch.natureId; if (ch.ivs) f.ivs = ch.ivs; if (ch.evs) f.evs = ch.evs; if (ch.friendship != null) f.friendship = ch.friendship; commit(w, applyEdit(m, f), `Training: ${m.nickname}`); },
  heal: () => A.heal(),
  extra: key => { const m = at(parseKey(key)); return `${evolveHTML(m)}<div class="g3-actions"><button class="btn" type="button" onclick="G3E.edit('${key}')">Full editor</button></div>`; }
 });
 P.strength = () => {
  if (globalThis.TrainPage) return `${hero('strength', 'Training', 'Pick a Pokémon and use a quick action. Each one is checked before it is saved.')}${saveBar()}${TrainPage.html('gen3')}`;
  const list = all().filter(m => m.valid && !m.egg);
  if (!list.length) return `${hero('strength', 'Training', 'Level up and train.')}${saveBar()}<div class="card"><div class="notice">No Pokémon to train yet.</div></div>`;
  if (!list.some(m => keyOf(m.where) === sel.train)) sel.train = keyOf(list[0].where);
  const m = at(parseKey(sel.train));
  return `${hero('strength', 'Training', 'Pick a Pokémon and use a quick action. Each one is checked before it is saved.')}${saveBar()}
  <div class="g3-two"><div class="card g3-list"><h3>Pick a Pokémon</h3>${list.map(x => `<button type="button" class="g3-row${keyOf(x.where) === sel.train ? ' on' : ''}" onclick="G3E.pickTrain('${keyOf(x.where)}')">${sprite(x)}<span><b>${E(x.nickname)}</b>${monLine(x)}<small>${E(label(x.where))}</small></span></button>`).join('')}</div>
  <div class="card">${summary(m)}
   <div class="g3-train"><div><h4>Level</h4><div class="g3-inline">${num('g3-train-level', Math.min(100, m.level + 1), 1, 100, 'New level')}<button class="btn primary" type="button" onclick="G3E.train('level')">Set level</button><button class="btn" type="button" onclick="document.getElementById('g3-train-level').value=100;G3E.train('level')">Level 100</button></div></div>
   <div><h4>Nature</h4><div class="g3-inline">${natureSel('g3-train-nature', m.nature)}<button class="btn" type="button" onclick="G3E.train('nature')">Change nature</button></div><small class="muted-note">Gender and shiny stay the same.</small></div>
   <div><h4>IVs</h4><button class="btn" type="button" onclick="G3E.train('ivs')">Perfect IVs (all 31)</button></div>
   <div><h4>EV spread</h4><div class="g3-inline"><button class="btn" type="button" onclick="G3E.train('evs','physical')">Attack + Speed</button><button class="btn" type="button" onclick="G3E.train('evs','special')">Sp. Atk + Speed</button><button class="btn" type="button" onclick="G3E.train('evs','tank')">Bulky (HP + defenses)</button><button class="btn" type="button" onclick="G3E.train('evs','reset')">Reset EVs</button></div></div>
   <div><h4>Friendship</h4><button class="btn" type="button" onclick="G3E.train('friend')">Max friendship</button><small class="muted-note">Some Pokémon evolve by friendship when they next level up.</small></div></div>
   <div class="g3-actions"><button class="btn" type="button" onclick="G3E.edit('${keyOf(m.where)}')">Full editor</button></div></div></div>`;
 };
 /* Battle Lab: Gen III type chart (Steel resists Ghost and Dark; no Fairy type). */
 const eff3 = (atk, def) => (def === 'Steel' && (atk === 'Ghost' || atk === 'Dark')) ? 0.5 : ((globalThis.BattleData?.eff?.[atk] || {})[def] ?? 1);
 const effAll = (atk, defs) => defs.reduce((v, d) => v * eff3(atk, d), 1);
 const spByName = n => SPECIES_LIST.find(s => spName(s) === n) || 0;
 function hit(atkTypes, moves, defTypes) {
  const list = moves.map(MOVE).filter(x => x && x.bp > 1);
  if (!list.length) atkTypes.forEach(t => list.push({ name: `${t} moves`, type: t, bp: 70, guess: true }));
  let best = { v: 0, raw: 0, move: null };
  for (const mv of list) { const e = effAll(mv.type, defTypes), v = e * (atkTypes.includes(mv.type) ? 1.5 : 1) * (mv.bp >= 60 || mv.guess ? 1 : 0.7); if (v > best.v) best = { v, raw: e, move: mv }; }
  return best;
 }
 function rate(m, team, cap) {
  const ty = typesOf(m.species), mv = m.moves.filter(Boolean); let off = 0, def = 0; const beats = [], fears = [];
  for (const f of team) {
   const h = hit(ty, mv, f.types), th = hit(f.types, [], ty);
   off += Math.min(h.v, 6); def += th.v;
   if (h.raw >= 2 && h.move && !h.move.guess) beats.push({ foe: f.name, move: h.move.name });
   if (th.raw >= 2) fears.push(f.name);
  }
  const st = calcStats(m.species, m.level, m.ivs, m.evs, m.nature), total = KEYS.reduce((s, k) => s + st[k], 0);
  const score = off / team.length - def / team.length * 0.6 + Math.max(-6, Math.min(0.6, (m.level - cap) / 6)) + Math.min(1.2, total / 600) * 0.3;
  return { m, score, beats, fears };
 }
 P.battle = () => {
  const gyms = game().gyms, got = badges(), next = got.findIndex(x => !x) === -1 ? gyms.length - 1 : got.findIndex(x => !x);
  let gi = next; try { const v = localStorage.getItem('pssl-g3-gym-' + S.game); if (v !== null && v !== '' && Number(v) >= 0 && Number(v) < gyms.length) gi = Number(v); } catch {}
  const [leader, place, types, roster] = gyms[gi];
  const team = roster.map(([name, level]) => ({ name, level, types: typesOf(spByName(name)), sp: spByName(name) }));
  const cap = Math.max(...team.map(t => t.level));
  const mons = all().filter(m => m.valid && !m.egg), inParty = new Set(party().map(m => keyOf(m.where)));
  const rated = mons.map(m => rate(m, team, cap)).sort((a, b) => b.score - a.score), best = rated.slice(0, 6);
  const verdict = r => best.length && r.score >= best[best.length - 1].score ? ['strong', 'Great pick'] : r.fears.length > r.beats.length ? ['risky', 'Risky'] : ['ok', 'Usable'];
  const gymSel = `<select class="bl-select" aria-label="Gym" onchange="G3E.gym(this.value)">${gyms.map((g, i) => opt(i, `${i + 1}. ${g[0]} · ${g[1]}${got[i] ? ' (beaten)' : i === next ? ' (next)' : ''}`, i === gi)).join('')}</select>`;
  const foe = f => `<div class="bl-foe">${sprite({ species: f.sp, valid: true })}<span><b>${E(f.name)}</b><small>Lv.${f.level}</small><span class="bl-types">${f.types.map(typeChip).join('')}</span></span></div>`;
  const card = r => { const [c] = verdict(r); return `<div class="bl-pick ${c}"><div class="bl-pick-head">${sprite(r.m)}<span><b>${E(r.m.nickname)}</b><small>Lv.${r.m.level} · ${inParty.has(keyOf(r.m.where)) ? 'In your party' : E(label(r.m.where))}</small><span class="bl-types">${typesOf(r.m.species).map(typeChip).join('')}</span></span></div>${r.beats.length ? `<p class="bl-good">Hits hard: ${r.beats.slice(0, 3).map(x => `${E(x.foe)} <i>(${E(x.move)})</i>`).join(', ')}</p>` : '<p class="bl-mid">No super-effective moves against this team.</p>'}${r.fears.length ? `<p class="bl-bad">Watch out: ${[...new Set(r.fears)].slice(0, 3).map(E).join(', ')}</p>` : '<p class="bl-good">Not weak to this team.</p>'}</div>`; };
  const prow = r => { const [c, l] = verdict(r); return `<div class="bl-prow"><span class="bl-verdict ${c}">${l}</span>${sprite(r.m)}<b>${E(r.m.nickname)}</b><small>Lv.${r.m.level}</small><small class="bl-pnote">${r.beats.length ? `beats ${new Set(r.beats.map(x => x.foe)).size} of ${team.length}` : 'no super-effective hits'}${r.fears.length ? ` · weak to ${new Set(r.fears).size}` : ''}</small></div>`; };
  const swap = best.filter(r => !inParty.has(keyOf(r.m.where)));
  return `${hero('battle', 'Battle Lab', `Plan for your next ${game().region} gym: see the leader's team and which of your Pokémon match up best. Read-only.`)}${saveBar()}
  <div class="card bl-gym"><div class="bl-gym-head"><div><span class="px-section-label">${got.every(Boolean) ? 'All badges earned' : `Next gym · badge ${gi + 1} of ${gyms.length}`}</span><h2>${E(leader)} <small>${E(place)}</small></h2><div class="bl-types">${types.map(typeChip).join('')}<span class="pill">Top level ${cap}</span></div></div><div class="bl-gym-controls">${gymSel}</div></div>
   <div class="bl-foes">${team.map(foe).join('')}</div></div>
  ${mons.length ? `<div class="bl-two"><section class="card"><h3>Bring these six</h3><p class="muted-note">Best matchups from your party and PC against ${E(leader)}'s team.</p><div class="bl-picks">${best.map(card).join('')}</div>${swap.length ? `<div class="notice bl-swapnote">${swap.length} of these ${swap.length === 1 ? 'is' : 'are'} in your PC: ${swap.map(r => `<b>${E(r.m.nickname)}</b> (${E(label(r.m.where))})`).join(', ')}. <button class="btn" type="button" onclick="UI.go('boxes')">PC Boxes</button></div>` : '<div class="notice bl-swapnote">Your current party already is the best six for this gym.</div>'}</section>
  <section class="card"><h3>Your party against this gym</h3>${rated.filter(r => inParty.has(keyOf(r.m.where))).map(prow).join('') || '<div class="muted-note">No party Pokémon yet.</div>'}</section></div>` : `<div class="card"><div class="notice">No Pokémon in this save yet. Make some in <button class="btn" type="button" onclick="UI.go('creation')">Pokémon Creation</button>.</div></div>`}`;
 };
 // The trainer card lived only on this editor's own home page, which the rebuilt Home replaced; Story Progress shows it now (round 70).
 const trainerCardHtml = () => { try { return (P.overview().match(/<div class="card g3-trainer">[\s\S]*?<\/p><\/div>/) || [''])[0]; } catch { return ''; } };
 P.story = () => {
  const got = badges(), g = game(), hof = flag(g.clear), keys = new Set(readPocket('key').map(r => r.item));
  const isl = `<div class="card"><h3>Event islands</h3><p class="muted-note">These islands were only reachable with tickets handed out at real-world events. Unlocking one adds the ticket to your Key Items and opens the ferry route, exactly as the event did.${/^(firered|leafgreen|frlg)$/.test(S.game) ? '' : ' Hoenn\u2019s ferry only sails after you\u2019ve entered the Hall of Fame' + (hof ? ' (you have).' : ' (you haven\u2019t yet).')}</p>
   <div class="ft-item-grid">${islands().map(x => { const on = flag(x.flag) && keys.has(x.item); return `<div class="ft-item-card"><div><b>${E(x.name)}</b><small>${E(x.mons)} · ${E(x.ticket)} · ${E(x.where)}</small></div><div class="row">${on ? '<span class="pill verified">Open</span>' : `<button class="btn primary" type="button" onclick="G3E.unlockIsland('${x.id}')">Unlock</button>`}</div></div>`; }).join('')}</div>
   <p class="muted-note">Pokémon from these islands are event Pokémon. Some events only ran in certain regions (Mew\u2019s Old Sea Map was Japan-only), so PKHeX may flag those on other-language saves. They work in the game either way.</p></div>`;
  return `${hero('story', 'Story Progress', 'Your badges and how far the story has gone. Badges can be switched here.')}${saveBar()}${trainerCardHtml()}<div class="card"><h3>${got.filter(Boolean).length} of 8 badges</h3><div class="g3-badges">${g.badges.map((b, i) => `<label class="g3-badge${got[i] ? ' on' : ''}" style="cursor:pointer"><b>${E(b)} Badge</b><small>${E(g.gyms[i][0])} · ${got[i] ? 'Earned' : 'Not yet'}</small><input type="checkbox"${got[i] ? ' checked' : ''} onchange="G3E.badge(${i}, this.checked)" aria-label="${E(b)} Badge"></label>`).join('')}</div><div class="row"><button class="btn" type="button" onclick="G3E.allBadges(true)">Give all badges</button><button class="btn" type="button" onclick="G3E.allBadges(false)">Take all badges</button></div><p class="muted-note">${flag(g.clear) ? 'You have entered the Hall of Fame.' : 'Hall of Fame not reached yet.'}</p></div>${isl}`;
 };
 P.manager = () => {
  let check = '', okay = true;
  try { const b = build(); verify(b.length > 0x20010 ? b.subarray(0, 0x20000) : b); check = '<div class="notice good">Safety check passed: the edited file re-reads correctly, every checksum is right, and every changed Pokémon is valid.</div>'; }
  catch (e) { okay = false; check = `<div class="notice warn"><b>Download blocked to protect your game.</b> ${E(e.message || e)}</div>`; }
  const fmt = S.info.shark ? [['sps', 'Download SharkPort (.sps)'], ['sav', 'Download for emulators (.sav)']] : [['sav', 'Download edited save (.sav)']];
  return `${hero('manager', 'Save Manager', 'Review your changes, then download the edited save. Your original file is never changed.')}
  <div class="card"><h3>${E(S.name)}</h3><p class="muted-note">${E(game().label)} · ${S.info.shark ? 'SharkPort backup' : 'raw save'}${S.footer ? ' with emulator footer (kept)' : ''}</p>${check}
   <div class="g3-actions">${fmt.map(([k, t], i) => `<button class="btn${i ? '' : ' primary'}" type="button" onclick="G3E.download('${k}')"${okay && S.changes.length ? '' : ' disabled'}>${t}</button>`).join('')}<button class="btn" type="button" onclick="G3E.undo()"${S.changes.length ? '' : ' disabled'}>Undo last change</button><button class="btn" type="button" onclick="G3E.reset()"${S.changes.length ? '' : ' disabled'}>Undo all changes</button></div>
   <p class="muted-note">Downloads are named <b>${E(String(S.name).replace(/\.[^.]+$/, ''))}PEP</b> (your working copy) so they never replace your original. Keep the original as a backup.</p></div>
  <div class="card"><h3>Changes this session</h3>${S.changes.length ? `<ol class="g3-log">${S.changes.map(c => `<li>${E(c.text)} <small>${E(c.at)}</small></li>`).join('')}</ol>` : '<p class="muted-note">No changes yet.</p>'}${S.downloads.length ? `<p class="muted-note">Downloaded: ${S.downloads.map(E).join(', ')}</p>` : ''}</div>`;
 };

 /* ---------- Bag, PC items and money ----------
    Offsets are in SaveBlock1 (S.st.large); the security key is in SaveBlock2 (S.st.small). Ruby/Sapphire
    store quantities and money as-is; Emerald and FireRed/LeafGreen XOR them with the key (low 16 bits for
    quantities). Each pocket: [offset, slots, max per stack]. Which pocket an item belongs in comes from
    each game's own item table (gen3-items.js). */
 const BAG = {
  rs: { col: 1, key: null, money: 0x490, pc: [0x498, 50, 999], pockets: { items: [0x560, 20, 99], key: [0x5B0, 20, 1], balls: [0x600, 16, 99], tms: [0x640, 64, 99], berries: [0x740, 46, 999] } },
  emerald: { col: 2, key: 0xAC, money: 0x490, pc: [0x498, 50, 999], pockets: { items: [0x560, 30, 99], key: [0x5D8, 30, 1], balls: [0x650, 16, 99], tms: [0x690, 64, 99], berries: [0x790, 46, 999] } },
  frlg: { col: 3, key: 0xF20, money: 0x290, pc: [0x298, 30, 999], pockets: { items: [0x310, 42, 999], key: [0x3B8, 30, 1], balls: [0x430, 13, 999], tms: [0x464, 58, 999], berries: [0x54C, 43, 999] } }
 };
 const POCKETS = ['items', 'key', 'balls', 'tms', 'berries', 'pc'];
 const POCKET_NAME = { items: 'Items', key: 'Key Items', balls: 'Poké Balls', tms: 'TMs & HMs', berries: 'Berries', pc: 'PC Items' };
 const bagDef = () => BAG[/^(firered|leafgreen|frlg)$/.test(S.game) ? 'frlg' : S.game === 'emerald' ? 'emerald' : 'rs'];
 const secKey = () => { const b = bagDef(); return b.key == null ? 0 : u32(S.st.small, b.key); };
 const pocketDef = id => (id === 'pc' ? bagDef().pc : bagDef().pockets[id]);
 const itemName = id => (globalThis.Gen3Items && Gen3Items[id] && Gen3Items[id][0]) || ITEM.get(id) || `Item #${id}`;
 const itemPocket = id => (globalThis.Gen3Items && Gen3Items[id] && Gen3Items[id][bagDef().col]) || '';
 function readPocket(id, large = S.st.large) {
  const [off, n] = pocketDef(id), k = id === 'pc' ? 0 : secKey() & 0xffff, out = [];
  for (let i = 0; i < n; i++) { const item = u16(large, off + i * 4), qty = (u16(large, off + i * 4 + 2) ^ k) & 0xffff; out.push({ slot: i, item, qty }); }
  return out;
 }
 /* Writes a pocket packed from the top (the games keep pockets packed); empty slots hold item 0 and an encoded 0. */
 function writePocket(id, rows) {
  const [off, n, max] = pocketDef(id), k = id === 'pc' ? 0 : secKey() & 0xffff;
  const list = rows.filter(r => r.item && r.qty > 0);
  if (list.length > n) throw new Error(`${POCKET_NAME[id]} holds at most ${n} different items.`);
  for (const r of list) {
   if (id !== 'pc' && itemPocket(r.item) !== id) throw new Error(`${itemName(r.item)} doesn't go in ${POCKET_NAME[id]}.`);
   if (id === 'pc' && !itemPocket(r.item)) throw new Error(`${itemName(r.item)} isn't an item in this game.`);
   if (!Number.isInteger(r.qty) || r.qty < 1 || r.qty > max) throw new Error(`${itemName(r.item)}: choose 1 to ${max}.`);
  }
  for (let i = 0; i < n; i++) { const r = list[i], o = off + i * 4; w16(S.st.large, o, r ? r.item : 0); w16(S.st.large, o + 2, r ? (r.qty ^ k) & 0xffff : k); }
 }
 const readMoney = (large = S.st.large) => (u32(large, bagDef().money) ^ secKey()) >>> 0;
 function bagRanges() {
  const b = bagDef(), r = [[b.money, 4], [b.pc[0], b.pc[1] * 4], ...Object.values(b.pockets).map(([o, n]) => [o, n * 4])];
  return i => r.some(([o, n]) => i >= o && i < o + n);
 }
 /* Part of verify(): every pocket of the finished file must hold real items for this game, in range. */
 function checkBag(st) {
  for (const id of POCKETS) {
   const [off, n, max] = pocketDef(id), rows = readPocket(id, st.large).filter(r => r.item), seen = new Set();
   if (st.large.subarray(off, off + n * 4).every((v, i) => v === S.orig.large[off + i])) continue; // pocket untouched: left exactly as loaded
   for (const r of rows) {
    if (!itemPocket(r.item)) throw new Error(`${POCKET_NAME[id]} has an item this game doesn't know (#${r.item}).`);
    if (r.qty < 1 || r.qty > max) throw new Error(`${POCKET_NAME[id]}: ${itemName(r.item)} has ${r.qty}; the most is ${max}.`);
    if (seen.has(r.item) && id !== 'pc') throw new Error(`${POCKET_NAME[id]} lists ${itemName(r.item)} twice.`);
    seen.add(r.item);
   }
  }
  const m = readMoney(st.large); if (m > 999999 && m !== readMoney(S.orig.large)) throw new Error('Money can be at most 999,999.');
 }
 const bagUI = { pocket: 'items' }, hexUI = { off: 0 };
 if (globalThis.BagPage) BagPage.use('gen3', {
  pick: id => A.bagPocket(id), set: (p, item, qty) => A.bagSet(p, item, qty),
  add(p, item, qty) { if (p !== 'pc' && itemPocket(item) !== p) throw new Error(`${itemName(item)} goes in ${POCKET_NAME[itemPocket(item)] || 'another pocket'}, not ${POCKET_NAME[p]}.`); A.bagSet(p, item, qty); },
  money(v) { const before = readMoney(); if (v === before) return toast(`Money is already ${v.toLocaleString()}.`); w32(S.st.large, bagDef().money, (v ^ secKey()) >>> 0); note(`Money ${before.toLocaleString()} → ${v.toLocaleString()}`); refresh(); }
 });
 Object.assign(A, {
  bagPocket(id) { bagUI.pocket = POCKETS.includes(id) ? id : 'items'; refresh(); },
  bagSet(id, item, qty) {
   try {
    const rows = readPocket(id).filter(r => r.item), [, , max] = pocketDef(id), q = clamp(qty, 0, max), r = rows.find(x => x.item === Number(item));
    const before = r ? r.qty : 0; if (before === q) return;
    if (r) r.qty = q; else rows.push({ item: Number(item), qty: q });
    writePocket(id, rows);
    note(`${POCKET_NAME[id]}: ${itemName(Number(item))} ${before} → ${q}`); refresh();
   } catch (e) { toast(e.message || String(e), true); }
  },
  bagAdd(id) {
   try {
    const name = String(document.getElementById('g3BagItem')?.value || '').trim().toLowerCase(), qty = Number(document.getElementById('g3BagQty')?.value);
    const list = globalThis.Gen3Items || [], hit = list.findIndex((x, i) => i && x && x[0] && x[0].toLowerCase() === name && x[bagDef().col]);
    if (hit < 1) throw new Error('Choose an item from the list.');
    if (id !== 'pc' && itemPocket(hit) !== id) throw new Error(`${itemName(hit)} goes in ${POCKET_NAME[itemPocket(hit)] || 'another pocket'}, not ${POCKET_NAME[id]}.`);
    if (!Number.isInteger(qty) || qty < 1) throw new Error('Enter how many (at least 1).');
    A.bagSet(id, hit, qty);
   } catch (e) { toast(e.message || String(e), true); }
  },
  money() {
   try {
    const v = Number(document.getElementById('g3Money')?.value);
    if (!Number.isInteger(v) || v < 0 || v > 999999) throw new Error('Money must be a whole number from 0 to 999,999.');
    const before = readMoney(); if (v === before) return toast(`Money is already ${v.toLocaleString()}.`);
    w32(S.st.large, bagDef().money, (v ^ secKey()) >>> 0);
    note(`Money ${before.toLocaleString()} → ${v.toLocaleString()}`); refresh();
   } catch (e) { toast(e.message || String(e), true); }
  },
  undo() {
   if (!S.changes.length) return;
   const hist = S.hist || [S.orig];
   if (hist.length < 2) { toast('This change was made before the page reloaded, so it can only be undone with Undo all changes.', true); return; }
   hist.pop(); const back = hist[hist.length - 1];
   S.st = Object.assign(S.st, { small: back.small.slice(), large: back.large.slice(), storage: back.storage.slice() });
   const c = S.changes.pop(); S.dlChanges = Math.min(S.dlChanges || 0, S.changes.length);
   toast(`Undid: ${c.text}`); refresh();
  },
  evolve(toNat) {
   try {
    const w = evoWhere(), m = at(w); if (!m || m.empty || !m.valid) throw new Error('Choose a Pokémon first.');
    const e = tradeEvos(m).find(x => x.to === Number(toNat)); if (!e) throw new Error(`${spName(m.species)} doesn\u2019t evolve into that by trade.`);
    if (m.itemId === 195) throw new Error('It\u2019s holding an Everstone, which stops evolution.');
    if (e.item && m.itemId !== e.item) throw new Error(`It needs to hold a ${(globalThis.Gen3Items && Gen3Items[e.item] && Gen3Items[e.item][0]) || 'certain item'} to evolve by trade.`);
    const p = m.plain.slice(), oldName = spName(m.species), toSp = C.nationalToInternal(e.to);
    w16(p, 0x20, toSp); if (e.item) w16(p, 0x22, 0);
    if (String(m.nickname).toUpperCase() === oldName.toUpperCase()) { const enc = Gen3Classic.encode(spName(toSp).toUpperCase(), 10, m.lang); if (enc) { p.fill(0xff, 8, 18); p.set(enc.slice(0, 10), 8); } }
    commit(w, p, `Evolved ${m.nickname} into ${spName(toSp)} by trade (${label(w)})`);
    toast(`${m.nickname} evolved into ${spName(toSp)}!`);
   } catch (e2) { toast(e2.message || String(e2), true); }
  },
  setTrainer() {
   try {
    const name = document.getElementById('g3TrName')?.value, g = document.getElementById('g3TrGender')?.value;
    const old = trainerName(), enc = encodeName(name, NAME_LEN, 'trainer name');
    const before = S.st.small.slice(0, 9);
    S.st.small.set(enc, 0); if (g === '0' || g === '1') S.st.small[8] = Number(g);
    if (before.every((v, i) => v === S.st.small[i])) return toast('Nothing changed.');
    const newName = trainerName(), parts = [];
    if (newName !== old) parts.push(`name ${old} \u2192 ${newName}`);
    if (before[8] !== S.st.small[8]) parts.push(S.st.small[8] ? 'now a girl' : 'now a boy');
    const mine = all().filter(m => m && m.valid && m.ot === trainer().ot && Gen3Classic.decode(m.plain.slice(0x14, 0x1b), m.lang) === old).length;
    note(`Trainer card: ${parts.join(', ')}`); refresh();
    toast(`Trainer card updated.${newName !== old && mine ? ` ${mine} Pok\u00e9mon you caught still show ${old} as their trainer, as they would after a name change in the game.` : ''}`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  renameBox(b, v) {
   try {
    b = Number(b); if (!(b >= 1 && b <= BOXES)) throw new Error('Choose a box.');
    const enc = encodeName(v, BOXNAME_LEN, 'box name'), o = BOXNAMES + (b - 1) * 9, old = boxName(b);
    S.st.storage.fill(0xff, o, o + 9); S.st.storage.set(enc.slice(0, 9), o);
    if (boxName(b) === old) return refresh();
    note(`Renamed ${old} to ${boxName(b)}`); refresh();
   } catch (e) { toast(e.message || String(e), true); refresh(); }
  },
  dexSet(seen, caught, text) {
   try {
    const before = S.st.small.slice(), beforeL = S.st.large.slice();
    dexWrite(seen, caught);
    if (S.st.small.every((v, i) => v === before[i]) && S.st.large.every((v, i) => v === beforeL[i])) return toast('Your Pok\u00e9dex already looks like that.');
    note(text || 'Pok\u00e9dex updated'); refresh();
   } catch (e) { toast(e.message || String(e), true); }
  },
  unlockIsland(id) {
   try {
    const x = islands().find(i => i.id === id); if (!x) throw new Error('That island isn\u2019t in this game.');
    const rows = readPocket('key').filter(r => r.item);
    if (!rows.some(r => r.item === x.item)) { rows.push({ item: x.item, qty: 1 }); writePocket('key', rows); }
    setFlag(x.flag);
    note(`Event: ${x.ticket} for ${x.name} (${x.mons})`); refresh();
    toast(`${x.ticket} added and the ferry to ${x.name} is open. Show it at ${x.where}${S.game === 'emerald' || /^(ruby|sapphire|rs)$/.test(S.game) ? ' (after you\u2019ve entered the Hall of Fame)' : ''}.`);
   } catch (e) { toast(e.message || String(e), true); }
  },
  hexJump(v) { const n = typeof v === 'number' ? v : parseInt(String(v).replace(/^0x/i, ''), 16); hexUI.off = Number.isFinite(n) ? Math.max(0, n) : 0; refresh(); },
  hexNextChange() { const b = build(), o = S.input; for (let i = hexUI.off - (hexUI.off % 16) + 16; i < Math.min(b.length, o.length); i++) if (b[i] !== o[i]) { hexUI.off = i; refresh(); return; } toast('No more changed bytes after this point.'); }
 });
 P.inventory = () => {
  if (globalThis.BagPage) { // the Inventory page every editor shares (bag-page.js)
   const b0 = bagDef();
   const pockets = POCKETS.map(p => { const d = pocketDef(p); return { id: p, name: POCKET_NAME[p], slots: d[1], maxQty: d[2], hasQty: d[2] > 1,
    items: readPocket(p).filter(r => r.item).map(r => ({ item: r.item, name: itemName(r.item), qty: r.qty })),
    allowed: (globalThis.Gen3Items || []).map((x, i) => [i, x]).filter(([i, x]) => i && x && x[0] && x[b0.col] && (p === 'pc' ? x[b0.col] !== 'key' : x[b0.col] === p)).map(([i, x]) => [i, x[0]]) }; });
   return `${hero('inventory', 'Inventory', 'Your bag, the items stored in your PC, and your money. Every change is checked before you can download.')}${saveBar()}${BagPage.html({ ed: 'gen3', money: { value: readMoney(), max: 999999 }, pockets, current: bagUI.pocket })}`;
  }
  const b = bagDef(), id = bagUI.pocket, def = pocketDef(id), rows = readPocket(id).filter(r => r.item), max = def[2];
  const choices = (globalThis.Gen3Items || []).map((x, i) => [i, x]).filter(([i, x]) => i && x && x[0] && x[b.col] && (id === 'pc' ? x[b.col] !== 'key' : x[b.col] === id));
  const tabs = POCKETS.map(p => `<button class="btn${p === id ? ' primary' : ''}" type="button" onclick="G3E.bagPocket('${p}')">${POCKET_NAME[p]} (${readPocket(p).filter(r => r.item).length})</button>`).join('');
  return `${hero('inventory', 'Inventory', 'Your bag, the items stored in your PC, and your money. Every change is checked before you can download.')}${saveBar()}
  <div class="card"><h3>Money</h3><div class="row"><input id="g3Money" type="number" min="0" max="999999" value="${readMoney()}" style="max-width:12rem" aria-label="Money"><button class="btn" type="button" onclick="G3E.money()">Set money</button></div></div>
  <div class="card"><div class="row g3-inline">${tabs}</div>
   <p class="muted-note">${E(POCKET_NAME[id])}: ${rows.length} of ${def[1]} slots used · up to ${max} each${id === 'key' ? ' (key items are one each)' : ''}.</p>
   <div class="ft-item-grid">${rows.map(r => `<div class="ft-item-card"><div><b>${E(itemName(r.item))}</b><small>#${r.item}</small></div>${max > 1 ? `<div class="ft-qty"><button type="button" onclick="G3E.bagSet('${id}',${r.item},${r.qty - 1})" aria-label="One fewer">−</button><b>${r.qty}</b><button type="button" onclick="G3E.bagSet('${id}',${r.item},${Math.min(max, r.qty + 1)})" aria-label="One more">+</button></div>` : ''}<div class="row">${max > 1 ? `<button class="btn" type="button" onclick="G3E.bagSet('${id}',${r.item},${max})">Max</button>` : ''}<button class="btn danger" type="button" onclick="G3E.bagSet('${id}',${r.item},0)">Remove</button></div></div>`).join('') || '<div class="notice">This pocket is empty.</div>'}</div>
   <div class="row" style="margin-top:10px"><input id="g3BagItem" list="g3BagChoices" placeholder="Add an item…" style="max-width:16rem" aria-label="Item to add"><datalist id="g3BagChoices">${choices.map(([, x]) => `<option value="${E(x[0])}"></option>`).join('')}</datalist><input id="g3BagQty" type="number" min="1" max="${max}" value="1" style="max-width:6rem" aria-label="How many"><button class="btn primary" type="button" onclick="G3E.bagAdd('${id}')">Add / set</button></div>
  </div>`;
 };
 P.hex = () => {
  const body = build(), orig = S.input, off = Math.max(0, Math.min(body.length - 16, hexUI.off)), start = off - (off % 16), end = Math.min(start + 1024, body.length);
  let out = '';
  for (let a = start; a < end; a += 16) {
   const row = Array.from(body.slice(a, a + 16)), changed = row.some((v, i) => v !== orig[a + i]);
   out += `<span${changed ? ' class="g3-hex-changed"' : ''}>${a.toString(16).padStart(6, '0')}  ${row.map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(47)}  ${E(row.map(x => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join(''))}</span>\n`;
  }
  const sec = Math.floor(start / 0x1000), so = sec * 0x1000, real = so + 0x1000 <= body.length && u32(body, so + 0xff8) === 0x08012025;
  return `${hero('hex', 'Raw Hex Viewer', 'Read-only view of the file you would download. Rows you changed are highlighted.')}${saveBar()}
  <div class="ft-toolbar"><input class="ft-search" value="0x${start.toString(16)}" onchange="G3E.hexJump(this.value)" aria-label="Hex offset"><button class="btn" type="button" onclick="G3E.hexJump(${Math.max(0, start - 1024)})">Previous</button><button class="btn" type="button" onclick="G3E.hexJump(${Math.min(body.length - 16, start + 1024)})">Next</button><button class="btn" type="button" onclick="G3E.hexNextChange()">Next change</button></div>
  <div class="notice">Showing <b>0x${start.toString(16)}</b> · sector ${sec}${real ? ` · section ${u16(body, so + 0xff4)} · save count ${u32(body, so + 0xffc)}` : ''}</div><pre class="ft-hex">${out}</pre>`;
 };
 P.diagnostics = () => {
  const body = build(), raw = body.subarray(0, Math.min(body.length, 0x20000));
  let check = ''; try { verify(body.length > 0x20010 ? raw : body); check = '<div class="notice good">The file you would download re-reads correctly and passes every check.</div>'; } catch (e) { check = `<div class="notice warn"><b>Download would be blocked:</b> ${E(e.message || e)}</div>`; }
  let scan = null; try { scan = C.scan(body.length > 0x20010 ? raw : body, game().layout); } catch {}
  const t = trainer(), rows = [];
  for (let s = 0; s < Math.min(32, raw.length / 0x1000); s++) { const o = s * 0x1000, sig = u32(raw, o + 0xff8) === 0x08012025; rows.push(`<tr><td>${s}</td><td>${sig ? u16(raw, o + 0xff4) : '—'}</td><td>${sig ? u32(raw, o + 0xffc) : '—'}</td><td>${s < 14 ? 'A' : s < 28 ? 'B' : 'other'}</td><td>${sig ? 'yes' : 'no'}</td></tr>`); }
  return `${hero('diagnostics', 'Diagnostics', 'How your save file is put together and whether it is healthy.')}${saveBar()}${check}
  <div class="widegrid"><div class="card"><h3>Save</h3><div class="ft-kv"><span>Game</span><b>${E(game().label)}</b><span>File</span><b>${E(S.name)}</b><span>Size</span><b>${S.input.length.toLocaleString()} bytes</b><span>Active slot</span><b>${scan && scan.success ? (scan.activeSlot === 0 ? 'A' : 'B') : '?'}</b><span>Checksums</span><b>${scan && scan.success ? `${scan.checks} of ${scan.total} pass` : E((scan && scan.reason) || 'not checked')}</b><span>Changes</span><b>${S.changes.length}</b></div></div>
  <div class="card"><h3>Trainer</h3><div class="ft-kv"><span>Name</span><b>${E(t.label)}</b><span>Trainer ID</span><b>${t.ot & 0xffff}</b><span>Secret ID</span><b>${t.ot >>> 16}</b><span>Money</span><b>${readMoney().toLocaleString()}</b><span>Party</span><b>${party().length}</b><span>PC Pokémon</span><b>${scan && scan.success ? scan.pc : '?'}</b></div></div></div>
  <div class="card"><h3>Sectors</h3><table class="g3-table"><thead><tr><th>Sector</th><th>Section</th><th>Save count</th><th>Slot</th><th>Valid</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
 };
 const OPEN_ROUTES = new Set(['database', 'companion', 'converter', 'leaderboard', 'structure', 'savehelp', 'nuzlocke', 'feedback', 'gifts', 'emulation', 'romdex']); // structure: the Save Files shelf (gen3-shelf.js adds kept Gen III edits)
 const notYet = id => `${hero(id, (typeof routes !== 'undefined' && routes[id]?.name) || 'This page', 'This page works with Pokémon Unbound saves for now.')}${saveBar()}<div class="card"><div class="notice">This page isn't available for ${E(game().label)} yet. These are: <span class="g3-inline">${['party', 'boxes', 'creation', 'strength', 'inventory', 'battle', 'story', 'manager', 'hex', 'diagnostics'].map(r => `<button class="btn" type="button" onclick="UI.go('${r}')">${E((typeof routes !== 'undefined' && routes[r]?.name) || r)}</button>`).join('')}</span></div></div>`;

 /* ---------- Hook into the workspace ---------- */
 for (const id of Object.keys(Views)) {
  const base = Views[id];
  if (typeof base !== 'function' || OPEN_ROUTES.has(id)) continue;
  Views[id] = function (...a) { if (!S.active) return base.apply(this, a); try { return (P[id] || (() => notYet(id)))(); } catch (e) { return `<div class="card"><div class="notice warn">${E(e.message || e)}</div></div>`; } };
 }
 const render = UI.render;
 UI.render = function (...a) {
  const r = render.apply(this, a);
  if (S.active) { const b = document.getElementById('saveBadge'); if (b) { b.textContent = S.changes.length ? `EDITED • ${S.changes.length}` : 'SAVE LOADED'; b.className = 'pill verified'; } }
  return r;
 };
 try { ProgramEvents.on('saveLoaded', () => close()); } catch {}
 window.addEventListener('beforeunload', e => { if (S.active && S.changes.length && !S.downloads.length) { e.preventDefault(); e.returnValue = ''; } });

 globalThis.G3E = A;
 globalThis.Gen3Editor = Object.freeze({
  get active() { return S.active; }, get game() { return S.active ? S.game : ''; },
  /* The working copy as the download would write it, when it has edits not downloaded yet (my-saves.js keeps it when the page closes). */
  unsaved() { if (!S.active || S.changes.length <= (S.dlChanges || 0)) return null; try { const b = build(); verify(b.length > 0x20010 ? b.subarray(0, 0x20000) : b); return b; } catch { return null; } }, get name() { return S.active ? S.name : ''; }, get theme() { return S.active ? game().theme : ''; }, get label() { return S.active ? game().label : ''; },
  supports: info => info && info.family === 'vanilla-gen3' && (info.gen3 === 'frlg' || info.gen3 === 'emerald' || info.gen3 === 'rs'),
  dex: Object.freeze({ view: () => dexView(), set: (seen, caught, text) => A.dexSet(seen, caught, text) }),
  receiveGift(r) {
   const plain = Uint8Array.from(atob(r.pk), c => c.charCodeAt(0)).slice(0, 80);
   validate(plain, 'Gift Pok\u00e9mon');
   const spot = firstFree(); if (!spot) throw new Error('The PC boxes are full.');
   writeBox(spot.box, spot.slot, plain);
   note(`${r.via || 'Mystery Gift'}: ${r.name} (${r.encounter}) in ${label(spot)}`); refresh();
   return { box: spot.box, slot: spot.slot };
  },
  open, close, addLegal: (nationalId, shiny, level) => addLegal(nationalId, shiny, null, 'Card Import', level),
  /* Session memory (session.js): everything needed to come back to this exact working copy after the
     tab is closed. restore() reopens the original file, then puts the edited areas and the change log back. */
  snapshot() {
   if (!S.active) return null;
   return { name: S.name, info: JSON.parse(JSON.stringify(S.info, (k, v) => (v instanceof Uint8Array ? undefined : v))), input: S.input.slice(),
    st: { small: S.st.small.slice(), large: S.st.large.slice(), storage: S.st.storage.slice() }, changes: S.changes.slice(), downloads: S.downloads.slice(), dlChanges: S.dlChanges || 0 }; // dlChanges: edits already in a download, so a reload doesn't call them undownloaded
  },
  restore(snap) {
   const info = SaveSniff.identify(snap.input);
   if (!info || info.family !== 'vanilla-gen3') throw new Error('The saved session no longer reads as a Gen III save.');
   open(snap.input, snap.name, info);
   for (const k of ['small', 'large', 'storage']) if (snap.st[k] && snap.st[k].length === S.st[k].length) S.st[k] = Uint8Array.from(snap.st[k]);
   S.changes = snap.changes || []; S.downloads = snap.downloads || []; S.dlChanges = Math.min(S.changes.length, Number(snap.dlChanges) || 0);
   S.hist = [stCopy()]; // after a reload, single-step undo starts from here (Undo all still returns to the original file)
   { const body = build(); verify(body.length > 0x20010 ? body.subarray(0, 0x20000) : body); } // the download's own checks; throws if anything is off
   refresh();
   return true;
  },
  /* Card Import: add made-up Pokémon (specs: {nationalId, level, moves:[national ids], nickname}) to the
     first free PC slots of the open save, through the same checked path as Pokémon Creation. */
  addCreated(specs) {
   if (!S.active) throw new Error('Open a Gen III save first.');
   const inserted = [], skipped = [];
   (specs || []).forEach((sp0, index) => {
    try {
     const nat0 = Number(sp0.nationalId), sp = nat0 >= 1 && nat0 <= 386 ? C.nationalToInternal(nat0) : 0;
     if (!sp || !spInfo(sp)) { skipped.push({ index, reason: `${game().label} doesn't have this Pokémon.` }); return; }
     const level = clamp(Number(sp0.level) || 5, 1, 100);
     let moves = [...new Set((sp0.moves || []).map(Number).filter(id => id >= 1 && id <= 354 && MOVE(id)))].slice(0, 4);
     for (const m of defaultMoves(sp, level)) if (moves.length < 4 && !moves.includes(m)) moves.push(m);
     let nick = String(sp0.nickname || '').trim();
     if (!nick || nick.length > 10 || !Gen3Classic.encode(nick, 10, 2)) nick = '';
     const f = { species: sp, level, nature: Math.floor(Math.random() * 25), shiny: !!sp0.shiny, gender: '', ability: Math.random() < 0.5 ? 0 : 1, item: 0, ball: 4, perfect: false, nickname: nick, moves };
     const plain = buildNew(f); validate(plain, 'New Pokémon');
     const spot = firstFree(); if (!spot) { skipped.push({ index, reason: 'The PC boxes are full.' }); return; }
     writeBox(spot.box, spot.slot, plain);
     note(`Card Import: ${spName(sp)} (Lv.${level}) in ${label(spot)}`);
     inserted.push({ box: spot.box, slot: spot.slot, nationalId: nat0, nickname: nick || spName(sp).toUpperCase(), level, moves, shiny: !!sp0.shiny });
    } catch (e) { skipped.push({ index, reason: e.message || String(e) }); }
   });
   refresh();
   return { inserted, skipped, profile: S.game };
  },
  _test: { decrypt, encrypt, view, validate, applyEdit, buildNew, calcStats, findPid, verify, build, wrapShark, party, boxAt, all, badges, S, CF, A }
 });
})();
