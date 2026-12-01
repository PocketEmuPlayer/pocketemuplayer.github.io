/* bag-page.js — ONE Inventory page for every editor (owner 2026-11-26: the same features for every game).
 * Money, the bag's pockets as tabs, a search box, each item with − / + / Max / Remove, and "Add an item" with the items
 * that pocket can take. Each editor gives its data and three writers:
 *   BagPage.html({ ed, title, money:{value,max}|{locked:'why'}|null, pockets:[{id,name,slots,maxQty,hasQty,items:
 *     [{item,name,qty,key?}], allowed:[[id,name]]}], current, note })
 *   BagPage.use(ed, { pick(pocketId), set(pocketId, item, qty, key), add(pocketId, item, qty), money(v) })
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const eds = {}, Q = { q: '' }; let last = null;
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const J = v => E(JSON.stringify(v));
 // each item's picture (PokeAPI's item sprites, by name); hidden if there isn't one
 const slug = n => String(n || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’'.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
 // older games' names for items PokeAPI files under their modern names
 const OLD = { 'parlyz-heal': 'paralyze-heal', 'x-defend': 'x-defense', 'x-special': 'x-sp-atk', 'thunderstone': 'thunder-stone', 'enigma-berry': 'enigma-berry', 'blackglasses': 'black-glasses', 'twistedspoon': 'twisted-spoon', 'silverpowder': 'silver-powder', 'nevermeltice': 'never-melt-ice', 'brightpowder': 'bright-powder', 'deepseatooth': 'deep-sea-tooth', 'deepseascale': 'deep-sea-scale', 'kings-rock': 'kings-rock', 'up-grade': 'up-grade', 'tinymushroom': 'tiny-mushroom', 'stardust': 'stardust' };
 const icon = n => `<img class="bag-ic" src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/${OLD[slug(n)] || slug(n)}.png" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
 function html(o) {
  last = o;
  const pk = o.pockets.find(p => p.id === o.current) || o.pockets[0];
  if (!pk) return '<div class="notice">This game’s bag can’t be read.</div>';
  const q = Q.q.trim().toLowerCase(), rows = pk.items.filter(r => !q || String(r.name).toLowerCase().includes(q) || String(r.item) === q);
  const call = (fn, ...a) => `BagPage.${fn}(${J(o.ed)},${a.map(J).join(',')})`;
  const qty = r => pk.hasQty === false ? '' : `<div class="ft-qty"><button type="button" aria-label="One fewer" onclick="${call('set', pk.id, r.item, r.qty - 1, r.key ?? null)}">−</button><b>${r.qty}</b><button type="button" aria-label="One more" onclick="${call('set', pk.id, r.item, Math.min(pk.maxQty, r.qty + 1), r.key ?? null)}">+</button></div>`;
  const money = !o.money ? '' : o.money.locked ? `<div class="card"><h3>Money</h3><p class="muted-note">${E(o.money.locked)}</p></div>`
   : `<div class="card"><h3>Money</h3><div class="row"><input id="bagMoney" type="number" min="0" max="${o.money.max}" value="${o.money.value}" style="max-width:12rem" aria-label="Money"><button class="btn" type="button" onclick="BagPage.money(${J(o.ed)})">Set money</button></div></div>`;
  return `${money}<div class="card bag-page" data-bag-ed="${E(o.ed)}">
   <div class="row g3-inline">${o.pockets.map(p => `<button class="btn${p.id === pk.id ? ' primary' : ''}" type="button" onclick="${call('pick', p.id)}">${E(p.name)} (${p.items.length})</button>`).join('')}</div>
   <p class="muted-note">${E(pk.name)}: ${pk.items.length} of ${pk.slots} slots used${pk.hasQty === false ? '' : ` · up to ${pk.maxQty} each`}.${o.note ? ' ' + E(o.note) : ''}</p>
   <div class="row"><input class="ft-search" id="bagSearch" type="search" value="${E(Q.q)}" placeholder="Search this pocket…" aria-label="Search this pocket" oninput="BagPage.search(this.value)"></div>
   <div class="ft-item-grid">${rows.map(r => `<div class="ft-item-card"><div class="bag-head">${icon(r.name)}<div><b>${E(r.name)}</b><small>#${r.item}</small></div></div>${qty(r)}<div class="row">${pk.hasQty === false ? '' : `<button class="btn" type="button" onclick="${call('set', pk.id, r.item, pk.maxQty, r.key ?? null)}">Max</button>`}<button class="btn danger" type="button" onclick="${call('set', pk.id, r.item, 0, r.key ?? null)}">Remove</button></div></div>`).join('') || `<div class="notice">${q ? 'Nothing in this pocket matches.' : 'This pocket is empty.'}</div>`}</div>
   <div class="row" style="margin-top:10px"><input id="bagItem" list="bagChoices" placeholder="Add an item…" style="max-width:16rem" aria-label="Item to add"><datalist id="bagChoices">${(pk.allowed || []).map(a => `<option value="${E(a[1])}"></option>`).join('')}</datalist>${pk.hasQty === false ? '' : `<input id="bagQty" type="number" min="1" max="${pk.maxQty}" value="1" style="max-width:6rem" aria-label="How many">`}<button class="btn primary" type="button" onclick="BagPage.add(${J(o.ed)},${J(pk.id)})">Add / set</button></div></div>`;
 }
 const run = (ed, fn, ...a) => { try { const h = eds[ed]; if (!h || !h[fn]) throw new Error('That isn’t available for this game.'); h[fn](...a); } catch (e) { toast(e.message || String(e), true); } };
 const A = {
  html, use(ed, h) { eds[ed] = h; },
  pick: (ed, id) => { Q.q = ''; run(ed, 'pick', id); },
  set: (ed, pocket, item, qty, key) => run(ed, 'set', pocket, Number(item), Math.max(0, Number(qty)), key),
  add(ed, pocket) {
   const pk = last && last.pockets.find(p => p.id === pocket);
   const name = String((document.getElementById('bagItem') || {}).value || '').trim().toLowerCase();
   const hit = pk && (pk.allowed || []).find(a => String(a[1]).toLowerCase() === name || String(a[0]) === name.replace(/^#/, ''));
   if (!hit) return toast('Choose an item from the list.', true);
   const qty = pk.hasQty === false ? 1 : Number((document.getElementById('bagQty') || {}).value);
   if (!Number.isInteger(qty) || qty < 1 || qty > pk.maxQty) return toast(`Enter how many (1 to ${pk.maxQty}).`, true);
   run(ed, 'add', pocket, Number(hit[0]), qty);
  },
  money(ed) {
   const v = Number((document.getElementById('bagMoney') || {}).value), max = last && last.money && last.money.max;
   if (!Number.isInteger(v) || v < 0 || (max && v > max)) return toast(`Money must be a whole number from 0 to ${(max || 0).toLocaleString()}.`, true);
   run(ed, 'money', v);
  },
  search(v) { Q.q = v; const el = document.activeElement; try { UI.render(); } catch {} const s = document.getElementById('bagSearch'); if (s && el && el.id === 'bagSearch') { s.focus(); s.setSelectionRange(v.length, v.length); } }
 };
 { const st = document.createElement('style'); st.textContent = '.bag-head{display:flex;gap:10px;align-items:center}.bag-head>div{display:grid}.bag-ic{width:36px;height:36px;object-fit:contain;image-rendering:pixelated;flex:none}'; document.head.appendChild(st); }
 globalThis.BagPage = Object.freeze(A);
})();
