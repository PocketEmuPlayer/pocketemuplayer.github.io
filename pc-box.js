/* pc-box.js — ONE PC box for every editor (owner 2026-11-26: a feature works for every game, never one editor).
 * The box as the game shows it: wallpaper, the box name with ◀ ▶, the Pokémon on a 6×5 grid, and the party row under it.
 * Drag a Pokémon onto another slot (a Pokémon there swaps), onto the party row, or hold it over ◀ ▶ to turn the box.
 * Each editor only supplies its data and one move function:
 *   PcBox.html({ ed, box, boxCount, name, art, slots:[{html, label, empty, on, picked}], party:[same]|null,
 *                pick:'JS(n)' (click a slot, n = slot number), pickParty:'JS(n)', go:'JS(b)' (open box b), title })
 *   PcBox.use(ed, { move(from, to) })   from/to: {box, slot} or {party} (1-based); the editor writes, records the
 *                                       change and re-renders.
 * Wallpaper art: the editor's own when the game has it (Gen III / Unbound: index.html PC_WALLPAPER_ART), otherwise the
 * plain wallpaper.
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const eds = {};
 const plain = () => { try { return typeof wallpaperArtUrl === 'function' ? wallpaperArtUrl(15) : ''; } catch { return ''; } };
 const sub = (js, v) => String(js).replace(/\{n\}|\{b\}/g, v);

 function cell(c, i, o, where) {
  const drag = !c.empty && !o.noDrag;
  const attrs = where === 'party' ? `data-pcx-party="${i + 1}"` : `data-pcx-box="${o.box}" data-pcx-slot="${i + 1}"`;
  const click = where === 'party' ? (o.pickParty ? sub(o.pickParty, i + 1) : '') : sub(o.pick, i + 1);
  return `<button type="button" class="pcx-cell${c.on ? ' on' : ''}${c.picked ? ' picked' : ''}${c.empty ? ' empty' : ''}" ${attrs} data-pcx-ed="${E(o.ed)}" draggable="${drag}" ${click ? `onclick="${E(click)}"` : ''} aria-label="${E(c.label || (c.empty ? 'Empty' : ''))}">${c.empty ? '' : c.html || ''}</button>`;
 }
 function html(o) {
  const art = o.art || plain(), n = o.boxCount, b = o.box;
  const prev = o.prev != null ? o.prev : b > 1 ? b - 1 : n, next = o.next != null ? o.next : b < n ? b + 1 : 1;
  const party = o.party ? `<div class="pcx-party" aria-label="Party"><span class="pcx-plabel">Party</span>${Array.from({ length: 6 }, (_, i) => cell(o.party[i] || { empty: true }, i, o, 'party')).join('')}</div>` : '';
  return `<div class="pcx" data-pcx-ed="${E(o.ed)}"><div class="pc-wall pcx-wall">${art ? `<img class="pc-wall-art" src="${art}" alt="">` : ''}
   <button type="button" class="pc-wall-arrow prev" data-pcx-turn="${prev}" onclick="${E(sub(o.go, prev))}" aria-label="Previous box">◀</button><div class="pc-game-title">${E(o.name)}</div><button type="button" class="pc-wall-arrow next" data-pcx-turn="${next}" onclick="${E(sub(o.go, next))}" aria-label="Next box">▶</button>
   <div class="pc-grid-replica" style="grid-template-columns:repeat(${o.cols || 6},1fr);grid-template-rows:repeat(${Math.ceil(o.slots.length / (o.cols || 6))},1fr)">${o.slots.map((c, i) => cell(c, i, o, 'box')).join('')}</div></div>${party}</div>`;
 }

 /* drag and drop, the same for every editor */
 const D = { from: null, ed: '', turnT: 0 };
 const spot = el => el.dataset.pcxParty ? { party: Number(el.dataset.pcxParty) } : { box: Number(el.dataset.pcxBox), slot: Number(el.dataset.pcxSlot) };
 const target = e => e.target.closest && e.target.closest('.pcx-cell');
 const clear = () => document.querySelectorAll('.pcx .drop-here').forEach(x => x.classList.remove('drop-here'));
 document.addEventListener('dragstart', e => { const el = target(e); if (!el || el.getAttribute('draggable') !== 'true') return; D.from = spot(el); D.ed = el.dataset.pcxEd; try { eds[D.ed] && eds[D.ed].begin && eds[D.ed].begin(D.from); } catch {} try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'pcx'); } catch {} el.classList.add('dragging'); });
 document.addEventListener('dragend', () => { D.from = null; clearTimeout(D.turnT); clear(); document.querySelectorAll('.pcx .dragging').forEach(x => x.classList.remove('dragging')); });
 document.addEventListener('dragover', e => {
  if (!D.from) { const el0 = target(e), ed0 = el0 && eds[el0.dataset.pcxEd]; if (el0 && ed0 && ed0.external && ed0.external()) { e.preventDefault(); clear(); el0.classList.add('drop-here'); } return; }
  const el = target(e), arrow = e.target.closest && e.target.closest('.pcx [data-pcx-turn]');
  if (el || arrow) e.preventDefault();
  document.querySelectorAll('.pcx .drop-here').forEach(x => { if (x !== el && x !== arrow) x.classList.remove('drop-here'); });
  if (el) el.classList.add('drop-here');
  if (arrow && !arrow.classList.contains('drop-here')) { arrow.classList.add('drop-here'); clearTimeout(D.turnT); D.turnT = setTimeout(() => { if (D.from) arrow.click(); }, 550); }
  if (!arrow) clearTimeout(D.turnT);
 });
 document.addEventListener('drop', e => {
  const el = target(e); if (!el) return;
  if (!D.from) { // a drag that started in the editor's own part of the page (Unbound's party dock)
   const ed = eds[el.dataset.pcxEd], ext = ed && ed.external && ed.external(); if (!ext) return;
   e.preventDefault(); clear(); try { ed.move(ext, spot(el)); } catch (err) { try { UI.toast(err.message || String(err), true); } catch {} } return;
  }
  e.preventDefault();
  const from = D.from, ed = eds[D.ed], to = spot(el), toEd = el.dataset.pcxEd, fromEd = D.ed; D.from = null; clear();
  if (!ed) return;
  if (toEd === fromEd && ((from.party && from.party === to.party) || (from.box && from.box === to.box && from.slot === to.slot))) return;
  try { ed.move(from, to, toEd); } catch (err) { try { UI.toast(err.message || String(err), true); } catch {} }
 });

 const st = document.createElement('style');
 st.textContent = `
.pcx{display:grid;gap:10px;margin-top:10px}
html body .pcx .pc-wall.pcx-wall{width:100%!important;max-width:600px!important;margin:0 auto!important}
.pcx-party{margin:0 auto;width:100%}
.pcx-cell{position:relative;display:grid;place-items:center;min-width:0;padding:0;border:0;background:transparent;cursor:pointer;color:inherit}
.pcx-cell img{width:88%;height:88%;object-fit:contain;image-rendering:pixelated;pointer-events:none}
.pcx-cell:hover{background:#ffffff18;box-shadow:inset 0 0 0 1px #ffffff99}
.pcx-cell.on{background:#ffffff24;box-shadow:inset 0 0 0 2px #fff,0 0 0 1px #4059a7}
.pcx-cell.picked{background:rgba(245,197,66,.28);box-shadow:inset 0 0 0 3px #f5c542}
.pcx-cell[draggable=true]{cursor:grab}.pcx-cell.dragging{opacity:.4}
.pcx-cell.drop-here,.pcx .pc-wall-arrow.drop-here{background:#6d91ff40;box-shadow:inset 0 0 0 2px #dbe5ff}
.pcx-party{display:grid;grid-template-columns:auto repeat(6,minmax(0,1fr));gap:6px;align-items:center;max-width:640px;padding:6px;border-radius:12px;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.1)}
.pcx-party .pcx-cell{aspect-ratio:1;border-radius:10px;background:rgba(255,255,255,.05)}
.pcx-plabel{padding:0 6px;font:800 11px system-ui;letter-spacing:.06em;text-transform:uppercase;opacity:.75}
@media (max-width:520px){.pcx-party{grid-template-columns:repeat(6,minmax(0,1fr))}.pcx-plabel{grid-column:1/-1}}`;
 document.head.appendChild(st);

 // move(ed, from, to): the same move a drag makes, for tap-to-move (side-by-side PCs, pcmix.js)
 globalThis.PcBox = Object.freeze({ html, use(ed, h) { eds[ed] = h; }, move(ed, from, to) { if (!eds[ed]) throw new Error('This save can’t move Pokémon here.'); return eds[ed].move(from, to, ed); } });
})();
