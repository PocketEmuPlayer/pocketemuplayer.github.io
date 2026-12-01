/* play-live.js — Live view for Play (emulation-page.js): while a Game Boy Advance Pokémon game runs, the party and the last
 * opponent are read from the game's memory every second and shown with sprites, HP and moves, plus how hard each of your
 * moves hits that opponent (Game Pokédex data from the same game file, romdex-core.js + romdex-tools.js).
 *
 * EmulatorJS has no memory API; the emulator's whole memory (Module.HEAPU8) is reachable from this page (same origin). The
 * game's work RAM is found once: the first party Pokémon of the game's own save is searched for in that memory, which
 * fixes where the game's RAM starts. Party/opponent addresses are the games' own (pret decompilations):
 *   FireRed/LeafGreen (and CFRU hacks): gPlayerParty 0x02024284, gEnemyParty 0x0202402C
 *   Emerald: gPlayerParty 0x020244EC, gEnemyParty 0x02024744
 *   Ruby/Sapphire: gPlayerParty 0x03004360, gEnemyParty 0x030045C0 (internal RAM, which the emulator keeps 0x40000 bytes
 *   after work RAM; addresses from pret's pokeruby symbols, not yet seen in a running Ruby/Sapphire here)
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || !globalThis.RomDex) return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const ADDR = { FireRed: [0x02024284, 0x0202402C], LeafGreen: [0x02024284, 0x0202402C], Emerald: [0x020244EC, 0x02024744], Ruby: [0x03004360, 0x030045C0], Sapphire: [0x03004360, 0x030045C0] };
 // Where a GBA address sits in the emulator's memory, counted from the start of work RAM (internal RAM follows it).
 const off = a => (a >= 0x03000000 ? 0x40000 + (a - 0x03000000) : a - 0x02000000);
 const SAVE_PARTY = { FireRed: [0x34, 0x38], LeafGreen: [0x34, 0x38], Emerald: [0x234, 0x238], Ruby: [0x234, 0x238], Sapphire: [0x234, 0x238] }; // section 1: count, first Pokémon
 const ORDER = ['GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME', 'AEGM', 'AEMG', 'AMGE', 'AMEG', 'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG', 'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG'];
 const L = { on: false, dex: null, dexFor: '', base: -1, timer: 0, msg: '', sprites: new Map(), last: '' };
 const P = PlayPage._state;
 const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;

 /* One 100-byte party Pokémon: vanilla games scramble the 48 data bytes (XOR with personality ^ trainer id, order by
    personality % 24); CFRU hacks keep them plain. The checksum says which. */
 function decode(r) {
  const pid = u32(r, 0), ot = u32(r, 4); if (!pid && !ot) return null;
  const sum = u16(r, 28);
  const tryWith = (key, order, plain) => {
   const d = new Uint8Array(48); for (let i = 0; i < 48; i += 4) { const v = (u32(r, 32 + i) ^ key) >>> 0; d[i] = v & 255; d[i + 1] = v >> 8 & 255; d[i + 2] = v >> 16 & 255; d[i + 3] = v >>> 24; }
   let c = 0; for (let i = 0; i < 48; i += 2) c = (c + u16(d, i)) & 0xFFFF; if (c !== sum && !plain) return null;
   const at = ch => order.indexOf(ch) * 12;
   const og = u16(d, at('M') + 2);
   const iv = u32(d, at('M') + 4); // IVs (HP, Atk, Def, Spe, SpA, SpD; 5 bits each) and EVs, for the hidden-stats switch
   return { species: u16(d, at('G')), item: u16(d, at('G') + 2), moves: [0, 2, 4, 6].map(k => u16(d, at('A') + k)), pp: [8, 9, 10, 11].map(k => d[at('A') + k]), metLoc: d[at('M') + 1], metLevel: og & 0x7F, ivs: [0, 5, 10, 15, 20, 25].map(k => (iv >>> k) & 31), evs: [0, 1, 2, 3, 4, 5].map(k => d[at('E') + k]) };
  };
  // CFRU (Radical Red, Unbound): fixed order, not scrambled, checksum not kept up to date: checked by sense instead.
  const g = tryWith((pid ^ ot) >>> 0, ORDER[pid % 24]) || tryWith(0, 'GAEM', true); if (!g || !g.species || g.species > 3000) return null;
  if (!r[84] || r[84] > 100 || !u16(r, 88)) return null;
  return { ...g, pid, ot, shiny: (((ot & 0xFFFF) ^ (ot >>> 16) ^ (pid & 0xFFFF) ^ (pid >>> 16)) >>> 0) < 8, level: r[84], status: u32(r, 80), hp: u16(r, 86), maxHp: u16(r, 88), stats: [u16(r, 88), u16(r, 90), u16(r, 92), u16(r, 94), u16(r, 96), u16(r, 98)] };
 }
 const frameWin = () => P.frame && P.frame.contentWindow;
 const heap = () => { try { return frameWin().EJS_emulator.gameManager.Module.HEAPU8; } catch { return null; } };

 /* Find the game's work RAM in the emulator's memory from the first party Pokémon of its save. */
 async function findBase(base) {
  const r = await new Promise(ok => { const id = Math.random(); const on = e => { if (e.data && e.data.play === 'reply' && e.data.id === id) { removeEventListener('message', on); ok(e.data); } }; addEventListener('message', on); frameWin().postMessage({ playCmd: 'getSave', id }, location.origin); setTimeout(() => ok({ ok: false }), 8000); });
  if (!r.ok || !r.save) return { error: 'Save in the game once, then turn on Live view (it finds your party from your save).' };
  const sv = r.save, [cOff, pOff] = SAVE_PARTY[base];
  // active slot: the section 0 with the highest save counter, then its section 1
  let best = -1, cnt = -1; for (let s = 0; s < 28; s++) { const o = s * 0x1000; if (o + 0x1000 > sv.length) break; if (u16(sv, o + 0xFF4) === 0 && (u32(sv, o + 0xFF8) === 0x08012025 || u32(sv, o + 0xFF8) === 0x01121999) && u32(sv, o + 0xFFC) > cnt) { cnt = u32(sv, o + 0xFFC); best = s; } }
  if (best < 0) return { error: 'The game’s save couldn’t be read.' };
  const slot = Math.floor(best / 14) * 14; let s1 = -1; for (let k = 0; k < 14; k++) if (u16(sv, (slot + k) * 0x1000 + 0xFF4) === 1) s1 = (slot + k) * 0x1000;
  if (s1 < 0 || !sv[s1 + cOff]) return { error: 'Your save has no party yet.' };
  const pat = sv.subarray(s1 + pOff, s1 + pOff + 80), H = heap(); if (!H) return { error: 'The emulator isn’t ready.' };
  const first = pat[0];
  for (let i = 0; i + 80 <= H.length; i++) { if (H[i] !== first) continue; let ok = true; for (let k = 1; k < 80; k++) if (H[i + k] !== pat[k]) { ok = false; break; } if (ok) { const b = i - off(ADDR[base][0]); if (b >= 0) return { base: b }; } }
  return { error: 'Your party wasn’t found in the game’s memory yet: choose Continue and walk a step, then try again.' };
 }

 async function ensureDex() {
  const key = P.game && P.game.id; if (L.dex && L.dexFor === key) return L.dex;
  if (!P.rom) throw new Error('The game file isn’t available.');
  L.dex = RomDex.read(new Uint8Array(await P.rom.arrayBuffer())); L.dexFor = key; L.sprites.clear(); return L.dex;
 }
 function sprite(id) {
  if (L.sprites.has(id)) return L.sprites.get(id); let u = '';
  try { const px = RomDex.sprite(L.dex, L.dex.species[id - 1]); if (px) { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').putImageData(new ImageData(px, 64, 64), 0, 0); u = c.toDataURL(); } } catch {}
  L.sprites.set(id, u); return u;
 }
 const name = id => ((L.dex && L.dex.species[id - 1]) || {}).name || (() => { try { const n = globalThis.Gen3Compat ? Gen3Compat.internalToNational(id) : 0; return (n && globalThis.CardNames && CardNames.species[n]) || ''; } catch { return ''; } })() || `#${id}`, mname = id => (L.dex.moves[id - 1] || {}).name || '';
 const hpBar = m => { const p = m.maxHp ? Math.max(0, Math.min(100, m.hp / m.maxHp * 100)) : 0; return `<span class="pl-hp"><i style="width:${p}%;background:${p > 50 ? '#4ade80' : p > 20 ? '#facc15' : '#f87171'}"></i></span><small>${m.hp}/${m.maxHp} HP</small>`; };
 // Hidden stats (5-hour loop, round 54; research round 53): IVs, EVs, nature and Hidden Power, only when the player turns
 // them on (challenge runs treat them as spoilers). Kept in this browser.
 const NATURES = ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky'];
 const HPT = ['Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel', 'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark'];
 const showHidden = () => { try { return localStorage.getItem('pssl-live-hidden') === '1'; } catch { return false; } };
 const hiddenHtml = m => { if (!showHidden() || !m.ivs) return ''; const v = m.ivs, hp = Math.floor(((v[0] & 1) + 2 * (v[1] & 1) + 4 * (v[2] & 1) + 8 * (v[3] & 1) + 16 * (v[4] & 1) + 32 * (v[5] & 1)) * 15 / 63);
  return `<small class="pl-hid">${E(NATURES[(m.pid >>> 0) % 25])} · IVs ${v.join('/')} · EVs ${m.evs.join('/')} · Hidden Power ${HPT[hp]}</small>`; };
 const monCard = m => `<div class="pl-mon">${sprite(m.species) ? `<img src="${sprite(m.species)}" width="56" height="56" alt="">` : ''}<div><b>${E(name(m.species))}</b> <small>Lv. ${m.level}</small>${hpBar(m)}<small>${m.moves.filter(Boolean).map(x => E(mname(x))).join(' · ')}</small>${hiddenHtml(m)}</div></div>`;

 /* Run log: while Live view is on, a party Pokémon whose HP drops to 0 is logged as fainted (a Nuzlocke death, even if
    it is healed before the next save), and a Pokémon that joins the party is logged as caught or received, with the place
    the game records for it. The log is kept per game in this browser (RunLog, nuzlocke.js) under the name the save gets
    from Edit my save, so the Nuzlocke tracker shows it for that save. Pokémon sent straight to the PC aren't seen here. */
 const logKey = () => P.game ? `${String(P.game.title || 'game').replace(/[\\/:*?"<>|]/g, '_')} (Play).sav` : '';
 function watch(party) {
  if (!globalThis.RunLog || !party.length) return;
  const key = logKey(); if (!key) return;
  const now = new Map(party.map(m => [m.pid >>> 0, m]));
  if (!L.seen) { L.seen = new Map([...now].map(([k, m]) => [k, { hp: m.hp }])); return; } // the party Live view starts with isn't new
  for (const [pid, m] of now) {
   const was = L.seen.get(pid), place = (L.dex.place && L.dex.place(m.metLoc)) || '';
   const base = { pid, species: m.species, name: name(m.species), level: m.level, metLevel: m.metLevel, place };
   if (!was) RunLog.add(key, { ...base, kind: m.metLevel ? 'caught' : 'hatched' });
   else if (was.hp > 0 && m.hp === 0) RunLog.add(key, { ...base, kind: 'fainted' });
   L.seen.set(pid, { hp: m.hp });
  }
 }
 function logHtml() {
  const key = logKey(); if (!globalThis.RunLog || !key) return '';
  const ev = RunLog.get(key), word = { fainted: 'fainted', caught: 'caught', hatched: 'hatched' };
  const deaths = ev.filter(e => e.kind === 'fainted').length;
  return `<div class="pl-log"><h4>Run log <small>${deaths} fainted · ${ev.length - deaths} joined</small></h4>${ev.length ? `<ol>${ev.slice(-8).reverse().map(e => `<li class="pl-ev-${e.kind}"><b>${E(e.name)}</b> Lv. ${e.level} ${word[e.kind] || e.kind}${e.place ? ` · ${E(e.place)}` : ''} <small>${new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></li>`).join('')}</ol>` : '<p class="muted-note">Nothing yet. Fainted Pokémon and new catches in your party are logged here while Live view is on, and shown in the Nuzlocke tracker.</p>'}<div class="row"><button class="btn" type="button" onclick="UI.go('nuzlocke')">Nuzlocke tracker</button>${ev.length ? '<button class="btn" type="button" onclick="PlayLive.clearLog()">Clear log</button>' : ''}</div></div>`;
 }
 /* Shiny hunt helper (owner's 5-hour round 2, 2026-11-26): every new opponent the game puts in battle is counted for
    this game; the chance of having met a shiny by now is shown (Gen III odds 1 in 8192); a shiny opponent pauses the
    game at once, with a toast and a buzz, so it can't be run from by accident. Kept per game in this browser. */
 const HK = () => 'pssl-hunt-' + (P.game ? P.game.id : '');
 const hload = () => { try { return JSON.parse(localStorage.getItem(HK()) || '') || { n: 0, shinies: [] }; } catch { return { n: 0, shinies: [] }; } };
 const hsave = v => { try { localStorage.setItem(HK(), JSON.stringify(v)); } catch {} };
 // Battle helper (5-hour loop, round 21; research round 20): the opponent's types and what it's weak to (from this game's
 // own data, so hacks' changed types are right), and, in the official Gen III games, whether you've caught its kind before
 // (the Pokédex "owned" flags in the game's save, read once per new opponent; the dupes clause in Nuzlockes).
 const DEX = { pid: -1, state: '' };
 async function caughtCheck(foe) {
  const id = foe.pid >>> 0; if (DEX.pid === id) return; DEX.pid = id; DEX.state = '';
  try {
   const nat = globalThis.Gen3Compat ? Gen3Compat.internalToNational(foe.species) : 0; if (!nat) return;
   const r = await PlayPage._cmd('getSave'); const b = r && r.save && new Uint8Array(r.save); if (!b || !globalThis.SaveSniff) return;
   if (SaveSniff.identify(b).family !== 'vanilla-gen3') return; // hacks keep their Pokédex elsewhere
   let best = -1, cnt = -1; for (let s = 0; s < 28; s++) { const o = s * 0x1000; if (o + 0x1000 > b.length) break; const sec = b[o + 0xFF4] | b[o + 0xFF5] << 8, sig = (b[o + 0xFF8] | b[o + 0xFF9] << 8 | b[o + 0xFFA] << 16 | b[o + 0xFFB] << 24) >>> 0, c = (b[o + 0xFFC] | b[o + 0xFFD] << 8 | b[o + 0xFFE] << 16 | b[o + 0xFFF] << 24) >>> 0; if (sec === 0 && sig === 0x08012025 && c > cnt) { cnt = c; best = o; } }
   if (best < 0 || DEX.pid !== id) return;
   const bit = nat - 1; DEX.state = (b[best + 0x28 + (bit >> 3)] >> (bit & 7)) & 1 ? 'caught' : 'new';
  } catch {}
 }
 // "Wild Pokémon here" (5-hour loop, round 39; research round 38): the map you're standing on, read from SaveBlock1's
 // location in RAM (FR/LG and CFRU hacks: pointer at 0x03005008; Emerald: 0x03005D8C; Ruby/Sapphire: fixed 0x02025734),
 // matched to the wild table read from your own game file. Encounter chances are the games' fixed slot odds.
 const SB1 = { FireRed: [0x03005008, 1], LeafGreen: [0x03005008, 1], Emerald: [0x03005D8C, 1], Ruby: [0x02025734, 0], Sapphire: [0x02025734, 0] };
 const ODDS = { Grass: [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1], Surfing: [60, 30, 5, 4, 1], 'Rock Smash': [60, 30, 5, 4, 1] };
 const RODS = [['Old Rod', 0, [70, 30]], ['Good Rod', 2, [60, 20, 20]], ['Super Rod', 5, [40, 40, 15, 4, 1]]];
 const WILD = { key: '', html: '' }, OWN = { at: 0, set: null, busy: false };
 function mapNow(H) {
  const c = SB1[L.baseGame]; if (!c) return null;
  const u32 = o => (H[o] | H[o + 1] << 8 | H[o + 2] << 16 | H[o + 3] << 24) >>> 0;
  let a = c[0]; if (c[1]) { a = u32(L.base + off(c[0])); if (a < 0x02000000 || a >= 0x02040000) return null; }
  const o = L.base + off(a); return { group: H[o + 4], map: H[o + 5] };
 }
 async function ownedNow() { // the Pokédex "owned" flags of the game's own save (official Gen III), refreshed each minute
  if (OWN.busy || Date.now() - OWN.at < 60000) return OWN.set; OWN.busy = true;
  try { const r = await PlayPage._cmd('getSave'); const b = r && r.save && new Uint8Array(r.save);
   if (b && globalThis.SaveSniff && SaveSniff.identify(b).family === 'vanilla-gen3') { let best = -1, cnt = -1; for (let s = 0; s < 28; s++) { const o = s * 0x1000; if (o + 0x1000 > b.length) break; const sec = b[o + 0xFF4] | b[o + 0xFF5] << 8, c = (b[o + 0xFFC] | b[o + 0xFFD] << 8 | b[o + 0xFFE] << 16 | b[o + 0xFFF] << 24) >>> 0; if (sec === 0 && c > cnt) { cnt = c; best = o; } } if (best >= 0) { const set = new Set(); for (let n = 1; n <= 386; n++) if ((b[best + 0x28 + ((n - 1) >> 3)] >> ((n - 1) & 7)) & 1) set.add(n); OWN.set = set; } }
  } catch {} OWN.at = Date.now(); OWN.busy = false; return OWN.set;
 }
 function wildHtml(H) {
  try {
   if (!L.dex || !L.dex.wild || !L.dex.wild.length) return '';
   const m = mapNow(H); if (!m) return '';
   const w = L.dex.wild.find(x => x.group === m.group && x.map === m.map);
   const own = OWN.set; ownedNow();
   const key = `${m.group}.${m.map}|${own ? own.size : -1}`; if (key === WILD.key) return WILD.html;
   let html;
   if (!w) html = `<div class="pl-wild"><h4>Wild Pokémon here</h4><p class="muted-note">No wild Pokémon on this map.</p></div>`;
   else {
    const groups = [];
    for (const a of w.areas) {
     const sets = a.kind === 'Fishing' ? RODS.map(([n, st, odds]) => [n, a.mons.slice(st, st + odds.length), odds]) : [[a.kind, a.mons, ODDS[a.kind] || []]];
     for (const [label, mons, odds] of sets) {
      const by = new Map(); mons.forEach((x, i) => { if (!x || !x.species) return; const e = by.get(x.species) || { sp: x.species, pc: 0, min: x.min, max: x.max }; e.pc += odds[i] || 0; e.min = Math.min(e.min, x.min); e.max = Math.max(e.max, x.max); by.set(x.species, e); });
      if (!by.size) continue;
      const rows = [...by.values()].sort((p, q) => q.pc - p.pc).map(e => { const nat = globalThis.Gen3Compat ? Gen3Compat.internalToNational(e.sp) : 0, img = sprite(e.sp); const tag = own && nat ? (own.has(nat) ? '<span class="pl-dexb pl-dex-c">Caught</span>' : '<span class="pl-dexb pl-dex-n">New</span>') : '';
       return `<li>${img ? `<img src="${img}" width="40" height="40" alt="">` : ''}<b>${E(name(e.sp))}</b><small>${e.pc}% · Lv. ${e.min === e.max ? e.min : e.min + '–' + e.max}</small>${tag}</li>`; }).join('');
      groups.push(`<div><h5>${E(label)}</h5><ul>${rows}</ul></div>`);
     }
    }
    html = `<div class="pl-wild"><h4>Wild Pokémon here <small>${E(w.name)}</small></h4><div class="pl-wild-g">${groups.join('')}</div>${own ? '' : '<p class="muted-note">Caught / New shows for the official games once the game has saved.</p>'}</div>`;
   }
   WILD.key = key; WILD.html = html; return html;
  } catch { return ''; }
 }
 // Catch chance (5-hour loop, round 56; research rounds 20 and 55): the Gen III formula (pret): odds = rate × ball/10 ×
 // (3·maxHP − 2·HP) / (3·maxHP), ×2 asleep or frozen, ×1.5 poisoned, burned or paralysed; caught outright above 254,
 // otherwise four shake checks of 1048560 / √√(16711680 / odds) out of 65536. Shown with the hidden stats switch.
 function catchHtml(foe) {
  if (!showHidden() || !foe || !foe.maxHp || !L.dex) return '';
  const rate = (L.dex.species[foe.species - 1] || {}).catchRate; if (!rate) return '';
  const st = foe.status >>> 0, mult = (st & 7) || (st & 0x20) ? 2 : (st & 0xD8) ? 1.5 : 1;
  const pct = ball => { let o = Math.floor(Math.floor(rate * ball / 10) * (foe.maxHp * 3 - foe.hp * 2) / (3 * foe.maxHp)); o = Math.floor(o * mult); if (o > 254) return 100; if (o <= 0) return 0; const s = Math.floor(1048560 / Math.floor(Math.sqrt(Math.floor(Math.sqrt(Math.floor(16711680 / o)))))); return Math.min(100, Math.pow(s / 65536, 4) * 100); };
  const f = v => v >= 99.95 ? '100%' : v < 0.1 ? '<0.1%' : v.toFixed(v < 10 ? 1 : 0) + '%';
  return `<p class="pl-foeinfo"><span>Catch chance (wild): Poké Ball <b>${f(pct(10))}</b> · Great <b>${f(pct(15))}</b> · Ultra <b>${f(pct(20))}</b></span></p>`;
 }
 function foeInfo(foe) {
  if (!foe || !L.dex || !globalThis.RomDexTools) return '';
  let types = [], weak = []; try { RomDexTools.use({ S: { dex: L.dex }, sp: id => L.dex.species[id - 1] || {}, mv: id => L.dex.moves[id - 1] || {}, img: () => '', typeChip: t => t, real: () => true, render: () => {} }); types = (L.dex.species[foe.species - 1] || {}).types || []; weak = types.length ? RomDexTools._types().filter(t => RomDexTools._eff(t, types) > 1) : []; } catch {}
  const badge = DEX.state === 'caught' ? '<span class="pl-dexb pl-dex-c">Caught before</span>' : DEX.state === 'new' ? '<span class="pl-dexb pl-dex-n">New: not caught yet</span>' : '';
  return types.length || badge ? `<p class="pl-foeinfo">${badge}${types.length ? `<span>Type: <b>${types.map(E).join(' / ')}</b></span>` : ''}${weak.length ? `<span>Weak to: ${weak.map(E).join(', ')}</span>` : ''}</p>` : '';
 }
 function hunt(foe) {
  if (!foe) return; const id = foe.pid >>> 0; if (L.lastFoe === id) return; L.lastFoe = id;
  if (L.huntPrimed === undefined) { L.huntPrimed = true; return; } // the battle already on screen when Live view starts isn't new
  const h = hload(); h.n++;
  if (foe.shiny) {
   h.shinies.push({ species: foe.species, name: name(foe.species), at: Date.now(), after: h.n });
   try { PlayPage.pause && !P.paused && PlayPage.pause(); } catch {}
   try { if (navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate([120, 60, 120]); } catch {}
   try { UI.toast(`★ A shiny ${name(foe.species)}! The game is paused so you don’t run by accident (after ${h.n} encounters).`); } catch {}
   h.n = 0;
  }
  hsave(h);
 }
 /* Stream overlay (round 4, 2026-11-26): overlay.html, opened from here, shows the party with HP, the shiny count and
    deaths, live, through a BroadcastChannel (same browser). Capture that window in OBS. */
 let bc = null; try { bc = new BroadcastChannel('pep-live'); } catch {}
 function broadcast(party, foe) {
  if (!bc) return; const h = hload(), key = logKey(), ev = globalThis.RunLog && key ? RunLog.get(key) : [];
  bc.postMessage({ game: P.game ? (globalThis.PlaySlots ? PlaySlots.displayName(P.game) : P.game.title) : '', at: Date.now(),
   party: party.map(m => m.ready || ({ name: name(m.species), level: m.level, hp: m.hp, maxHp: m.maxHp, img: sprite(m.species), shiny: !!m.shiny })),
   foe: foe ? { name: name(foe.species), level: foe.level, hp: foe.hp, maxHp: foe.maxHp, img: sprite(foe.species), shiny: !!foe.shiny } : null,
   hunt: { n: h.n, odds: 1 - Math.pow(8191 / 8192, h.n), shinies: h.shinies.length }, deaths: ev.filter(e => e.kind === 'fainted').length });
 }
 function huntHtml() {
  const h = hload(), odds = 1 - Math.pow(8191 / 8192, h.n);
  return `<div class="pl-hunt"><h4>Shiny hunt <small>${h.n} encounter${h.n === 1 ? '' : 's'} since the last shiny · ${(odds * 100).toFixed(1)}% chance you’d have met one by now</small></h4>${h.shinies.length ? `<p class="muted-note">Shinies found: ${h.shinies.slice(-5).map(x => `★ ${E(x.name)} (after ${x.after})`).join(', ')}</p>` : ''}<button class="btn" type="button" onclick="PlayLive.huntReset()">Start counting again</button> <button class="btn" type="button" onclick="window.open('overlay.html?w=all&bg=green','pepOverlay','width=420,height=560')" title="A small window with your party, HP, shiny count and deaths, updating live. In OBS: Window Capture of it, then a Chroma Key on the green.">Stream overlay ↗</button></div>`;
 }
 function readParty(H, addr, n) { const out = []; for (let i = 0; i < n; i++) { const o = L.base + off(addr) + i * 100; const m = decode(H.subarray(o, o + 100)); if (m) out.push(m); } return out; }
 function tick() {
  const host = document.getElementById('playLive'); if (!host || !L.on) return;
  const H = heap(); if (!H || L.base < 0) return;
  const [pa, ea] = ADDR[L.baseGame];
  const party = readParty(H, pa, 6), enemy = readParty(H, ea, 6);
  try { watch(party); } catch {}
  try { hunt(enemy[0]); } catch {}
  try { if (enemy[0]) caughtCheck(enemy[0]); } catch {}
  let hits = '';
  const foe = enemy[0];
  if (foe && party[0] && globalThis.RomDexTools) {
   const me = party[0];
   const A = { s: me.species, level: me.level, iv: 31, ev: [0, 0, 0, 0, 0, 0], nature: 0 }, D = { s: foe.species, level: foe.level, iv: 15, ev: [0, 0, 0, 0, 0, 0], nature: 0 };
   const ctx = { S: { dex: L.dex }, sp: id => L.dex.species[id - 1] || {}, mv: id => L.dex.moves[id - 1] || {}, img: () => '', typeChip: t => t, real: () => true, render: () => {} };
   RomDexTools.use(ctx);
   hits = me.moves.filter(Boolean).map(id => { const r = RomDexTools._damage(A, D, id, false); if (!r) return `<li>${E(mname(id))}: no fixed damage</li>`; const hp = foe.maxHp || r.hp; return `<li>${E(mname(id))}: ${r.min}–${r.max} (${Math.round(r.min / hp * 100)}–${Math.round(r.max / hp * 100)}% of its HP)${r.e > 1 ? ' · super effective' : r.e === 0 ? ' · no effect' : r.e < 1 ? ' · not very effective' : ''}</li>`; }).join('');
  }
  const html = `<label class="pl-hidsw"><input type="checkbox" ${showHidden() ? 'checked' : ''} onchange="PlayLive.hidden(this.checked)"> Show hidden stats (IVs, EVs, nature, catch chance) — spoilers for challenge runs</label><div class="pl-live-grid"><div><h4>Your party</h4>${party.map(monCard).join('') || '<p class="muted-note">No party yet.</p>'}</div>
   <div><h4>Last opponent</h4>${enemy.length ? enemy.map(monCard).join('') + foeInfo(foe) + catchHtml(foe) : '<p class="muted-note">None yet: start a battle.</p>'}${hits ? `<h4>Your ${E(name(party[0].species))} against ${E(name(foe.species))}</h4><ul class="pl-hits">${hits}</ul><p class="muted-note">Estimate: your stats as read from the game would differ slightly; abilities, items and weather aren’t counted.</p>` : ''}</div></div>${wildHtml(H)}`;
  try { broadcast(party, foe); } catch {}
  const full = html + huntHtml() + logHtml();
  if (full !== L.last) { host.innerHTML = full; L.last = full; }
 }
 /* Game Boy / Game Boy Color (5-hour loop, round 41; research round 40): the party block in RAM is laid out like the one
    in the save (count, species list, members, OT names, nicknames), so it's found by searching memory for the save's
    party bytes. Shows the team with levels and HP, live. Gen I members are 44 bytes (level +0x21, HP +1, max HP +0x22),
    Gen II 48 (level +0x1F, HP +0x22, max HP +0x24); numbers are big-endian. */
 const GB = { on: false, at: -1, gen: 0, size: 0, intl: true, nat: new Map() };
 const be = (H, o) => H[o] << 8 | H[o + 1];
 async function startGB(g) {
  L.msg = 'Reading your game…'; paint();
  const r = await PlayPage._cmd('getSave'); const sv = r && r.save && new Uint8Array(r.save);
  if (!sv) { L.msg = 'Live view starts once the game has saved (use Save in the game’s menu).'; return paint(); }
  const g1 = globalThis.Gen1Inspect && Gen1Inspect.profile(sv), g2 = !g1 && globalThis.Gen2Inspect && Gen2Inspect.profile(sv);
  if (!g1 && !g2) { L.msg = 'Live view starts once the game has saved (use Save in the game’s menu).'; return paint(); }
  const gen = g1 ? 1 : 2, size = gen === 1 ? 44 : 48, offs = gen === 1 ? [0x2f2c, 0x2ed5] : [0x2865, 0x288a, 0x281a, 0x283e, 0x28cc];
  const o = offs.find(x => sv[x] >= 1 && sv[x] <= 6 && sv[x + 1 + sv[x]] === 0xFF); if (o == null) { L.msg = 'No team found in the save yet.'; return paint(); }
  const nat = new Map(); try { const p = (gen === 1 ? Gen1Inspect : Gen2Inspect).parse(sv).party || []; p.forEach((m, i) => { if (m && m.nationalId) nat.set(sv[o + 1 + i], m.nationalId); }); } catch {}
  const pat = sv.subarray(o, o + 8 + size), H = heap(); if (!H) { L.msg = 'The emulator isn’t ready.'; return paint(); }
  // the save file itself also sits in the emulator's memory: skip that copy (its bytes around the match equal the save's), keep the game's own RAM
  const isSram = i => { const z = i - o; if (z < 0 || z + 0x2000 > H.length) return false; for (let k = 0x2000; k < 0x2040; k++) if (H[z + k] !== sv[k]) return false; return true; };
  let at = -1; for (let i = 0; i + pat.length <= H.length; i++) { if (H[i] !== pat[0] || H[i + 1] !== pat[1]) continue; let ok = true; for (let k = 2; k < 8 + Math.min(16, size); k++) if (H[i + k] !== pat[k]) { ok = false; break; } if (ok && !isSram(i)) { at = i; break; } }
  if (at < 0) { L.msg = 'Your team wasn’t found in the game’s memory yet: load your save in the game (Continue), then turn Live view on again.'; return paint(); }
  Object.assign(GB, { on: true, at, gen, size, intl: o === 0x2f2c || o === 0x2865 || o === 0x288a, nat });
  L.on = true; L.msg = ''; paint(); clearInterval(L.timer); L.timer = setInterval(() => { if (!P.frame || !L.on) { clearInterval(L.timer); GB.on = false; return; } tickGB(); }, 1000); tickGB();
 }
 function tickGB() {
  const host = document.getElementById('playLive'), H = heap(); if (!host || !H || !GB.on) return;
  const n = Math.min(6, H[GB.at]), team = [];
  for (let i = 0; i < n; i++) {
   const m = GB.at + 8 + i * GB.size, sp = H[GB.at + 1 + i], nat = GB.gen === 2 ? sp : (GB.nat.get(sp) || 0);
   const lv = GB.gen === 1 ? H[m + 0x21] : H[m + 0x1F], hp = GB.gen === 1 ? be(H, m + 1) : be(H, m + 0x22), max = GB.gen === 1 ? be(H, m + 0x22) : be(H, m + 0x24);
   let nick = ''; if (GB.intl) { try { const no = GB.at + 8 + 6 * GB.size + 66 + i * 11; nick = (GB.gen === 1 ? Gen1Inspect : Gen2Inspect).decodeName(H.subarray(no, no + 11)); } catch {} }
   if (GB.gen === 2 && sp === 0xFD) { team.push({ nat: 0, nm: 'Egg', nick: '', lv, hp, max }); continue; }
   const nm = (globalThis.CardNames && CardNames.species[nat]) || nick || `#${nat || sp}`;
   team.push({ nat, nm, nick, lv, hp, max });
  }
  const card = t => { let img = ''; try { if (t.nat && typeof spriteUrl === 'function') img = spriteUrl({ species: (CardNames.species[t.nat] || '') }, true); } catch {} return `<div class="pl-mon">${img ? `<img src="${img}" width="56" height="56" alt="" style="image-rendering:pixelated">` : ''}<div><b>${E(t.nick && t.nick.toUpperCase() !== String(t.nm).toUpperCase() ? `${t.nick} (${t.nm})` : t.nm)}</b> <small>Lv. ${t.lv}</small>${hpBar({ hp: t.hp, maxHp: t.max })}</div></div>`; };
  const html = `<div class="pl-live-grid"><div><h4>Your party</h4>${team.map(card).join('') || '<p class="muted-note">No party yet.</p>'}</div><div><p class="muted-note">Game Boy games show your team live. The opponent, shiny counter and wild list are for Game Boy Advance games for now.</p><button class="btn" type="button" onclick="window.open('overlay.html?w=party&amp;bg=green','pepOverlay','width=420,height=560')">Stream overlay ↗</button></div></div>`;
  try { broadcast(team.map(t => ({ ready: { name: t.nick && t.nick.toUpperCase() !== String(t.nm).toUpperCase() ? `${t.nick} (${t.nm})` : t.nm, level: t.lv, hp: t.hp, maxHp: t.max, img: (() => { try { return t.nat && t.nm !== 'Egg' ? spriteUrl({ species: t.nm, shiny: !!t.shiny }, true) : ''; } catch { return ''; } })(), shiny: !!t.shiny } })), null); } catch {}
  if (html !== L.last) { L.last = html; host.innerHTML = html; }
 }
 /* DS (5-hour loop, round 47; research round 46): Gen IV/V party records in RAM are encrypted exactly like the save's, so
    the first one is found by matching the save's copy. Each second: species and nickname from the site's Gen IV/V record
    decoder; level, HP and max HP from the battle block (+0x8C, +0x8E, +0x90), unscrambled with the PID-seeded generator. */
 const DS = { on: false, at: -1, size: 0, mod: null };
 function battle45(r) {
  let x = (r[0] | r[1] << 8 | r[2] << 16 | r[3] << 24) >>> 0; const w = {};
  for (let o = 0x88; o <= 0x90; o += 2) { x = (Math.imul(x, 0x41C64E6D) + 0x6073) >>> 0; w[o] = ((r[o] | r[o + 1] << 8) ^ (x >>> 16)) & 0xFFFF; }
  return { level: w[0x8C] & 0xFF, hp: w[0x8E], max: w[0x90] };
 }
 async function startDS() {
  L.msg = 'Reading your game…'; paint();
  const r = await PlayPage._cmd('getSave'); const sv = r && r.save && new Uint8Array(r.save);
  let rec = -1, size = 0, mod = null;
  try { const p4 = sv && globalThis.Gen4Inspect && Gen4Inspect.profile(sv); if (p4 && p4.party) { rec = p4.general.base + p4.party; size = 236; mod = Gen4Inspect; } } catch {}
  if (rec < 0) try { const p5 = sv && globalThis.Gen5Inspect && Gen5Inspect.profile(sv); if (p5) { rec = (p5.base || 0) + 0x18E04 + 4; size = 220; mod = Gen5Inspect; } } catch {}
  if (rec < 0 || !sv[rec - 4]) { L.msg = 'Live view starts once the game has saved with a team (use Save in the game’s menu).'; return paint(); }
  const H = heap(); if (!H) { L.msg = 'The emulator isn’t ready.'; return paint(); }
  // copies of the save file sit in memory too and match everywhere around the party; the game's own RAM differs nearby
  // (play time and other running state), so a match whose surroundings equal the save byte for byte is skipped
  const pat = sv.subarray(rec, rec + 64), sameAs = (i, base) => { for (let k = -0x400; k < 0x1000; k++) { const a = i + k, c = base + k; if (a < 0 || a >= H.length || c < 0 || c >= sv.length) continue; if (H[a] !== sv[c]) return false; } return true; }, isSave = i => [rec, rec - 0x40000, rec + 0x40000, rec - 0x26000, rec + 0x26000].some(base => base >= 0 && base < sv.length && sameAs(i, base)) || H.subarray(i - 0x80, i).every((v, k) => v === 0xFF);
  // the DS's 4 MB main RAM: where the game's ARM9 program was loaded (the copy of it not preceded by the ROM's own bytes)
  let lo = 0, hi = H.length;
  try { const rom = new Uint8Array(await P.game.blob.arrayBuffer()), u = o => (rom[o] | rom[o + 1] << 8 | rom[o + 2] << 16 | rom[o + 3] << 24) >>> 0, o9 = u(0x20), ram9 = u(0x28);
   if (o9 > 64 && ram9 >= 0x02000000 && ram9 < 0x02400000) { const q = rom.subarray(o9, o9 + 64);
    for (let i = 64; i + 64 <= H.length; i++) { if (H[i] !== q[0] || H[i + 1] !== q[1] || H[i + 2] !== q[2] || H[i + 3] !== q[3]) continue; let ok = true; for (let k = 4; k < 64; k++) if (H[i + k] !== q[k]) { ok = false; break; } if (!ok) continue; let romCopy = true; for (let k = 1; k <= 32; k++) if (H[i - k] !== rom[o9 - k]) { romCopy = false; break; } if (romCopy) continue; lo = i - (ram9 - 0x02000000); hi = lo + 0x400000; break; } } } catch {}
  let at = -1; for (let i = Math.max(0, lo); i + 64 <= Math.min(hi, H.length); i++) { if (H[i] !== pat[0] || H[i + 1] !== pat[1] || H[i + 2] !== pat[2] || H[i + 3] !== pat[3]) continue; let ok = true; for (let k = 4; k < 64; k++) if (H[i + k] !== pat[k]) { ok = false; break; } if (ok && !isSave(i)) { at = i; break; } }
  if (at < 0) { L.msg = 'Your team wasn’t found in the game’s memory yet: load your save in the game (Continue), then turn Live view on again.'; return paint(); }
  Object.assign(DS, { on: true, at, size, mod }); L.on = true; L.msg = ''; paint();
  clearInterval(L.timer); L.timer = setInterval(() => { if (!P.frame || !L.on) { clearInterval(L.timer); DS.on = false; return; } tickDS(); }, 1000); tickDS();
 }
 function tickDS() {
  const host = document.getElementById('playLive'), H = heap(); if (!host || !H || !DS.on) return;
  const n = Math.min(6, H[DS.at - 4]), team = [];
  for (let i = 0; i < n; i++) {
   const rr = H.slice(DS.at + i * DS.size, DS.at + (i + 1) * DS.size); let m = null; try { m = DS.mod.decodeRecord(rr); } catch {}
   if (!m || !m.nationalId) continue; const b = battle45(rr);
   if (!b.level || b.level > 100 || b.max > 999 || b.hp > b.max) { const keep = (DS.prev || [])[i]; if (keep) team.push(keep); continue; } // mid-write: keep last second's reading
   const nm = (globalThis.CardNames && CardNames.species[m.nationalId]) || `#${m.nationalId}`;
   team.push({ nat: m.nationalId, nm: m.isEgg ? 'Egg' : nm, nick: m.isEgg ? '' : (m.nickname || ''), lv: b.level, hp: b.hp, max: b.max, shiny: !!m.shiny });
  }
  DS.prev = team.slice();
  const card = t => { let img = ''; try { if (t.nat && t.nm !== 'Egg' && typeof spriteUrl === 'function') img = spriteUrl({ species: t.nm, shiny: t.shiny }, true); } catch {} return `<div class="pl-mon">${img ? `<img src="${img}" width="56" height="56" alt="" style="image-rendering:pixelated">` : ''}<div><b>${E(t.nick && t.nick.toUpperCase() !== String(t.nm).toUpperCase() ? `${t.nick} (${t.nm})` : t.nm)}</b> <small>Lv. ${t.lv}</small>${hpBar({ hp: t.hp, maxHp: t.max })}</div></div>`; };
  const html = `<div class="pl-live-grid"><div><h4>Your party</h4>${team.map(card).join('') || '<p class="muted-note">No party yet.</p>'}</div><div><p class="muted-note">DS games show your team live. The opponent, shiny counter and wild list are for Game Boy Advance games for now.</p><button class="btn" type="button" onclick="window.open('overlay.html?w=party&amp;bg=green','pepOverlay','width=420,height=560')">Stream overlay ↗</button></div></div>`;
  try { broadcast(team.map(t => ({ ready: { name: t.nick && t.nick.toUpperCase() !== String(t.nm).toUpperCase() ? `${t.nick} (${t.nm})` : t.nm, level: t.lv, hp: t.hp, maxHp: t.max, img: (() => { try { return t.nat && t.nm !== 'Egg' ? spriteUrl({ species: t.nm, shiny: !!t.shiny }, true) : ''; } catch { return ''; } })(), shiny: !!t.shiny } })), null); } catch {}
  if (html !== L.last) { L.last = html; host.innerHTML = html; }
 }
 async function start() {
  const g = P.game; if (g && (g.system === 'gb' || g.system === 'gbc')) return startGB(g);
  if (g && g.system === 'nds') return startDS();
  if (!g || g.system !== 'gba') { L.msg = 'Live view works with Game Boy, Game Boy Color, Game Boy Advance and DS Pokémon games.'; return paint(); }
  L.msg = 'Reading your game…'; paint();
  try {
   const dex = await ensureDex(); const base = dex.game.base;
   if (!ADDR[base]) { L.msg = `Live view isn’t available for games built on Pokémon ${base} yet (Ruby, Sapphire, FireRed, LeafGreen, Emerald and hacks built on them are).`; L.on = false; return paint(); }
   const f = await findBase(base); if (f.error) { L.msg = f.error; L.on = false; return paint(); }
   L.base = f.base; L.baseGame = base; L.msg = ''; L.on = true; L.seen = null; paint();
   clearInterval(L.timer); L.timer = setInterval(() => { if (!P.frame || !L.on) { clearInterval(L.timer); return; } tick(); }, 1000); tick();
  } catch (e) { L.msg = e.message || String(e); L.on = false; paint(); }
 }
 function paint() { const host = document.getElementById('playLive'); if (host && !L.on) host.innerHTML = L.msg ? `<p class="muted-note">${E(L.msg)}</p>` : ''; const b = document.getElementById('plLiveBtn'); if (b) b.textContent = L.on ? 'Live view: on' : 'Live view'; }

 // Add the Live view button and panel to the Play page while a game runs.
 const base = Views.emulation;
 Views.emulation = function (...a) {
  let h = base.apply(this, a);
  if (P.game) {
   h = h.replace('<!--pl-more-->', m => `<button class="btn" id="plLiveBtn" type="button" onclick="PlayLive.toggle()">${L.on ? 'Live view: on' : 'Live view'}</button>` + m);
   h = h.replace(/(<div id="playSlot"[^>]*><\/div>)/, `$1<div id="playLive" class="pl-live">${L.on ? L.last : L.msg ? `<p class="muted-note">${E(L.msg)}</p>` : ''}</div>`);
  }
  return h;
 };
 globalThis.PlayLive = Object.freeze({ _catch: f => catchHtml(f), hidden(on) { try { localStorage.setItem('pssl-live-hidden', on ? '1' : '0'); } catch {} L.last = ''; tick(); }, _wildFirst: () => (L.dex && L.dex.wild || []).find(w => w.areas.some(a => a.kind === 'Grass')) || null, _map: () => { const H = heap(); return H && L.base >= 0 ? mapNow(H) : null; }, _foe: f => caughtCheck(f).then(() => foeInfo(f)), huntReset() { hsave({ ...hload(), n: 0 }); L.last = ''; tick(); }, _hunt: f => hunt(f), clearLog() { const k = logKey(); if (!k || !confirm('Clear the run log for this game? Deaths and catches logged by Live view will be forgotten.')) return; RunLog.clear(k); L.last = ''; tick(); }, toggle() { if (L.on) { L.on = false; L.msg = ''; clearInterval(L.timer); L.last = ''; paint(); } else start(); }, _L: L, _decode: decode, _findBase: b => findBase(b), _watch: party => watch(party) });
 const st = document.createElement('style');
 st.textContent = `.pl-hid{display:block;color:#fbbf24;font-size:12px}.pl-hidsw{display:flex;gap:6px;align-items:center;font-size:12px;opacity:.85;margin-bottom:6px}.pl-wild{margin-top:10px}.pl-wild h4 small{font-weight:600;opacity:.75}.pl-wild-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.pl-wild h5{margin:4px 0;font:800 12px system-ui;letter-spacing:.06em;text-transform:uppercase;opacity:.8}.pl-wild ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}.pl-wild li{display:flex;align-items:center;gap:8px;padding:2px 6px;border-radius:8px;background:rgba(255,255,255,.04)}.pl-wild li img{image-rendering:pixelated}.pl-wild li small{opacity:.75;margin-left:auto}.pl-foeinfo{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:6px 0;font-size:13px}.pl-dexb{font:800 11px system-ui;padding:2px 8px;border-radius:999px}.pl-dex-c{background:rgba(148,163,184,.25)}.pl-dex-n{background:#22c55e;color:#04210f}.pl-live{margin-top:6px}.pl-live-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}.pl-live h4{margin:6px 0}
.pl-mon{display:flex;gap:8px;align-items:center;border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:6px;margin:4px 0}.pl-mon img{image-rendering:pixelated}.pl-mon small{display:block;color:var(--th-muted);font-size:12px}
.pl-hp{display:block;height:6px;border-radius:3px;background:rgba(255,255,255,.12);margin:3px 0;overflow:hidden;width:140px}.pl-hp i{display:block;height:100%}.pl-hits{margin:4px 0 0 18px;font-size:13px}
.pl-log{margin-top:10px;border-top:1px solid rgba(255,255,255,.1);padding-top:6px}.pl-log h4 small{font-weight:400;color:var(--th-muted);margin-left:6px}.pl-log ol{margin:4px 0 6px 18px;font-size:13px}.pl-log li small{color:var(--th-muted)}.pl-ev-fainted b{color:#ff9a8a}.pl-ev-caught b,.pl-ev-hatched b{color:#86efac}`;
 document.head.appendChild(st);
})();
