/* a11y.js — display and accessibility settings (5-hour loop, round 6, 2026-11-26), one "Aa" button in the top bar:
 * - Text size for the whole site (90–140 %).
 * - Colour filter for the game picture, for colour-blind players (red-weak, green-weak, blue-weak) — SVG colour matrices
 *   on the game frame, so every console and every game gets it.
 * - Calm motion: turns off the turning game shelf, the bobbing sticker and the logo's falling code (also follows the
 *   device's "reduce motion" setting).
 * - High contrast: stronger text and borders.
 * Kept in this browser (localStorage pssl-a11y).
 */
(() => {
 'use strict';
 const KEY = 'pssl-a11y';
 const S = Object.assign({ size: 100, cb: '', calm: false, contrast: false }, (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })());
 const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
 // a stronger, colour-separating version for play: shifts the colours the player can't tell apart onto ones they can
 const FIX = {
  protan: '1 0 0 0 0  0.7 1 0 0 0  0.7 0 1 0 0  0 0 0 1 0',
  deutan: '1 0.7 0 0 0  0 1 0 0 0  0 0.7 1 0 0  0 0 0 1 0',
  tritan: '1 0 0.7 0 0  0 1 0.7 0 0  0 0 1 0 0  0 0 0 1 0'
 };
 function defs() {
  if (document.getElementById('a11yDefs')) return;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'a11yDefs'; s.setAttribute('width', '0'); s.setAttribute('height', '0'); s.style.position = 'absolute';
  s.innerHTML = Object.entries(FIX).map(([k, v]) => `<filter id="a11y-${k}" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="${v}"/></filter>`).join('');
  document.body.appendChild(s);
 }
 function apply() {
  defs();
  const r = document.documentElement;
  r.style.setProperty('--a11y-zoom', S.size / 100); r.classList.toggle('a11y-sized', S.size !== 100);
  r.classList.toggle('a11y-calm', !!S.calm || matchMedia('(prefers-reduced-motion: reduce)').matches);
  r.classList.toggle('a11y-contrast', !!S.contrast);
  r.dataset.a11yCb = S.cb || '';
 }
 function panel() {
  const opt = (v, t) => `<option value="${v}"${S.cb === v ? ' selected' : ''}>${t}</option>`;
  const html = `<div class="a11y-p">
   <label>Text size <b id="a11ySizeV">${S.size}%</b><input type="range" min="90" max="140" step="5" value="${S.size}" data-a="size"></label>
   <label>Game colours <select data-a="cb">${opt('', 'As the game shows them')}${opt('protan', 'Red-weak (protan)')}${opt('deutan', 'Green-weak (deutan)')}${opt('tritan', 'Blue-weak (tritan)')}</select></label>
   <label class="a11y-c"><input type="checkbox" data-a="calm"${S.calm ? ' checked' : ''}> Calm motion (no turning shelf, bobbing stickers or falling code)</label>
   <label class="a11y-c"><input type="checkbox" data-a="contrast"${S.contrast ? ' checked' : ''}> High contrast</label>
   <p class="muted-note">Kept in this browser. The game colour filter works for every console.</p></div>`;
  if (globalThis.Explain) Explain.show('Display and accessibility', html);
  const p = document.querySelector('.a11y-p'); if (!p) return;
  p.addEventListener('input', e => { const a = e.target.dataset.a; if (!a) return; S[a] = e.target.type === 'checkbox' ? e.target.checked : a === 'size' ? Number(e.target.value) : e.target.value; if (a === 'size') document.getElementById('a11ySizeV').textContent = S.size + '%'; save(); apply(); });
  p.addEventListener('change', e => { const a = e.target.dataset.a; if (a === 'cb') { S.cb = e.target.value; save(); apply(); } });
 }
 // the "Aa" button next to "?" in the top bar
 function button() {
  if (document.getElementById('a11yBtn')) return;
  const q = document.getElementById('exSaveHelp'); if (!q) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'a11yBtn'; b.className = 'btn ex-top'; b.textContent = 'Aa'; b.title = 'Display and accessibility'; b.setAttribute('aria-label', 'Display and accessibility');
  b.addEventListener('click', panel); q.before(b);
 }
 new MutationObserver(button).observe(document.body, { childList: true, subtree: true });
 const st = document.createElement('style');
 st.textContent = `
html.a11y-sized body.px-app #main,html.a11y-sized body.px-app .side{zoom:var(--a11y-zoom)}
html[data-a11y-cb=protan] #playDock{filter:url(#a11y-protan)}html[data-a11y-cb=deutan] #playDock{filter:url(#a11y-deutan)}html[data-a11y-cb=tritan] #playDock{filter:url(#a11y-tritan)}
html.a11y-calm *,html.a11y-calm *::before,html.a11y-calm *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
html.a11y-contrast body.px-app{--th-muted:#e5e7eb}html.a11y-contrast body.px-app .muted-note,html.a11y-contrast body.px-app small{color:#f1f5f9!important;opacity:1!important}
html.a11y-contrast body.px-app .card,html.a11y-contrast body.px-app .btn{border-color:#f8fafc!important}
.a11y-p{display:grid;gap:14px}.a11y-p label{display:grid;gap:6px;font-weight:700}.a11y-p .a11y-c{display:flex;gap:8px;align-items:center;font-weight:600}`;
 document.head.appendChild(st);
 apply();
 globalThis.A11y = Object.freeze({ panel, get: () => ({ ...S }), calm: () => document.documentElement.classList.contains('a11y-calm') });
})();
