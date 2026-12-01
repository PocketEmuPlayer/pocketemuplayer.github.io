/* editor-plus.js — small additions on top of the Unbound editor in index.html.
   Creation: when a Pokémon is chosen (or its level changes), the four move slots fill with the last
   four moves it learns by level-up at that level, read from the pinned Unbound learnset source.
   Any move the player picks by hand is kept; only slots still holding the automatic choice change. */
(() => {
 'use strict';
 if (typeof UI === 'undefined' || typeof CreationDraft === 'undefined') return;

 function levelUpMoves(speciesId, level) {
  const ls = globalThis.UnboundLiveData && UnboundLiveData.learnset(speciesId);
  if (!ls || !ls.events || !ls.events.length) return null;
  const out = [];
  for (const e of ls.events.filter(e => e.level <= level).sort((a, b) => a.level - b.level)) {
   const i = out.indexOf(e.moveId);
   if (i >= 0) out.splice(i, 1);
   out.push(e.moveId);
  }
  // A Pokémon always knows at least its first move, even below that move's level.
  if (!out.length) out.push(ls.events.slice().sort((a, b) => a.level - b.level)[0].moveId);
  return out.slice(-4);
 }
 globalThis.CreationMoves = { levelUpMoves };

 const sels = () => [0, 1, 2, 3].map(i => document.getElementById('cMove_' + i));
 const optFor = (sel, id) => [...sel.options].find(o => parseInt(o.value, 10) === Number(id));
 let auto = { species: 0, values: ['', '', '', ''] };

 function fill() {
  const sp = CreationDraft.speciesId, s = sels();
  if (!sp || s.some(x => !x || x.disabled)) return;
  const lvl = Number(document.getElementById('cLevel')?.value) || 5;
  const note = document.getElementById('cMovesNote');
  const moves = levelUpMoves(sp, lvl);
  if (!moves) {
   if (note) note.textContent = UnboundLiveData.status === 'loading' ? 'Loading this Pokémon’s moves…' : 'Move list unavailable offline: choose at least one move by hand.';
   if (UnboundLiveData.status !== 'ready') UnboundLiveData.ensure().then(ok => { if (ok) fill(); });
   return;
  }
  if (auto.species !== sp) auto = { species: sp, values: ['', '', '', ''] };
  s.forEach((sel, i) => {
   // Leave slots the player changed by hand alone.
   if (sel.value && sel.value !== auto.values[i]) return;
   const o = moves[i] ? optFor(sel, moves[i]) : null;
   sel.value = o ? o.value : '';
   auto.values[i] = sel.value;
  });
  if (note) note.textContent = `Filled with the moves ${UnboundData.species(sp)} knows at Lv.${lvl} by level-up. Change any slot to pick something else.`;
  try { UI.creationRefreshPreview && UI.creationRefreshPreview(); } catch {}
 }

 // Re-run after every render of the Creation page and whenever the level field changes.
 const main = document.getElementById('main');
 if (main) {
  let q = false;
  new MutationObserver(() => {
   if (q || document.body.dataset.route !== 'creation') return;
   q = true;
   requestAnimationFrame(() => {
    q = false;
    const s = sels();
    if (s[0] && !s[0].dataset.cmWired) {
     s[0].dataset.cmWired = '1';
     const note = s[0].closest('.card')?.querySelector('.muted-note');
     if (note) note.id = 'cMovesNote';
     fill();
    }
   });
  }).observe(main, { childList: true, subtree: true });
  main.addEventListener('input', e => { if (e.target && e.target.id === 'cLevel') fill(); });
  main.addEventListener('change', e => { if (e.target && e.target.id === 'cLevel') fill(); });
 }
})();
