/* play-console.js — Play's library as two cover-flow shelves (owner's sketch 2026-11-25): the Pokémon games on top, fan games
 * and ROM hacks below; the chosen game in the middle with the others stacked left and right; left/right move along a shelf,
 * up/down switch shelves, a side game clicked comes to the middle and the middle one opens. Box art from play-covers.js.
 * Earlier: every game you've added as a card in a grid (its own title screen as the picture,
 * its name, console, when you last played and how many slots it has), with search, sort and filters, and a "Continue"
 * banner for the slot you played last. Opening a card shows the game's save slots (play-slots.js).
 * The game you're on plays its own music, live from your own game file (its opening runs unseen in emulator/play.html's
 * preview mode: separate storage, never saves, no input; nothing is hosted). Each card's picture is taken from that
 * preview, or from a muted 4x run for games you haven't stopped on.
 * Keys: arrows (WASD, a controller's D-pad) move, Enter / A opens, M turns the music off and on, / searches.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || !globalThis.PlaySlots || typeof Views === 'undefined') return;
 const P = PlayPage._state, PS = PlaySlots;
 const C = { sel: 0, mute: false, frame: null, forId: '', timer: 0, pad: { t: 0, held: '' }, q: '', sort: 'played', chip: '', last: null, lastVer: -1, store: null };
 try { C.mute = localStorage.getItem('pssl-console-mute') === '1'; C.selId = localStorage.getItem('pssl-console-sel') || ''; C.sort = localStorage.getItem('pssl-lib-sort') || 'played'; C.chip = localStorage.getItem('pssl-lib-chip') || ''; } catch {}
 const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
 const SYS = { gb: 'Game Boy', gbc: 'Game Boy Color', gba: 'Game Boy Advance', nds: 'Nintendo DS', n64: 'Nintendo 64' };
 const BADGE = { gb: 'GB', gbc: 'GBC', gba: 'GBA', nds: 'DS', n64: 'N64' };
 const ORDER = { gb: 1, gbc: 2, gba: 3, nds: 4, n64: 5 };
 const CORE = { gb: 'gambatte', gbc: 'gambatte', gba: 'mgba', nds: 'desmume', n64: 'mupen64plus_next' };
 const COLOR = [[/firered/i, '#e8541c'], [/leafgreen/i, '#3f9e3a'], [/heartgold/i, '#c99a12'], [/soulsilver/i, '#7d8aa3'], [/black ?2/i, '#2f5d8c'], [/white ?2/i, '#b9797c'], [/emerald/i, '#178a4c'], [/ruby/i, '#b5122f'], [/sapphire/i, '#2147a8'],
  [/crystal/i, '#2d9cc0'], [/gold/i, '#b98a0e'], [/silver/i, '#7a879c'], [/platinum/i, '#6f7190'], [/diamond/i, '#4d74c9'], [/pearl/i, '#c56f99'], [/black/i, '#4a4a58'], [/white/i, '#8a8a96'], [/yellow/i, '#c99c00'], [/red/i, '#c42a0a'], [/blue/i, '#2c58b8'], [/green/i, '#2f8a3c']];
 const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 55% 45%)`; };
 const colorOf = x => { const k = x.pk || {}; if (k.clean || !k.game) { const n = `${k.game || ''} ${x.title}`; for (const [re, c] of COLOR) if (re.test(n)) return c; } return hue(x.title); };
 const showing = () => document.body.dataset.route === 'emulation' && !P.game && !!document.getElementById('cxConsole');
 const muteLabel = () => `♪ Music ${C.mute ? 'off' : 'on'}`;
 const nameKey = x => PS.displayName(x).toLowerCase();
 // sorted; ROM hacks sit right after their base game when sorting by name or console ("FireRed > Unbound")
 function games() {
  const list = (P.games || []).slice(), grp = x => String((x.pk && x.pk.game) || PS.displayName(x)).toLowerCase(), h = x => PS.isHack(x) ? 1 : 0;
  if (C.sort === 'name') list.sort((a, b) => grp(a).localeCompare(grp(b)) || h(a) - h(b) || nameKey(a).localeCompare(nameKey(b)));
  else if (C.sort === 'platform') list.sort((a, b) => (ORDER[a.system] || 9) - (ORDER[b.system] || 9) || grp(a).localeCompare(grp(b)) || h(a) - h(b) || nameKey(a).localeCompare(nameKey(b)));
  else list.sort((a, b) => (b.played || 0) - (a.played || 0));
  return list;
 }
 const shown = x => (!C.chip || (C.chip === 'hacks' ? PS.isHack(x) : x.system === C.chip)) && (!C.q || `${PS.displayName(x)} ${(x.pk && x.pk.game) || ''} ${SYS[x.system] || ''}`.toLowerCase().includes(C.q.toLowerCase()));
 // two shelves (owner's sketch): the games themselves on top, fan games and ROM hacks below; one index runs through both
 /* Hacks for the games you have (owner 2026-11-26): every catalog hack whose base game is in your games shows on the
    fan shelf, darkened and locked, until you add its patch. The site never provides patches: the card links to the
    author's page, and the patch is applied to a COPY, so the original game stays playable too. */
 const POPULAR = new Set(['radical-red', 'unbound', 'emerald-imperium', 'elite-redux', 'inclement-emerald', 'emerald-rogue', 'run-bun', 'crystal-clear', 'polished-crystal', 'renegade-platinum', 'blaze-black-2-redux', 'volt-white-2-redux', 'gaia', 'emerald-seaglass']);
 const SYS_OF = { GBA: 'gba', GBC: 'gbc', GB: 'gb', DS: 'nds', NDS: 'nds' };
 const nk = s => String(s || '').toLowerCase().replace(/pok[eé]mon/g, '').replace(/\(original\)/g, '').replace(/[^a-z0-9]/g, '');
 function lockedHacks() {
  const H = (globalThis.PlayCatalogData && PlayCatalogData.hacks) || [], all = P.games || [];
  const bases = new Map(); for (const g of all) if (!PS.isHack(g) && g.pk && g.pk.game) bases.set(String(g.pk.game).toLowerCase(), g);
  const have = new Set(all.filter(g => PS.isHack(g)).map(g => nk(PS.displayName(g)).replace(/\d.*$/, '')));
  return H.filter(h => h.base && bases.has(String(h.base).toLowerCase()) && !have.has(nk(h.name).replace(/\d.*$/, '')) && ![...have].some(x => x && nk(h.name).startsWith(x)))
   .map(h => ({ id: 'lock:' + h.id, locked: true, hack: h, base: bases.get(String(h.base).toLowerCase()), title: h.name, system: SYS_OF[h.platform] || 'gba', pk: { game: h.base } }))
   .sort((a, b) => (POPULAR.has(b.hack.id) - POPULAR.has(a.hack.id)) || a.title.localeCompare(b.title));
 }
 const isFan = x => !!x && (x.locked || PS.isHack(x));
 const visible = () => { const v = games().filter(shown), lk = C.chip && C.chip !== 'hacks' && C.chip !== 'gba' && C.chip !== 'gbc' && C.chip !== 'nds' ? [] : lockedHacks().filter(x => (!C.chip || C.chip === 'hacks' || x.system === C.chip) && (!C.q || `${x.title} ${x.hack.base}`.toLowerCase().includes(C.q.toLowerCase()))); return [...v.filter(x => !PS.isHack(x)), ...v.filter(x => PS.isHack(x)), ...lk]; };
 const shelfOf = x => isFan(x) ? 'fan' : 'main';
 function range(list, sh) { let a = -1, b = -1; list.forEach((x, i) => { if (shelfOf(x) === sh) { if (a < 0) a = i; b = i; } }); return [a, b]; }
 const slotsOf = x => { const l = PS._T.list; return l ? PS.live(l, PS.keyOf(x)) : []; };
 const fmtBytes = n => n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.round(n / 1e3)} KB`;

 /* ---------- the library ---------- */
 function card() {
  const all = games();
  if (!PS._T.list) { PS.slots().then(() => { if (document.body.dataset.route === 'emulation') UI.render(); }); }
  if (C.lastVer !== PS._T.ver) { C.lastVer = PS._T.ver; PS.lastSlot().then(s => { const had = C.last && C.last.id; C.last = s; if ((s && s.id) !== had && document.body.dataset.route === 'emulation') UI.render(); }); }
  if (!C.store) { C.store = {}; PS.storage(false).then(x => { C.store = { ...x }; paintFoot(); }); }
  if (!P.games) return '<div class="lb lb-loading" id="cxConsole"><p>Loading your games…</p></div>';
  if (!all.length) return `<div class="lb" id="cxConsole"><div class="lb-empty"><h2>Your games</h2><p>Add your own game file to start: a Pokémon game from Red to White 2, a ROM hack of one (or its patch), or a .zip. It stays on this device; nothing is uploaded and the site provides no games.</p>${globalThis.PlayCatalog ? PlayCatalog.bar() : ''}</div></div>`;
  if (C.selId) { const i = visible().findIndex(x => x.id === C.selId); if (i >= 0) C.sel = i; C.selId = ''; }
  const vis = visible(); C.sel = Math.max(0, Math.min(C.sel, vis.length - 1));
  const sel = vis[C.sel] || all[0];
  const chips = [['', 'All'], ['gb', 'GB'], ['gbc', 'GBC'], ['gba', 'GBA'], ['nds', 'DS'], ...(all.some(x => x.system === 'n64') ? [['n64', 'N64']] : []), ['hacks', 'Hacks']];
  const trashN = (PS._T.list || []).filter(s => s.deleted).length;
  return `<div class="lb" id="cxConsole" style="--c:${colorOf(sel)}"><div class="cx-bg" id="cxBg"${sel && sel.art ? ` style="background-image:url(${sel.art})"` : ''}></div>
   ${continueBanner(all)}
   <div class="lb-tools"><input type="search" id="lbSearch" class="lb-search" placeholder="Search your ${all.length} games" value="${E(C.q)}" oninput="PlayConsole.search(this.value)" aria-label="Search your games">
    <label class="lb-sort">Sort <select onchange="PlayConsole.sortBy(this.value)" aria-label="Sort games"><option value="played" ${C.sort === 'played' ? 'selected' : ''}>Last played</option><option value="name" ${C.sort === 'name' ? 'selected' : ''}>Name</option><option value="platform" ${C.sort === 'platform' ? 'selected' : ''}>Platform</option></select></label>
    <div class="lb-chips" role="group" aria-label="Show">${chips.map(([v, t]) => `<button type="button" class="lb-chip${C.chip === v ? ' on' : ''}" aria-pressed="${C.chip === v}" onclick="PlayConsole.chip('${v}')">${t}</button>`).join('')}</div></div>
   <div class="cf" id="cxTrack">${shelves(vis)}</div>
   <p class="lb-none" id="lbNone"${vis.length ? ' hidden' : ''}>No games match.</p>
   ${globalThis.PlayCatalog ? PlayCatalog.bar() : ''}
   <div class="lb-foot" id="lbFoot">${foot(trashN)}</div>
   <div id="cxPreview" class="cx-hidden"></div></div>`;
 }
 function continueBanner(all) {
  const s = C.last; if (!s) return '';
  const g = all.find(x => x.id === s.gameId) || all.find(x => PS.keyOf(x) === s.game); if (!g) return '';
  const m = s.meta || {}, t = PS.timeText(m);
  const bits = [s.name, m.trainer, t ? `${t} played` : '', s.updated ? `saved ${PS.ago(s.updated)}` : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="lb-continue" style="--c:${colorOf(g)}" onclick="PlaySlots.continueLast()"><span class="lb-cpic${g.art ? ' has-art' : ''}">${g.art ? `<img src="${g.art}" alt="">` : ''}</span><span class="lb-ctext"><small>Continue last game</small><b>${E(PS.displayName(g))}</b><em>${E(bits)}</em></span><span class="lb-cgo">▶ Continue</span></button>`;
 }
 function foot(trashN) {
  const st = C.store || {};
  const used = st.used ? `Using ${fmtBytes(st.used)} on this device` : '';
  const kept = st.kept === true ? 'kept by the browser' : st.kept === false ? `<button type="button" class="lb-link" onclick="PlayConsole.keep()">Ask the browser to keep it</button>` : '';
  return `<span>${[used, kept].filter(Boolean).join(' · ')}</span><span class="lb-foot-r"><button type="button" class="lb-link" onclick="PlaySlots.exportAll()">Export everything (.zip)</button>${trashN ? `<button type="button" class="lb-link" onclick="PlaySlots.trash(true)">Trash (${trashN})</button>` : ''}<button type="button" class="lb-link" id="cxMuteHint" onclick="PlayConsole.mute()" aria-pressed="${C.mute}">${muteLabel()}</button></span>`;
 }
 function paintFoot() { const f = document.getElementById('lbFoot'); if (f) f.innerHTML = foot((PS._T.list || []).filter(s => s.deleted).length); }
 const ago = t => PS.ago(t);
 function shelves(vis) {
  const out = [];
  for (const [sh, label] of [['main', 'Pokémon games'], ['fan', 'Fan games and ROM hacks']]) {
   const [a, b] = range(vis, sh); if (a < 0) continue;
   out.push(`<section class="cf-shelf cf-${sh}" data-shelf="${sh}" aria-label="${label}"><h3 class="cf-h">${label}</h3><div class="cf-stage">${vis.slice(a, b + 1).map((g, k) => item(g, a + k)).join('')}</div></section>`);
  }
  return out.join('');
 }
 function lockedItem(x, i) {
  const h = x.hack, art = globalThis.PlayCovers && PlayCovers.hackArt(h.name);
  const pic = art ? `<img class="lb-art" src="${art}" alt="">` : `<span class="lb-gen">${globalThis.PlayCovers ? PlayCovers.tag({ system: x.system, game: '', hack: true }) : ''}<b>${E(h.name)}</b></span>`;
  return `<div class="lb-card cx-item lb-locked${i === C.sel ? ' on' : ''}" data-id="${E(x.id)}" data-i="${i}" role="button" tabindex="${i === C.sel ? 0 : -1}" onclick="PlayConsole.pick(${i})" onfocus="PlayConsole.hover(${i})">
   <div class="cx-pic">${pic}<span class="lb-badge">${E(BADGE[x.system] || '')}</span><span class="lb-lockmark" aria-hidden="true"><img src="stickers/lock.svg?v=1" alt=""></span></div>
   <div class="lb-text"><small class="lb-base">${E(h.base)} ›</small><b>${E(h.name)}</b><small>Needs its patch</small></div>
   <button class="lb-go lb-go-locked" type="button" onclick="event.stopPropagation();PlayConsole.lockInfo('${E(x.id)}')">🔒 Add patch</button></div>`;
 }
 function item(g, i) {
  if (g.locked) return lockedItem(g, i);
  const pic = g.art ? `<img class="lb-art" src="${g.art}" alt="${E(g.artName || '')} box art">` : globalThis.PlayCovers ? `<span class="lb-gen">${PlayCovers.tag({ system: g.system, game: '', hack: true, base: '' })}<b>${E(PS.displayName(g))}</b></span>` : `<span>${E(BADGE[g.system] || 'GAME')}</span>`; // no cover found anywhere: its name
  const n = slotsOf(g).length, hack = PS.isHack(g);
  return `<div class="lb-card cx-item${i === C.sel ? ' on' : ''}" data-id="${E(g.id)}" data-i="${i}" style="--c:${colorOf(g)}" role="button" tabindex="${i === C.sel ? 0 : -1}" onclick="PlayConsole.pick(${i})" onfocus="PlayConsole.hover(${i})" onkeydown="if(event.key===' '){event.preventDefault();PlayConsole.open(${i})}">
   <div class="cx-pic${g.art ? ' has-art' : ''}"${g.art ? ` style="--art:url(${g.art})"` : ''}>${pic}<span class="lb-badge">${E(BADGE[g.system] || '')}</span></div>
   <div class="lb-text">${hack ? `<small class="lb-base">${E(PS.baseName(g))} ›</small>` : ''}<b>${E(PS.displayName(g))}</b>
    <small>${g.played ? `Played ${E(ago(g.played))}` : 'Not played yet'}${n ? ` · ${n} slot${n === 1 ? '' : 's'}` : ''}</small></div>
   <button class="lb-go" type="button" onclick="event.stopPropagation();PlayPage.play('${E(g.id)}')">${n ? '▶ Continue' : '▶ Play'}</button></div>`;
 }

 /* ---------- moving through the grid ---------- */
 let tickCtx = null;
 function tick() { // a short soft click when moving (made here, not a recording)
  try { tickCtx = tickCtx || new AudioContext(); const o = tickCtx.createOscillator(), g = tickCtx.createGain(); o.type = 'triangle'; o.frequency.value = 880; g.gain.setValueAtTime(0.04, tickCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, tickCtx.currentTime + 0.06); o.connect(g).connect(tickCtx.destination); o.start(); o.stop(tickCtx.currentTime + 0.07); } catch {}
 }
 // cover flow: each shelf's chosen game in the middle, the ones before it stacked to the left, the ones after to the right
 function layout() {
  const t = document.getElementById('cxTrack'); if (!t) return;
  const list = visible(), cur = shelfOf(list[C.sel]);
  C.mem = C.mem || {}; C.mem[cur] = C.sel;
  for (const st of t.querySelectorAll('.cf-shelf')) {
   const sh = st.dataset.shelf, [a, b] = range(list, sh), mid = Math.max(a, Math.min(b, sh === cur ? C.sel : (C.mem[sh] ?? a)));
   st.classList.toggle('cf-active', sh === cur);
   for (const el of st.querySelectorAll('.lb-card')) {
    const i = Number(el.dataset.i), o = i - mid, on = i === C.sel;
    el.style.setProperty('--o', Math.max(-6, Math.min(6, o))); el.style.setProperty('--s', Math.sign(o)); el.style.setProperty('--a', Math.min(1, Math.abs(o)));
    el.style.zIndex = String(50 - Math.abs(o)); el.classList.toggle('cf-mid', o === 0); el.classList.toggle('cf-far', Math.abs(o) > 5);
    el.classList.toggle('on', on); el.tabIndex = on ? 0 : -1;
   }
  }
 }
 // left / right stay on the shelf; up / down go to the other shelf, to the game last chosen there
 function horizontal(d) { const list = visible(), [a, b] = range(list, shelfOf(list[C.sel])); return Math.max(a, Math.min(b, C.sel + d)); }
 function select(i, quiet, focus) {
  const list = visible(); if (!list.length) return;
  i = Math.max(0, Math.min(list.length - 1, i)); const changed = i !== C.sel;
  C.sel = i; const x = list[i];
  try { localStorage.setItem('pssl-console-sel', x.id); } catch {}
  const con = document.getElementById('cxConsole'); if (con) con.style.setProperty('--c', colorOf(x));
  const bg = document.getElementById('cxBg'); if (bg) bg.style.backgroundImage = x.art ? `url(${x.art})` : '';
  layout();
  const el = document.querySelector(`#cxTrack [data-i="${i}"]`); if (el && focus) { el.focus({ preventScroll: true }); (el.closest('.cf-shelf') || el).scrollIntoView({ block: 'nearest' }); }
  if (changed && !quiet) tick();
  preview(x);
 }
 function vertical(d) {
  const list = visible(), cur = shelfOf(list[C.sel]), to = d > 0 ? 'fan' : 'main'; if (to === cur) return C.sel;
  const [a, b] = range(list, to); if (a < 0) return C.sel;
  C.mem = C.mem || {}; return Math.max(a, Math.min(b, C.mem[to] ?? a));
 }

 /* ---------- the music: the game's own opening, running unseen ---------- */
 function stopPreview() {
  clearTimeout(C.timer); clearTimeout(C.shotT);
  if (C.frame) { try { C.frame.contentWindow.__closeSound && C.frame.contentWindow.__closeSound(); } catch {} C.frame.remove(); C.frame = null; }
  C.forId = '';
 }
 function preview(x) {
  if (!x || x.locked) { stopPreview(); return; }
  clearTimeout(C.timer);
  if (C.forId === x.id && C.frame) return place();
  stopPreview();
  if (!showing()) return;
  if (cap.id === x.id) { capStop(); cap.tried.delete(x.id); }
  C.forId = x.id;
  if (C.mute && !needsCover(x)) return; // nothing to play and its picture is already taken
  // wait a moment: scrolling quickly past games doesn't start each one
  C.timer = setTimeout(async () => {
   if (C.forId !== x.id || !showing()) return;
   const all = await PlayPage._lib.list(), g = all.find(y => y.id === x.id); if (!g || !g.blob || C.forId !== x.id || !showing()) return;
   const f = Object.assign(document.createElement('iframe'), { src: 'emulator/play.html?v=45', title: `${x.title} (music)`, allow: 'autoplay' });
   f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); C.frame = f; document.body.appendChild(f); place();
   const on = e => {
    if (e.source !== f.contentWindow || !e.data) return;
    if (e.data.play === 'ready') f.contentWindow.postMessage({ playCmd: 'start', id: 'p1', rom: new File([g.blob], g.fileName), core: CORE[x.system] || 'mgba', gameId: 'preview-' + (x.gameId || x.id), name: 'preview-' + x.title, preview: true }, location.origin);
    if (e.data.play === 'started') {
     if (document.activeElement === f) { f.blur(); window.focus(); }
     try { if (C.mute) f.contentWindow.EJS_emulator.setVolume(0); } catch {}
     if (needsCover(g)) snap(f, g, 0, chooser(g));
    }
   };
   addEventListener('message', on);
   const watch = setInterval(() => { if (!f.isConnected) { clearInterval(watch); removeEventListener('message', on); } }, 2000);
  }, 550);
 }
 // the card's picture: the game's own title screen. A few pictures over its first 50 seconds; the most detailed one
 // (the biggest picture file: logos on black are small, the title screen is big) is kept with the game.
 function snap(f, g, n, add) {
  const last = g.system === 'nds' ? 39 : 9;
  C.shotT = setTimeout(async () => {
   if (!f.isConnected) return;
   try { await add(new Uint8Array(await f.contentWindow.EJS_emulator.gameManager.screenshot()), n === last); } catch {}
   if (n < last) snap(f, g, n + 1, add);
  }, n ? 5000 : 6000);
 }
 /* Which picture to keep. Game Boy and GBA: the most detailed (the biggest picture file: logos on black are small, the
    title screen is big). DS: the top screen only (the logo is there, and it fits the card), and the most detailed of the
    pictures that stay still from one shot to the next: the title screen waits for you, the opening's scenes keep moving
    (and are more detailed, so size alone picks a scene). When nothing stays still, the most detailed. */
 // Pictures taken from the game itself are retired (owner 2026-11-25): box art comes from play-covers.js; no picture otherwise.
 const needsCover = () => false;
 function chooser(g) {
  const shots = []; let kept = null;
  return async (png, last) => {
   if (g.system !== 'nds') { if (!kept || png.length > kept.size) { kept = { png, size: png.length }; await keepCover(g, png, last); } else if (last) await keepCover(g, kept.png, true); return; }
   const im = await createImageBitmap(new Blob([png], { type: 'image/png' })), w = im.width, h = im.height > im.width ? im.height / 2 : im.height;
   const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h, 0, 0, w, h);
   const t = document.createElement('canvas'); t.width = 32; t.height = 24; const tx = t.getContext('2d'); tx.drawImage(c, 0, 0, 32, 24);
   const px = tx.getImageData(0, 0, 32, 24).data, grey = new Float32Array(768); for (let i = 0; i < 768; i++) grey[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3;
   const top = new Uint8Array(await (await new Promise(ok => c.toBlob(ok, 'image/png'))).arrayBuffer());
   const shot = { png: top, size: top.length, grey }, prev = shots[shots.length - 1];
   if (prev) { let d = 0; for (let i = 0; i < 768; i++) d += Math.abs(grey[i] - prev.grey[i]); d /= 768; if (d < 6) shot.still = prev.still = true; }
   shots.push(shot);
   const still = shots.filter(x => x.still), pool = still.length ? still : shots, best = pool.reduce((a, b) => (b.size > a.size ? b : a));
   if (best !== kept || last) { kept = best; await keepCover(g, best.png, last); }
  };
 }
 /* Every card gets its picture, not only the ones you've stopped on: games without one have their opening run unseen
    and muted, one at a time at 4x speed, and the best of its pictures is kept (the same pick as above).
    The selected game is left to its music preview, which takes its picture the same way. */
 const cap = { f: null, id: '', t: 0, tried: new Set() };
 function capStop() { clearTimeout(cap.t); if (cap.f) { try { cap.f.contentWindow.__closeSound && cap.f.contentWindow.__closeSound(); } catch {} cap.f.remove(); cap.f = null; } cap.id = ''; }
 function capNext() {
  clearTimeout(cap.t);
  if (cap.f || !showing() || document.hidden) return;
  const sel = visible()[C.sel], x = games().find(g => needsCover(g) && !cap.tried.has(g.id) && g.id !== C.forId && !(sel && g.id === sel.id && !C.mute));
  if (!x) return;
  cap.t = setTimeout(async () => {
   if (cap.f || !showing()) return;
   const all = await PlayPage._lib.list(), g = all.find(y => y.id === x.id); cap.tried.add(x.id); if (!g || !g.blob) return capNext();
   if (!g || !needsCover(g) || !showing()) return capNext();
   const f = Object.assign(document.createElement('iframe'), { src: 'emulator/play.html?v=45', title: `${x.title} (picture)`, allow: 'autoplay' });
   f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); cap.f = f; cap.id = x.id; document.body.appendChild(f); capPlace();
   let n = 0; const add = chooser(g), last = x.system === 'nds' ? 47 : 11;
   const done = () => { removeEventListener('message', on); if (cap.f === f) { capStop(); capNext(); } };
   const shoot = () => { cap.t = setTimeout(async () => {
    if (cap.f !== f) return;
    try { await add(new Uint8Array(await f.contentWindow.EJS_emulator.gameManager.screenshot()), n === last); } catch {}
    if (++n <= last) shoot(); else done();
   }, n ? 1250 : 2500); };
   const on = e => {
    if (e.source !== f.contentWindow || !e.data) return;
    if (e.data.play === 'ready') f.contentWindow.postMessage({ playCmd: 'start', id: 'c1', rom: new File([g.blob], g.fileName), core: CORE[x.system] || 'mgba', gameId: 'preview-' + (x.gameId || x.id), name: 'preview-' + x.title, preview: true, mute: true }, location.origin);
    if (e.data.play === 'started') {
     if (document.activeElement === f) { f.blur(); window.focus(); }
     try { f.contentWindow.EJS_emulator.setVolume(0); } catch {}
     f.contentWindow.postMessage({ playCmd: 'speed', id: 'c2', x: 4 }, location.origin);
     shoot();
    }
    if (e.data.play === 'error') done();
   };
   addEventListener('message', on);
   cap.t = setTimeout(() => { if (cap.f === f && !n) done(); }, 30000); // never started: move on
  }, 1500);
 }
 function capPlace() {
  const f = cap.f; if (!f) return;
  const slot = document.getElementById('cxPreview');
  if (!slot || !showing()) return capStop();
  const r = slot.getBoundingClientRect();
  f.style.cssText = `position:absolute;left:${r.left + scrollX}px;top:${r.top + scrollY}px;width:${r.width}px;height:${r.height}px;border:0;opacity:0.01;pointer-events:none;z-index:0`;
 }
 // keeps a picture with the game and puts it on its card (and behind the list when it's the selected game)
 async function keepCover(g, png, finished) {
  const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([png], { type: 'image/png' })); });
  return; // retired
  g.cover = url; if (finished) g.coverDone = true; await PlayPage._lib.put(g); const x = (P.games || []).find(y => y.id === g.id); if (x) { x.cover = url; if (finished) x.coverDone = true; }
  const el = document.querySelector(`#cxTrack [data-id="${CSS.escape(g.id)}"] .cx-pic`);
  if (el) { const b = el.querySelector('.lb-badge'); el.innerHTML = `<img src="${url}" alt="">`; if (b) el.appendChild(b); }
  const sel = visible()[C.sel]; if (sel && sel.id === g.id) { const bg = document.getElementById('cxBg'); if (bg) bg.style.backgroundImage = `url(${url})`; }
 }
 function place() {
  const f = C.frame; if (!f) return;
  const slot = document.getElementById('cxPreview');
  // in view (browsers slow down frames they think nobody sees) but invisible, and clicks go through
  if (!slot || !showing()) { f.style.cssText = 'position:absolute;left:-10000px;top:0;width:240px;height:160px;border:0;opacity:0;pointer-events:none'; return; }
  const r = slot.getBoundingClientRect();
  f.style.cssText = `position:absolute;left:${r.left + scrollX}px;top:${r.top + scrollY}px;width:${r.width}px;height:${r.height}px;border:0;opacity:0.01;pointer-events:none;z-index:0`;
 }


 /* ---------- keys and controllers ---------- */
 const wake = () => { if (C.frame && C.frame.contentWindow) try { C.frame.contentWindow.postMessage({ playCmd: 'unlock', id: 'u' }, location.origin); } catch {} };
 addEventListener('keydown', e => {
  if (!showing() || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
  if (e.key === '/' && !typing) { e.preventDefault(); const s = document.getElementById('lbSearch'); if (s) s.focus(); return; }
  if (typing) { if (e.key === 'ArrowDown' && t.id === 'lbSearch') { e.preventDefault(); select(C.sel, true, true); } return; }
  const k = e.key, dir = { ArrowRight: 1, d: 1, D: 1, ArrowLeft: -1, a: -1, A: -1 }[k], v = { ArrowDown: 1, s: 1, S: 1, ArrowUp: -1, w: -1, W: -1 }[k];
  if (dir) { e.preventDefault(); select(horizontal(dir), false, true); }
  else if (v) { e.preventDefault(); select(vertical(v), false, true); }
  else if (k === 'Enter' && !(t && t.tagName === 'BUTTON')) { e.preventDefault(); A.open(C.sel); }
  else if (k === 'm' || k === 'M') A.mute();
  wake();
 });
 addEventListener('pointerdown', () => { if (showing()) wake(); }, true);
 addEventListener('pointerdown', e => { const c = e.target.closest && e.target.closest('.cf .lb-card'); C.down = c ? { i: c.dataset.i, mid: c.classList.contains('cf-mid') && Number(c.dataset.i) === C.sel } : null; }, true);
 let wheelAt = 0;
 addEventListener('wheel', e => { const st = e.target.closest && e.target.closest('.cf-stage'); if (!st || !showing()) return; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (!d) return; e.preventDefault(); if (Date.now() - wheelAt < 140) return; wheelAt = Date.now(); const card = st.querySelector('.lb-card'); const list = visible(); if (card && shelfOf(list[C.sel]) !== st.parentElement.dataset.shelf) { select(Number((st.querySelector('.cf-mid') || card).dataset.i), false, true); return; } select(horizontal(d > 0 ? 1 : -1), false, true); }, { passive: false });
 function padLoop() {
  requestAnimationFrame(padLoop);
  if (document.body.dataset.route !== 'emulation' || P.game || !navigator.getGamepads) return;
  const pads = [...navigator.getGamepads()].filter(Boolean); if (!pads.length) return;
  const b = i => pads.some(p => p.buttons[i] && p.buttons[i].pressed), ax = i => pads.reduce((v, p) => Math.abs(p.axes[i] || 0) > Math.abs(v) ? p.axes[i] : v, 0);
  const now = performance.now(), held = b(13) || ax(1) > 0.6 ? 'down' : b(12) || ax(1) < -0.6 ? 'up' : b(15) || ax(0) > 0.6 ? 'right' : b(14) || ax(0) < -0.6 ? 'left' : b(0) ? 'a' : b(1) ? 'b' : '';
  if (!held) { C.pad.held = ''; return; }
  if (held === C.pad.held && now - C.pad.t < (C.pad.rep ? 110 : 380)) return;
  C.pad.rep = held === C.pad.held; C.pad.held = held; C.pad.t = now;
  if (!showing()) { if (!C.pad.rep && held === 'b' && PS._V.game) PS.back(); return; }
  if (held === 'right' || held === 'left') select(horizontal(held === 'right' ? 1 : -1), false, true);
  else if (held === 'down' || held === 'up') select(vertical(held === 'down' ? 1 : -1), false, true);
  else if (!C.pad.rep && held === 'a') A.open(C.sel);
  wake();
 }
 requestAnimationFrame(padLoop);

 /* ---------- on the page ---------- */
 let qT = 0;
 const A = {
  open(i) { const x = visible()[i]; if (!x) return; if (x.locked) return A.lockInfo(x.id); stopPreview(); capStop(); PS.open(x.id); },
  lockInfo(id) {
   const x = lockedHacks().find(y => y.id === id); if (!x) return;
   const h = x.hack, b = x.base, have = b.pk && b.pk.crc, want = h.crc, ok = !want || !have || String(have).toUpperCase() === String(want).toUpperCase();
   const need = want && globalThis.RomPatch && RomPatch.KNOWN[String(want).toUpperCase()];
   const body = `<p><b>${E(h.name)}</b> is a fan-made game built on <b>Pokémon ${E(h.base)}</b>. To play it, add its patch file: the site applies it to a <b>copy</b> of your ${E(h.base)}.</p>
    <p>Your original ${E(h.base)} stays exactly as it is. Both stay in your games, each with its own saves, so you can play either one.</p>
    ${ok ? '' : `<p class="notice warn">This hack is made for ${E(need || h.base + ' (CRC32 ' + want + ')')}. Your copy is ${E(RomPatch.KNOWN[String(have).toUpperCase()] || 'a different version')}, so the patch may not fit it.</p>`}
    <p class="muted-note">The site doesn’t provide patches: get it from the author’s page.</p>
    <div class="row">${h.url ? `<a class="btn" href="${E(h.url)}" target="_blank" rel="noopener noreferrer">Get the patch ↗</a>` : ''}<label class="btn primary">I have the patch<input type="file" hidden onchange="UI.closeModal();PlayMods.bring(this)"></label></div>`;
   if (globalThis.Explain) Explain.show(`${h.name} (needs its patch)`, body);
  },
  pick(i) { // (pressing a card focuses and so selects it before the click: what counts is whether it was in the middle when pressed)
   const mid = C.down && C.down.i === String(i) ? C.down.mid : i === C.sel; C.down = null;
   if (mid) return A.open(i); select(i, false, true); wake();
  }, // a game at the side comes to the middle; the middle one opens
  hover(i) { if (i !== C.sel) select(i, true); wake(); },
  search(q) { C.q = q; clearTimeout(qT); qT = setTimeout(() => { const keep = document.activeElement && document.activeElement.id === 'lbSearch'; const pos = keep ? document.activeElement.selectionStart : 0; C.sel = 0; UI.render(); if (keep) { const s = document.getElementById('lbSearch'); if (s) { s.focus(); try { s.setSelectionRange(pos, pos); } catch {} } } }, 120); },
  sortBy(v) { C.sort = v; C.sel = 0; try { localStorage.setItem('pssl-lib-sort', v); } catch {} UI.render(); },
  chip(v) { C.chip = v; C.sel = 0; try { localStorage.setItem('pssl-lib-chip', v); } catch {} UI.render(); },
  async keep() { const st = await PS.storage(true); C.store = { ...st }; paintFoot(); try { UI.toast(st.kept ? 'The browser will keep this site’s saves.' : 'The browser didn’t agree to keep them (some only do for sites you use often or install). Export everything now and then to be safe.', !st.kept); } catch {} },
  home() { if (P.game) PlayPage.stop(); },
  mute() {
   C.mute = !C.mute; try { localStorage.setItem('pssl-console-mute', C.mute ? '1' : '0'); } catch {}
   const h = document.getElementById('cxMuteHint'); if (h) { h.textContent = muteLabel(); h.setAttribute('aria-pressed', String(C.mute)); }
   try { C.frame && C.frame.contentWindow.EJS_emulator.setVolume(C.mute ? 0 : 0.6); } catch {}
   const x = visible()[C.sel]; if (!C.mute && x && !C.frame) preview(x);
  },
  _C: C
 };
 globalThis.PlayConsole = Object.freeze(A);

 const base = Views.emulation;
 Views.emulation = function (...a) {
  let h = base.apply(this, a);
  if (P.game) { stopPreview(); return h.replace('<div id="playSlot"', '<p class="cx-hz" id="cxHz" hidden></p><div id="playSlot"'); }
  if (!/<!--library-->/.test(h)) { stopPreview(); return h; } // a game's slots or Trash are showing
  return h.replace(/<!--library-->[\s\S]*<!--\/library-->/, card());
 };

 // after each render: start the music for the selected game; keep the hidden frames in place
 new MutationObserver(() => { if (showing()) { const x = visible()[C.sel]; layout(); if (x && C.forId !== x.id) preview(x); else place(); capPlace(); capNext(); } else { if (C.frame) stopPreview(); capStop(); } })
  .observe(document.getElementById('main') || document.body, { childList: true });
 addEventListener('resize', () => { place(); capPlace(); });
 /* The browser decides how often the screen is redrawn. Some settings (Chrome's Energy saver, battery saving) hold pages
    to 30 a second: the game still runs at full speed, but only every other picture is shown, so it looks choppy. Say so. */
 /* Two different problems, told apart by the game's own frame count (play.js __pace().fps):
    - the device can't run the game at full speed (fewer than ~52 game frames a second): the game itself is slow. EmulatorJS
      traced slow phones to WebGL2 (EmulatorJS issue #823), so the fix offered is Compatibility mode (older graphics).
    - the game runs at full speed but the screen is redrawn ~30 times a second: an energy-saving setting. On iPhone and iPad
      that's Low Power Mode, which holds every page to 30 a second and can't be detected or worked around by a page. */
 let low = 0, slowN = 0, said = '';
 const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
 setInterval(() => {
  const el = document.getElementById('cxHz'); if (!el || !P.running || P.paused || document.hidden) { low = 0; slowN = 0; return; }
  let p = null; try { p = P.frame.contentWindow.__pace(); } catch {}
  const hz = p ? p.hz : 0, fps = p ? p.fps : 0;
  slowN = fps && fps < 52 ? slowN + 1 : 0;
  low = hz && hz < 45 && !(fps && fps < 52) ? low + 1 : 0;
  let perf = {}; try { perf = globalThis.PlayExtras ? PlayExtras._perf() : {}; } catch {}
  const what = slowN >= 3 ? (perf.legacy ? 'slow-legacy' : 'slow') : low >= 3 ? 'hz' : '';
  if (what === said) return; said = what;
  el.hidden = !what; if (!what) return;
  if (what === 'slow') el.innerHTML = `This device is running the game slower than normal (about ${Math.round(fps)} of ${Math.round(p.want)} frames a second). <button type="button" class="btn" onclick="PlayExtras.perf('legacy',true);this.disabled=true;this.textContent='Compatibility mode is on'">Turn on Compatibility mode</button> (older graphics, often faster on phones; used from the next game start). Battery saver in the ⋯ menu has more switches.`;
  else if (what === 'slow-legacy') el.textContent = `This device is running the game slower than normal (about ${Math.round(fps)} of ${Math.round(p.want)} frames a second). Try Battery saver → “Use every saver” in the ⋯ menu, close other apps and tabs, or plug the device in.`;
  else el.textContent = ios
   ? `Your ${/iPhone|iPod/.test(navigator.userAgent) ? 'iPhone' : 'iPad'} is only redrawing the page about ${Math.round(hz)} times a second, so the game looks choppy (it still runs at full speed). This is usually Low Power Mode: turn it off in Settings → Battery, or charge the device.`
   : `Your browser is only redrawing the page about ${Math.round(hz)} times a second, so the game looks choppy (it still runs at full speed). This is usually an energy-saving setting: in Chrome, turn off Energy saver (Settings → Performance), turn off battery saver on a phone, or plug in your laptop.`;
 }, 2000);
 document.addEventListener('visibilitychange', () => { if (document.hidden) { stopPreview(); capStop(); } else if (showing()) { const x = visible()[C.sel]; if (x) preview(x); capNext(); } });

 const st = document.createElement('style');
 st.textContent = `
.lb{--c:#c42a0a;position:relative;display:grid;gap:14px;margin-bottom:18px;padding:16px;border-radius:18px;overflow:hidden;background:#0b0d12;box-shadow:0 18px 44px rgba(0,0,0,.4);isolation:isolate;color:#eef1f6}
.cx-bg{position:absolute;inset:-30px;z-index:-1;background:radial-gradient(90% 70% at 15% 0%,color-mix(in srgb,var(--c) 45%,#000) 0%,#0b0d12 65%) center/cover;filter:blur(22px) brightness(.35) saturate(1.2);transition:background-image .4s;transform:scale(1.05)}
.cx-bg[style*="url"]{background-size:cover;background-position:center}
.lb-empty{display:grid;gap:10px;padding:10px}.lb-empty h2{margin:0}.lb-empty p{margin:0;color:#b9c0cc}
.lb-continue{display:flex;align-items:center;gap:14px;width:100%;padding:10px;border:0;border-radius:14px;cursor:pointer;text-align:left;font:inherit;color:#fff;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 75%,#000),color-mix(in srgb,var(--c) 30%,#0b0d12));box-shadow:0 6px 20px rgba(0,0,0,.35)}
.lb-continue:hover,.lb-continue:focus-visible{outline:2px solid #ffcb05;outline-offset:2px}
.lb-cpic{flex:0 0 120px;height:80px;border-radius:10px;overflow:hidden;background:rgba(0,0,0,.3)}.lb-cpic img{width:100%;height:100%;object-fit:cover;image-rendering:pixelated}
.lb-ctext{display:grid;gap:2px;min-width:0;flex:1}.lb-ctext small{opacity:.8;font-size:12px;text-transform:uppercase;letter-spacing:.06em}.lb-ctext b{font-size:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lb-ctext em{font-style:normal;opacity:.9;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lb-cgo{flex:none;padding:10px 18px;border-radius:999px;background:#ffcb05;color:#1a1300;font-weight:800}
.lb-tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.lb-search{flex:1 1 220px;min-width:0;padding:9px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.35);color:inherit;font:inherit}
.lb-sort{display:inline-flex;gap:6px;align-items:center;font-size:13px}.lb-sort select{padding:8px;border-radius:10px;background:rgba(0,0,0,.35);color:inherit;border:1px solid rgba(255,255,255,.18)}
.lb-chips{display:flex;flex-wrap:wrap;gap:6px}.lb-chip{padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:inherit;font:600 13px system-ui;cursor:pointer}.lb-chip.on{background:#ffcb05;color:#1a1300;border-color:#ffcb05}
.lb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}
.lb-card{position:relative;display:grid;grid-template-rows:auto 1fr auto;border-radius:14px;overflow:hidden;cursor:pointer;background:linear-gradient(180deg,color-mix(in srgb,var(--c) 35%,#14171e),#14171e);border:1px solid rgba(255,255,255,.08);transition:transform .15s,box-shadow .15s;outline:none}
.lb-card.on,.lb-card:hover{transform:translateY(-2px);box-shadow:0 0 0 2px color-mix(in srgb,var(--c) 60%,#ffcb05),0 10px 26px rgba(0,0,0,.5)}
.lb-card .cx-pic{position:relative;aspect-ratio:3/2;display:grid;place-items:center;background:rgba(0,0,0,.35);overflow:hidden}
.lb-card .cx-pic img{width:100%;height:100%;object-fit:cover;image-rendering:pixelated}.lb-card .cx-pic>span:not(.lb-badge){font:800 20px/1 system-ui;letter-spacing:.12em;color:rgba(255,255,255,.45)}
.lb-badge{position:absolute;top:6px;left:6px;padding:2px 7px;border-radius:6px;background:rgba(0,0,0,.7);font:800 11px system-ui;letter-spacing:.04em;color:#fff}
.lb-text{display:grid;gap:2px;align-content:start;padding:10px 12px 4px;min-width:0}.lb-text b{font-size:16px;line-height:1.2}.lb-text small{color:#aab2bf;font-size:12px}.lb-base{color:#ffcb05!important;font-weight:700}
.lb-go{margin:8px 12px 12px;justify-self:start;border:0;border-radius:999px;padding:7px 14px;font:700 13px system-ui;cursor:pointer;background:#ffcb05;color:#1a1300}
.lb-none{margin:0;color:#aab2bf}
.lb-foot{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;font-size:12px;color:#aab2bf}.lb-foot-r{display:flex;flex-wrap:wrap;gap:4px 14px}
.lb-link{background:none;border:0;padding:0;color:#e9ecf2;font:inherit;text-decoration:underline;cursor:pointer}.lb-link:hover{color:#ffcb05}
.lb-card .cx-pic.has-art::before{content:"";position:absolute;inset:-12px;background:var(--art) center/cover;filter:blur(14px) brightness(.45) saturate(1.2)}
.lb-card .cx-pic img.lb-art{position:relative;object-fit:contain;image-rendering:auto;padding:6px;filter:drop-shadow(0 4px 10px rgba(0,0,0,.6))}
.lb-cpic.has-art img{object-fit:contain;image-rendering:auto;background:rgba(0,0,0,.35)}
.cf{display:grid;gap:6px}
.cf-shelf{--w:clamp(150px,21vw,250px);--step:clamp(26px,3.6vw,54px);--gap:calc(var(--w) * .6);position:relative;overflow:hidden;padding:4px 0 2px;transition:opacity .25s,filter .25s}
.cf-fan{--w:clamp(110px,14vw,170px);--step:clamp(20px,2.6vw,38px)}.cf-fan .cf-stage{height:calc(var(--w) + 150px)}
.cf-shelf:not(.cf-active){opacity:.7;filter:saturate(.8)}
.cf-h{margin:0 0 6px;font:800 12px system-ui;letter-spacing:.08em;text-transform:uppercase;color:#aab2bf;text-align:center}
.cf-stage{position:relative;height:calc(var(--w) + 124px);perspective:1100px;transform-style:preserve-3d}
.cf .lb-card{--t:translateX(calc(var(--o,0) * var(--step) + var(--s,0) * var(--gap))) rotateY(calc(var(--s,0) * -52deg)) scale(calc(1 - var(--a,0) * .14));position:absolute;top:0;left:50%;width:var(--w);margin-left:calc(var(--w) / -2);transform:var(--t);transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .3s,box-shadow .2s;background:none;border:0;grid-template-rows:auto auto auto}
.cf .lb-card:hover,.cf .lb-card.on{transform:var(--t)}
.cf .lb-card{overflow:visible}.cf .lb-go{white-space:nowrap}
.cf .lb-card .cx-pic{aspect-ratio:1/1;border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.55)}
.cf .lb-card:not(.cf-mid) .cx-pic::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,calc(.15 + var(--a,0) * .35)),rgba(0,0,0,.05))}
.cf .lb-card:not(.cf-mid) .lb-text,.cf .lb-card:not(.cf-mid) .lb-go{opacity:0;visibility:hidden}
.cf .lb-card.cf-mid .lb-text{text-align:center;justify-items:center;margin:0 -50px;padding-left:0;padding-right:0}.cf .lb-card.cf-mid .lb-text small{white-space:nowrap}.cf .lb-card.cf-mid .lb-go{justify-self:center}
.cf .lb-card.cf-far{opacity:0;pointer-events:none}
.cf .lb-card,.cf .lb-card.on,.cf .lb-card:hover,.cf .lb-card:focus-visible{box-shadow:none;outline:none}.cf .lb-card.on .cx-pic{outline:2px solid #ffcb05;outline-offset:3px}
html[data-th] body.px-app .cf .lb-card:focus-visible{outline:none!important;box-shadow:none!important}
.cf-fan .lb-text b{font-size:14px}
.lb-gen{position:absolute;inset:0;display:grid!important;grid-template-rows:minmax(0,1fr) auto;gap:6px;width:100%;height:100%;padding:26px 10px 10px;box-sizing:border-box;background:linear-gradient(160deg,color-mix(in srgb,var(--c) 70%,#fff 10%),color-mix(in srgb,var(--c) 35%,#05060a));font:inherit!important;letter-spacing:0!important;color:#fff!important}
.lb-gen .bx{background:none;min-height:0;height:100%}.lb-gen .bx{display:block}.lb-card .cx-pic .lb-gen .bx img{display:block;width:100%;height:100%;object-fit:contain;image-rendering:auto}.lb-gen b{font:900 clamp(13px,1.6vw,19px)/1.1 system-ui;text-align:center;text-shadow:0 2px 6px rgba(0,0,0,.6);text-transform:uppercase;letter-spacing:.02em}
.lb-locked .cx-pic{filter:brightness(.42) saturate(.6)}.lb-locked:hover .cx-pic,.lb-locked.on .cx-pic{filter:brightness(.6) saturate(.8)}
.lb-lockmark{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;z-index:2}.lb-card .cx-pic .lb-lockmark img{width:34%!important;height:auto!important;object-fit:contain!important;filter:drop-shadow(0 4px 10px rgba(0,0,0,.7))}
.lb-locked .cx-pic{overflow:visible}.lb-card .cx-pic img.lb-popular{position:absolute;top:-10px;right:-12px;width:62%!important;height:auto!important;object-fit:contain!important;z-index:3;transform:rotate(8deg);filter:drop-shadow(0 3px 6px rgba(0,0,0,.6))}.lb-locked:not(.cf-mid) .lb-popular{display:none}
.lb-go-locked{background:#3a3f4a!important;color:#e9ecf2!important}
.cx-hidden{position:absolute;left:8px;bottom:8px;width:120px;height:80px;pointer-events:none}
.cx-hz{margin:0 0 8px;padding:8px 12px;border-radius:10px;background:rgba(255,203,5,.1);border:1px solid rgba(255,203,5,.4);color:#ffe9a6;font-size:13px}
@media (max-width:760px){.lb-cpic{display:none}.lb-ctext small{font-size:11px}.lb{padding:12px}.lb-grid{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.lb-cpic{flex-basis:84px;height:56px}.lb-ctext b{font-size:17px}.lb-cgo{padding:8px 12px}.lb-text b{font-size:14px}}
@media (prefers-reduced-motion:reduce){.lb-card,.cf .lb-card{transition:none}}`;
 document.head.appendChild(st);
})();
