/* tidy.js — page clean-up from the owner's player review (2026-11-26).
 * - Saves pages: "Your saves" (my-saves.js) is the one list of saves. The older lists that said "No saves yet" next to it
 *   are taken out: Save Manager's "All saves in this browser", Save Files' old shelf ("No files remembered yet",
 *   "Remembered files", "Possible game profiles"), and the "Kept edits" cards while they're empty.
 * - Words meant for developers are said plainly.
 * - "Read only" labels that are no longer true are corrected.
 */
(() => {
 'use strict';
 const WORDS = [
  [/\bMODERN BRANCH\b/g, 'Unbound editor'], [/\bSAVE THEME READ\b/g, 'Wallpapers from your save'],
  [/Hard boundary/g, 'What it never does'], [/Companion never writes save bytes\./g, 'The Companion never changes your save.'],
  [/It can recommend an action; the owning feature branch must still perform its normal preview\/verification\/apply flow\./g, 'It can suggest something; you make the change on the page for it, with the usual checks.'],
  [/Preferences are browser-local\. Easter-egg advice remains occasional and Companion still has zero save-write authority\./g, 'These settings stay in this browser. The Companion never changes your save.'],
  [/\bOBSERVER ONLY\b/g, 'Suggestions only'],
  [/Converter Created, Not Dev Tested/g, 'Not yet checked in the game'],
  [/Not dev tested games \(adults only\)/g, 'Games not yet checked in the real game'],
  [/Not dev tested games are on\./g, 'Games not yet checked in the real game are on.'],
  [/Functional on new-game saves/g, 'Checked in the game'],
  [/Read-only progression intelligence\.[^<]*/g, 'Your badges and how far the story has gone.'],
  [/Read only: nothing here changes a save\./g, 'Open a save to change its badges or story.'],
  [/Read only\. Nothing here changes a save\./g, 'Open a save to change its badges or story.']
 ];
 const KICKERS = [[/YOUR SAVE \/ READ ONLY/, 'YOUR SAVE / STORY']];
 function words(root) {
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const list = [];
  while (tw.nextNode()) list.push(tw.currentNode);
  for (const n of list) { let t = n.nodeValue, o = t; for (const [re, s] of WORDS) t = t.replace(re, s); if (document.body.dataset.route === 'story') for (const [re, s] of KICKERS) t = t.replace(re, s); if (t !== o) n.nodeValue = t; }
 }
 function saves(main) {
  const r = document.body.dataset.route;
  if (r === 'manager') main.querySelectorAll('.sw-card').forEach(e => e.remove());
  if (r === 'structure') {
   main.querySelectorAll('.px-savefiles-hero, .px-savefiles-layout').forEach(e => e.remove());
   main.querySelectorAll('.px-details').forEach(e => e.remove()); // old shelf notes
   for (const id of ['ceShelfCard', 'g3ShelfCard']) { const c = document.getElementById(id); if (c && !c.querySelector('button')) c.remove(); }
   main.querySelectorAll('.px-page-index').forEach(e => e.remove());
  }
 }
 // the POPULAR! sticker on the Play button in the menu (owner 2026-11-26)
 function popular() {
  const b = document.querySelector('#nav [data-tab="emulation"]'); if (!b || b.querySelector('.px-popular')) return;
  b.querySelectorAll('.px-new').forEach(x => x.remove()); b.style.position = 'relative';
  const i = Object.assign(document.createElement('img'), { src: 'stickers/popular.svg?v=1', alt: '', className: 'px-popular' }); i.setAttribute('aria-hidden', 'true'); b.appendChild(i);
 }
 { const st = document.createElement('style'); st.textContent = '.px-popular{position:absolute;top:-14px;right:-18px;width:86px;transform:rotate(8deg);pointer-events:none;filter:drop-shadow(0 3px 6px rgba(0,0,0,.6));z-index:3}'; document.head.appendChild(st); }
 new MutationObserver(popular).observe(document.getElementById('nav') || document.body, { childList: true, subtree: true });
 addEventListener('DOMContentLoaded', popular); setTimeout(popular, 0);
 // phones: the top bar on one row (Menu, Load Save, ?, Tools), the page's own heading shorter
 { const st = document.createElement('style'); st.textContent = `/* page titles: a dark backing so the intro line reads over the paintings (5-hour loop, round 19) */
body.px-app .px-page-hero{background:linear-gradient(90deg,rgba(6,9,16,.78),rgba(6,9,16,.45))!important;border-radius:16px}
body.px-app .px-page-hero .lede{color:#e5e9f0!important;text-shadow:0 1px 2px rgba(0,0,0,.8)}
@media (max-width:700px){body.px-app .px-page-hero .lede{display:none}body.px-app .px-page-hero{margin-bottom:10px!important;padding:10px 12px!important}body.px-app .px-page-hero h1{font-size:30px!important;margin:2px 0!important}}
@media (max-width:640px){
html body.px-app .topbar{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:6px!important;padding:8px 10px!important;min-height:0!important}
html body.px-app .topbar>*{margin:0!important}
html body.px-app .topbar .btn{padding:7px 10px!important;font-size:13px!important;min-height:36px!important;white-space:nowrap}
html body.px-app .topbar .mobile-nav-toggle{flex:1 1 auto!important;order:0}
html body.px-app .topbar .px-mobile-menu{order:3}
html body.px-app .topbar #crumb,html body.px-app .topbar .crumb{display:none!important}
html body.px-app .topbar>div{display:flex!important;gap:6px!important;flex-wrap:nowrap!important;width:auto!important}
html body.px-app .px-page-hero p,html body.px-app .page-hero p{font-size:12px!important}
}`; document.head.appendChild(st); }
 // phones: picking a Pokémon in a list jumps to its edit form below
 document.addEventListener('click', e => {
  if (innerWidth > 760) return; const row = e.target.closest && e.target.closest('#main .g3-row, #main .ce-tile'); if (!row || row.closest('.tp')) return;
  setTimeout(() => { const f = document.querySelector('#main .mf, #main .g3-form'); if (f) f.closest('.card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120);
 });
 let busy = false;
 const run = () => { if (busy) return; busy = true; try { const m = document.getElementById('main'); if (m) { saves(m); words(m); } } finally { busy = false; } };
 new MutationObserver(() => { if (!busy) requestAnimationFrame(run); }).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
 addEventListener('DOMContentLoaded', run);
})();
