/* logo-anim.js — the site logo's code rain falls (owner 2026-11-26). Each logo picture (icons/pokeloom-*.png) becomes a
 * small canvas: green digits and katakana fall inside the ball, under its glowing lines (icons/pocketemuplayer-lines.png,
 * made by tools/make-icon-neon.py). Still for people who ask for less motion; paused while the tab is hidden.
 */
(() => {
 'use strict';
 const CH = '0101100110アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789'.split('');
 const lines = new Image(); lines.src = 'icons/pocketemuplayer-lines.png?v=1';
 const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
 const logos = new Set();
 function make(img) {
  if (img.dataset.anim) return; img.dataset.anim = '1';
  const size = Math.round(img.getBoundingClientRect().width || img.width || 64); if (size < 24) return;
  const dpr = Math.max(3, devicePixelRatio || 1), c = document.createElement('canvas');
  c.width = c.height = Math.round(size * dpr); c.style.width = c.style.height = size + 'px';
  c.className = img.className; c.style.background = 'transparent'; c.style.boxShadow = 'none'; c.style.border = '0'; c.style.borderRadius = '0'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', img.alt || 'PocketEmuPlayer');
  const W = c.width, cols = 12, step = W / cols, fs = step * 0.9;
  const drops = Array.from({ length: cols }, () => ({ y: Math.random() * W, v: 0.25 + Math.random() * 0.6, ch: [] }));
  img.replaceWith(c); logos.add({ c, ctx: c.getContext('2d'), W, cols, step, fs, drops });
 }
 function frame(L) {
  const { ctx, W, step, fs, drops } = L, R = W * 0.322, C = W / 2;
  ctx.clearRect(0, 0, W, W); // see-through around the ball
  ctx.save(); ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = '#030805'; ctx.fillRect(0, 0, W, W);
  ctx.font = `${fs}px monospace`; ctx.textAlign = 'center';
  drops.forEach((d, i) => {
   d.y += d.v * step * 0.12; if (d.y > W + step * 14) { d.y = -Math.random() * W * 0.15; d.v = 0.25 + Math.random() * 0.6; }
   for (let k = 0; k < 14; k++) {
    const y = d.y - k * step; if (y < -step) break;
    if (!d.ch[k] || Math.random() < 0.02) d.ch[k] = CH[(Math.random() * CH.length) | 0];
    ctx.fillStyle = k === 0 ? 'rgba(200,255,210,0.95)' : `rgba(70,255,120,${Math.max(0.12, 0.9 - k * 0.06)})`;
    ctx.fillText(d.ch[k], i * step + step / 2, y);
   }
  });
  ctx.restore();
  if (lines.complete && lines.naturalWidth) ctx.drawImage(lines, 0, 0, W, W);
 }
 // A game running (not paused) with Battery saver's "Quiet page while playing" on (the default): play-extras.js
 const quietPlay = () => { try { const P = globalThis.PlayPage && PlayPage._state; return !!(P && P.running && !P.paused) && globalThis.PlayExtras && PlayExtras._perf().quiet; } catch { return false; } };
 let last = 0;
 function loop(t) {
  requestAnimationFrame(loop);
  if (document.hidden || t - last < 50 || (globalThis.A11y && A11y.calm())) return; last = t; // ~20 frames a second is plenty for falling code
  if (quietPlay()) return; // Battery saver: still while a game runs
  for (const L of logos) { if (!L.c.isConnected) { logos.delete(L); continue; } frame(L); }
 }
 function scan() { for (const img of document.querySelectorAll('img[src*="pokeloom-"]:not([data-anim]), img.px-brand-logo:not([data-anim]), img.hl-logo:not([data-anim])')) { if (img.complete) make(img); else img.addEventListener('load', () => make(img), { once: true }); } }
 new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
 scan();
 if (still) { lines.onload = () => logos.forEach(frame); } else requestAnimationFrame(loop);
})();
