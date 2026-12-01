/* play-covers.js — box art for the games in Play's Your games.
 * The picture comes from libretro-thumbnails (github.com/libretro-thumbnails, the box art collection RetroArch uses),
 * matched by the game: its file name when that is a No-Intro name, else the game the site recognised (FireRed,
 * Black 2 …) and its region. Only the game's name goes out (in the picture's address); the game file never does.
 * The picture is made small and kept with the game, so it is fetched once. ROM hacks get box art only when the collection has
 * the hack's own under its name. Pictures taken from the game itself are retired: a game with no box art (most ROM hacks) shows its console's name.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || !globalThis.PlayCoverList || !globalThis.PlaySlots) return;
 const L = PlayCoverList, P = PlayPage._state, PS = PlaySlots;
 const VER = 2;
 // ROM hacks have no box art in libretro's collection: their covers listed on TheGamesDB (thegamesdb.net, a free game
 // database front-ends use), shown straight from its image server.
 const HACK_ART = [
  [/radical ?red/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/79724-1.jpg'],
  [/unbound/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/136080-1.jpg'],
  [/blaze ?black ?2 ?redux/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/105449-1.jpg'],
  [/volt ?white ?2 ?redux/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/129175-1.jpg'],
  [/blaze ?black ?2/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/136532-1.jpg'],
  [/volt ?white ?2/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/136533-1.jpg'],
  [/emerald ?imperium/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/130942-1.jpg'],
  [/elite ?redux/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/123829-1.jpg'],
  [/inclement ?emerald/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/110853-1.jpg'],
  [/emerald ?kaizo/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/79412-1.jpg'],
  [/emerald ?rogue/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/111138-1.jpg'],
  [/emerald ?seaglass/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/128756-1.jpg'],
  [/modern ?emerald/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/129650-1.jpg'],
  [/gaia/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/87966-1.jpg'],
  [/glazed/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/92800-1.jpg'],
  [/light ?platinum/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/80232-1.jpg'],
  [/dark ?rising/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/96027-1.jpg'],
  [/ultra ?shiny ?gold/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/128429-1.jpg'],
  [/crystal ?clear/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/64951-1.jpg'],
  [/polished ?crystal/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/86582-1.jpg'],
  [/crystal ?legacy/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/122695-1.jpg'],
  [/prism/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/64952-1.jpg'],
  [/renegade ?platinum/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/92655-1.jpg'],
  [/sacred ?gold/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/105451-1.jpg'],
  [/storm ?silver/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/105450-1.jpg'],
  [/lazarus/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/133252-1.jpg'],
  [/run ?(&|and) ?bun/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/124051-1.jpg'],
  [/vega/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/84109-1.jpg'],
  [/fire ?red ?omega/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/84094-1.jpg'],
  [/heart ?(&|and) ?soul/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/133250-1.jpg'],
  [/clover/i, 'https://cdn.thegamesdb.net/images/thumb/boxart/front/79726-1.jpg']
 ];
 const hackArt = name => { for (const [re, u] of HACK_ART) if (re.test(String(name || ''))) return u; return ''; }; // bump to look again for games that had no match
 const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
 const stemOf = n => String(n || '').split('/').pop().replace(/\.[^.]+$/, '').replace(/\s*\(from [^)]*\)+\s*$/i, '').replace(/\s*\(\d+\)$/, '').trim();
 const baseOf = n => norm(n.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
 const tagsOf = n => (n.match(/\(([^)]*)\)|\[([^\]]*)\]/g) || []).join(' ').toLowerCase();
 const BAD = /demo|kiosk|beta|proto|alternate|virtual console|hack|sample|switch online|ique|aftermarket|unl/;
 const lists = sys => sys === 'gb' || sys === 'gbc' ? [['gb', L.names.gb], ['gbc', L.names.gbc]] : [[sys, L.names[sys] || []]];
 const want = game => { const g = norm(game), two = / 2$/.test(g), w = g.replace(/ 2$/, ''); return `pokemon ${w} version${two ? ' 2' : ''}${w === 'yellow' ? ' special pikachu edition' : ''}`; };

 function pick(g) {
  const k = g.pk || {}, hack = PS.isHack(g), stems = [stemOf(g.fileName), stemOf(g.title), g.name].filter(Boolean).map(norm);
  let best = null, bestScore = 0;
  for (const [sys, names] of lists(g.system)) for (const n of names) {
   const nn = norm(n), base = baseOf(n), tags = tagsOf(n);
   let s = 0;
   if (stems.includes(nn)) s = 1000; // the file has the exact No-Intro name
   else if (hack) { if (/hack/.test(tags) && stems.some(x => x && base.includes(x.replace(/^pokemon /, '')) && x.length > 3)) s = 90; }
   else if (k.game && !k.spinoff && base === want(k.game)) s = 100;
   else if (k.spinoff && k.game && base === norm(k.game)) s = 80;
   if (!s) continue;
   if (s < 1000) {
    if (BAD.test(tags) && !(hack && /hack/.test(tags))) s -= 60;
    if (/\bdx\b/.test(base) && !/\bdx\b/.test(stems.join(' '))) s -= 60;
    const reg = k.region || '';
    if (reg && reg !== 'International' && tags.includes(reg.toLowerCase())) s += 8;
    if (tags.includes('usa, europe')) s += 6; else if (tags.includes('usa')) s += 5; else if (tags.includes('europe')) s += 3; else if (tags.includes('japan')) s -= 5;
    if (k.rev && tags.includes(`rev ${k.rev}`)) s += 1;
    if (sys !== g.system) s -= 1;
   }
   if (s > bestScore) { bestScore = s; best = { sys, name: n }; }
  }
  return bestScore >= 70 ? best : null;
 }
 const urlOf = b => `https://raw.githubusercontent.com/libretro-thumbnails/${L.repos[b.sys]}/master/Named_Boxarts/${encodeURIComponent(b.name + '.png')}`;

 // fetched once, made small (fits a 320 px box) and kept with the game as a picture of its own
 async function fetchArt(b) {
  let blob = null;
  for (let hop = 0, cur = b; hop < 3; hop++) {
   const r = await fetch(urlOf(cur), { credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('HTTP ' + r.status);
   blob = await r.blob();
   // some pictures in the collection are links (git symlinks): the file holds the name of the picture it stands for
   if (blob.size < 400) { const t = (await blob.text()).trim(); if (/\.png$/i.test(t) && !/[\r\n<]/.test(t)) { cur = { sys: cur.sys, name: t.split('/').pop().replace(/\.png$/i, '') }; continue; } }
   break;
  }
  const bmp = await createImageBitmap(blob), sc = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.86);
 }

 let running = false, again = false; const tries = new Map();
 async function run() {
  if (running) { again = true; return; } running = true;
  let changed = 0;
  try {
   for (const g of await PlayPage._lib.list()) {
    if (g.cover || g.coverDone) { delete g.cover; delete g.coverDone; await PlayPage._lib.put(g); } // the old picture taken from the game
    if (g.art && PS.isHack(g) && !/hack/i.test(g.artName || '')) { delete g.art; delete g.artName; g.artNone = 0; g.artVer = 0; } // was taken for its base game
    if (PS.isHack(g)) { const u = hackArt(PS.displayName(g)); if (u && g.art !== u) { g.art = u; g.artName = 'hack cover (TheGamesDB)'; g.artVer = VER; g.artNone = 0; await PlayPage._lib.put(g); changed++; const x = (P.games || []).find(y => y.id === g.id); if (x) { x.art = u; x.artName = g.artName; } continue; } }
    if (g.art || (g.artVer === VER && g.artNone)) continue;
    const b = pick(g);
    if (!b) { g.artNone = 1; g.artVer = VER; await PlayPage._lib.put(g); continue; }
    try { g.art = await fetchArt(b); g.artName = b.name; g.artNone = 0; } catch { if ((tries.get(g.id) || 0) < 5) { tries.set(g.id, (tries.get(g.id) || 0) + 1); setTimeout(run, 30000); } continue; } // offline: a few more tries, then next visit
    g.artVer = VER; await PlayPage._lib.put(g); changed++;
    const x = (P.games || []).find(y => y.id === g.id); if (x) { x.art = g.art; x.artName = g.artName; }
   }
  } finally { running = false; }
  if (changed) { P.games = null; if (document.body.dataset.route === 'emulation' && !P.game) { try { UI.render(); } catch {} } }
  if (again) { again = false; run(); }
 }
 // whenever Play's game list is (re)loaded, look for games without box art
 let last = null;
 setInterval(() => { if (P.games && P.games !== last) { last = P.games; if (P.games.some(g => g.cover || (PS.isHack(g) && hackArt(PS.displayName(g)) && g.art !== hackArt(PS.displayName(g))) || (g.art && PS.isHack(g) && !/hack/i.test(g.artName || '')) || !(g.art || (g.artVer === VER && g.artNone)))) run(); } }, 1500);

 /* ---------- box art anywhere on the site: <span class="bx" data-boxart="gba|FireRed"> is filled in after each render ---------- */
 const SYS_OF_GEN = { 1: 'gb', 2: 'gbc', 3: 'gba', 4: 'nds', 5: 'nds' };
 // the game's own mascot, shown while the box art loads and for games without box art (ROM hacks: their base game's)
 const MASCOT = { red: 'Charizard', blue: 'Blastoise', green: 'Venusaur', yellow: 'Pikachu', gold: 'Ho-Oh', silver: 'Lugia', crystal: 'Suicune', ruby: 'Groudon', sapphire: 'Kyogre', emerald: 'Rayquaza', firered: 'Charizard', leafgreen: 'Venusaur', diamond: 'Dialga', pearl: 'Palkia', platinum: 'Giratina', heartgold: 'Ho-Oh', soulsilver: 'Lugia', black: 'Reshiram', white: 'Zekrom', 'black 2': 'Kyurem', 'white 2': 'Kyurem' };
 const mascotOf = game => MASCOT[String(game || '').toLowerCase().replace(/^pok[eé]mon /, '').trim()] || '';
 const LS = 'pssl-boxart', memo = new Map();
 let store = {}; try { store = JSON.parse(localStorage.getItem(LS) || '{}'); } catch {}
 function artFor(sys, game) {
  const k = `${sys}|${game}`;
  if (typeof store[k] === 'string') return Promise.resolve(store[k]);
  if (memo.has(k)) return memo.get(k);
  const p = (async () => {
   const b = pick({ system: sys, fileName: `Pokemon ${game}`, title: `Pokemon ${game}`, pk: { game, region: 'USA' } });
   if (!b) { store[k] = ''; return ''; }
   try { const u = await fetchArt(b); store[k] = u; try { localStorage.setItem(LS, JSON.stringify(store)); } catch {} return u; } catch { memo.delete(k); return null; }
  })();
  memo.set(k, p); return p;
 }
 // what to show for a save summary (my-saves.js meta) or a game
 function tag(o) {
  const game = String(o.game || '').replace(/^pok[eé]mon /i, '').split(/ or /i)[0].trim(), sys = o.system || SYS_OF_GEN[o.gen] || '';
  const sprite = o.sprite === '-' ? '' : o.sprite || mascotOf(o.base || game);
  let img = ''; try { if (sprite && typeof spriteUrl === 'function') img = `<img class="bx-m" src="${spriteUrl({ species: sprite })}" alt="" loading="lazy" onerror="this.remove()">`; } catch {}
  const ha = o.hack && hackArt(o.game);
  if (ha) return `<span class="bx bx-on" aria-hidden="true"><img class="bx-art" src="${ha}" alt="" loading="lazy"></span>`;
  return `<span class="bx${o.hack ? ' bx-hack' : ''}"${!o.hack && sys && game ? ` data-boxart="${sys}|${game.replace(/"/g, '')}"` : ''} aria-hidden="true">${img}</span>`;
 }
 function fill(root) {
  for (const el of (root || document).querySelectorAll('.bx[data-boxart]:not([data-bx])')) {
   el.dataset.bx = '1'; const [sys, game] = el.dataset.boxart.split('|');
   artFor(sys, game).then(u => { if (!u) return; el.innerHTML = `<img class="bx-art" src="${u}" alt="">`; el.classList.add('bx-on'); const host = el.closest('[data-bx-host]'); if (host) host.style.setProperty('--ms-art', `url(${u})`); });
  }
 }
 new MutationObserver(() => fill()).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
 const st = document.createElement('style');
 st.textContent = `.bx{display:grid;place-items:center;overflow:hidden;border-radius:8px;background:radial-gradient(circle at 50% 40%,rgba(255,255,255,.14),rgba(0,0,0,.35))}
.bx img{width:100%;height:100%;object-fit:contain}.bx .bx-m{image-rendering:pixelated;width:86%;height:86%}.bx-on{background:none}.bx .bx-art{filter:drop-shadow(0 3px 8px rgba(0,0,0,.6))}`;
 document.head.appendChild(st);

 globalThis.PlayCovers = Object.freeze({ pick, urlOf, run, _fetch: fetchArt, artFor, tag, fill, mascotOf, hackArt });
})();
