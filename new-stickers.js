/* "NEW!" stickers on everything clickable that this update added (compared with the previous live site).
 * The first click on a stickered control pops its sticker out of existence and remembers that in this
 * browser (localStorage), so it never comes back. To sticker a future update, add entries to NEW below
 * (a new id per feature); old ids that are no longer listed are simply ignored.
 */
(() => {
 'use strict';
 const NEW = [
  // Only what this update adds compared with the live site (commit 8600649, 2026-11-24). That update's own stickers
  // (Card Import, New Save, Load a save, the Gen III tiles, Party / PC Boxes / Creation / Inventory / Save Manager /
  // Hex / Build details / Leaderboards / Structure, Undo, kept edits, Unbound Add Item, the leaderboard save picker)
  // came off once it was live.
  { id: 'nav-2611-passports', sel: '#nav [data-tab="passports"]' },
  { id: 'intro-film-2612', sel: '.px-intro-replay' },
  // Passports, PKHeX in the browser, real-origin creation, Unbound rules check
  { id: 'pkhex-check-2611', sel: 'button[onclick="PassportsPage.pkhex()"]' },
  { id: 'unbound-rules-2611', sel: 'button[onclick="PassportsPage.rules()"]' },
  { id: 'real-origin-2611', sel: '.ce-legal:not([data-lock])' },
  { id: 'showdown-2611', sel: '#cdExport' },
  // The menu groups related pages (nav-groups.js): a page inside a group wears its sticker on its tab at the top of
  // the page, and the group's menu entry wears one while it holds something new.
  { id: 'nav-2611-pokemon', sel: '#nav [data-tab="party"]' },   // Side by side, All my Pokémon
  { id: 'nav-2611-progress', sel: '#nav [data-tab="story"]' },  // Living Dex for every game, Nuzlocke
  { id: 'tab-2611-pcmix', sel: '.ng-tab[data-go="pcmix"]' },
  { id: 'tab-2611-allpc', sel: '.ng-tab[data-go="allpc"]' },
  { id: 'nav-2611-perfectdex', sel: '.ng-tab[data-go="perfectdex"]' },
  { id: 'nav-2611-nuzlocke', sel: '.ng-tab[data-go="nuzlocke"]' },
  { id: 'nav-2611-rescue', sel: '.ng-tab[data-go="rescue"]' },
  { id: 'nav-2611-gifts', sel: '.ng-tab[data-go="gifts"]' },
  { id: 'nav-2611-feedback', sel: '.ng-tab[data-go="feedback"]' },
  { id: 'nav-2611-romdex', sel: '#nav [data-tab="romdex"]' },
  { id: 'nav-2611-savehelp', sel: '#nav [data-tab="savehelp"]' },
  { id: 'a11y-2611', sel: '#a11yBtn' },
  { id: 'report-2611', sel: '.hg-report' },
  { id: 'trainer-2611', sel: '.g3-trainer > h3, .ce-trainer-h' },
  { id: 'savehelp-2611', sel: '.hg-help' },
  { id: 'islands-2611', sel: 'button[onclick^="G3E.unlockIsland"]' },
  { id: 'evolve-2611', sel: '.ce-evo, .g3-evo' },
  // Pokémon Radical Red: pages that now work for its saves (shown only while a Radical Red save is open)
  { id: 'rr-2611', sel: ['creation', 'strength', 'inventory', 'story', 'cards'].map(t => `html[data-cfru="radicalred"] #nav [data-tab="${t}"]`).join(', '), each: el => 'rr-2611-' + el.dataset.tab }
 ];
 const KEY = 'pxNewStickersSeen';
 const seen = (() => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } })();
 const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch {} };
 const SRC = 'stickers/new.svg?v=2';

 function place() {
  // Stickers tied to the open save (Radical Red) come off when another save is opened.
  if (document.documentElement.dataset.cfru !== 'radicalred') for (const img of document.querySelectorAll('img.px-new[data-new-id^="rr-2611-"]')) { const host = img.parentElement; img.remove(); if (host && host.dataset.newSticker === img.dataset.newId) delete host.dataset.newSticker; }
  for (const n of NEW) {
   if (!n.each && seen.has(n.id)) continue;
   for (const el of document.querySelectorAll(n.sel)) {
    const id = n.each ? n.each(el) : n.id;
    if (seen.has(id)) continue;
    if (el.querySelector(':scope > .px-new')) continue;
    if (el.dataset.lockSticker || el.querySelector(':scope > .px-lock, :scope > .px-soon')) continue; // locked or coming soon: never NEW
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const img = Object.assign(document.createElement('img'), { src: SRC, alt: '', className: 'px-new', draggable: false });
    img.setAttribute('aria-hidden', 'true');
    img.dataset.newId = id;
    el.appendChild(img);
    el.dataset.newSticker = id;
   }
  }
 }

 /* Pop: a copy of the sticker swells, spins and vanishes in a little burst of stars, drawn on top of the page
    so it still plays when the click re-renders or leaves the page. */
 function pop(img) {
  const r = img.getBoundingClientRect();
  if (!r.width) return;
  const fx = document.createElement('div');
  fx.className = 'px-new-fx';
  fx.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px`;
  const ghost = Object.assign(document.createElement('img'), { src: SRC, alt: '' });
  ghost.style.width = r.width + 'px';
  fx.appendChild(ghost);
  const colors = ['#ffcb05', '#ffffff', '#ff5a4e', '#2a75bb', '#ffcb05', '#ffffff', '#ff5a4e', '#2a75bb'];
  colors.forEach((c, i) => {
   const s = document.createElement('i');
   const a = (i / colors.length) * Math.PI * 2 + Math.random() * 0.4, d = 34 + Math.random() * 22;
   s.style.cssText = `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--c:${c};animation-delay:${60 + i * 12}ms`;
   fx.appendChild(s);
  });
  document.body.appendChild(fx);
  setTimeout(() => fx.remove(), 900);
 }

 document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-new-sticker]');
  if (!el) return;
  const id = el.dataset.newSticker;
  if (seen.has(id)) return;
  seen.add(id); save();
  const imgs = document.querySelectorAll(`.px-new[data-new-id="${id}"]`);
  const clicked = el.querySelector(':scope > .px-new');
  if (clicked) pop(clicked);
  imgs.forEach(i => { i.parentElement && delete i.parentElement.dataset.newSticker; i.remove(); });
 }, true);

 // The site re-renders pages often: re-place stickers after each change (batched).
 let queued = false;
 new MutationObserver(() => { if (queued) return; queued = true; setTimeout(() => { queued = false; place(); }, 60); })
  .observe(document.body, { childList: true, subtree: true });
 place();

 const css = `.px-new{position:absolute;top:-18px;right:-18px;width:50px;height:auto;z-index:6;pointer-events:none;transform-origin:50% 55%;
  animation:px-new-wiggle 3.2s ease-in-out infinite;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
#nav .px-new,nav .px-new{width:40px;top:-10px;right:-6px}
.hg-actions .px-new,.g3-bar .px-new{top:-22px;right:-20px}
@keyframes px-new-wiggle{0%,82%,100%{transform:rotate(0) scale(1)}86%{transform:rotate(-9deg) scale(1.08)}90%{transform:rotate(8deg) scale(1.08)}94%{transform:rotate(-4deg) scale(1.03)}}
.px-new-fx{position:fixed;z-index:9999;pointer-events:none;width:0;height:0}
.px-new-fx img{position:absolute;left:0;top:0;translate:-50% -50%;animation:px-new-pop .55s cubic-bezier(.2,.9,.3,1.3) forwards}
.px-new-fx i{position:absolute;left:-4px;top:-4px;width:8px;height:8px;background:var(--c);opacity:0;
  clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%);animation:px-new-star .6s ease-out forwards}
@keyframes px-new-pop{0%{transform:scale(1) rotate(0);opacity:1}35%{transform:scale(1.45) rotate(-16deg);opacity:1}100%{transform:scale(0) rotate(160deg);opacity:0}}
@keyframes px-new-star{0%{transform:translate(0,0) scale(.4);opacity:0}25%{opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(1.3) rotate(90deg);opacity:0}}
@media (prefers-reduced-motion:reduce){.px-new{animation:none}.px-new-fx img{animation:px-new-fade .3s forwards}.px-new-fx i{display:none}@keyframes px-new-fade{to{opacity:0}}}`;
 const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

 globalThis.NewStickers = Object.freeze({ reset() { seen.clear(); save(); place(); }, ids: NEW.map(n => n.id) });
})();
