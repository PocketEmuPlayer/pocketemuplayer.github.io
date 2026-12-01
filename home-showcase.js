/* home-showcase.js — the home page (formerly "Workspace", owner 2026-11-26) opens with "Supported games": every game the
 * site works with as its box art on a cover-flow shelf that keeps turning by itself, round and round. Hovering or
 * focusing it pauses; arrows move it. Box art: play-covers.js (libretro-thumbnails; the hacks' covers from TheGamesDB).
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 // Everything the site works with (owner 2026-11-26): kind 0 = main series (edit + play), 1 = ROM hack (play once you add
 // its patch; Unbound and Radical Red edit too), 2 = spin-off (play). Hacks come from Play's catalog (play-catalog-data.js).
 const MAIN = [
  ['gb', 'Red'], ['gb', 'Blue'], ['gb', 'Yellow'], ['gbc', 'Gold'], ['gbc', 'Silver'], ['gbc', 'Crystal'],
  ['gba', 'Ruby'], ['gba', 'Sapphire'], ['gba', 'FireRed'], ['gba', 'LeafGreen'], ['gba', 'Emerald'],
  ['nds', 'Diamond'], ['nds', 'Pearl'], ['nds', 'Platinum'], ['nds', 'HeartGold'], ['nds', 'SoulSilver'],
  ['nds', 'Black'], ['nds', 'White'], ['nds', 'Black 2'], ['nds', 'White 2']
 ].map(g => [g[0], g[1], 0]);
 const SPIN = [['gbc', 'Pinball'], ['gbc', 'Trading Card Game'], ['gbc', 'Puzzle Challenge'], ['gba', 'Pinball - Ruby & Sapphire'], ['gba', 'Mystery Dungeon - Red Rescue Team'],
  ['nds', 'Mystery Dungeon - Explorers of Sky'], ['nds', 'Ranger'], ['nds', 'Conquest'], ['n64', 'Snap'], ['n64', 'Stadium'], ['n64', 'Stadium 2'], ['n64', 'Puzzle League']].map(g => [g[0], g[1], 2]);
 const HACKS = (() => { const SYS = { GBA: 'gba', GBC: 'gbc', GB: 'gb', DS: 'nds', NDS: 'nds' }, top = ['Unbound', 'Radical Red']; const h = ((globalThis.PlayCatalogData && PlayCatalogData.hacks) || []).filter(x => x.base && SYS[x.platform]); h.sort((a, b) => (top.indexOf(b.name) - top.indexOf(a.name)) || a.name.localeCompare(b.name)); return h.map(x => [SYS[x.platform], x.name.replace(/\s*\(original\)/, ''), 1, x.base]); })();
 const GAMES = [...MAIN, ...HACKS, ...SPIN];
 const KIND = ['Main series · edit and play', 'ROM hack · play once you add its patch', 'Spin-off · play'];
 const BADGE = { gb: 'GB', gbc: 'GBC', gba: 'GBA', nds: 'DS', n64: 'N64' };
 const H = { i: 0, art: {}, hover: false };
 const N = GAMES.length;
 const name = g => `Pokémon ${g[1]}`;

 function shelf() {
  return `<section class="hs" id="hsShelf" aria-label="Supported games" onmouseenter="HomeShowcase._hover(true)" onmouseleave="HomeShowcase._hover(false)" onfocusin="HomeShowcase._hover(true)" onfocusout="HomeShowcase._hover(false)">
   <h2 class="hs-h">Supported games</h2>
   <div class="hs-stage">${GAMES.map((g, k) => `<div class="hs-card" data-k="${k}" role="img" aria-label="${E(name(g))}"><span class="hs-badge">${BADGE[g[0]]}</span>${H.art[k] ? `<img src="${H.art[k]}" alt="">` : `<span class="hs-name">${E(name(g))}</span>`}</div>`).join('')}</div>
   <p class="hs-now" id="hsNow" aria-live="off"></p><p class="hs-kind" id="hsKind"></p><p class="hs-count"><span>${MAIN.length}&nbsp;main&nbsp;games</span> · <span>${HACKS.length}&nbsp;ROM&nbsp;hacks</span> · <span>${SPIN.length}&nbsp;spin‑offs</span></p>
   <div class="hs-ctl"><button type="button" class="hs-arrow" aria-label="Previous game" onclick="HomeShowcase.step(-1)">◀</button><button type="button" class="hs-arrow" aria-label="Next game" onclick="HomeShowcase.step(1)">▶</button></div>
  </section>`;
 }
 /* The home page, from the owner's sketch: logo and name, Supported games (with Charizard), what the site does (with
    Pikachu), how and why it works, how to use it, and what it can't do and why. */
 const ART = n => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${n}.png`;
 const FEATURES = [
  ['Edit your save', 'Party and PC Pokémon, items, trainer card, Pokédex and story flags, for every game from Red and Blue to Black 2 and White 2, plus Pokémon Unbound and Radical Red.'],
  ['PC Boxes like the game', 'Your boxes on their own wallpaper. Drag Pokémon between boxes and your party.'],
  ['Play', 'Play your own game file in the browser, edit your save while you play, and keep every in-game save in slots with history.'],
  ['While you play', 'Rewind 5 seconds, hold Tab to fast-forward, Auto A, your level cap, and Live view: your team’s HP, the opponent’s weaknesses, a shiny counter, the wild Pokémon on your map, and a stream overlay for OBS.'],
  ['Your saves', 'Every save you open is kept here with each edited version, so nothing is ever lost.'],
  ['Move Pokémon between games', 'Transfer Hub, Card Import, Mystery Gift and Pokémon files, and New Save for a fresh game.'],
  ['Check and track', 'PKHeX legality checks, Living Dex across all your saves, Nuzlocke Tracker, Passports and Story Progress.'],
  ['Game data', 'The Pokédex, trainers and wild Pokémon read straight from your own game, including ROM hacks.']
 ];
 const HOW = [
  'Everything runs in your browser. Your saves and games are never uploaded anywhere.',
  'The site reads each game’s own save format directly: where the Pokémon, items and flags sit, and the checksums the game checks.',
  'Your original file is never changed. Every edit is checked first, then goes into a new download, and each version is kept on this device.',
  'PKHeX’s legality checker runs here too, compiled for the browser, and Play uses an emulator that runs your own game file.'
 ];
 const USE = [
  ['Load your ROM or save', 'Load ROM adds your own game file to Play; Load save opens a .sav file to edit (or link your game folder in Play so both load by themselves).'],
  ['Pick what to change', 'Pokémon, Inventory, Progress and the rest of the menu all work on the save you opened.'],
  ['Download it', 'Download the edited save (or press Back to game in Play) and put it where your emulator keeps saves.']
 ];
 const CANT = [
  ['We don’t provide games', 'Game files belong to their owners, so you bring your own. The site never hosts or downloads games.'],
  ['3DS and Switch games', 'Their saves and games are encrypted and too big for a browser, so editing and playing stop at the DS games.'],
  ['Some values are locked in some games', 'For example, in Diamond, Pearl and Platinum the nature is tied to the Pokémon’s personality value; changing it would change the Pokémon itself.'],
  ['.7z and .rar archives', 'Browsers can only open .zip files. Unpack the others first.'],
  ['Save states', 'A save state is the emulator’s snapshot, not the game’s save. Save in the game itself and use that file.']
 ];
 function landing() {
  return `<div class="hl">
   <header class="hl-top"><img class="hl-logo" src="icons/pokeloom-192.png?v=3" alt=""><h1 class="hl-name">PocketEmuPlayer</h1></header>
   <div class="hl-games">${shelf()}<span class="hl-zard-shadow" aria-hidden="true"></span><img class="hl-zard" src="${ART(6)}" alt="" loading="lazy"></div>
   <div class="hl-start"><label class="btn primary">Load ROM<input type="file" hidden accept=".gba,.gbc,.gb,.nds,.z64,.n64,.v64,.zip,.ips,.ups,.bps,.xdelta" onchange="UI.go('emulation');PlayMods.bring(this)"></label><button class="btn" type="button" onclick="UI.chooseSave()">Load save</button><button class="btn" type="button" onclick="UI.go('emulation')">Play</button></div>
   <section class="hl-sec hl-feat"><h2>Site features</h2><img class="hl-pika" src="${ART(25)}" alt="" loading="lazy"><ul>${FEATURES.map(([t, d]) => `<li><b>${E(t)}</b><span>${E(d)}</span></li>`).join('')}</ul></section>
   <section class="hl-sec"><h2>How and why it works</h2><ul>${HOW.map(t => `<li><span>${E(t)}</span></li>`).join('')}</ul></section>
   <section class="hl-sec"><h2>How to use it</h2><ol>${USE.map(([t, d]) => `<li><b>${E(t)}</b><span>${E(d)}</span></li>`).join('')}</ol><button class="btn" type="button" onclick="Explain && Explain.savehelp()">Where’s my save file?</button></section>
   <section class="hl-sec"><h2>What it can’t do, and why</h2><ul>${CANT.map(([t, d]) => `<li><b>${E(t)}</b><span>${E(d)}</span></li>`).join('')}</ul></section>
  </div>`;
 }
 // round and round: each card's place is its distance from the middle one, wrapped around the ring
 function layout() {
  const st = document.querySelector('#hsShelf .hs-stage'); if (!st) return;
  for (const el of st.children) {
   const k = Number(el.dataset.k); let o = ((k - H.i) % N + N) % N; if (o > N / 2) o -= N;
   const a = Math.min(1, Math.abs(o));
   el.style.setProperty('--o', Math.max(-7, Math.min(7, o))); el.style.setProperty('--s', Math.sign(o)); el.style.setProperty('--a', a);
   el.style.zIndex = String(50 - Math.abs(o)); el.classList.toggle('hs-mid', o === 0); el.classList.toggle('hs-far', Math.abs(o) > 6);
  }
  const now = document.getElementById('hsNow'); if (now) now.textContent = (g => `${name(g)}${g[2] === 1 && g[3] ? ` (${g[3]})` : ''}`)(GAMES[((H.i % N) + N) % N]); const kind = document.getElementById('hsKind'); if (kind) kind.textContent = KIND[GAMES[((H.i % N) + N) % N][2]];
 }
 function step(d) { H.i = (H.i + d + N) % N; layout(); }
 // box art, fetched once and kept by play-covers.js
 // a spin-off's box art: its own name in the collection (USA box first), fetched once and kept like the others
 async function spinArt(sys, game) {
  const LS = 'pssl-boxart', key = `spin|${sys}|${game}`; let st = {}; try { st = JSON.parse(localStorage.getItem(LS) || '{}'); } catch {}
  if (typeof st[key] === 'string') return st[key];
  const L = globalThis.PlayCoverList; if (!L || !globalThis.PlayCovers) return '';
  const want = `pokemon ${game}`.toLowerCase().replace(/&/g, '_'), list = (L.names[sys] || []).filter(n => { const b = n.toLowerCase().replace(/\s*\(.*$/, ''); return b === want && !/kiosk|demo|virtual console|proto|beta/i.test(n); });
  const name = list.find(n => /\(USA/.test(n)) || list[0]; if (!name) return '';
  try { const u = await PlayCovers._fetch({ sys, name }); st[key] = u; try { localStorage.setItem(LS, JSON.stringify(st)); } catch {} return u; } catch { return ''; }
 }
 function loadArt() {
  const C = globalThis.PlayCovers; if (!C) return;
  GAMES.forEach((g, k) => {
   if (H.art[k]) return;
   if (g[2] === 1) { const u = C.hackArt(g[1]); if (u) { H.art[k] = u; put(k); } return; }
   if (g[2] === 2) { spinArt(g[0], g[1]).then(u => { if (u) { H.art[k] = u; put(k); } }); return; }
   C.artFor(g[0], g[1]).then(u => { if (u) { H.art[k] = u; put(k); } });
  });
 }
 function put(k) { const el = document.querySelector(`#hsShelf .hs-card[data-k="${k}"]`); if (el && H.art[k]) { const n = el.querySelector('.hs-name'); if (n) n.replaceWith(Object.assign(document.createElement('img'), { src: H.art[k], alt: '' })); } }

 const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
 setInterval(() => { if (!document.hidden && !H.hover && !(globalThis.A11y && A11y.calm()) && document.getElementById('hsShelf')) step(1); }, still() ? 6000 : 2600);
 new MutationObserver(() => { const s = document.getElementById('hsShelf'); if (s && !s.dataset.on) { s.dataset.on = '1'; layout(); loadArt(); } }).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });

 addEventListener('DOMContentLoaded', () => {
  const home = Views.overview; if (typeof home !== 'function') return;
  Views.overview = function () { return landing(); }; // the home page from the owner's sketch (2026-11-26)
  if (document.body.dataset.route === 'overview' || !document.body.dataset.route) { try { UI.render(); } catch {} }
 });

 const st = document.createElement('style');
 st.textContent = `
.hl{display:grid;gap:18px;max-width:1100px;margin:0 auto}
.hl-top{display:flex;align-items:center;gap:14px}.hl-logo{width:64px;height:64px;border-radius:50%}
.hl-name{margin:0!important;font:900 clamp(32px,5vw,52px)/1 system-ui!important;letter-spacing:-.01em}
.hl-games{position:relative}.hl-games .hs{margin:0;padding-right:clamp(0px,14vw,200px);overflow:visible}
.hl-games .hs-stage{overflow:hidden}
.hl-zard{position:absolute;right:-18px;bottom:-14px;width:clamp(150px,22vw,300px);pointer-events:none;z-index:4;filter:drop-shadow(0 14px 18px rgba(0,0,0,.55))}
.hl-zard-shadow{position:absolute;right:20px;bottom:-20px;width:clamp(110px,15vw,200px);height:22px;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.55),transparent);z-index:3;pointer-events:none}
.hl-start{display:flex;flex-wrap:wrap;gap:10px}
.hl-sec{position:relative;padding:18px 20px;border-radius:16px;background:rgba(8,11,18,.68);border:1px solid rgba(255,255,255,.1)}
.hl-sec h2{margin:0 0 10px!important;font:900 22px system-ui!important}
.hl-sec ul,.hl-sec ol{margin:0 0 6px;padding-left:20px;display:grid;gap:8px}
.hl-sec li{line-height:1.45}.hl-sec li b{display:block}.hl-sec li span{opacity:.88}
.hl-feat{overflow:visible;margin-top:34px}.hl-pika{position:absolute;right:18px;top:-46px;width:clamp(70px,8vw,104px);filter:drop-shadow(0 8px 10px rgba(0,0,0,.55));pointer-events:none}
@media (max-width:700px){.hl-games .hs{padding-right:0}.hl-zard{width:110px;right:-6px;bottom:-10px}.hl-games .hs-count{margin:0 96px 0 10px;text-align:left;line-height:1.5}.hl-zard-shadow{display:none}.hl-pika{width:64px;top:-44px}}

.hs{--w:clamp(130px,17vw,220px);--step:clamp(24px,3.4vw,52px);--gap:calc(var(--w) * .62);position:relative;display:grid;gap:8px;margin:0 0 18px;padding:16px 0 12px;border-radius:18px;overflow:hidden;background:radial-gradient(120% 90% at 50% 0%,rgba(255,203,5,.10),rgba(0,0,0,.35) 70%);border:1px solid rgba(255,255,255,.08)}
.hs-h{margin:0;text-align:center;font:900 13px system-ui!important;letter-spacing:.12em;text-transform:uppercase;color:#ffcb05}
.hs-stage{position:relative;height:calc(var(--w) + 14px);perspective:1100px}
.hs-card{--t:translateX(calc(var(--o,0) * var(--step) + var(--s,0) * var(--gap))) rotateY(calc(var(--s,0) * -52deg)) scale(calc(1 - var(--a,0) * .14));position:absolute;top:4px;left:50%;width:var(--w);aspect-ratio:1/1;margin-left:calc(var(--w) / -2);transform:var(--t);transition:transform .7s cubic-bezier(.2,.8,.2,1),opacity .5s;border-radius:10px;overflow:hidden;background:#151a24;box-shadow:0 12px 30px rgba(0,0,0,.55);display:grid;place-items:center}
.hs-card img{width:100%;height:100%;object-fit:contain}
.hs-card:not(.hs-mid):after{content:"";position:absolute;inset:0;background:rgba(0,0,0,calc(.15 + var(--a,0) * .35))}
.hs-card.hs-mid{outline:2px solid #ffcb05;outline-offset:3px}
.hs-card.hs-far{opacity:0}
.hs-badge{position:absolute;top:6px;left:6px;z-index:1;padding:2px 7px;border-radius:6px;background:rgba(0,0,0,.7);font:800 11px system-ui;color:#fff}
.hs-name{padding:10px;text-align:center;font:800 15px system-ui;color:#e9ecf2}
.hs-now{margin:0;text-align:center;font:800 16px system-ui;min-height:1.3em}.hs-kind{margin:-4px 0 0;text-align:center;font:600 12px system-ui;opacity:.75;min-height:1.2em}.hs-count{margin:0;text-align:center;font:700 11px system-ui;letter-spacing:.06em;text-transform:uppercase;opacity:.55}
.hs-ctl{position:absolute;inset:44px 10px auto;display:flex;justify-content:space-between;pointer-events:none;height:calc(var(--w))}
.hs-arrow{pointer-events:auto;align-self:center;width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.45);color:#fff;font-size:16px;cursor:pointer}
.hs-arrow:hover,.hs-arrow:focus-visible{border-color:#ffcb05}
@media (prefers-reduced-motion:reduce){.hs-card{transition:none}}`;
 document.head.appendChild(st);

 globalThis.HomeShowcase = Object.freeze({ step, _hover(v) { H.hover = !!v; } });
})();
