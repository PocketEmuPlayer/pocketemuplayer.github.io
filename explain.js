/* explain.js — explanations are an optional read (owner 2026-11-26): long help text on any page folds into a small
 * "?" button that opens it in a pop-up, and "Where's my save file?" is a pop-up (from the home page's button) instead of
 * its own menu entry.
 * Folded: .muted-note / .hg-note paragraphs longer than a couple of lines, and each page's "how it works" steps
 * (.px-guide). Kept in place: short notes, notes with controls in them, and warnings (can't be undone, replaces, erases…).
 * A folded note stays in the page, hidden, so code that updates it still works; the pop-up shows it as it is then.
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const WARN = /can[’']?t be undone|cannot be undone|not be undone|warning|careful|will replace|replaces|overwrit|erase|deleted|lose|lost|never commit|danger/i;

 function show(title, html) {
  const m = document.getElementById('modal'), t = document.getElementById('modalTitle'), b = document.getElementById('modalBody');
  if (!m || !t || !b) return;
  t.textContent = title; b.innerHTML = `<div class="ex-body">${html}</div>`; m.classList.add('show');
  const c = m.querySelector('.dialoghead button'); if (c) c.focus();
 }
 function titleOf(el) {
  const box = el.closest('.card, section, article, .px-guide') || el.parentElement;
  const h = box && box.querySelector('h2, h3, h4');
  const t = h && h.textContent.replace(/\s+/g, ' ').trim();
  return t || (document.title || '').split('·')[0].trim() || 'About this';
 }
 function fold(root) {
  for (const el of (root || document).querySelectorAll('#main .muted-note, #main .hg-note, #main .px-guide, #main .lib-muted')) {
   if (el.dataset.ex) continue;
   const guide = el.classList.contains('px-guide'), text = el.textContent.replace(/\s+/g, ' ').trim();
   if (!text || (!guide && (text.length < 170 || WARN.test(text) || el.querySelector('input, select, textarea, button, details') || el.closest('.modal, [data-ex-keep]')))) { el.dataset.ex = 'keep'; continue; }
   el.dataset.ex = 'folded'; el.hidden = true;
   const b = document.createElement('button');
   b.type = 'button'; b.className = 'ex-btn' + (guide ? ' ex-guide' : '');
   b.innerHTML = `<span class="ex-q" aria-hidden="true">?</span>${guide ? 'How this page works' : 'More about this'}`;
   b.addEventListener('click', () => show(guide ? 'How this page works' : titleOf(el), el.innerHTML));
   el.before(b);
  }
 }
 // the Leaderboards tour no longer starts by itself: its own button starts it
 function tourButton() {
  if (document.body.dataset.route !== 'leaderboard' || document.getElementById('exTour') || typeof LeaderboardTour === 'undefined') return;
  const main = document.getElementById('main'), at = main && main.querySelector('.card'); if (!at) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'exTour'; b.className = 'ex-btn';
  b.innerHTML = '<span class="ex-q" aria-hidden="true">?</span>Take the quick tour';
  b.addEventListener('click', () => LeaderboardTour.replay()); at.before(b);
 }
 new MutationObserver(() => { fold(); tourButton(); }).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
 // a "?" beside the top bar's Load Save: where the save file is, from any page; and the menu entry it replaces goes
 function topHelp() {
  const nav = document.querySelector('#nav [data-tab="savehelp"]'); if (nav) nav.style.setProperty('display', 'none', 'important');
  if (document.getElementById('exSaveHelp')) return;
  const load = [...document.querySelectorAll('button')].find(x => x.getAttribute('onclick') === 'UI.chooseSave()' && !x.closest('#main')); if (!load) return;
  const q = document.createElement('button'); q.type = 'button'; q.id = 'exSaveHelp'; q.className = 'btn ex-top'; q.title = 'Where’s my save file?'; q.setAttribute('aria-label', 'Where’s my save file?'); q.textContent = '?';
  q.addEventListener('click', savehelp); load.after(q);
 }
 new MutationObserver(topHelp).observe(document.body, { childList: true, subtree: true });

 /* "Where's my save file?" as a pop-up */
 function savehelp() {
  let html = ''; try { html = Views.savehelp(); } catch { return; }
  const box = document.createElement('div'); box.innerHTML = html;
  box.querySelectorAll('.px-page-hero, .page-hero, .hero-row, .px-guide').forEach(x => x.remove());
  show('Where’s my save file?', box.innerHTML);
 }
 const st = document.createElement('style');
 st.textContent = `
.ex-top{min-width:38px;margin-left:6px;font-weight:900}
.ex-btn{display:inline-flex;align-items:center;gap:7px;margin:6px 0;padding:5px 12px 5px 6px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:inherit;font:600 12px system-ui;cursor:pointer;opacity:.85}
.ex-btn:hover,.ex-btn:focus-visible{opacity:1;border-color:#ffcb05}
.ex-q{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#ffcb05;color:#1a1300;font:900 12px system-ui}
.ex-guide{margin-top:24px}
.ex-body{display:grid;gap:12px;max-height:70vh;overflow:auto;line-height:1.5}.ex-body .card{margin:0}`;
 document.head.appendChild(st);

 globalThis.Explain = Object.freeze({ show, savehelp, fold });
})();
