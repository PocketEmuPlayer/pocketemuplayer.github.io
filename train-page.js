/* train-page.js — ONE Training page for every editor (owner 2026-11-26: the same features for every game).
 * Pick a Pokémon (party and PC), then quick actions: set level / level 100, nature, perfect IVs (or DVs), EV spreads (or
 * maxed stat experience), max friendship, heal the party, and whatever extra the editor adds (evolve, Unbound's Rare
 * Candy). An action the game can't do is left out or locked with the reason. Each editor gives:
 *   TrainPage.use(ed, { list(): [{key, html, name, line, where}], mon(key): {nickname, level, natureId, ivs, evs,
 *     friendship, lim:{keys, ivMax, evMax, evTotal, hasNature, natureEditable, hasFriendship, level:true|'why',
 *     natures:[[id,name]]}}, apply(key, changes) (changes: {level, natureId, ivs, evs, friendship}), heal?(), extra?(key) })
 *   TrainPage.html(ed, title?) -> the page
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const eds = {}, cur = {};
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const J = v => E(JSON.stringify(v));
 function html(ed) {
  const h = eds[ed]; if (!h) return '';
  const list = h.list();
  if (!list.length) return '<div class="card"><div class="notice">No Pokémon to train yet.</div></div>';
  if (!list.some(x => x.key === cur[ed])) cur[ed] = list[0].key;
  const key = cur[ed], m = h.mon(key), L = m.lim, keys = L.keys;
  const go = (act, arg) => `TrainPage.act(${J(ed)},${J(act)}${arg != null ? ',' + J(arg) : ''})`;
  const evOk = !!L.evTotal;
  const blocks = [
   `<div><h4>Level</h4>${L.level === true ? `<div class="g3-inline"><input id="tpLevel" type="number" min="1" max="100" value="${Math.min(100, m.level + 1)}" aria-label="New level"><button class="btn primary" type="button" onclick="${go('level')}">Set level</button><button class="btn" type="button" onclick="${go('level', 100)}">Level 100</button></div>` : `<p class="muted-note">${E(L.level)}</p>`}</div>`,
   L.hasNature ? `<div><h4>Nature</h4>${L.natureEditable === false ? `<p class="muted-note">${E(L.natureWhy || 'This game ties the nature to the Pokémon’s personality value, so it can’t be changed safely.')}</p>` : `<div class="g3-inline"><select id="tpNature" aria-label="Nature">${(L.natures || []).map(([i, n]) => `<option value="${i}"${i === m.natureId ? ' selected' : ''}>${E(n)}</option>`).join('')}</select><button class="btn" type="button" onclick="${go('nature')}">Change nature</button></div>`}</div>` : '',
   `<div><h4>${L.ivMax <= 15 ? 'DVs' : 'IVs'}</h4><button class="btn" type="button" onclick="${go('ivs')}">Perfect ${L.ivMax <= 15 ? 'DVs (all 15)' : 'IVs (all 31)'}</button></div>`,
   evOk ? `<div><h4>EV spread</h4><div class="g3-inline"><button class="btn" type="button" onclick="${go('evs', 'physical')}">Attack + Speed</button><button class="btn" type="button" onclick="${go('evs', 'special')}">Sp. Atk + Speed</button><button class="btn" type="button" onclick="${go('evs', 'tank')}">Bulky (HP + defenses)</button><button class="btn" type="button" onclick="${go('evs', 'clear')}">Clear EVs</button></div></div>`
    : `<div><h4>Stat experience</h4><div class="g3-inline"><button class="btn" type="button" onclick="${go('evs', 'max')}">Max all (${L.evMax.toLocaleString()})</button><button class="btn" type="button" onclick="${go('evs', 'clear')}">Clear</button></div></div>`,
   L.hasFriendship ? `<div><h4>Friendship</h4><button class="btn" type="button" onclick="${go('friend')}">Max friendship</button><small class="muted-note">Some Pokémon evolve by friendship when they next level up.</small></div>` : '',
   h.heal ? `<div><h4>Party</h4><button class="btn" type="button" onclick="${go('heal')}">Heal the party</button></div>` : ''
  ].filter(Boolean).join('');
  return `<div class="g3-two tp"><div class="card g3-list"><h3>Pick a Pokémon</h3>${list.map(x => `<button type="button" class="g3-row${x.key === key ? ' on' : ''}" onclick="TrainPage.pick(${J(ed)},${J(x.key)})">${x.html || ''}<span><b>${E(x.name)}</b>${x.line ? `<small>${E(x.line)}</small>` : ''}<small>${E(x.where)}</small></span></button>`).join('')}</div>
   <div class="card"><h3>${E(m.nickname)} <small class="muted-note">Lv.${m.level}</small></h3><div class="g3-train">${blocks}</div>${h.extra ? h.extra(key) || '' : ''}</div></div>`;
 }
 const Z = keys => Object.fromEntries(keys.map(k => [k, 0]));
 function act(ed, what, arg) {
  const h = eds[ed]; if (!h) return;
  try {
   const key = cur[ed], m = h.mon(key), L = m.lim, keys = L.keys;
   if (what === 'heal') { h.heal(); return; }
   let ch = null, say = '';
   if (what === 'level') { const v = arg != null ? Number(arg) : Number((document.getElementById('tpLevel') || {}).value); if (!(v >= 1 && v <= 100)) throw new Error('Level must be between 1 and 100.'); ch = { level: v }; say = `${m.nickname} is now level ${v}.`; }
   else if (what === 'nature') { ch = { natureId: Number((document.getElementById('tpNature') || {}).value) }; say = `Changed ${m.nickname}’s nature.`; }
   else if (what === 'ivs') { ch = { ivs: Object.fromEntries(keys.map(k => [k, L.ivMax])) }; say = `${m.nickname} has perfect ${L.ivMax <= 15 ? 'DVs' : 'IVs'}.`; }
   else if (what === 'evs') {
    const z = Z(keys), spreads = { physical: { ...z, Atk: 252, Spe: 252, HP: 4 }, special: { ...z, SpA: 252, Spe: 252, HP: 4 }, tank: { ...z, HP: 252, Def: 128, SpD: 128 }, clear: z, max: Object.fromEntries(keys.map(k => [k, L.evMax])) };
    ch = { evs: Object.fromEntries(keys.map(k => [k, (spreads[arg] || z)[k] || 0])) }; say = arg === 'clear' ? `Cleared ${m.nickname}’s ${L.evTotal ? 'EVs' : 'stat experience'}.` : `Set ${m.nickname}’s ${L.evTotal ? 'EV spread' : 'stat experience'}.`;
   }
   else if (what === 'friend') { ch = { friendship: 255 }; say = `${m.nickname}’s friendship is maxed.`; }
   if (!ch) return;
   h.apply(key, ch); toast(say);
  } catch (e) { toast(e.message || String(e), true); }
 }
 globalThis.TrainPage = Object.freeze({ html, use(ed, h) { eds[ed] = h; }, pick(ed, key) { cur[ed] = key; try { UI.render(); } catch {} }, act, current: ed => cur[ed] });
})();
