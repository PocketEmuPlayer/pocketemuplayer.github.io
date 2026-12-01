/* Save guard: shared rules that every save write must follow, whatever page it comes from.
 * The editor's services call these before writing; a failed rule throws a PipelineError with a
 * plain-language message, so nothing is written. */
(() => {
 'use strict';
 const BD = () => globalThis.BattleData || {};
 const N = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/♂/g, 'm').replace(/♀/g, 'f').toLowerCase().replace(/[^a-z0-9]/g, '');
 const fail = (code, msg) => { throw new PipelineError(code, msg); };
 const speciesName = id => { try { return String(UnboundData.species(id) || SPECIES_NAMES[id] || '').replace(/\s*\(#\d+\)\s*$/, ''); } catch { return ''; } };

 /* ---- Gender, Unown letter and Wurmple's evolution all come from the PID (Gen 3). ---- */
 function genderThreshold(speciesId) {
  const n = speciesName(speciesId), g = BD().gender || {};
  const reg = n.match(/^(Alolan|Galarian|Hisuian|Paldean|Mega)\s+(.+)$/i);
  return g[N(n)] ?? (reg ? g[N(reg[2])] : undefined) ?? 127;
 }
 function genderOf(speciesId, pid) {
  const t = genderThreshold(speciesId);
  if (t === 255) return 'N'; if (t === 254) return 'F'; if (t === 0) return 'M';
  return ((pid >>> 0) & 0xff) >= t ? 'M' : 'F';
 }
 const unownLetter = pid => ((((pid >>> 24) & 3) << 6) | (((pid >>> 16) & 3) << 4) | (((pid >>> 8) & 3) << 2) | (pid & 3)) % 28;
 const wurmplePath = pid => ((pid >>> 16) % 10) < 5;
 /* True when a new PID keeps everything the player can see that the old PID decided. */
 function samePidTraits(speciesId, oldPid, newPid) {
  if ((oldPid >>> 0) === (newPid >>> 0)) return true;
  if (genderOf(speciesId, oldPid) !== genderOf(speciesId, newPid)) return false;
  const n = N(speciesName(speciesId));
  if (n === 'unown' && unownLetter(oldPid) !== unownLetter(newPid)) return false;
  if (n === 'wurmple' && wurmplePath(oldPid) !== wurmplePath(newPid)) return false;
  return true;
 }

 /* ---- Moves and items must exist in the game, with no duplicate or empty movesets. ---- */
 const isRealMove = id => {
  const name = (typeof MOVE_NAMES === 'object' && MOVE_NAMES[id]) || '';
  return id > 0 && id < 1024 && !!name && !/^Z-Move\b/i.test(name) && !/^Move #/.test(name) && (globalThis.UnboundMovePP?.[id] || 0) > 0;
 };
 function checkMoves(moves, label = 'This Pokémon') {
  const ids = (moves || []).map(x => Number(x) || 0);
  if (ids.length !== 4) fail('MOVES_SHAPE', `${label} needs exactly four move slots.`);
  if (!ids.some(Boolean)) fail('MOVES_EMPTY', `${label} needs at least one move.`);
  const set = ids.filter(Boolean);
  if (new Set(set).size !== set.length) fail('MOVES_DUPLICATE', `${label} can't know the same move twice.`);
  for (const id of set) if (!isRealMove(id)) fail('MOVE_UNKNOWN', `Move #${id} doesn't exist in this game, so it can't be used.`);
  return ids;
 }
 const ppFor = id => (id ? (globalThis.UnboundMovePP?.[id] || 0) : 0);
 function checkItem(id) {
  id = Number(id) || 0;
  if (!id) return 0;
  let name = '';
  try { name = UnboundData.item(id) || ''; } catch {}
  if (!name || /^item #\d+$/i.test(name) || name === '????????') fail('ITEM_UNKNOWN', `Item #${id} doesn't exist in this game, so it can't be held.`);
  return id;
 }

 globalThis.PidKeep = Object.freeze({ same: samePidTraits, genderOf, genderThreshold });
 globalThis.SaveGuard = Object.freeze({ checkMoves, checkItem, ppFor, isRealMove, samePidTraits, genderOf });
})();
