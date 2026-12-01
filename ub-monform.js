/* ub-monform.js — the Unbound / Radical Red editor (index.html `state`) on the Pokémon edit form every editor shares
 * (mon-form.js), for party AND PC Pokémon (it could only edit the party before), plus Release.
 * Writes go through the editor's own checked pipeline: party = PokemonEditService.applyParty; a PC Pokémon is turned
 * into a party record (PokemonRepository.boxedToParty), changed with the same transformPartyRecord, turned back
 * (partyToBoxed) and written with TransactionService, which checks the result before keeping it.
 * Level: changed on the Training page (Rare Candy), which keeps moves and evolutions right in this engine.
 */
(() => {
 'use strict';
 if (!globalThis.MonForm || typeof UI === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const LV = 'In Pokémon Unbound and Radical Red the level is changed on the Training page (Rare Candy), which keeps the moves and evolutions right.';

 function spec(m, where) {
  return {
   ed: 'unbound', kind: where.party ? 'party' : 'box',
   nickname: { value: m.nickname, max: 10 }, level: { value: m.level, locked: LV },
   nature: { value: m.natureId, options: NATURES.map((n, i) => [i, n]) },
   ability: { value: m.abilityIndex, optionsHtml: abilityOptions(m) },
   item: { value: m.itemId, optionsHtml: itemOptions(m.itemId), parse: v => Number(v) || 0 },
   friendship: { value: Number(m.happiness) || 0, max: 255 }, shiny: { value: !!m.shiny },
   moves: { values: m.moves.slice(0, 4), selectHtml: (id, v) => moveSelect(id, v, false), parse: v => Number(parseChoiceId(v)) || 0 },
   stats: { keys: STAT_KEYS, labels: { HP: 'HP', Atk: 'Attack', Def: 'Defense', Spe: 'Speed', SpA: 'Sp. Atk', SpD: 'Sp. Def' }, ivMax: 31, evMax: 255, evTotal: 510, ivs: m.ivs, evs: m.evs },
   save: `UbMonForm.save(${JSON.stringify(where)})` // (MonForm escapes it for the attribute)
  };
 }
 const input = (m, r) => ({ nickname: r.nickname ?? m.nickname, itemId: r.itemId ?? m.itemId, natureId: r.natureId ?? m.natureId, abilityIndex: r.abilityIndex ?? m.abilityIndex, shiny: r.shiny ?? m.shiny, happiness: r.friendship ?? m.happiness, ivs: r.ivs, evs: r.evs, moves: r.moves ?? m.moves });
 const monAt = w => w.party ? state.party.find(x => x.slot === Number(w.party)) : PokemonRepository.boxMons(state, w.box)[w.slot - 1];

 function editPc(b, s, inp) {
  const cur = PokemonRepository.boxMons(state, b)[s - 1], info = PokemonRepository.pcSlot(state, b, s);
  if (!cur || !info.raw) throw new Error('That PC slot is empty.');
  const changes = PokemonEditService.normalizeParty(cur, inp);
  const next = PokemonEditService.transformPartyRecord(PokemonRepository.boxedToParty(info.raw, { heal: false }), changes, cur);
  const boxed = PokemonRepository.partyToBoxed({ raw: next }, { rawOffset: 0 });
  TransactionService.run(state, `Box ${b} slot ${s} edit`, tx => PokemonRepository.writePcRaw(tx, state, b, s, boxed, 'PC Pokémon edit'),
   cand => { const m = PokemonRepository.boxMons(cand, b)[s - 1]; return !!m && m.pid >>> 0 === (m.pid >>> 0) && m.nickname === changes.nickname && m.natureId === changes.natureId && m.shiny === changes.shiny && m.itemId === changes.itemId && STAT_KEYS.every(k => m.ivs[k] === changes.ivs[k] && m.evs[k] === changes.evs[k]) && changes.moves.every((v, i) => m.moves[i] === v); });
 }
 function open(where) {
  const m = monAt(where); if (!m) return UI.toast('Choose a Pokémon first.', true);
  document.getElementById('modalTitle').textContent = `Edit ${m.nickname}`;
  document.getElementById('modalBody').innerHTML = `<div class="party-identity">${spriteHTML(m)}<div><div class="name-line">${E(m.nickname)}${m.shiny ? ' ★' : ''}</div><div class="species-line">${E(m.species)} · Level ${m.level}${where.box ? ` · ${E(pcBoxLabel(where.box))}, slot ${where.slot}` : ` · Party ${where.party}`}</div></div></div>${MonForm.html(spec(m, where))}<div class="row" style="margin-top:10px"><button class="btn danger" type="button" onclick="UbMonForm.release(${JSON.stringify(where).replace(/"/g, '&quot;')})">Release</button></div>`;
  document.getElementById('modal').classList.add('show');
 }
 function save(where) {
  try {
   const m = monAt(where); if (!m) throw new Error('That Pokémon isn’t there any more.');
   const r = MonForm.read(), inp = input(m, r);
   if (where.party) PokemonEditService.applyParty(state, Number(where.party), inp); else editPc(where.box, where.slot, inp);
   UI.closeModal(); UI.render(); UI.toast(`Saved changes to ${inp.nickname}.`);
  } catch (e) { UI.toast(e.message || String(e), true); }
 }
 function release(where) {
  try {
   const m = monAt(where); if (!m) return;
   if (!confirm(`Release ${m.nickname}? It will be gone from the edited save (your original file keeps it).`)) return;
   if (where.party) {
    if (state.party.length <= 1) throw new Error('Keep at least one Pokémon in your party.');
    const free = PokemonRepository.firstEmptyPc(state); if (!free) throw new Error('Releasing from the party first puts it in the PC, and the PC is full.');
    PokemonTransferService.partyToPc(state, where.party, free.box, free.slot); where = { box: free.box, slot: free.slot };
   }
   TransactionService.run(state, `Release Box ${where.box} slot ${where.slot}`, tx => PokemonRepository.clearPcRaw(tx, state, where.box, where.slot, 'release'), cand => !PokemonRepository.boxMons(cand, where.box)[where.slot - 1]);
   UI.closeModal(); UI.render(); UI.toast(`Released ${m.nickname}.`);
  } catch (e) { UI.toast(e.message || String(e), true); }
 }
 // the editor's own party "Edit" opens the shared form now
 UI.editParty = function (slot) { try { requireSave(); open({ party: Number(slot) }); } catch (e) { UI.toast(e.message || String(e), true); } };
 // PC Boxes: Edit and Release for the chosen PC Pokémon, under the box
 new MutationObserver(() => {
  let st = null; try { st = state; } catch {}
  const host = document.querySelector('#main .pcx[data-pcx-ed="unbound"]');
  if (!st || !host || document.body.dataset.route !== 'boxes' || host.nextElementSibling?.classList.contains('ub-mf-row')) return;
  const b = box, s = Math.max(1, Math.min(30, Number(pcSelectedSlot) || 1)), m = PokemonRepository.boxMons(st, b)[s - 1];
  const row = document.createElement('div'); row.className = 'row ub-mf-row';
  row.innerHTML = m ? `<button class="btn primary" type="button" onclick="UbMonForm.open({box:${b},slot:${s}})">Edit ${E(m.nickname)}</button><button class="btn danger" type="button" onclick="UbMonForm.release({box:${b},slot:${s}})">Release</button>` : `<small class="muted-note">Pick a Pokémon in the box to edit it.</small>`;
  host.after(row);
 }).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });

 /* Training: the page every editor shares (train-page.js). Levels go through Unbound's own Rare Candy trainer, which
    keeps moves and evolutions right; everything else uses the same checked writes as the form. */
 const T = { candy: false };
 const keyOf = w => w.party ? `p${w.party}` : `b${w.box}:${w.slot}`;
 const wOf = k => k[0] === 'p' ? { party: Number(k.slice(1)) } : (([b, s]) => ({ box: Number(b), slot: Number(s) }))(k.slice(1).split(':'));
 if (globalThis.TrainPage) TrainPage.use('unbound', {
  list() { const out = [];
   (state.party || []).forEach(m => out.push({ key: keyOf({ party: m.slot }), html: spriteHTML(m), name: m.nickname, line: `Lv.${m.level}`, where: `Party slot ${m.slot}` }));
   for (let b = 1; b <= 24; b++) PokemonRepository.boxMons(state, b).forEach((m, i) => { if (m) out.push({ key: keyOf({ box: b, slot: i + 1 }), html: pcSmallSprite(m), name: m.nickname, line: `Lv.${m.level}`, where: `${pcBoxLabel(b)}, slot ${i + 1}` }); });
   return out; },
  mon(key) { const m = monAt(wOf(key)); return { nickname: m.nickname, level: m.level, natureId: m.natureId, ivs: m.ivs, evs: m.evs, friendship: m.happiness,
   lim: { keys: STAT_KEYS, ivMax: 31, evMax: 255, evTotal: 510, hasNature: true, hasFriendship: true, level: 'Levels in Pokémon Unbound and Radical Red go up with Rare Candy (below), which teaches moves and evolves the Pokémon like the game does.', natures: NATURES.map((n, i) => [i, n]) } }; },
  apply(key, ch) { const w = wOf(key), m = monAt(w), inp = input(m, { natureId: ch.natureId, friendship: ch.friendship, ivs: ch.ivs, evs: ch.evs });
   if (w.party) PokemonEditService.applyParty(state, w.party, inp); else editPc(w.box, w.slot, inp); UI.render(); },
  extra: () => `<div class="row"><button class="btn primary" type="button" onclick="UbMonForm.candy(true)">Level up with Rare Candy…</button></div>`
 });
 function candy(on) { T.candy = !!on; UI.render(); }
 addEventListener('DOMContentLoaded', () => {
  const base = Views.strength;
  Views.strength = function (...a) {
   let st = null; try { st = state; } catch {}
   if (!st || !st.raw || !globalThis.TrainPage) return base.apply(this, a);
   if (T.candy) return `<div class="row" style="margin-bottom:10px"><button class="btn" type="button" onclick="UbMonForm.candy(false)">‹ Back to quick actions</button></div>` + base.apply(this, a);
   const hero = (() => { try { return pageHero('strength', 'Training', 'Pick a Pokémon and use a quick action. Each one is checked before it is saved.'); } catch { return '<h1>Training</h1>'; } })();
   return hero + TrainPage.html('unbound');
  };
 });
 globalThis.UbMonForm = Object.freeze({ open, save, release, candy });
})();
