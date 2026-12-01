/* play-catalog.js — the one input at the top of Play (emulation-page.js): drop or choose anything you have — a game, a ROM
 * hack (already patched, or its patch), a save, or a .zip of any of these — and it works out what it is (play-mods.js
 * sorts it; rom-patch.js reads game headers). The list of main games, spin-offs and well-known hacks
 * (play-catalog-data.js) is used behind the scenes only: to name a hack from its patch file, say which clean game it
 * needs, and point to its official page. Nothing is hosted here.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || typeof Views === 'undefined') return;
 const D = globalThis.PlayCatalogData || { main: [], hacks: [], spin: [] };
 const norm = s => String(s || '').toLowerCase().replace(/pok[eé]mon/g, '').replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, ' ').trim();

 // A known hack from a file name ("Pokemon Unbound Official.ups" -> Unbound): every significant word of its name is there.
 function hackFor(fileName) {
  const n = ' ' + norm(fileName) + ' ';
  let best = null;
  for (const h of D.hacks) {
   if (h.notRom) continue;
   const words = norm(h.name).split(' ').filter(w => w.length > 2 && !['the', 'version', 'gba', 'original'].includes(w));
   if (!words.length || !words.every(w => n.includes(w))) continue;
   if (/redux/i.test(h.name) !== /redux/.test(n)) continue;
   if (!best || words.length > best.w) best = { h, w: words.length };
  }
  return best && best.h;
 }

 // a slim bar in the library (play-console.js); files can also be dropped anywhere on the page (play-mods.js)
 const bar = () => `<label class="pc-bar" id="playCatalog" tabindex="0"><input type="file" hidden multiple onchange="PlayMods.bring(this)"><b>＋ Add games, hacks or saves</b><small>or drop them anywhere on this page. A .zip works too.</small></label>`;

 globalThis.PlayCatalog = Object.freeze({ hackFor, bar, _D: D });
 const st = document.createElement('style');
 st.textContent = `.pc-bar{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;padding:10px 14px;border:1px dashed rgba(255,203,5,.55);border-radius:12px;cursor:pointer}.pc-bar:hover,.pc-bar:focus-visible{background:rgba(255,203,5,.08);border-color:#ffcb05;outline:none}.pc-bar b{font-size:14px}.pc-bar small{color:var(--th-muted);font-size:12px}`;
 document.head.appendChild(st);
})();
