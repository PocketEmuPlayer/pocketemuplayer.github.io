/* romdex-tools.js — Team builder, damage calculator and compare for the Game Pokédex (romdex.js), using the open game's own
 * data: its Pokémon, base stats, moves (power, type, physical/special) and trainers. Type matchups come from the game's own
 * chart for the original games; expanded engines (Radical Red, Unbound ...) use the modern chart with Fairy, as they do.
 * Damage follows the Gen III formula (expanded games: critical hits x1.5 as in Gen VI+); abilities, items and weather
 * aren't counted, and the page says so.
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const NATURES = ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky'];
 const STAT = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD'];
 const T = { team: [], calc: { a: { s: 0, level: 50, nature: 0, ev: [0, 0, 0, 0, 0, 0], iv: 31, move: 0 }, d: { s: 0, level: 50, nature: 0, ev: [0, 0, 0, 0, 0, 0], iv: 31 }, crit: false, from: '' }, cmp: { a: 0, b: 0 }, key: '' };
 let X = null; // context from romdex.js: { S, sp, mv, img, typeChip, render, real }

 /* ---------- numbers ---------- */
 // Nature n raises stat floor(n/5) and lowers n%5 of [Atk, Def, Spe, SpA, SpD] (neutral when equal).
 const natMul = (n, k) => { if (!k) return 1; const up = Math.floor(n / 5) + 1, dn = n % 5 + 1; return up === dn ? 1 : k === up ? 1.1 : k === dn ? 0.9 : 1; };
 function stats(s, level, iv, ev, nature) {
  return (s.stats || [0, 0, 0, 0, 0, 0]).map((b, k) => k === 0 ? (s.name === 'Shedinja' ? 1 : Math.floor((2 * b + iv + Math.floor(ev[k] / 4)) * level / 100) + level + 10) : Math.floor((Math.floor((2 * b + iv + Math.floor(ev[k] / 4)) * level / 100) + 5) * natMul(nature, k)));
 }
 function eff(atkType, defTypes) {
  const d = X.S.dex, types = d.types;
  return defTypes.reduce((m, dt) => {
   if (d.chart) { const ai = types.indexOf(atkType), di = types.indexOf(dt); let x = 1; for (const [a, b, v] of d.chart) if (a === ai && b === di) x = v; return m * x; }
   const BD = globalThis.BattleData; const v = BD && BD.eff[atkType] ? BD.eff[atkType][dt] : 1; return m * (v ?? 1);
  }, 1);
 }
 const realTypes = () => X.S.dex.types.filter(t => t && t !== '???' && t !== '-' && !/^\s*$/.test(t) && (X.S.dex.chart || (globalThis.BattleData && BattleData.eff[t])));
 function damage(A, D, move, crit) {
  const d = X.S.dex, m = X.mv(move); if (!m.power || m.power <= 1 || m.split === 'Status') return null;
  const as = stats(X.sp(A.s), A.level, A.iv, A.ev, A.nature), ds = stats(X.sp(D.s), D.level, D.iv, D.ev, D.nature);
  const phys = m.split === 'Physical', atk = phys ? as[1] : as[4], def = phys ? ds[2] : ds[5];
  let base = Math.floor(Math.floor(Math.floor(2 * A.level / 5 + 2) * m.power * atk / def) / 50) + 2;
  if (crit) base = Math.floor(base * (d.game.expanded ? 1.5 : 2));
  if ((X.sp(A.s).types || []).includes(m.type)) base = Math.floor(base * 1.5);
  const e = eff(m.type, X.sp(D.s).types || []); base = Math.floor(base * e);
  const rolls = []; for (let r = 85; r <= 100; r++) rolls.push(e ? Math.max(1, Math.floor(base * r / 100)) : 0);
  return { min: rolls[0], max: rolls[15], hp: ds[0], e, as, ds };
 }

 /* ---------- pickers ---------- */
 const label = s => `${s.name} #${s.id}`;
 const byLabel = v => { const m = /#(\d+)\s*$/.exec(v || ''); if (m) return Number(m[1]); const n = String(v || '').trim().toLowerCase(); const s = X.S.dex.species.find(x => X.real(x) && x.name.toLowerCase() === n); return s ? s.id : 0; };
 const moveBy = v => { const n = String(v || '').trim().toLowerCase(); const m = X.S.dex.moves.find(x => x.name && x.name.toLowerCase() === n); return m ? m.id : 0; };
 const lists = () => `<datalist id="rxSpList">${X.S.dex.species.filter(X.real).map(s => `<option value="${E(label(s))}">`).join('')}</datalist><datalist id="rxMvList">${X.S.dex.moves.filter(m => m.name && m.name !== '-').map(m => `<option value="${E(m.name)}">`).join('')}</datalist>`;
 const spInput = (val, on) => `<input class="rx-in" list="rxSpList" placeholder="Pokémon" value="${val ? E(label(X.sp(val))) : ''}" onchange="${on}">`;
 const mvInput = (val, on) => `<input class="rx-in" list="rxMvList" placeholder="Move" value="${val ? E(X.mv(val).name) : ''}" onchange="${on}">`;
 const learnedBy = (id, level) => { const out = []; for (const [l, m] of X.sp(id).learn || []) if (l <= level) { const i = out.indexOf(m); if (i >= 0) out.splice(i, 1); out.push(m); } return out.slice(-4); };

 /* ---------- team builder ---------- */
 const gameKey = () => { const g = X.S.dex.game; return `pssl-rx-team:${g.code}:${g.title}:${X.S.dex.species.length}`; };
 function loadTeam() { const k = gameKey(); if (T.key === k) return; T.key = k; try { T.team = JSON.parse(localStorage.getItem(k) || '[]'); } catch { T.team = []; } }
 const saveTeam = () => { try { localStorage.setItem(T.key, JSON.stringify(T.team)); } catch {} };
 function teamView() {
  loadTeam();
  const slots = [0, 1, 2, 3, 4, 5].map(i => T.team[i] || { s: 0, level: 50, moves: [0, 0, 0, 0] });
  const rows = slots.map((m, i) => `<div class="rx-slot">${m.s ? X.img(m.s, 56) : '<span class="rx-spr rx-nospr" style="width:56px;height:56px">+</span>'}<div class="rx-slotf">
    <div class="row">${spInput(m.s, `RomDexTools.set(${i},'s',this.value)`)}<label class="rx-lv">Lv <input type="number" min="1" max="100" value="${m.level}" onchange="RomDexTools.set(${i},'level',this.value)"></label>${m.s ? `<button class="btn" type="button" onclick="RomDexTools.fill(${i})" title="The last four moves it learns by this level">Level-up moves</button><button class="btn" type="button" onclick="RomDexTools.set(${i},'s','')">Remove</button>` : ''}</div>
    ${m.s ? `<div class="row">${[0, 1, 2, 3].map(k => mvInput(m.moves[k], `RomDexTools.setMove(${i},${k},this.value)`)).join('')}</div><small>${(X.sp(m.s).types || []).map(X.typeChip).join('')}</small>` : ''}</div></div>`).join('');
  const mons = slots.filter(m => m.s);
  const types = realTypes();
  const def = mons.length ? `<div class="rx-tablewrap"><table class="rx-table rx-cov"><tr><th>Attack type</th><th>Weak</th><th>Resist</th><th>Immune</th></tr>${types.map(t => { let w = 0, r = 0, im = 0; for (const m of mons) { const e = eff(t, X.sp(m.s).types || []); if (e === 0) im++; else if (e > 1) w++; else if (e < 1) r++; } return `<tr class="${w >= 3 && r + im === 0 ? 'rx-bad' : ''}"><td>${X.typeChip(t)}</td><td>${w || ''}</td><td>${r || ''}</td><td>${im || ''}</td></tr>`; }).join('')}</table></div>` : '';
  const hits = new Set(); for (const m of mons) for (const mv of m.moves) { const x = X.mv(mv); if (!x.power || x.split === 'Status') continue; for (const t of types) if (eff(x.type, [t]) > 1) hits.add(t); }
  const off = mons.length ? `<p class="muted-note">Your moves hit these types super-effectively: ${types.filter(t => hits.has(t)).map(X.typeChip).join('') || 'none yet'}${types.some(t => !hits.has(t)) ? `<br>Not covered: ${types.filter(t => !hits.has(t)).map(X.typeChip).join('')}` : ''}</p>` : '';
  return `${lists()}<div class="card"><h3>Team builder</h3><p class="muted-note">Up to six Pokémon from this game, with its own moves and types. Saved in this browser for this game.</p>${rows}
   <div class="row"><button class="btn" type="button" onclick="RomDexTools.exportTeam()" ${mons.length ? '' : 'disabled'}>Copy as Showdown text</button>${globalThis.SaveEngine && typeof state !== 'undefined' && state ? '<button class="btn" type="button" onclick="RomDexTools.fromSave()">Use the party of the open save</button>' : ''}<button class="btn" type="button" onclick="RomDexTools.clear()" ${mons.length ? '' : 'disabled'}>Clear</button></div></div>
   ${mons.length ? `<div class="card"><h3>Weaknesses</h3><p class="muted-note">How many of your Pokémon are weak to, resist or are immune to each attack type${X.S.dex.chart ? ' (this game’s own type chart)' : ' (modern type chart, as expanded games use)'}. Red rows: three or more weak and nothing resists.</p>${def}${off}</div>` : ''}`;
 }

 /* ---------- damage calculator ---------- */
 function side(key, who) {
  const v = T.calc[key];
  return `<div class="rx-side"><h4>${who}</h4>${v.s ? X.img(v.s, 64) : ''}${spInput(v.s, `RomDexTools.calc('${key}','s',this.value)`)}
   <div class="row"><label class="rx-lv">Lv <input type="number" min="1" max="100" value="${v.level}" onchange="RomDexTools.calc('${key}','level',this.value)"></label><label class="rx-lv">IVs <input type="number" min="0" max="31" value="${v.iv}" onchange="RomDexTools.calc('${key}','iv',this.value)"></label>
   <select onchange="RomDexTools.calc('${key}','nature',this.value)" aria-label="Nature">${NATURES.map((n, i) => `<option value="${i}" ${i === v.nature ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
   <div class="rx-evs">${STAT.map((s, k) => `<label>${s} EVs <input type="number" min="0" max="255" step="4" value="${v.ev[k]}" onchange="RomDexTools.ev('${key}',${k},this.value)"></label>`).join('')}</div></div>`;
 }
 function damageView() {
  const c = T.calc, d = X.S.dex;
  const trainers = d.trainers.filter(t => t.team.length);
  let out = '';
  if (c.a.s && c.d.s) {
   const moves = c.a.move ? [c.a.move] : learnedBy(c.a.s, c.a.level);
   out = moves.map(id => { const r = damage(c.a, c.d, id, c.crit), m = X.mv(id); if (!r) return `<tr><td>${E(m.name)}</td><td colspan="3" class="muted-note">No fixed damage (status or variable-power move)</td></tr>`;
    const pmin = (r.min / r.hp * 100).toFixed(1), pmax = (r.max / r.hp * 100).toFixed(1), ko = r.e === 0 ? 'No effect' : r.min >= r.hp ? 'Guaranteed one hit' : r.max >= r.hp ? 'Chance of one hit' : (Math.ceil(r.hp / r.max) === Math.ceil(r.hp / r.min) ? `${Math.ceil(r.hp / r.max)} hits` : `${Math.ceil(r.hp / r.max)}–${Math.ceil(r.hp / r.min)} hits`);
    return `<tr><td>${E(m.name)} ${m.type ? X.typeChip(m.type) : ''}</td><td>${r.min}–${r.max} <small>(${pmin}–${pmax}%)</small></td><td>${r.e === 0 ? '×0' : r.e > 1 ? '×' + r.e + ' super effective' : r.e < 1 ? '×' + r.e : '×1'}</td><td>${ko}</td></tr>`; }).join('');
   const ds = stats(X.sp(c.d.s), c.d.level, c.d.iv, c.d.ev, c.d.nature);
   out = `<div class="rx-tablewrap"><table class="rx-table"><tr><th>Move</th><th>Damage (of ${ds[0]} HP)</th><th>Type effect</th><th>To knock out</th></tr>${out}</table></div>`;
  }
  return `${lists()}<div class="card"><h3>Damage calculator</h3><p class="muted-note">This game’s own stats, moves and ${d.chart ? 'type chart' : 'modern type chart'}. Gen III damage formula${d.game.expanded ? ' (critical hits ×1.5)' : ''}; abilities, held items and weather aren’t counted.</p>
   <div class="rx-cols">${side('a', 'Your Pokémon')}${side('d', 'Opponent')}</div>
   <div class="row"><label class="rx-lv">Move ${mvInput(c.a.move, `RomDexTools.calc('a','move',this.value)`)}</label><span class="muted-note">(empty: its last four level-up moves)</span><label class="rx-lv"><input type="checkbox" ${c.crit ? 'checked' : ''} onchange="RomDexTools.crit(this.checked)"> Critical hit</label></div>
   <div class="row"><label class="rx-lv">Opponent from a trainer: <select onchange="RomDexTools.fromTrainer(this.value)"><option value="">Choose…</option>${trainers.map(t => t.team.map((m, i) => `<option value="${t.id}:${i}" ${c.from === `${t.id}:${i}` ? 'selected' : ''}>${E((t.cls ? t.cls + ' ' : '') + t.name)} #${t.id}: ${E(X.sp(m.species).name)} Lv. ${m.level}</option>`).join('')).join('')}</select></label></div>
   ${T.team.some(m => m && m.s) ? `<div class="row"><span class="muted-note">Your team:</span>${T.team.map((m, i) => m && m.s ? `<button class="btn" type="button" onclick="RomDexTools.fromTeam(${i})">${E(X.sp(m.s).name)}</button>` : '').join('')}</div>` : ''}
   ${out}</div>`;
 }

 /* ---------- compare ---------- */
 function compareView() {
  const { a, b } = T.cmp, A = a ? X.sp(a) : null, B = b ? X.sp(b) : null;
  let body = '';
  if (A && B) {
   const row = (lab, x, y) => `<tr><td>${lab}</td><td class="${x > y ? 'rx-win' : ''}">${x}</td><td class="${y > x ? 'rx-win' : ''}">${y}</td></tr>`;
   const la = new Set((A.learn || []).map(x => x[1])), lb = new Set((B.learn || []).map(x => x[1]));
   const onlyA = [...la].filter(m => !lb.has(m)), onlyB = [...lb].filter(m => !la.has(m));
   body = `<div class="rx-tablewrap"><table class="rx-table"><tr><th></th><th>${E(A.name)}</th><th>${E(B.name)}</th></tr>
    <tr><td>Types</td><td>${(A.types || []).map(X.typeChip).join('')}</td><td>${(B.types || []).map(X.typeChip).join('')}</td></tr>
    <tr><td>Abilities</td><td>${E((A.abilities || []).join(' / '))}${A.hidden ? ' · ' + E(A.hidden) : ''}</td><td>${E((B.abilities || []).join(' / '))}${B.hidden ? ' · ' + E(B.hidden) : ''}</td></tr>
    ${STAT.map((s, k) => row(s, A.stats[k], B.stats[k])).join('')}${row('Total', A.total, B.total)}</table></div>
    <div class="rx-cols"><div><h4>Only ${E(A.name)} learns (${onlyA.length})</h4><p class="muted-note">${onlyA.map(m => E(X.mv(m).name)).join(', ') || '—'}</p></div><div><h4>Only ${E(B.name)} learns (${onlyB.length})</h4><p class="muted-note">${onlyB.map(m => E(X.mv(m).name)).join(', ') || '—'}</p></div></div>`;
  }
  return `${lists()}<div class="card"><h3>Compare</h3><div class="rx-cols"><div>${A ? X.img(a, 64) : ''}${spInput(a, "RomDexTools.cmp('a',this.value)")}</div><div>${B ? X.img(b, 64) : ''}${spInput(b, "RomDexTools.cmp('b',this.value)")}</div></div>${body}</div>`;
 }

 /* ---------- next fight: bosses, progress from the open save, level cap, matchups ---------- */
 // The open save (Gen III editor or the Unbound/Radical Red editor), its trainer flags and party. Trainer flags start at
 // flag 0x500 in FireRed/LeafGreen and Emerald (pret); flags live in SaveBlock1 at 0xEE0 (FR/LG) / 0x1270 (Emerald).
 function openSave() {
  try { if (typeof state !== 'undefined' && state && state.raw) return { bytes: SaveEngine.emulatorSave(state), name: state.filename || 'save' }; } catch {}
  try { if (globalThis.Gen3Editor && Gen3Editor.active) return { bytes: Gen3Editor._test.build(), name: Gen3Editor.name }; } catch {}
  return null;
 }
 const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
 function block1(bytes, expanded) {
  let best = -1, cnt = -1;
  for (let s = 0; s < 28; s++) { const o = s * 0x1000; if (o + 0x1000 > bytes.length) break; const sig = u32(bytes, o + 0xFF8); if (u16(bytes, o + 0xFF4) === 0 && (sig === 0x08012025 || sig === 0x01121999) && u32(bytes, o + 0xFFC) > cnt) { cnt = u32(bytes, o + 0xFFC); best = s; } }
  if (best < 0) return null;
  const slot = Math.floor(best / 14) * 14, sec = {}; for (let k = 0; k < 14; k++) sec[u16(bytes, (slot + k) * 0x1000 + 0xFF4)] = (slot + k) * 0x1000;
  const chunk = expanded ? 0xFF0 : 0xF80, out = new Uint8Array(chunk * 4);
  for (let id = 1; id <= 4; id++) if (sec[id] != null) out.set(bytes.subarray(sec[id], sec[id] + chunk), (id - 1) * chunk);
  return out;
 }
 function progress() {
  const d = X.S.dex, base = d.game.base, sv = openSave(); if (!sv || d.gen === 2) return null;
  const isE = /Emerald/.test(base), sb1 = block1(sv.bytes, d.game.expanded); if (!sb1) return null;
  const flagBase = isE ? 0x1270 : 0xEE0, flag = n => !!(sb1[flagBase + (n >> 3)] >> (n & 7) & 1);
  // Gym badges (FR/LG 0x820+, Emerald 0x867+) and "game cleared" (FR/LG 0x82C, Emerald 0x864) back up the trainer flags.
  const badges = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => flag((isE ? 0x867 : 0x820) + i)).length, cleared = flag(isE ? 0x864 : 0x82C);
  const beaten = id => flag(0x500 + id);
  const cOff = isE ? 0x234 : 0x34, pOff = isE ? 0x238 : 0x38, party = [];
  for (let i = 0; i < Math.min(6, sb1[cOff]); i++) { const m = globalThis.PlayLive ? PlayLive._decode(sb1.subarray(pOff + i * 100, pOff + i * 100 + 100)) : null; if (m) party.push(m); }
  return { name: sv.name, beaten, party, badges, cleared };
 }
 const BOSS = /leader|elite|champion/i;
 // Bosses: gym leaders, Elite Four and Champions, in order of their strongest Pokémon. Placeholder trainers left in the game
 // (FireRed keeps unused Ruby/Sapphire entries that all share one tiny team) are dropped; a leader met again later is a rematch.
 function bosses() {
  const sig = t => t.team.map(m => m.species + ':' + m.level).join(','), count = new Map();
  for (const t of X.S.dex.trainers) count.set(sig(t), (count.get(sig(t)) || 0) + 1);
  const list = X.S.dex.trainers.filter(t => BOSS.test(t.cls) && t.team.length && count.get(sig(t)) < 8).map(t => ({ t, ace: Math.max(...t.team.map(m => m.level)) })).sort((a, b) => a.ace - b.ace || a.t.id - b.t.id);
  const seen = new Set(); for (const b of list) { const k = b.t.cls + '|' + b.t.name; b.rematch = seen.has(k); seen.add(k); b.gym = /leader/i.test(b.t.cls) && !/aqua|magma|rocket/i.test(b.t.cls); }
  // The main path: each base game's own gym leaders in badge order (pret trainer numbers), kept by hacks built on them.
  const GYMS = /FireRed|LeafGreen/.test(X.S.dex.game.base) ? [414, 415, 416, 417, 418, 420, 419, 350] : [265, 266, 267, 268, 269, 270, 271, 272];
  const main = GYMS.map(id => list.find(b => b.t.id === id && b.gym));
  for (const b of list) { b.gymNo = 0; b.main = false; }
  if (main.every(Boolean)) main.forEach((b, i) => { b.gymNo = i + 1; b.main = true; b.rematch = false; });
  else { let g = 0; for (const b of list) if (b.gym && !b.rematch) { b.gymNo = ++g; b.main = true; } }
  for (const b of list) if (!b.gym && !b.rematch && /elite|champion/i.test(b.t.cls)) b.main = true;
  for (const b of list) if (/champion/i.test(b.t.cls)) b.main = true; // a Champion per starter: all on the main path
  return list;
 }
 function runView() {
  const d = X.S.dex;
  const list = bosses(), pr0 = progress();
  const pr = pr0 && { ...pr0, beaten: id => { const b = list.find(x => x.t.id === id); return pr0.beaten(id) || (!!b && ((b.gymNo && b.gymNo <= pr0.badges) || (pr0.cleared && !b.gym))); } };
  // Next: the first gym not yet beaten (badge order), then the Elite Four and Champion; optional bosses never come first.
  const gyms = list.filter(b => b.gymNo).sort((a, b) => a.gymNo - b.gymNo);
  const next = pr ? (gyms.find(b => !pr.beaten(b.t.id)) || list.find(b => b.main && !b.gym && !pr.beaten(b.t.id)) || null) : null;
  let head = '';
  if (!pr && d.gen === 2) head = `<p class="muted-note">Every boss in the game, in the order of their strongest Pokémon. Your progress isn’t read from Game Boy Color saves yet, so beaten bosses aren’t marked.</p>`;
  else if (!pr) head = `<p class="muted-note">Open your save for this game (Load a save, or Play → Edit my save) and this page marks the bosses you’ve beaten, finds your next fight and its level cap, and matches your party against it.</p>`;
  else if (!next) head = `<p><b>Every boss in this list is beaten.</b> (${E(pr.name)})</p>`;
  else {
   const party = pr.party, foes = next.t.team;
   const cell = (me, foe) => { let best = null; for (const id of me.moves.filter(Boolean)) { const r = damage({ s: me.species, level: me.level, iv: 31, ev: [0, 0, 0, 0, 0, 0], nature: 0 }, { s: foe.species, level: foe.level, iv: foe.iv ?? 0, ev: [0, 0, 0, 0, 0, 0], nature: 0 }, id, false); if (r && (!best || r.max > best.r.max)) best = { r, id }; } if (!best) return '<td class="muted-note">—</td>'; const p = Math.round(best.r.max / best.r.hp * 100); return `<td class="${p >= 100 ? 'rx-win' : p < 34 ? 'rx-weak' : ''}">${E(X.mv(best.id).name)}<small>${Math.round(best.r.min / best.r.hp * 100)}–${p}%</small></td>`; };
   const top = party.length ? Math.max(...party.map(m => m.level)) : 0;
   head = `<div class="rx-next"><div><small class="muted-note">Your next fight (from ${E(pr.name)}: ${pr.badges} badge${pr.badges === 1 ? '' : 's'}${pr.cleared ? ', game cleared' : ''})</small><h3>${E((next.t.cls ? next.t.cls + ' ' : '') + next.t.name)}</h3><p>Level cap: <b>Lv. ${next.ace}</b> (their strongest Pokémon)${top ? ` · your highest: Lv. ${top}${top > next.ace ? ' <b class="rx-weak">over the cap</b>' : ''}` : ''}</p></div>
    <div class="rx-team">${foes.map(m => `<div class="rx-mon">${X.img(m.species, 48)}<div><b>${E(X.sp(m.species).name)}</b> Lv. ${m.level}${m.moves ? `<small>${m.moves.map(x => E(X.mv(x).name)).join(' · ')}</small>` : ''}</div></div>`).join('')}</div>
    <div class="row"><button class="btn primary" type="button" onclick="RomDexTools.fight(${next.t.id})">Open in the damage calc</button></div></div>
    ${party.length ? `<h4>Your party against them (best move, share of their HP per hit)</h4><div class="rx-tablewrap"><table class="rx-table rx-mx"><tr><th></th>${foes.map(f => `<th>${X.img(f.species, 32)}${E(X.sp(f.species).name)}</th>`).join('')}</tr>${party.map(me => `<tr><th>${X.img(me.species, 32)}${E(X.sp(me.species).name)} <small>Lv. ${me.level}</small></th>${foes.map(f => cell(me, f)).join('')}</tr>`).join('')}</table></div><p class="muted-note">Green: can knock it out in one hit. Estimates: abilities, items and weather aren’t counted.</p>` : ''}`;
  }
  return `<div class="card"><h3>Next fight</h3>${head}<h4>Bosses in order of level</h4><div class="rx-list">${list.map(b => `<button type="button" class="rx-row${next && b.t.id === next.t.id ? ' rx-cur' : ''}" onclick="RomDexPage.pickTrainer(${b.t.id})"><span><b>${pr && pr.beaten(b.t.id) ? '✓ ' : ''}${E((b.t.cls ? b.t.cls + ' ' : '') + b.t.name)}</b><small>#${b.t.id} · up to Lv. ${b.ace}${b.gymNo ? ` · gym ${b.gymNo}` : ''}${b.rematch ? ' · rematch' : !b.main ? ' · optional' : ''}${pr && pr.beaten(b.t.id) ? ' · beaten' : ''}</small></span><span class="rx-mini">${b.t.team.map(m => X.img(m.species, 32)).join('')}</span></button>`).join('')}</div></div>`;
 }

 const num = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
 globalThis.RomDexTools = Object.freeze({
  tabs: [['run', 'Next fight'], ['team', 'Team builder'], ['damage', 'Damage calc'], ['compare', 'Compare']],
  has: k => k === 'run' || k === 'team' || k === 'damage' || k === 'compare',
  use(ctx) { X = ctx; }, // another page (Play's Live view) borrowing the damage numbers
  view(k, ctx) { X = ctx; return k === 'run' ? runView() : k === 'team' ? teamView() : k === 'damage' ? damageView() : compareView(); },
  set(i, f, v) { loadTeam(); const m = T.team[i] || (T.team[i] = { s: 0, level: 50, moves: [0, 0, 0, 0] }); if (f === 's') { m.s = byLabel(v); if (m.s && !m.moves.some(Boolean)) m.moves = [...learnedBy(m.s, m.level), 0, 0, 0, 0].slice(0, 4); if (!m.s) T.team[i] = null; } else if (f === 'level') m.level = num(v, 1, 100, 50); saveTeam(); X.render(); },
  setMove(i, k, v) { const m = T.team[i]; if (!m) return; m.moves[k] = moveBy(v); saveTeam(); X.render(); },
  fill(i) { const m = T.team[i]; if (!m) return; m.moves = [...learnedBy(m.s, m.level), 0, 0, 0, 0].slice(0, 4); saveTeam(); X.render(); },
  clear() { if (!confirm('Clear this team?')) return; T.team = []; saveTeam(); X.render(); },
  exportTeam() {
   const txt = T.team.filter(m => m && m.s).map(m => `${X.sp(m.s).name}\nLevel: ${m.level}\n${m.moves.filter(Boolean).map(x => `- ${X.mv(x).name}`).join('\n')}`).join('\n\n');
   (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { try { UI.toast('Team copied as Showdown text.'); } catch {} }, () => prompt('Copy your team:', txt));
  },
  fromSave() {
   try {
    const party = state.party || []; T.team = party.slice(0, 6).map(p => { const id = byLabel(String(p.species || '').replace(/\s*\(#\d+\)\s*$/, '')); return id ? { s: id, level: p.level || 50, moves: (p.moves || []).slice(0, 4).map(mid => moveBy(globalThis.MOVE_NAMES ? MOVE_NAMES[mid] : '')) } : null; }).filter(Boolean);
    saveTeam(); X.render();
   } catch (e) { try { UI.toast(e.message || String(e), true); } catch {} }
  },
  calc(k, f, v) { const s = T.calc[k]; if (f === 's') { s.s = byLabel(v); if (k === 'd') T.calc.from = ''; } else if (f === 'move') s.move = moveBy(v); else if (f === 'nature') s.nature = num(v, 0, 24, 0); else if (f === 'iv') s.iv = num(v, 0, 31, 31); else s[f] = num(v, 1, 100, 50); X.render(); },
  ev(k, i, v) { T.calc[k].ev[i] = num(v, 0, 255, 0); X.render(); },
  crit(on) { T.calc.crit = !!on; X.render(); },
  fromTrainer(v) { const [tid, i] = String(v).split(':').map(Number); const t = X.S.dex.trainers.find(x => x.id === tid); const m = t && t.team[i]; if (!m) return; Object.assign(T.calc.d, { s: m.species, level: m.level, iv: m.iv ?? 0, ev: [0, 0, 0, 0, 0, 0], nature: 0 }); T.calc.from = v; X.render(); },
  fromTeam(i) { const m = T.team[i]; if (!m) return; Object.assign(T.calc.a, { s: m.s, level: m.level, move: 0 }); X.render(); },
  cmp(k, v) { T.cmp[k] = byLabel(v); X.render(); },
  fight(id) { const t = X.S.dex.trainers.find(x => x.id === id); if (!t) return; const i = t.team.reduce((bi, m, k, arr) => m.level > arr[bi].level ? k : bi, 0); RomDexPage.tab('damage'); RomDexTools.fromTrainer(`${id}:${i}`); },
  _T: T, _damage: (a, d, m, c) => damage(a, d, m, c), _eff: (t, ts) => eff(t, ts), _types: () => realTypes()
 });
 const st = document.createElement('style');
 st.textContent = `.rx-slot{display:flex;gap:10px;align-items:flex-start;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:8px;margin:6px 0}.rx-slotf{flex:1;display:grid;gap:6px}.rx-in{min-width:0;flex:1 1 140px;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:inherit}
.rx-lv{display:inline-flex;gap:6px;align-items:center;font-size:13px}.rx-lv input[type=number]{width:64px;padding:5px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:inherit}
.rx-side{display:grid;gap:6px;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:10px}.rx-side h4{margin:0}.rx-evs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;font-size:12px}.rx-evs input{width:100%;padding:4px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:inherit}
.rx-cov td,.rx-cov th{text-align:center}.rx-mx td small{display:block;color:var(--th-muted)}.rx-weak{color:#f87171}.rx-cur{border-color:#ffcb05!important;background:rgba(255,203,5,.08)!important}.rx-next{border:1px solid rgba(255,203,5,.35);border-radius:12px;padding:10px;margin-bottom:10px}.rx-next h3{margin:2px 0}.rx-bad td{background:rgba(255,80,80,.18)}.rx-win{color:#7fe08a;font-weight:700}`;
 document.head.appendChild(st);
})();
