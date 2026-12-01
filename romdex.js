/* romdex.js — Game Pokédex (route `romdex`): a Pokédex read from the player's own game file (romdex-core.js does the
 * reading). Pokémon (sprites, stats, abilities, evolutions, level-up moves, where to find them, which trainers use them),
 * moves, abilities, items, trainers and wild areas, all as that game has them — ROM hacks included. The game file comes
 * from Play's "Your games" on this device or is picked here; it is read in this browser and never uploaded.
 */
(() => {
 'use strict';
 const routes = globalThis.PxRoutes;
 if (!routes || typeof Views === 'undefined' || !globalThis.RomDex) return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 routes.romdex = { name: 'Game Pokédex', group: 'Advanced', desc: 'A Pokédex read from your own game file: Pokémon, moves, trainers and wild areas, ROM hacks included.', mode: 'Read', icon: 'spark', steps: [['Choose your game', 'From Play, or a game file.'], ['Read', 'In this browser, about a second.'], ['Browse', 'Pokémon, moves, trainers, wild areas.']], related: ['emulation', 'database'] };

 const GROWTH = ['Medium Fast', 'Erratic', 'Fluctuating', 'Medium Slow', 'Fast', 'Slow'];
 const EGG = ['', 'Monster', 'Water 1', 'Bug', 'Flying', 'Field', 'Fairy', 'Grass', 'Human-Like', 'Water 3', 'Mineral', 'Amorphous', 'Water 2', 'Ditto', 'Dragon', 'Undiscovered'];
 const POCKETS = { frlg: ['', 'Items', 'Key Items', 'Poké Balls', 'TMs & HMs', 'Berries'], rse: ['', 'Items', 'Poké Balls', 'TMs & HMs', 'Berries', 'Key Items'] };
 const TYPE_COL = { Normal: '#a8a878', Fighting: '#c03028', Flying: '#a890f0', Poison: '#a040a0', Ground: '#e0c068', Rock: '#b8a038', Bug: '#a8b820', Ghost: '#705898', Steel: '#b8b8d0', Fire: '#f08030', Water: '#6890f0', Grass: '#78c850', Electric: '#f8d030', Psychic: '#f85888', Ice: '#98d8d8', Dragon: '#7038f8', Dark: '#705848', Fairy: '#ee99ac' };
 const S = { dex: null, name: '', busy: '', tab: 'pokemon', q: '', sel: 0, move: 0, trainer: 0, area: -1, page: 0, games: null, sprites: new Map() };

 /* ---------- sprites: drawn from the game on demand, kept as small images ---------- */
 function spriteURL(id) {
  if (S.sprites.has(id)) return S.sprites.get(id);
  let url = '';
  try {
   const s = S.dex.species[id - 1], px = RomDex.sprite(S.dex, s);
   if (px) { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').putImageData(new ImageData(px, 64, 64), 0, 0); url = c.toDataURL(); }
  } catch {}
  S.sprites.set(id, url); return url;
 }
 const img = (id, size = 64) => { const u = spriteURL(id); return u ? `<img class="rx-spr" src="${u}" width="${size}" height="${size}" alt="" loading="lazy">` : `<span class="rx-spr rx-nospr" style="width:${size}px;height:${size}px">?</span>`; };
 const typeChip = t => `<span class="rx-type" style="background:${TYPE_COL[t] || '#777'}">${E(t)}</span>`;
 const sp = id => (S.dex && S.dex.species[id - 1]) || { name: `#${id}` };
 const mv = id => (S.dex && S.dex.moves[id - 1]) || { name: `Move ${id}` };
 const real = s => s && s.name && s.name !== '?' && !/^\?+$/.test(s.name) && s.stats && s.total > 0;

 /* ---------- reading a game ---------- */
 async function readGame(bytes, name) {
  S.busy = 'Reading ' + name + '…'; S.dex = null; S.sprites.clear(); render();
  await new Promise(r => setTimeout(r, 30));
  try { S.dex = RomDex.read(bytes, () => {}); S.name = name; S.tab = 'pokemon'; S.sel = 0; S.q = ''; S.page = 0; }
  catch (e) { toast(`${name}: ${e.message || e}`, true); }
  S.busy = ''; render();
 }
 const playGames = () => globalThis.PlayPage ? PlayPage._lib.list() : new Promise(ok => { try { const r = indexedDB.open('pssl-play', 1); r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' }); r.onsuccess = () => { try { const q = r.result.transaction('games').objectStore('games').getAll(); q.onsuccess = () => ok(q.result || []); q.onerror = () => ok([]); } catch { ok([]); } }; r.onerror = () => ok([]); } catch { ok([]); } });

 /* ---------- views ---------- */
 function head() {
  const d = S.dex, g = d.game, real1 = d.species.filter(real).length;
  const tabs = [['pokemon', `Pokémon (${real1})`], ['moves', `Moves (${d.moves.length})`], ['abilities', `Abilities (${d.abilities.length - 1})`], ['items', `Items (${d.items.filter(x => x.name).length})`], ['trainers', `Trainers (${d.trainers.length})`], ['wild', `Wild Pokémon (${d.wild.length})`], ...(globalThis.RomDexTools ? RomDexTools.tabs : [])].filter(([k]) => k !== 'abilities' || d.abilities.length > 1); // Gen II has no abilities
  return `<div class="card"><div class="rx-head"><div><b>${E(S.name)}</b><small>Built on Pokémon ${E(g.base)}${d.gen === 2 ? ' (Game Boy Color)' : ''}${g.expanded ? ' · expanded engine (more Pokémon and moves)' : ''} · game code ${E(g.code)}</small></div><button class="btn" type="button" onclick="RomDexPage.close()">Choose another game</button></div>
   ${d.notes.length ? `<div class="notice warn">${d.notes.map(E).join(' ')}</div>` : ''}
   <div class="rx-tabs">${tabs.map(([k, t]) => `<button type="button" class="btn${S.tab === k ? ' primary' : ''}" onclick="RomDexPage.tab('${k}')">${E(t)}</button>`).join('')}</div>
   ${globalThis.RomDexTools && RomDexTools.has(S.tab) ? '' : `<input class="ft-search" placeholder="Search…" value="${E(S.q)}" oninput="RomDexPage.search(this.value)" aria-label="Search">`}</div>`;
 }
 const PAGE = 120;
 const pager = n => n > PAGE ? `<div class="row rx-pager"><button class="btn" type="button" ${S.page ? '' : 'disabled'} onclick="RomDexPage.pg(-1)">Previous</button><span class="muted-note">${S.page * PAGE + 1}–${Math.min(n, (S.page + 1) * PAGE)} of ${n}</span><button class="btn" type="button" ${(S.page + 1) * PAGE < n ? '' : 'disabled'} onclick="RomDexPage.pg(1)">Next</button></div>` : '';
 const q = () => S.q.trim().toLowerCase();

 function pokemonList() {
  const qq = q(), list = S.dex.species.filter(real).filter(s => !qq || s.name.toLowerCase().includes(qq) || (s.types || []).some(t => t.toLowerCase() === qq) || String(s.id) === qq);
  return `${pager(list.length)}<div class="rx-grid">${list.slice(S.page * PAGE, (S.page + 1) * PAGE).map(s => `<button type="button" class="rx-card" onclick="RomDexPage.pick(${s.id})">${img(s.id)}<b>${E(s.name)}</b><small>#${s.id}</small><span>${(s.types || []).map(typeChip).join('')}</span></button>`).join('')}</div>${pager(list.length)}`;
 }
 function evoLine(s) {
  const parts = [];
  for (const f of s.from || []) { const e = (sp(f).evo || []).find(x => x.to === s.id); parts.push(`<div class="rx-evo">Evolves from <a href="#" onclick="RomDexPage.pick(${f});return false">${E(sp(f).name)}</a>: ${E(howEvo(e))}</div>`); }
  for (const e of s.evo || []) parts.push(`<div class="rx-evo">${img(e.to, 40)} Evolves into <a href="#" onclick="RomDexPage.pick(${e.to});return false">${E(sp(e.to).name)}</a>: ${E(howEvo(e))}</div>`);
  return parts.join('') || '<p class="muted-note">Doesn’t evolve.</p>';
 }
 const howEvo = e => !e ? '' : [e.kind, e.level ? `Lv. ${e.level}` : '', e.item || '', e.move ? `knowing ${e.move}` : '', e.type ? `${e.type}-type move` : ''].filter(Boolean).join(', ');
 function pokemonDetail(id) {
  const s = sp(id), d = S.dex; if (!s.stats) return '';
  const names = ['HP', 'Attack', 'Defense', 'Speed', 'Sp. Atk', 'Sp. Def'];
  const stats = s.stats.map((v, i) => `<div class="rx-stat"><span>${names[i]}</span><b>${v}</b><i style="width:${Math.min(100, v / 2)}%"></i></div>`).join('') + `<div class="rx-stat"><span>Total</span><b>${s.total}</b></div>`;
  const learn = (s.learn || []).map(([l, m]) => `<tr><td>${l || 'Evolve'}</td><td><a href="#" onclick="RomDexPage.pickMove(${m});return false">${E(mv(m).name)}</a></td><td>${mv(m).type ? typeChip(mv(m).type) : ''}</td><td>${mv(m).split || ''}</td><td>${mv(m).power || '—'}</td><td>${mv(m).accuracy || '—'}</td></tr>`).join('');
  const where = []; d.wild.forEach((w, i) => w.areas.forEach(a => { const ms = a.mons.filter(m => m.species === id); if (ms.length) where.push(`<li><a href="#" onclick="RomDexPage.area(${i});return false">${E(w.name)}</a> · ${a.kind} · Lv. ${Math.min(...ms.map(m => m.min))}–${Math.max(...ms.map(m => m.max))}</li>`); }));
  const users = d.trainers.filter(t => t.team.some(m => m.species === id));
  const gender = s.gender === 255 ? 'Genderless' : s.gender === 254 ? 'Always female' : s.gender === 0 ? 'Always male' : `${Math.round((1 - s.gender / 256) * 100)}% male`;
  return `<div class="card rx-detail"><div class="rx-dhead">${img(id, 128)}<div><h3>${E(s.name)} <small>#${id}</small></h3><div>${(s.types || []).map(typeChip).join('')}</div>
    <p class="muted-note">Abilities: ${(s.abilities || []).map(E).join(' / ') || '—'}${s.hidden ? ` · Hidden: ${E(s.hidden)}` : ''}<br>Growth: ${GROWTH[s.growth] || s.growth} · Catch rate ${s.catchRate} · ${gender} · Egg groups: ${[...new Set((s.eggGroups || []).map(g => EGG[g] || g))].join(', ')}${s.items && s.items.length ? ` · Wild held items: ${s.items.map(E).join(', ')}` : ''}</p></div>
    <button class="btn" type="button" onclick="RomDexPage.pick(0)">Back to list</button></div>
   <div class="rx-cols"><div><h4>Base stats</h4>${stats}</div><div><h4>Evolution</h4>${evoLine(s)}</div></div>
   <h4>Level-up moves</h4>${learn ? `<div class="rx-tablewrap"><table class="rx-table"><tr><th>Level</th><th>Move</th><th>Type</th><th>Kind</th><th>Power</th><th>Acc.</th></tr>${learn}</table></div>` : '<p class="muted-note">None found.</p>'}
   <h4>Where to find it</h4>${where.length ? `<ul class="rx-ul">${where.join('')}</ul>` : '<p class="muted-note">Not in the wild (gift, trade, evolution or event).</p>'}
   <h4>Trainers who use it (${users.length})</h4>${users.length ? `<p class="muted-note">${users.slice(0, 40).map(t => `<a href="#" onclick="RomDexPage.pickTrainer(${t.id});return false">${E((t.cls ? t.cls + ' ' : '') + t.name)}</a>`).join(', ')}${users.length > 40 ? '…' : ''}</p>` : '<p class="muted-note">None.</p>'}</div>`;
 }
 function movesView() {
  if (S.move) {
   const m = mv(S.move), who = [];
   for (const s of S.dex.species) if (real(s)) for (const [l, id] of s.learn || []) if (id === S.move) who.push([s, l]);
   return `<div class="card"><div class="rx-dhead"><div><h3>${E(m.name)}</h3><div>${m.type ? typeChip(m.type) : ''} ${E(m.split || '')} · Power ${m.power || '—'} · Accuracy ${m.accuracy || '—'} · PP ${m.pp ?? '—'}${m.priority ? ` · Priority ${m.priority > 0 ? '+' : ''}${m.priority}` : ''}</div></div><button class="btn" type="button" onclick="RomDexPage.pickMove(0)">Back to moves</button></div>
    <h4>Learned by level-up (${who.length})</h4><div class="rx-grid">${who.map(([s, l]) => `<button type="button" class="rx-card" onclick="RomDexPage.pick(${s.id})">${img(s.id, 48)}<b>${E(s.name)}</b><small>${l ? 'Lv. ' + l : 'On evolving'}</small></button>`).join('') || '<p class="muted-note">No Pokémon learns it by level-up.</p>'}</div></div>`;
  }
  const qq = q(), list = S.dex.moves.filter(m => m.name && m.name !== '-' && (!qq || m.name.toLowerCase().includes(qq) || (m.type || '').toLowerCase() === qq));
  return `${pager(list.length)}<div class="rx-tablewrap"><table class="rx-table"><tr><th>Move</th><th>Type</th><th>Kind</th><th>Power</th><th>Acc.</th><th>PP</th></tr>${list.slice(S.page * PAGE, (S.page + 1) * PAGE).map(m => `<tr><td><a href="#" onclick="RomDexPage.pickMove(${m.id});return false">${E(m.name)}</a></td><td>${m.type ? typeChip(m.type) : ''}</td><td>${E(m.split || '')}</td><td>${m.power || '—'}</td><td>${m.accuracy || '—'}</td><td>${m.pp ?? ''}</td></tr>`).join('')}</table></div>${pager(list.length)}`;
 }
 function abilitiesView() {
  const qq = q(), rows = [];
  S.dex.abilities.forEach((a, i) => { if (!i || !a || (qq && !a.toLowerCase().includes(qq))) return; const who = S.dex.species.filter(s => real(s) && ((s.abilities || []).includes(a) || s.hidden === a)); rows.push(`<tr><td><b>${E(a)}</b></td><td>${who.slice(0, 18).map(s => `<a href="#" onclick="RomDexPage.pick(${s.id});return false">${E(s.name)}</a>`).join(', ')}${who.length > 18 ? ` and ${who.length - 18} more` : ''}</td></tr>`); });
  return `<div class="rx-tablewrap"><table class="rx-table"><tr><th>Ability</th><th>Pokémon</th></tr>${rows.join('')}</table></div>`;
 }
 function itemsView() {
  const qq = q(), pk = POCKETS[/FireRed|LeafGreen/.test(S.dex.game.base) ? 'frlg' : 'rse'];
  const list = S.dex.items.filter(x => x.id && x.name && !/^\?+$/.test(x.name) && (!qq || x.name.toLowerCase().includes(qq)));
  return `${pager(list.length)}<div class="rx-tablewrap"><table class="rx-table"><tr><th>Item</th><th>Pocket</th><th>Price</th><th>Description</th></tr>${list.slice(S.page * PAGE, (S.page + 1) * PAGE).map(x => `<tr><td><b>${E(x.name)}</b></td><td>${E(pk[x.pocket] || '')}</td><td>${x.price ? '₽' + x.price : '—'}</td><td class="rx-desc">${E(x.desc)}</td></tr>`).join('')}</table></div>${pager(list.length)}`;
 }
 const monLine = m => `<div class="rx-mon">${img(m.species, 48)}<div><b>${E(sp(m.species).name)}</b> Lv. ${m.level}${m.item ? `<small>holds ${E((S.dex.items[m.item] || {}).name || 'an item')}</small>` : ''}${m.moves ? `<small>${m.moves.map(x => E(mv(x).name)).join(' · ')}</small>` : ''}</div></div>`;
 function trainersView() {
  if (S.trainer) { const t = S.dex.trainers.find(x => x.id === S.trainer); if (t) return `<div class="card"><div class="rx-dhead"><div><h3>${E((t.cls ? t.cls + ' ' : '') + t.name)}</h3><small class="muted-note">Trainer #${t.id}${t.double ? ' · double battle' : ''}</small></div><button class="btn" type="button" onclick="RomDexPage.pickTrainer(0)">Back to trainers</button></div><div class="rx-team">${t.team.map(monLine).join('')}</div></div>`; }
  const qq = q(), list = S.dex.trainers.filter(t => !qq || `${t.cls} ${t.name}`.toLowerCase().includes(qq) || t.team.some(m => sp(m.species).name.toLowerCase().includes(qq)));
  return `${pager(list.length)}<div class="rx-list">${list.slice(S.page * PAGE, (S.page + 1) * PAGE).map(t => `<button type="button" class="rx-row" onclick="RomDexPage.pickTrainer(${t.id})"><span><b>${E((t.cls ? t.cls + ' ' : '') + t.name)}</b><small>#${t.id} · ${t.team.length} Pokémon, up to Lv. ${Math.max(...t.team.map(m => m.level))}</small></span><span class="rx-mini">${t.team.map(m => img(m.species, 32)).join('')}</span></button>`).join('')}</div>${pager(list.length)}`;
 }
 function wildView() {
  if (S.area >= 0) {
   const w = S.dex.wild[S.area]; if (w) return `<div class="card"><div class="rx-dhead"><div><h3>${E(w.name)}</h3><small class="muted-note">Map ${w.group}.${w.map}</small></div><button class="btn" type="button" onclick="RomDexPage.area(-1)">Back to areas</button></div>${w.areas.map(a => { const by = new Map(); a.mons.forEach((m, i) => { const k = m.species; const x = by.get(k) || { species: k, min: 99, max: 0, slots: [] }; x.min = Math.min(x.min, m.min); x.max = Math.max(x.max, m.max); x.slots.push(i); by.set(k, x); }); return `<h4>${a.kind}</h4><div class="rx-team">${[...by.values()].map(x => `<div class="rx-mon">${img(x.species, 48)}<div><b><a href="#" onclick="RomDexPage.pick(${x.species});return false">${E(sp(x.species).name)}</a></b> Lv. ${x.min}${x.max > x.min ? '–' + x.max : ''}<small>${chance(a.kind, x.slots)}</small></div></div>`).join('')}</div>`; }).join('')}</div>`;
  }
  const qq = q(), list = S.dex.wild.map((w, i) => ({ w, i })).filter(({ w }) => !qq || w.name.toLowerCase().includes(qq) || w.areas.some(a => a.mons.some(m => sp(m.species).name.toLowerCase().includes(qq))));
  return `<div class="rx-list">${list.map(({ w, i }) => { const ids = [...new Set(w.areas.flatMap(a => a.mons.map(m => m.species)))]; return `<button type="button" class="rx-row" onclick="RomDexPage.area(${i})"><span><b>${E(w.name)}</b><small>${w.areas.map(a => a.kind).join(' · ')}</small></span><span class="rx-mini">${ids.slice(0, 10).map(id => img(id, 32)).join('')}</span></button>`; }).join('')}</div>`;
 }
 // Gen III encounter slot odds.
 const ODDS = { Grass: [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1], Surfing: [60, 30, 5, 4, 1], 'Rock Smash': [60, 30, 5, 4, 1], Fishing: [70, 30, 60, 20, 20, 40, 40, 15, 4, 1] };
 const ROD = ['Old Rod', 'Old Rod', 'Good Rod', 'Good Rod', 'Good Rod', 'Super Rod', 'Super Rod', 'Super Rod', 'Super Rod', 'Super Rod'];
 const chance = (kind, slots) => { const o = ODDS[kind] || []; if (kind === 'Fishing') { const by = {}; slots.forEach(i => { by[ROD[i]] = (by[ROD[i]] || 0) + (o[i] || 0); }); return Object.entries(by).map(([r, v]) => `${r} ${v}%`).join(', '); } return slots.reduce((a, i) => a + (o[i] || 0), 0) + '%'; };

 Views.romdex = function () {
  let hero = ''; try { hero = pageHero('romdex', 'Game Pokédex', 'Read the Pokédex straight from your own game: every Pokémon, move, trainer and wild area as your game has them, ROM hacks included.'); } catch {}
  if (S.busy) return `${hero}<div class="card"><p>${E(S.busy)}</p></div>`;
  if (!S.dex) {
   if (!S.games) playGames().then(g => { S.games = g.filter(x => x.system === 'gba' || x.system === 'gbc'); render(); });
   const g = S.games || [];
   return `${hero}<div class="card"><h3>Choose your game</h3><p class="muted-note">Game Boy Advance Pokémon games and ROM hacks built on them (FireRed, LeafGreen, Emerald, Ruby, Sapphire; Radical Red, Unbound and many more), and Gold, Silver and Crystal (with sprites, trainers and wild Pokémon; their hacks get the Pokémon, moves and items). Your game file is read in this browser and never uploaded; this site doesn’t provide games.</p>
    <div class="row"><label class="btn primary">Choose a game file<input type="file" hidden accept=".gba,.gbc,.gb,.zip" onchange="RomDexPage.file(this)"></label><button class="btn" type="button" onclick="UI.go('emulation')">Play</button></div>
    ${g.length ? `<h4>Your games on this device</h4><div class="gf-list">${g.map(x => `<div class="gf-row"><div><b>${E(x.title)}</b><small>${E(x.label)}</small></div><button class="btn" type="button" onclick="RomDexPage.stored('${E(x.id)}')">Open Pokédex</button></div>`).join('')}</div>` : ''}</div>`;
  }
  let body = '';
  if (S.tab === 'pokemon') body = S.sel ? pokemonDetail(S.sel) : pokemonList();
  else if (S.tab === 'moves') body = movesView();
  else if (S.tab === 'abilities') body = abilitiesView();
  else if (S.tab === 'items') body = itemsView();
  else if (S.tab === 'trainers') body = trainersView();
  else if (S.tab === 'wild') body = wildView();
  else if (globalThis.RomDexTools && RomDexTools.has(S.tab)) body = RomDexTools.view(S.tab, { S, sp, mv, img, typeChip, real, render });
  return `${hero}${head()}${body}`;
 };
 function render() { try { if (document.body.dataset.route === 'romdex') UI.render(); } catch {} }
 const top = () => { try { document.querySelector('#main .rx-head')?.scrollIntoView({ block: 'start' }); } catch {} };

 globalThis.RomDexPage = Object.freeze({
  async file(input) {
   const f = input.files && input.files[0]; input.value = ''; if (!f) return;
   let bytes = new Uint8Array(await f.arrayBuffer());
   if (bytes[0] === 0x50 && bytes[1] === 0x4B && globalThis.FileHelp) { try { const ents = await FileHelp.unzip(bytes); const g = ents.find(z => /\.(gba|gbc|gb)$/i.test(z.name)); if (g) bytes = await g.get(); } catch {} }
   readGame(bytes, f.name.replace(/\.[^.]+$/, ''));
  },
  async stored(id) { const g = (await playGames()).find(x => x.id === id); if (!g) return toast('That game isn’t on this device any more.', true); if (!g.blob) return globalThis.PlayFolder ? PlayFolder.missing(g) : toast('That game isn’t on this device any more.', true); readGame(new Uint8Array(await g.blob.arrayBuffer()), g.title); },
  async open(bytes, name) { UI.go('romdex'); await readGame(bytes, name); },
  close() { S.dex = null; S.sprites.clear(); S.games = null; render(); },
  tab(k) { S.tab = k; S.page = 0; S.q = ''; S.sel = 0; S.move = 0; S.trainer = 0; S.area = -1; render(); },
  search(v) { S.q = v; S.page = 0; clearTimeout(S.t); S.t = setTimeout(() => { render(); const i = document.querySelector('#main .ft-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); },
  pg(d) { S.page = Math.max(0, S.page + d); render(); top(); },
  pick(id) { S.tab = 'pokemon'; S.sel = id; render(); top(); },
  pickMove(id) { S.tab = 'moves'; S.move = id; render(); top(); },
  pickTrainer(id) { S.tab = 'trainers'; S.trainer = id; render(); top(); },
  area(i) { S.tab = 'wild'; S.area = i; render(); top(); },
  _S: S
 });
 const st = document.createElement('style');
 st.textContent = `.rx-head,.rx-dhead{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.rx-head b,.rx-head small{display:block}.rx-head small{color:var(--th-muted);font-size:12px}
.rx-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.rx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-top:10px}
.rx-card{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:inherit;cursor:pointer;font:inherit}
.rx-card:hover{background:rgba(255,255,255,.1)}.rx-card small{color:var(--th-muted);font-size:11px}
.rx-spr{image-rendering:pixelated;display:inline-block}.rx-nospr{display:inline-flex;align-items:center;justify-content:center;color:var(--th-muted);border:1px dashed rgba(255,255,255,.2);border-radius:8px}
.rx-type{display:inline-block;padding:1px 7px;border-radius:999px;color:#fff;font-size:11px;font-weight:700;margin:1px;text-shadow:0 1px 1px rgba(0,0,0,.35)}
.rx-dhead h3{margin:0}.rx-dhead{align-items:flex-start}.rx-dhead>div{flex:1;min-width:200px}
.rx-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}
.rx-stat{display:grid;grid-template-columns:70px 40px 1fr;align-items:center;gap:6px;font-size:13px;margin:3px 0}.rx-stat i{display:block;height:8px;border-radius:4px;background:linear-gradient(90deg,#ffcb05,#ff7a45)}
.rx-evo{display:flex;align-items:center;gap:6px;margin:4px 0;font-size:13px}
.rx-tablewrap{overflow-x:auto}.rx-table{width:100%;border-collapse:collapse;font-size:13px}.rx-table th,.rx-table td{text-align:left;padding:5px 8px;border-bottom:1px solid rgba(255,255,255,.08)}.rx-desc{color:var(--th-muted);font-size:12px}
.rx-ul{margin:4px 0 0 18px;font-size:13px}
.rx-list{display:grid;gap:6px;margin-top:10px}.rx-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.03);color:inherit;font:inherit;cursor:pointer;text-align:left}.rx-row b,.rx-row small{display:block}.rx-row small{color:var(--th-muted);font-size:12px}.rx-mini{display:flex;flex-wrap:wrap;justify-content:flex-end}
.rx-team{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}.rx-mon{display:flex;gap:8px;align-items:center;border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:6px}.rx-mon small{display:block;color:var(--th-muted);font-size:12px}
.rx-pager{justify-content:center;align-items:center;margin:10px 0}
@media (max-width:560px){.rx-grid{grid-template-columns:repeat(auto-fill,minmax(96px,1fr))}.rx-mini{display:none}}`;
 document.head.appendChild(st);
})();
