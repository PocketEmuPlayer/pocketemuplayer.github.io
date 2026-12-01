/* nav-groups.js — fewer menu entries (owner 2026-11-26): related pages share one entry in the menu and show as tabs at the
 * top of the page. Every page is still there under its own address (#/boxes …), so links and code keep working.
 */
(() => {
 'use strict';
 const GROUPS = [
  { name: 'Pokémon', kids: [['party', 'Party'], ['boxes', 'PC Boxes'], ['strength', 'Training'], ['pcmix', 'Side by side'], ['allpc', 'All my Pokémon']] },
  { name: 'Progress', kids: [['story', 'Story'], ['perfectdex', 'Living Dex'], ['nuzlocke', 'Nuzlocke']] },
  { name: 'Saves', kids: [['manager', 'Save Manager'], ['structure', 'Save Files'], ['rescue', 'Save Rescue']] },
  { name: 'Create & import', kids: [['creation', 'Pokémon Creation'], ['newsave', 'New Save'], ['cards', 'Card Import'], ['gifts', 'Mystery Gift & files']] },
  { name: 'Battle & rankings', kids: [['battle', 'Battle Lab'], ['leaderboard', 'Leaderboards']] },
  { name: 'Game data', kids: [['romdex', 'Game Pokédex'], ['database', 'Unbound Database']] },
  { name: 'Tools & settings', kids: [['hex', 'Raw Hex Viewer'], ['diagnostics', 'Diagnostics'], ['companion', 'Companion'], ['feedback', 'Report or request']] }
 ];
 const groupOf = r => GROUPS.find(g => g.kids.some(k => k[0] === r));
 const last = {}; // the page last opened in each group: the menu entry goes back to it

 function nav() {
  try { if (String((document.getElementById('pxNavSearch') || {}).value || '').trim()) return; } catch {} // searching: the search shows pages on their own
  for (const g of GROUPS) {
   g.kids.forEach(([r], i) => {
    const b = document.querySelector(`#nav [data-tab="${r}"]`); if (!b) return;
    if (i) { b.style.setProperty('display', 'none', 'important'); return; }
    const t0 = b.querySelector('span:last-child'); if (t0 && t0.textContent !== g.name) t0.textContent = g.name;
    if (b.dataset.group !== g.name) {
     b.dataset.group = g.name;
     const t = b.querySelector('span:last-child'); if (t) t.textContent = g.name;
     b.setAttribute('onclick', ''); b.onclick = () => UI.go(last[g.name] || r);
    }
   });
  }
  // the group's entry looks chosen on any of its pages
  const cur = document.body.dataset.route, g = groupOf(cur);
  for (const x of GROUPS) { const b = document.querySelector(`#nav [data-tab="${x.kids[0][0]}"]`); if (b) { const on = x === g; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else if (cur !== x.kids[0][0]) b.removeAttribute('aria-current'); } }
  // a menu section left with nothing in it goes too
  for (const sec of document.querySelectorAll('#nav .px-nav-section')) { const any = [...sec.querySelectorAll('[data-tab]')].some(b => b.style.display !== 'none' && !b.hidden); sec.style.display = any ? '' : 'none'; }
 }
 function tabs() {
  const main = document.getElementById('main'), cur = document.body.dataset.route, g = groupOf(cur);
  const old = document.getElementById('ngTabs');
  if (!g) { if (old) old.remove(); return; }
  last[g.name] = cur;
  if (old && old.dataset.for === cur && old.parentElement === main && main.firstElementChild === old) return;
  if (old) old.remove();
  const el = document.createElement('nav'); el.id = 'ngTabs'; el.className = 'ng-tabs'; el.dataset.for = cur; el.setAttribute('aria-label', g.name);
  el.innerHTML = `<span class="ng-name">${g.name}</span>` + g.kids.map(([r, label]) => `<button type="button" class="ng-tab${r === cur ? ' on' : ''}"${r === cur ? ' aria-current="page"' : ''} data-go="${r}">${label}</button>`).join('');
  el.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b && b.dataset.go !== document.body.dataset.route) UI.go(b.dataset.go); });
  main.prepend(el);
 }
 // the menu's search box ("Find a tool") still finds every page: while searching, matching pages show on their own
 document.addEventListener('input', () => setTimeout(() => {
  let q = ''; try { q = String((document.getElementById('pxNavSearch') || {}).value || '').trim(); } catch {}
  if (!q) return nav();
  for (const g of GROUPS) g.kids.forEach(([r], i) => { const b = document.querySelector(`#nav [data-tab="${r}"]`); if (!b) return; if (i) { if (b.hidden) b.style.setProperty('display', 'none', 'important'); else b.style.removeProperty('display'); } const t = b.querySelector('span:last-child'); if (t) t.textContent = i ? g.kids[i][1] : (q ? g.kids[0][1] : g.name); });
  for (const sec of document.querySelectorAll('#nav .px-nav-section')) sec.style.display = '';
 }, 0), true);
 const run = () => { try { nav(); tabs(); } catch {} };
 new MutationObserver(run).observe(document.getElementById('main') || document.body, { childList: true });
 const navEl = document.getElementById('nav'); if (navEl) new MutationObserver(() => { try { nav(); } catch {} }).observe(navEl, { childList: true, subtree: true });
 addEventListener('DOMContentLoaded', run); setTimeout(run, 0);

 const st = document.createElement('style');
 st.textContent = `
.ng-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 14px;padding:6px;border-radius:14px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.08)}
.ng-name{padding:0 10px 0 6px;font:900 12px system-ui;letter-spacing:.08em;text-transform:uppercase;opacity:.75}
.ng-tab{padding:8px 14px;border-radius:10px;border:1px solid transparent;background:transparent;color:inherit;font:700 14px system-ui;cursor:pointer}
.ng-tab:hover,.ng-tab:focus-visible{border-color:rgba(255,255,255,.25)}
.ng-tab.on{background:#ffcb05;color:#1a1300}
@media (max-width:640px){.ng-name{flex-basis:100%;padding:2px 6px}.ng-tab{flex:1 1 auto;padding:8px 10px;font-size:13px}}`;
 document.head.appendChild(st);
 globalThis.NavGroups = Object.freeze({ GROUPS, groupOf });
})();
