/* ub-pcbox.js — the Unbound / Radical Red editor (index.html `state`) on the PC box every editor shares (pc-box.js).
 * Its box grid and party row are drawn by PcBox (wallpaper, name, ◀ ▶ through the 24 boxes and the Preset box, drag
 * and drop); Quick Party and Quick Organization stay. Moves go through the editor's own checked pipeline
 * (UI.dropOnPc / UI.dropOnParty with StorageDrag), so its validation, change list and undo work as before.
 * Drag and drop is always on now (it used to be a "manual mode" toggle), like in every other game's boxes.
 */
(() => {
 'use strict';
 if (!globalThis.PcBox) return;
 const hasState = () => { try { return !!state; } catch { return false; } };
 const quickOn = () => { try { return QuickParty.enabled || QuickOrganization.enabled; } catch { return false; } };
 const ev = () => ({ preventDefault() {}, stopPropagation() {}, currentTarget: null });
 function begin(from) { try { StorageDrag.setEnabled(true); StorageDrag.begin(from.party ? 'party' : 'pc', from.box || 0, from.party || from.slot); } catch {} }
 PcBox.use('unbound', {
  begin,
  external: () => { try { const s = StorageDrag.source; return s ? (s.kind === 'party' ? { party: s.slot } : { box: s.box, slot: s.slot }) : null; } catch { return null; } },
  move(from, to) {
   if (quickOn()) throw new Error('Moving by drag pauses while Quick Party or Quick Organization is on.');
   begin(from);
   try { if (to.party) UI.dropOnParty(ev(), to.party); else UI.dropOnPc(ev(), to.box, to.slot); }
   finally { try { StorageDrag.finish(); } catch {} }
  }
 });

 if (globalThis.MonInfo) MonInfo.use('unbound', w => { // the info box (mon-info.js)
  const m = w.party ? (state.party || []).find(x => x.slot === w.party) : PokemonRepository.boxMons(state, w.box)[w.slot - 1]; if (!m) return null;
  let ab = ''; try { ab = abilityName(m.speciesId, m.abilityIndex); } catch {}
  return { nickname: m.nickname, species: String(m.species || '').replace(/\s*\(#\d+\)\s*$/, ''), level: m.level, shiny: m.shiny, nature: m.nature, ability: ab, item: m.itemId ? UnboundData.item(m.itemId) : '',
   moves: (m.moves || []).map(id => id ? moveName(id) : ''), ivs: m.ivs, evs: m.evs, where: w.party ? `Party slot ${w.party}` : `${pcBoxLabel(w.box)}, slot ${w.slot}` };
 });
 function build() {
  const b = box, mons = PokemonRepository.boxMons(state, b), meta = pcWallpaperMeta(state, b), on = Math.max(1, Math.min(30, Number(pcSelectedSlot) || 1));
  const wp = meta.wallpaper == null ? 15 : meta.wallpaper;
  return PcBox.html({
   ed: 'unbound', box: b, boxCount: 24, prev: pcPrevBox(b), next: pcNextBox(b), name: meta.name || pcBoxLabel(b), art: wallpaperArtUrl(wp),
   slots: Array.from({ length: 30 }, (_, i) => { const m = mons[i]; return { html: m ? pcSmallSprite(m) : '', empty: !m, on: i + 1 === on, label: m ? `${m.nickname} Lv.${m.level}` : 'Empty' }; }),
   party: Array.from({ length: 6 }, (_, i) => { const m = (state.party || []).find(x => x.slot === i + 1); return { html: m ? pcSmallSprite(m) : '', empty: !m, label: m ? `${m.nickname} Lv.${m.level}` : 'Empty' }; }),
   noDrag: quickOn(), pick: 'UI.pcCellClick({n})', pickParty: "UI.go('party')", go: 'UI.pcBox({b})'
  });
 }
 // after each render of PC Boxes: the editor's own grid becomes the shared one
 function swap() {
  if (document.body.dataset.route !== 'boxes' || !hasState()) return;
  const old = document.querySelector('#main .pc-box-frame > .pc-wall:not(.pcx-wall)'); if (!old) return;
  try { if (!StorageDrag.enabledFlag) { StorageDrag.setEnabled(true); return UI.render(); } } catch {} // drawn again with its party dock draggable
  const t = document.createElement('div'); t.innerHTML = build();
  old.replaceWith(t.firstElementChild);
  // its party dock takes drags from the shared box and back
  document.querySelectorAll('#main .pc-party-slot').forEach(el => { const n = Number(el.dataset.partySlot); const has = (state.party || []).some(x => x.slot === n); el.setAttribute('draggable', has && !quickOn() ? 'true' : 'false'); });
 }
 new MutationObserver(swap).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
})();
