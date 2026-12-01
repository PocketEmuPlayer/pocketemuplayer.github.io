/* Unbound rules check: PKHeX can't read Pokémon Unbound, so this checks Unbound Pokémon against Unbound's own data
 * (the pinned Dynamic-Pokemon-Expansion learnsets and evolution table the site already downloads, UnboundLiveData).
 * It is a rules check, not full legality: there is no Unbound encounter table, and TM / tutor / egg moves aren't in
 * the data, so a move is only flagged when Unbound teaches it by level-up ONLY above the Pokémon's level.
 * UnboundRules.check() -> { ok, mons: [{ where, species, level, notes: [string] }] } for the open Unbound save.
 */
(() => {
 'use strict';
 const STATS = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD'];
 const LEVEL_EVO = /^EVO_LEVEL(_DAY|_NIGHT|_ATK_GT_DEF|_ATK_LT_DEF|_ATK_EQ_DEF|_SILCOON|_CASCOON|_NINJASK|_SHEDINJA|_FEMALE|_MALE|_HOLD_ITEM|_SPECIFIC_TIME_RANGE)?$/;
 let preCache = null;
 /* species -> [{ from, level }] for evolutions that happen at a level */
 function pre() {
  if (preCache) return preCache;
  preCache = new Map();
  for (const [from, edges] of UnboundLiveData.evolutions) for (const e of edges) {
   const lv = parseInt(e.param, 10);
   if (LEVEL_EVO.test(e.method) && lv > 0) { if (!preCache.has(e.toSpeciesId)) preCache.set(e.toSpeciesId, []); preCache.get(e.toSpeciesId).push({ from, level: lv }); }
  }
  return preCache;
 }
 const moveName = id => { try { return globalThis.moveName ? globalThis.moveName(id) : `Move #${id}`; } catch { return `Move #${id}`; } };
 function checkMon(m, where) {
  const notes = [], sp = Number(m.speciesId), lv = Number(m.level) || 0;
  if (lv < 1 || lv > 100) notes.push(`Level ${lv} is outside 1–100.`);
  const ivs = m.ivs || {}, evs = m.evs || {};
  for (const k of STATS) { if (!(Number(ivs[k]) >= 0 && Number(ivs[k]) <= 31)) notes.push(`${k} IV ${ivs[k]} is outside 0–31.`); if (!(Number(evs[k]) >= 0 && Number(evs[k]) <= 255)) notes.push(`${k} EV ${evs[k]} is outside 0–255.`); }
  const evTotal = STATS.reduce((n, k) => n + (Number(evs[k]) || 0), 0); if (evTotal > 510) notes.push(`EVs add up to ${evTotal}; the most is 510.`);
  // Evolved below the level it evolves at (only when every way to get it is a level-up evolution above its level).
  const ways = pre().get(sp);
  if (ways && ways.length && ways.every(w => w.level > lv)) notes.push(`${m.species} evolves at Lv.${Math.min(...ways.map(w => w.level))} at the earliest, but this one is Lv.${lv}.`);
  // Level-up-only moves above its level (this species and the ones it evolves from).
  const lists = [UnboundLiveData.learnset(sp)];
  for (const w of ways || []) lists.push(UnboundLiveData.learnset(w.from));
  const minLv = new Map();
  for (const l of lists) for (const e of (l && l.events) || []) minLv.set(e.moveId, Math.min(minLv.has(e.moveId) ? minLv.get(e.moveId) : 999, e.level));
  for (const id of (m.moves || []).map(Number).filter(Boolean)) if (minLv.has(id) && minLv.get(id) > lv) notes.push(`${moveName(id)}: Unbound teaches it by level-up at Lv.${minLv.get(id)}, above this Pokémon’s Lv.${lv} (fine if it came from a TM, tutor or egg).`);
  // Ability slot the species doesn't have
  try { const meta = UnboundData.abilityMeta(sp), idx = Number(m.abilityIndex); if (idx === 2 && !meta.hidden) notes.push('Hidden ability set, but this species has none.'); if (idx === 1 && !meta.ability2) { /* games fall back to the first ability: not a problem */ } } catch {}
  return { where, species: m.species, level: lv, notes };
 }
 async function check() {
  let st = null; try { st = state; } catch {}
  if (!st) return { ok: false, error: 'Open a Pokémon Unbound save first.' };
  if (UnboundLiveData.status !== 'ready' && !(await UnboundLiveData.ensure())) return { ok: false, error: 'Unbound’s move and evolution lists couldn’t be downloaded. Check your connection and try again.' };
  preCache = null;
  const mons = [];
  for (const m of st.party || []) if (m && m.speciesId) mons.push(checkMon(m, `Party ${m.slot}`));
  for (const m of PokemonRepository.pcMons(st, { stableOnly: false, includePreset: false }) || []) if (m && m.speciesId) mons.push(checkMon(m, `Box ${m.box} slot ${m.slot}`));
  return { ok: true, game: 'Pokémon Unbound', mons };
 }
 globalThis.UnboundRules = Object.freeze({ check, checkMon });
})();
