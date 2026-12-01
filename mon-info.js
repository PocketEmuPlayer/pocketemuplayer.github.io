/* mon-info.js — click a Pokémon anywhere on the site and an information box appears next to it (owner 2026-11-26).
 * - Species facts for any Pokémon picture: Pokédex number, types, base stats, abilities (Showdown's public Pokédex
 *   data, fetched once and kept for the visit).
 * - For a Pokémon in the open save (PC box cells, party row, party list): its own details from the editor that has it
 *   (nickname, level, nature, item, ability, moves, IVs/EVs, shiny), through MonInfo.use(ed, where => details).
 * The box is a small floating card; click elsewhere, press Esc or ✕ to close. It never changes anything.
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const eds = {};
 let dex = null, dexP = null, byNum = null;
 const loadDex = () => dexP || (dexP = fetch('https://play.pokemonshowdown.com/data/pokedex.json', { credentials: 'omit' }).then(r => r.json()).then(d => { dex = d; byNum = {}; for (const [k, v] of Object.entries(d)) if (v.num > 0 && !v.forme && !byNum[v.num]) byNum[v.num] = k; return d; }).catch(() => { dexP = null; return null; }));
 const idOf = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
 // the species from a sprite address (Showdown "/sprites/.../name.png|gif", PokeAPI "/pokemon/123.png", "national123")
 function speciesOf(src) {
  const u = String(src || ''); let m;
  if ((m = u.match(/national(\d+)/))) return { num: +m[1] };
  if ((m = u.match(/\/pokemon\/(?:[a-z-]+\/)*(\d+)\.png/))) return { num: +m[1] };
  if ((m = u.match(/\/sprites\/[^/]+\/([a-z0-9-]+)\.(?:png|gif)/i))) return { id: idOf(m[1]) };
  return null;
 }
 const TYPE = { Normal: '#a8a77a', Fire: '#ee8130', Water: '#6390f0', Electric: '#f7d02c', Grass: '#7ac74c', Ice: '#96d9d6', Fighting: '#c22e28', Poison: '#a33ea1', Ground: '#e2bf65', Flying: '#a98ff3', Psychic: '#f95587', Bug: '#a6b91a', Rock: '#b6a136', Ghost: '#735797', Dragon: '#6f35fc', Dark: '#705746', Steel: '#b7b7ce', Fairy: '#d685ad' };
 const SL = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
 let box = null, anchor = null;
 function close() { if (box) { box.remove(); box = null; anchor = null; } }
 function place(el) {
  const r = el.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  let x = r.right + 10, y = r.top;
  if (x + w > innerWidth - 8) x = r.left - w - 10;
  if (x < 8) x = Math.max(8, Math.min(innerWidth - w - 8, r.left));
  if (x === Math.max(8, Math.min(innerWidth - w - 8, r.left))) y = r.bottom + 8;
  y = Math.max(8, Math.min(innerHeight - h - 8, y));
  box.style.left = x + 'px'; box.style.top = y + 'px';
 }
 function render(sp, own, img) {
  const s = sp && dex && (sp.id ? dex[sp.id] : byNum && dex[byNum[sp.num]]);
  const name = (own && own.species) || (s && s.name) || 'Pokémon';
  const types = s ? s.types.map(t => `<span class="mi-type" style="background:${TYPE[t] || '#777'}">${E(t)}</span>`).join('') : '';
  const stats = s ? Object.entries(s.baseStats).map(([k, v]) => `<div class="mi-stat"><span>${SL[k]}</span><i><b style="width:${Math.min(100, v / 1.8)}%"></b></i><em>${v}</em></div>`).join('') : '';
  const abil = s ? Object.values(s.abilities).join(' / ') : '';
  const mine = own ? `<div class="mi-own">
    <div class="mi-row"><b>${E(own.nickname || name)}</b>${own.level ? `<span>Lv.${own.level}</span>` : ''}${own.shiny ? '<span class="mi-shiny">★ Shiny</span>' : ''}${own.egg ? '<span>Egg</span>' : ''}</div>
    ${[['Nature', own.nature], ['Ability', own.ability], ['Held item', own.item], ['Trainer', own.ot]].filter(x => x[1]).map(([k, v]) => `<div class="mi-kv"><span>${k}</span><b>${E(v)}</b></div>`).join('')}
    ${own.moves && own.moves.filter(Boolean).length ? `<div class="mi-moves">${own.moves.filter(Boolean).map(m => `<span>${E(m)}</span>`).join('')}</div>` : ''}
    ${own.ivs ? `<div class="mi-kv"><span>${own.ivName || 'IVs'}</span><b>${E(Object.values(own.ivs).join(' / '))}</b></div>` : ''}
    ${own.evs ? `<div class="mi-kv"><span>${own.evName || 'EVs'}</span><b>${E(Object.values(own.evs).join(' / '))}</b></div>` : ''}
    ${own.where ? `<small class="mi-where">${E(own.where)}</small>` : ''}</div>` : '';
  box.innerHTML = `<button type="button" class="mi-x" aria-label="Close">✕</button>
   <div class="mi-head"><img src="${E(img)}" alt=""><div><small>${s ? '#' + String(s.num).padStart(3, '0') : ''}</small><h4>${E(name)}</h4><div>${types}</div></div></div>
   ${mine}${s ? `<div class="mi-stats">${stats}<small>Base stats · ${Object.values(s.baseStats).reduce((a, b) => a + b, 0)} total</small></div><div class="mi-kv"><span>Can have</span><b>${E(abil)}</b></div>` : (dexP ? '<p class="mi-wait">Loading…</p>' : '')}`;
  box.querySelector('.mi-x').onclick = close;
 }
 // a click often re-draws the page (the box selects the slot): find the same cell again in the new page
 function again(el) {
  if (el.isConnected) return el;
  const d = el.dataset || {}; let q = '';
  if (d.pcxSlot) q = `.pcx-cell[data-pcx-ed="${d.pcxEd}"][data-pcx-box="${d.pcxBox}"][data-pcx-slot="${d.pcxSlot}"]`;
  else if (d.pcxParty) q = `.pcx-cell[data-pcx-ed="${d.pcxEd}"][data-pcx-party="${d.pcxParty}"]`;
  if (!q && el.getAttribute && el.getAttribute('onclick')) { const oc = el.getAttribute('onclick'); return [...document.querySelectorAll('[onclick]')].find(x => x.getAttribute('onclick') === oc) || null; }
  return (q && document.querySelector(q)) || null;
 }
 async function show(el, img, where, ed) {
  close();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const el2 = again(el); if (el2) { el = el2; img = el.querySelector('img') || img; } else if (!el.isConnected) return;
  const sp = speciesOf(img.currentSrc || img.src);
  let own = null; try { if (ed && where && eds[ed]) own = eds[ed](where); } catch {}
  if (!sp && !own) return;
  box = document.createElement('div'); box.className = 'mi'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Pokémon information');
  anchor = el; document.body.appendChild(box);
  render(sp, own, img.currentSrc || img.src); place(el);
  if (!dex) { await loadDex(); if (box && anchor === el) { render(sp, own, img.currentSrc || img.src); place(el); } }
 }
 // which Pokémon was clicked: a PC box / party cell (with the editor that owns it), or any Pokémon picture
 function whereOf(t) {
  const c = t.closest('.pcx-cell');
  if (c) return { el: c, ed: c.dataset.pcxEd, where: c.dataset.pcxParty ? { party: +c.dataset.pcxParty } : { box: +c.dataset.pcxBox, slot: +c.dataset.pcxSlot } };
  // list rows: the editor's own click names the Pokémon
  const row = t.closest('[onclick]'); const oc = row && row.getAttribute('onclick') || ''; let m;
  if ((m = oc.match(/G3E\.pickParty\((\d+)\)/))) return { el: row, ed: 'gen3', where: { party: +m[1] + 1 } };
  if ((m = oc.match(/ClassicEditor\.ui\.pickParty\((\d+)\)/))) return { el: row, ed: 'classic', where: { party: +m[1] } };
  if ((m = oc.match(/G3E\.pickTrain\('p(\d)'\)/))) return { el: row, ed: 'gen3', where: { party: +m[1] + 1 } };
  if ((m = oc.match(/G3E\.pickTrain\('b(\d+)-(\d+)'\)/))) return { el: row, ed: 'gen3', where: { box: +m[1], slot: +m[2] } };
  if ((m = oc.match(/TrainPage\.pick\(&quot;(\w+)&quot;,&quot;p(\d+)&quot;\)|TrainPage\.pick\("(\w+)","p(\d+)"\)/))) { const ed = m[1] || m[3], n = +(m[2] || m[4]); return { el: row, ed, where: { party: ed === 'gen3' ? n + 1 : n } }; }
  if ((m = oc.match(/TrainPage\.pick\("(\w+)","b(\d+)[-:](\d+)"\)/))) return { el: row, ed: m[1], where: { box: +m[2], slot: +m[3] } };
  return null;
 }
 const isMonImg = img => img && img.tagName === 'IMG' && !img.closest('.mi, #nav, .lb-card, .hs, .bx, .ms-cover, .ms-ccover') && speciesOf(img.currentSrc || img.src);
 const sprite = n => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${n}.png`;
 document.addEventListener('click', e => {
  if (box && box.contains(e.target)) return;
  const card = e.target.closest && e.target.closest('.cd-mon');
  if (card && !e.target.closest('button')) { const n = Number((card.querySelector('small') || {}).textContent?.replace(/[^0-9]/g, '')); if (n) { const fake = Object.assign(new Image(), { src: sprite(n) }); setTimeout(() => show(card, fake), 0); return; } }
  const w = whereOf(e.target);
  const img = (w && w.el.querySelector('img')) || (e.target.tagName === 'IMG' ? e.target : e.target.closest('button, .g3-row, .ce-tile, .party-card, .pc-party-slot, .cd-mon, .ms-team, .ps-team li')?.querySelector('img'));
  if (img && isMonImg(img)) { setTimeout(() => show(w ? w.el : (img.closest('button, .g3-row, .ce-tile, li, .cd-mon') || img), img, w && w.where, w && w.ed), 0); return; }
  if (box) close();
 }, true);
 addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
 const keep = () => { if (!box || !anchor) return; if (!anchor.isConnected) { const n = again(anchor); if (n) anchor = n; else return close(); } place(anchor); }; // a page re-draw keeps the box on the same Pokémon
 addEventListener('scroll', keep, true);
 new MutationObserver(keep).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
 const st = document.createElement('style');
 st.textContent = `
.mi{position:fixed;z-index:99990;width:min(300px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;padding:12px;border-radius:14px;background:#12161fee;border:1px solid rgba(255,255,255,.16);box-shadow:0 14px 40px rgba(0,0,0,.6);color:#eef1f6;font:13px/1.4 system-ui;backdrop-filter:blur(6px)}
.mi-x{position:absolute;top:6px;right:8px;border:0;background:none;color:#aab2bf;font-size:14px;cursor:pointer}
.mi-head{display:flex;gap:10px;align-items:center;margin-bottom:8px}.mi-head img{width:64px;height:64px;object-fit:contain;image-rendering:pixelated}
.mi-head small{opacity:.65}.mi-head h4{margin:0 0 4px;font-size:17px}
.mi-type{display:inline-block;margin-right:4px;padding:1px 8px;border-radius:999px;font:800 11px system-ui;color:#fff;text-shadow:0 1px 1px #0007}
.mi-own{display:grid;gap:4px;margin:6px 0 8px;padding:8px;border-radius:10px;background:rgba(255,255,255,.05)}
.mi-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.mi-row span{font-size:12px;opacity:.85}.mi-shiny{color:#ffcb05;opacity:1!important}
.mi-kv{display:flex;justify-content:space-between;gap:10px}.mi-kv span{opacity:.7}.mi-kv b{text-align:right;font-weight:600}
.mi-moves{display:grid;grid-template-columns:1fr 1fr;gap:4px}.mi-moves span{padding:3px 6px;border-radius:6px;background:rgba(255,255,255,.07);font-size:12px}
.mi-where{opacity:.6}
.mi-stats{display:grid;gap:3px;margin-bottom:6px}.mi-stat{display:grid;grid-template-columns:34px 1fr 30px;gap:6px;align-items:center}.mi-stat span{opacity:.7;font-size:11px}
.mi-stat i{height:6px;border-radius:3px;background:rgba(255,255,255,.1);overflow:hidden}.mi-stat i b{display:block;height:100%;background:#ffcb05}.mi-stat em{font-style:normal;text-align:right;font-size:12px}
.mi-stats small{opacity:.6}.mi-wait{opacity:.7;margin:4px 0}`;
 document.head.appendChild(st);
 globalThis.MonInfo = Object.freeze({ use(ed, fn) { eds[ed] = fn; }, show, close });
})();
