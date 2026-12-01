/* Lock stickers: a padlock on every menu entry and control that doesn't work (or shouldn't be used) with the
 * save that is open. Hover or tap shows why. Unlike the NEW stickers they never pop off: they come and go with
 * the open save (an Unbound save unlocks everything, a Gen III or Gen I/II/IV/V save locks what it can't use).
 * Code that disables a control for a game reason marks it with data-lock="why"; for an <input>/<select> the
 * sticker goes on its field (the control itself can't hold an image).
 */
(() => {
 'use strict';
 const SRC = 'stickers/lock.svg?v=1';
 const kind = () => {
  try { if (state) return 'unbound'; } catch {}
  if (globalThis.Gen3Editor && Gen3Editor.active) return 'gen3';
  if (globalThis.ClassicEditor && ClassicEditor.active) return 'classic';
  return '';
 };
 const label = () => { try { return kind() === 'gen3' ? Gen3Editor.label : kind() === 'classic' ? ClassicEditor._test.view().game : ''; } catch { return 'this game'; } };
 /* Pages that don't work for the open save, and why. */
 function lockedPages() {
  const k = kind(), g = label(), out = {};
  if (k === 'unbound' && globalThis.CFRUProfile && CFRUProfile.current === 'radicalred') {
   out.battle = 'Battle Lab isn’t available for Pokémon Radical Red: its later gym leaders change their teams as you progress, and that isn’t read from the game yet.';
  }
  if (k === 'classic') {
   // Battle Lab works for every game now (classic-editor.js P.battle), so it is no longer locked here
   const hasBag = (() => { try { const m = { 1: Gen1Inspect, 2: Gen2Inspect, 4: Gen4Inspect, 5: Gen5Inspect }[ClassicEditor._test.S.gen]; return !!(m && m.editor && m.editor.bag); } catch { return false; } })();
   if (!hasBag) out.inventory = `Editing the bag isn't available for ${g} yet.`;
  }
  return out;
 }
 function stick(host, why) {
  let img = host.querySelector(':scope > .px-lock');
  if (img) { if (img.title !== why) { img.title = why; host.title = why; } return; }
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.querySelectorAll(':scope > .px-new').forEach(n => n.remove()); // locked things never wear a NEW sticker
  img = Object.assign(document.createElement('img'), { src: SRC, alt: '', className: 'px-lock', draggable: false, title: why });
  host.appendChild(img); host.dataset.lockSticker = '1'; host.title = why; host.setAttribute('aria-disabled', 'true');
 }
 function unstick(host) { if (!host.dataset.lockSticker) return; const img = host.querySelector(':scope > .px-lock'); if (img) img.remove(); delete host.dataset.lockSticker; host.removeAttribute('title'); host.removeAttribute('aria-disabled'); }
 function place() {
  const pages = lockedPages();
  for (const b of document.querySelectorAll('#nav [data-tab]')) { const why = pages[b.dataset.tab]; if (why) stick(b, why); else unstick(b); }
  // Controls marked by the pages themselves.
  for (const el of document.querySelectorAll('#main [data-lock]')) {
   const host = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? (el.closest('.field') || el.parentElement) : el;
   if (host) stick(host, el.getAttribute('data-lock'));
  }
  // A sticker left on something no longer locked.
  for (const host of document.querySelectorAll('#main [data-lock-sticker]')) if (!host.matches('[data-lock]') && !host.querySelector('[data-lock]')) unstick(host);
 }
 const css = `.px-lock{position:absolute;top:-12px;right:-10px;width:30px;height:auto;z-index:6;pointer-events:auto;cursor:help;filter:saturate(1.05)}
#nav .px-lock{width:26px;top:-6px;right:-4px}
.field>.px-lock{top:-6px;right:-6px;width:26px}
[data-lock-sticker]{opacity:.82}
#nav [data-lock-sticker]{opacity:.7}`;
 const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
 // A locked button can't be used: the click (or Enter/Space on it) is stopped before the button sees it, and a toast says why.
 document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('.px-lock, [data-lock-sticker]');
  if (!t) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const host = t.classList.contains('px-lock') ? t.parentElement : t, why = host.title || (host.querySelector && host.querySelector('.px-lock')?.title);
  if (why) try { UI.toast(why, false); } catch {}
 }, true);
 let queued = false;
 new MutationObserver(() => { if (queued) return; queued = true; setTimeout(() => { queued = false; place(); }, 80); }).observe(document.body, { childList: true, subtree: true });
 place();
 globalThis.LockStickers = Object.freeze({ refresh: place, lockedPages });
})();
