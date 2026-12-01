/* mystery.js — anything the site doesn't recognise shows as a mystery: a black Pikachu silhouette with a "?".
 * - Pokémon pictures: every sprite on the site falls back to a Gen 5 sprite last; when that one doesn't exist either
 *   (a fan-game or ROM-hack Pokémon, a form the site doesn't know), the picture becomes the mystery silhouette.
 * - Files: Transfer Hub's files that no reader understands carry the same mark (librarian-ui.js uses Mystery.html).
 * Offline, every picture fails, so nothing is marked then (a missing connection isn't a mystery Pokémon).
 */
(() => {
 'use strict';
 const PIKA = 'https://play.pokemonshowdown.com/sprites/gen5/pikachu.png';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const html = (title = 'A mystery: the site doesn’t know this one yet', cls = '') => `<span class="px-mystery ${E(cls)}" role="img" aria-label="${E(title)}" title="${E(title)}"><img src="${PIKA}" alt="" aria-hidden="true"><b aria-hidden="true">?</b></span>`;
 window.addEventListener('error', e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !/\/sprites\/gen5(-shiny)?\/[^/]+\.png/.test(img.src) || /\/pikachu\.png$/.test(img.src)) return;
  if (navigator.onLine === false || img.closest('.px-mystery')) return;
  const name = img.alt ? `${img.alt}: a mystery. The site doesn’t know this Pokémon yet` : undefined;
  const span = document.createElement('span'); span.innerHTML = html(name, img.className); const m = span.firstElementChild;
  img.replaceWith(m);
  const next = m.nextElementSibling; if (next && next.classList.contains('sprite-fallback')) next.style.display = 'none';
 }, true);
 const st = document.createElement('style');
 st.textContent = '.px-mystery{position:relative;display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;vertical-align:middle;border-radius:50%;background:radial-gradient(circle,#e9eef7 0 55%,rgba(233,238,247,.35) 70%,transparent 72%)}.px-mystery img{filter:brightness(0);width:100%;height:100%;max-width:96px;max-height:96px;object-fit:contain;image-rendering:pixelated}.px-mystery b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 22px/1 system-ui,sans-serif;color:#ffcb05;text-shadow:0 0 3px #000,0 0 6px #000}.px-mystery.px-mystery-file{width:64px;height:64px;flex:0 0 64px;margin-right:10px}.px-mystery.px-mystery-file img{width:64px;height:64px}';
 document.head.appendChild(st);
 globalThis.Mystery = Object.freeze({ html });
})();
