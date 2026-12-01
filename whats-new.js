/* whats-new.js — the update notice (owner 2026-11-26): a "CLICK ME!" sticker on the site logo while there's an update
 * you haven't seen. Clicking it opens what's new, and the sticker leaves the logo: from then on the notes sit on Home
 * ("What's new"), where they're out of the way. A new update (a new UPDATE id below) brings the sticker back.
 */
(() => {
 'use strict';
 const UPDATE = '2026-11-26f';
 const NOTES = [
  'Side by side (Pokémon menu): your PC next to any other save, or all of them. Drag a Pokémon across to copy it in, even between games; the save it came from never changes.',
  'Edit my save now makes sure the game saved in the last minute. If not, it says so, and opens the editor by itself as soon as you save in the game.',
  'All my Pokémon: every Pokémon in every save you keep here, on one page, with search, shiny and game filters (Pokémon menu, last tab).',
  'Live view now shows your team live on every console (Game Boy, Game Boy Color, GBA and DS), and on phones the 📊 button opens it over the game.',
  'Live view (GBA): “Show hidden stats” adds nature, IVs, EVs, Hidden Power and the catch chance for each ball, off by default.',
  'Story Progress: a badge case you can tick for every game, and the trainer card (rename, boy/girl) for every game.',
  'Battle Lab works for every game: your next gym, its type and level cap, how it hits your team, and your weak spots.',
  'Play: Badge times beside your saves, like a speedrun split, compared with your other slots of the same game.',
  'PC Boxes in Diamond to White 2 show each box’s own wallpaper.',
  'Live view: “Wild Pokémon here” lists what you can catch on the map you’re standing on, with chances, levels and Caught / New (Game Boy Advance games and hacks).',
  'Live view: the opponent card shows its types and weaknesses, and whether you’ve caught it before.',
  'Live view now works for Game Boy and Game Boy Color games too: your team with levels and HP, live.',
  'Play keeps your saves safe: if the browser might clear them, a small card says so and offers Export everything (and Add to Home Screen on iPhone).',
  'Story Progress names your badges in every generation; Passports show each Pokémon’s sprite; Play’s exports end in PEP.',
  'Play: “⏪ Back 5 s” rewinds the game a few seconds, on every console. Press again to go further back.',
  'Play: ⟳ Auto A presses A for you (key T) to skip text and hatch eggs.',
  'Play: hold Tab to fast-forward; let go to go back to normal speed. Drop a game or save on Home to start.',
  'Play: the Team column shows your level cap (the next gym leader’s strongest Pokémon) for every official game and Unbound, and turns red if you’re over it.',
  'Shiny hunting: the Live view counts encounters and pauses the game when a shiny appears; “Stream overlay” opens a window for OBS.',
  'Aa (top bar): bigger text, colour filters for colour-blind players, calm motion and high contrast.',
  'Phones: the header shows the game you’re playing, and Touch comes first when you choose how to play.',
  'The site is now PocketEmuPlayer, with a new animated logo.',
  'One editor for every game: PC boxes on their in-game wallpaper with drag and drop, one Pokémon edit form, one Inventory, one Training page.',
  'Click any Pokémon to see its info.',
  'Your save reopens by itself; downloads are your working copy, named <name>PEP.sav.',
  'Play: Load ROM starts right away; every in-game save is listed beside the game, and one click goes back to it.',
  'ROM hacks for your games show up on Play, locked until you add their patch, with their real cover art.',
  'Supported games now lists all 63: main series, ROM hacks and spin-offs.',
  'Unbound and Radical Red: Pokédex, badges and money can be edited.'
 ];
 const KEY = 'pssl-seen-update';
 const seen = () => { try { return localStorage.getItem(KEY) === UPDATE; } catch { return false; } };
 const E = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const list = () => `<ul class="wn-list">${NOTES.map(n => `<li>${E(n)}</li>`).join('')}</ul>`;
 function open() {
  try { localStorage.setItem(KEY, UPDATE); } catch {}
  document.querySelectorAll('.wn-sticker').forEach(x => x.remove());
  if (globalThis.Explain) Explain.show(`What’s new (${UPDATE})`, list() + '<p class="muted-note">These notes stay on Home under “What’s new”.</p>');
  try { if (document.body.dataset.route === 'overview') UI.render(); } catch {}
 }
 function sticker() {
  if (seen()) return;
  const host = document.querySelector('.side .brand'); if (!host || host.querySelector('.wn-sticker')) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'wn-sticker'; b.setAttribute('aria-label', 'What’s new: click to read');
  b.innerHTML = '<img src="stickers/clickme.svg?v=1" alt="">'; b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); open(); });
  host.style.position = 'relative'; host.appendChild(b);
 }
 // on Home, once seen: the notes as a quiet card
 addEventListener('DOMContentLoaded', () => {
  const home = Views.overview; if (typeof home !== 'function') return;
  Views.overview = function (...a) { const h = home.apply(this, a); if (!seen()) return h; return h + `<section class="hl-sec wn-home"><h2>What’s new <small>${UPDATE}</small></h2>${list()}</section>`; };
 });
 new MutationObserver(sticker).observe(document.body, { childList: true, subtree: true }); setTimeout(sticker, 0);
 const st = document.createElement('style');
 st.textContent = `.wn-sticker{position:absolute;left:-4px;top:40px;width:104px;padding:0;border:0;background:none;cursor:pointer;z-index:5;animation:wnbob 2.4s ease-in-out infinite;filter:drop-shadow(0 3px 6px rgba(0,0,0,.6))}.wn-sticker img{width:100%;display:block}
@keyframes wnbob{0%,100%{transform:rotate(-6deg) translateY(0)}50%{transform:rotate(-2deg) translateY(-3px)}}@media (prefers-reduced-motion:reduce){.wn-sticker{animation:none}}
.wn-list{margin:0;padding-left:20px;display:grid;gap:6px}.wn-home h2 small{font-size:12px;opacity:.6;margin-left:6px}`;
 document.head.appendChild(st);
 globalThis.WhatsNew = Object.freeze({ open });
})();
