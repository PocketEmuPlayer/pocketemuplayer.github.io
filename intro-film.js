/* intro-film.js: the site's opening film (owner request 2026-12-03).
 * First visit: the film plays over the whole window. One click asks whether to skip (the question goes away by itself
 * and the film keeps playing). When it ends or is skipped it closes and is never shown on its own again; the footer on
 * every page has "Watch the intro" to play it any time. Nothing is downloaded until the film is actually shown.
 */
(() => {
 'use strict';
 const doc = document, KEY = 'pxIntroSeen', SRC = 'film/intro.mp4?v=1';
 const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
 const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch {} };

 const css = doc.createElement('style');
 css.textContent = `
 .pxi{position:fixed;inset:0;z-index:2147483000;background:#000;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .45s ease;cursor:pointer}
 .pxi.on{opacity:1}
 .pxi video{width:100%;height:100%;object-fit:contain;display:block;background:#000}
 .pxi-ask{position:absolute;left:50%;bottom:9%;transform:translate(-50%,16px);display:flex;gap:12px;align-items:center;padding:14px 16px;border-radius:16px;
  background:rgba(10,13,18,.88);border:1px solid rgba(93,255,158,.35);box-shadow:0 18px 50px rgba(0,0,0,.6);opacity:0;pointer-events:none;transition:opacity .2s ease,transform .2s ease;cursor:default}
 .pxi-ask.on{opacity:1;pointer-events:auto;transform:translate(-50%,0)}
 .pxi-ask span{color:#cdd3da;font:500 15px "Segoe UI",system-ui,sans-serif;margin:0 6px}
 .pxi-ask button{font:600 15px "Segoe UI",system-ui,sans-serif;padding:10px 18px;border-radius:10px;border:1px solid #3a4452;background:#161c25;color:#eef0f3;cursor:pointer}
 .pxi-ask button.go{background:#5dff9e;border-color:#5dff9e;color:#06140c}
 .pxi-ask button:focus-visible{outline:2px solid #5dff9e;outline-offset:2px}
 .pxi-sound{position:absolute;right:18px;top:16px;font:600 13px "Segoe UI",system-ui,sans-serif;color:#cdd3da;background:rgba(10,13,18,.7);border:1px solid #3a4452;border-radius:999px;padding:7px 13px;display:none}
 .pxi-sound.on{display:block}`;
 doc.head.appendChild(css);

 let box = null;
 function close() {
  if (!box) return; const b = box; box = null; markSeen();
  b.classList.remove('on'); doc.removeEventListener('keydown', onKey, true);
  setTimeout(() => { const v = b.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } b.remove(); }, 480);
 }
 function onKey(e) { if (!box) return; const v = box.querySelector('video'); if (v.muted) { v.muted = false; box.querySelector('.pxi-sound').classList.remove('on'); } if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ask(); } }
 let askTimer = 0;
 function ask() {
  if (!box) return; const a = box.querySelector('.pxi-ask'), v = box.querySelector('video');
  if (v.muted) { v.muted = false; box.querySelector('.pxi-sound').classList.remove('on'); v.play().catch(() => {}); }   // the first click turns the sound on
  a.classList.add('on'); a.querySelector('.go').focus({ preventScroll: true });
  clearTimeout(askTimer); askTimer = setTimeout(() => a.classList.remove('on'), 5000);   // no answer: the film just carries on
 }
 function open(fromButton) {
  if (box) return; markSeen();
  box = doc.createElement('div'); box.className = 'pxi'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'PocketEmuPlayer intro film');
  box.innerHTML = `<video playsinline preload="auto" src="${SRC}"></video><div class="pxi-sound">Click anywhere for sound</div>
   <div class="pxi-ask" role="group" aria-label="Skip the intro?"><span>Skip the intro?</span><button type="button" class="go">Skip</button><button type="button" class="keep">Keep watching</button></div>`;
  doc.body.appendChild(box); if (fromButton) requestAnimationFrame(() => box && box.classList.add('on')); else box.classList.add('on');   // first visit: covers the page at once
  const v = box.querySelector('video'), a = box.querySelector('.pxi-ask'), snd = box.querySelector('.pxi-sound');
  v.addEventListener('ended', close); v.addEventListener('error', close);
  a.querySelector('.go').addEventListener('click', e => { e.stopPropagation(); close(); });
  a.querySelector('.keep').addEventListener('click', e => { e.stopPropagation(); a.classList.remove('on'); });
  a.addEventListener('click', e => e.stopPropagation());
  box.addEventListener('click', ask);
  doc.addEventListener('keydown', onKey, true);
  // Sound is on by default. A browser may refuse sound before the visitor has clicked anything on the site; then the film
  // starts muted and the first click or key press anywhere turns the sound on (no extra question).
  v.muted = false; v.volume = 1;
  v.play().catch(() => { v.muted = true; snd.classList.add('on'); return v.play(); }).catch(close);
 }

 // "Watch the intro" in the footer of every page
 function decorate() {
  const foot = doc.querySelector('#main .px-footer');
  if (!foot || foot.querySelector('.px-intro-replay')) return;
  const row = foot.querySelector(':scope > div') || foot;
  const b = doc.createElement('button'); b.type = 'button'; b.className = 'btn px-intro-replay'; b.textContent = '▶ Watch the intro';
  b.addEventListener('click', () => open(true)); row.prepend(b);
 }
 const main = doc.getElementById('main');
 let q = false;
 if (main) new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; decorate(); }); }).observe(main, { childList: true });
 decorate();

 if (!seen()) open(false);   // straight away on the first visit, not after every picture has loaded
 globalThis.IntroFilm = Object.freeze({ play: () => open(true), close });
})();
