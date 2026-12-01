/* play-ram.js — memory tools on the Play page for Ruby, Sapphire, FireRed, LeafGreen, Emerald and hacks built on them:
 *   RNG: the game's random number seed live, how many times it moved, and the Pokémon the next seeds would make with
 *        Method 1 (starters, gifts, legendaries met in place). The formula is the games' own (seed * 0x41C64E6D + 0x6073),
 *        written from that formula, not from another tool.
 *   RAM search: find a value in the game's memory by narrowing down (equal to, changed, unchanged, bigger, smaller).
 *   Watch list: addresses with their values live; freeze one (kept at a value) or set it once.
 * Memory: work RAM (0x02000000, 256 KB) is found the way Live view finds it (play-live.js); internal RAM (0x03000000,
 * 32 KB) follows it in the emulator's memory (checked: it sits 0x40000 bytes after). Without Live view's search, both are
 * found from the game's RNG: the address pret's symbol files give (FireRed/LeafGreen 0x03005000, Emerald 0x03005D80),
 * followed by the save-block pointers, and a value that moves by the RNG formula every frame.
 * Writing to memory changes the game: the first write keeps a copy of the save (this slot’s History), as cheats do.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const P = PlayPage._state, KEY = 'pssl-ramwatch';
 // Ruby/Sapphire keep their save blocks at fixed places (no pointers): SaveBlock2 at 0x02024EA4. From pret's pokeruby symbols.
 const SYM = { FireRed: { rng: 0x5000, sb: 0x5008 }, LeafGreen: { rng: 0x5000, sb: 0x5008 }, Emerald: { rng: 0x5D80, sb: 0x5D8C }, Ruby: { rng: 0x4818, sb2: 0x02024EA4 }, Sapphire: { rng: 0x4818, sb2: 0x02024EA4 } };
 const NATURES = ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky'];
 const R = { frozen: new Map(), game: '', ew: -1, iw: -1, msg: '', open: false, seed: null, steps: 0, timer: 0, size: 2, cand: null, prev: null, hits: 0, last: '', advance: 0, backed: '' };
 const next = s => (Math.imul(s, 0x41C64E6D) + 0x6073) >>> 0;
 const heap = () => { try { return P.frame.contentWindow.EJS_emulator.gameManager.Module.HEAPU8; } catch { return null; } };
 const gameName = () => (P.game && P.game.pk && P.game.pk.game) || '';
 const sym = () => SYM[gameName()];

 /* ---------- finding memory ---------- */
 async function find() {
  const H = heap(), s = sym(); if (!H || !s) return 'Start a FireRed, LeafGreen or Emerald game (or a hack of one) first.';
  const u32 = o => (H[o] | H[o + 1] << 8 | H[o + 2] << 16 | H[o + 3] << 24) >>> 0, ewp = v => v >= 0x02000000 && v < 0x02040000;
  const steps = (a, b) => { let x = a; for (let k = 0; k < 20000; k++) { if (x === b) return k; x = next(x); } return -1; };
  const check = async ew => { const a = ew + 0x40000 + s.rng, v1 = u32(a); await new Promise(r => setTimeout(r, 120)); const v2 = u32(a); return v1 !== v2 && steps(v1, v2) > 0; };
  const live = globalThis.PlayLive && PlayLive._L && PlayLive._L.base >= 0 ? PlayLive._L.base : -1;
  // Live view has found work RAM: the search and watch list work from that; the RNG only if it's where the base game keeps it
  if (live >= 0) { R.ew = live; R.iw = live + 0x40000; R.noRng = !(await check(live)); return ''; }
  if (!s.sb) { // Ruby/Sapphire: no save-block pointers to look for; Live view's search (from the save's own party) finds it
   if (!globalThis.PlayLive || !PlayLive._findBase) return 'Turn on Live view first.';
   const f = await PlayLive._findBase(gameName()); if (f.error) return f.error;
   if (await check(f.base)) { R.ew = f.base; R.iw = f.base + 0x40000; return ''; }
   return 'The game’s random numbers weren’t where expected. Let the game reach the field, then try again.';
  }
  const cands = [];
  for (let i = 0; i + 0x48000 < H.length; i += 4) { const o = i + 0x40000 + s.sb; if (ewp(u32(o)) && ewp(u32(o + 4))) cands.push(i); if (cands.length > 400) break; }
  for (const c of cands) if (await check(c)) { R.ew = c; R.iw = c + 0x40000; return ''; }
  return P.game && P.game.pk && !P.game.pk.clean ? 'The game’s memory wasn’t found by its random numbers (ROM hacks often move them). Turn on Live view first: it finds the memory from your save, then try again.' : 'The game’s memory wasn’t found. Let the game reach its title screen or the field, then try again.';
 }
 const ready = () => R.ew >= 0 && R.game === (P.game && P.game.id) && heap();
 const addrToHeap = a => a >= 0x03000000 && a < 0x03008000 ? R.iw + (a - 0x03000000) : a >= 0x02000000 && a < 0x02040000 ? R.ew + (a - 0x02000000) : -1;
 function rd(a, size) { const H = heap(), o = addrToHeap(a); if (!H || o < 0) return null; return size === 1 ? H[o] : size === 2 ? H[o] | H[o + 1] << 8 : (H[o] | H[o + 1] << 8 | H[o + 2] << 16 | H[o + 3] << 24) >>> 0; }
 async function wr(a, size, v) {
  const H = heap(), o = addrToHeap(a); if (!H || o < 0) return false;
  if (R.backed !== P.game.id && globalThis.PlayBackups) { try { await PlayBackups.snapshot(); } catch {} R.backed = P.game.id; toast('Kept a copy of your save before changing the game’s memory (this slot’s History).'); }
  for (let k = 0; k < size; k++) H[o + k] = (v >>> (8 * k)) & 255; return true;
 }

 /* ---------- RNG ---------- */
 function trainer() { // TID / SID from SaveBlock2 (pointer right after SaveBlock1's)
  const p = sym().sb2 || rd(0x03000000 + sym().sb + 4, 4); if (!p || p < 0x02000000 || p >= 0x02040000) return null;
  return { tid: rd(p + 0x0A, 2), sid: rd(p + 0x0C, 2) };
 }
 function method1(seed, t) { // the Pokémon made from the seed after this one: PID (two calls), IVs (two calls)
  let s = next(seed); const a = s >>> 16; s = next(s); const b = s >>> 16; s = next(s); const i1 = s >>> 16; s = next(s); const i2 = s >>> 16;
  const pid = ((b << 16) | a) >>> 0, ivs = [i1 & 31, (i1 >> 5) & 31, (i1 >> 10) & 31, (i2 >> 5) & 31, (i2 >> 10) & 31, i2 & 31]; // HP Atk Def SpA SpD Spe
  const shiny = t ? ((t.tid ^ t.sid ^ a ^ b) < 8) : false;
  return { pid, nature: NATURES[pid % 25], ivs, shiny, ability: pid & 1, gender: pid & 255 };
 }
 function rngHtml() {
  if (R.noRng) return '<p class="muted-note">This game keeps its random numbers somewhere other than the base game does (ROM hacks often move them), so they aren’t shown. The memory search and watch list below still work.</p>';
  if (R.seed == null) return '<p class="muted-note">Reading…</p>';
  const t = trainer(); let s = R.seed; const rows = [];
  for (let k = 0; k < R.advance; k++) s = next(s);
  for (let k = 0; k < 12; k++) { const m = method1(s, t); rows.push(`<tr${m.shiny ? ' class="pr-shiny"' : ''}><td>+${R.advance + k + 1}</td><td>${m.pid.toString(16).toUpperCase().padStart(8, '0')}</td><td>${m.nature}</td><td>${m.ivs.join(' / ')}</td><td>${m.shiny ? '★' : ''}</td></tr>`); s = next(s); }
  return `<p><b>Seed</b> <code>${R.seed.toString(16).toUpperCase().padStart(8, '0')}</code> · moved ${R.steps.toLocaleString()} times since you opened this${t ? ` · your ID ${t.tid} / ${t.sid}` : ''}</p>
   <p class="muted-note">The game takes a new random number about once a frame, more during some animations. The table is what Method 1 (starters, gifts and legendaries met in place) would make from each of the next seeds; wild Pokémon use more random numbers first, so they differ. IVs: HP / Atk / Def / SpA / SpD / Spe.</p>
   <div class="row"><label class="pl-save">Look ahead from: <input type="number" min="0" step="100" value="${R.advance}" onchange="PlayRam.ahead(this.value)" style="width:110px"> seeds</label></div>
   <table class="pr-tab"><tr><th>Seed</th><th>PID</th><th>Nature</th><th>IVs</th><th>Shiny</th></tr>${rows.join('')}</table>`;
 }

 /* ---------- RAM search ---------- */
 function scanAll(size) {
  const H = heap(), out = [], vals = []; if (!H) return;
  for (const [base, start, len] of [[R.ew, 0x02000000, 0x40000], [R.iw, 0x03000000, 0x8000]]) for (let k = 0; k + size <= len; k += size) { out.push(start + k); vals.push(rd(start + k, size)); }
  R.cand = Uint32Array.from(out); R.prev = Float64Array.from(vals);
 }
 function narrow(how, x) {
  if (!R.cand) return; const keep = [], vals = [];
  for (let k = 0; k < R.cand.length; k++) {
   const a = R.cand[k], v = rd(a, R.size), p = R.prev[k];
   const ok = how === 'eq' ? v === x : how === 'changed' ? v !== p : how === 'same' ? v === p : how === 'up' ? v > p : v < p;
   if (ok) { keep.push(a); vals.push(v); }
  }
  R.cand = Uint32Array.from(keep); R.prev = Float64Array.from(vals);
 }
 const hexA = a => '0x' + a.toString(16).toUpperCase().padStart(8, '0');
 function searchHtml() {
  const n = R.cand ? R.cand.length : 0;
  const list = R.cand && n <= 60 ? `<div class="gf-list">${[...R.cand].map(a => `<div class="gf-row"><div><b>${hexA(a)}</b><small>now ${rd(a, R.size)}</small></div><div class="row"><button class="btn" type="button" onclick="PlayRam.watch(${a},${R.size})">Watch</button></div></div>`).join('')}</div>` : '';
  return `<div class="row"><label class="pl-save">Size: <select onchange="PlayRam.size(this.value)">${[[1, '1 byte (0–255)'], [2, '2 bytes (0–65,535)'], [4, '4 bytes']].map(([v, t]) => `<option value="${v}" ${R.size === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
   <input id="prVal" type="number" placeholder="Value" style="width:110px"><button class="btn primary" type="button" onclick="PlayRam.search('eq')">${R.cand ? 'Equal to' : 'Find this value'}</button>
   ${R.cand ? `<button class="btn" type="button" onclick="PlayRam.search('changed')">Changed</button><button class="btn" type="button" onclick="PlayRam.search('same')">Unchanged</button><button class="btn" type="button" onclick="PlayRam.search('up')">Bigger</button><button class="btn" type="button" onclick="PlayRam.search('down')">Smaller</button><button class="btn" type="button" onclick="PlayRam.reset()">Start over</button>` : `<button class="btn" type="button" onclick="PlayRam.search('all')">Unknown value</button>`}</div>
   ${R.cand ? `<p class="muted-note">${n.toLocaleString()} address${n === 1 ? '' : 'es'} left. Change the value in the game (spend money, take damage), then narrow down again.${n > 60 ? ' The list shows once 60 or fewer are left.' : ''}</p>` : '<p class="muted-note">Search work RAM and internal RAM. Example: your money is 3000 → find 3000 (4 bytes), buy something, find the new amount.</p>'}${list}`;
 }

 /* ---------- watch list ---------- */
 const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
 const wl = () => (P.game && load()[P.game.id]) || [];
 const setWl = l => { const a = load(); a[P.game.id] = l; try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {} };
 function watchHtml() {
  const l = wl(); if (!l.length) return '<p class="muted-note">Nothing watched yet: Watch an address from a search, or add one.</p>';
  return `<div class="gf-list">${l.map((w, i) => `<div class="gf-row"><div><b>${E(w.label || hexA(w.a))}</b><small>${hexA(w.a)} · ${w.s} byte${w.s > 1 ? 's' : ''} · now <b class="pr-v" data-i="${i}">${rd(w.a, w.s)}</b>${R.frozen.has(w.a) ? ` · frozen at ${R.frozen.get(w.a)}` : ''}</small></div><div class="row"><button class="btn" type="button" onclick="PlayRam.set(${i})">Set</button><button class="btn ${R.frozen.has(w.a) ? 'primary' : ''}" type="button" onclick="PlayRam.freeze(${i})">${R.frozen.has(w.a) ? 'Frozen' : 'Freeze'}</button><button class="btn" type="button" onclick="PlayRam.unwatch(${i})">Remove</button></div></div>`).join('')}</div>`;
 }

 /* ---------- view ---------- */
 function card() {
  const ok = !!sym() && P.game && P.game.system === 'gba';
  if (!ok) return '';
  const body = !ready() ? `<div class="row"><button class="btn primary" type="button" onclick="PlayRam.open()">Find the game’s memory</button></div>${R.msg ? `<div class="notice warn">${E(R.msg)}</div>` : ''}`
   : `<h4>Random numbers</h4><div id="prRng">${rngHtml()}</div><h4>Search the game’s memory</h4><div id="prSearch">${searchHtml()}</div><h4>Watch list</h4><div id="prWatch">${watchHtml()}</div>`;
  return `<div class="card" id="playRam"><h3>Memory tools</h3><p class="muted-note">For players who like to look under the hood: the game’s random numbers, a memory search, and values to watch or freeze. Changing memory changes your game, so the first change keeps a copy of your save (this slot’s History).</p>${body}</div>`;
 }
 function refresh() { const el = document.getElementById('playRam'); if (el) { const t = document.createElement('div'); t.innerHTML = card(); if (t.firstElementChild) el.replaceWith(t.firstElementChild); } }
 function tick() {
  if (!ready() || document.body.dataset.route !== 'emulation') return;
  const v = R.noRng ? null : rd(0x03000000 + sym().rng, 4);
  if (!R.noRng && R.seed != null && v !== R.seed) { let x = R.seed, k = 0; for (; k < 50000 && x !== v; k++) x = next(x); R.steps += k < 50000 ? k : 0; }
  R.seed = v;
  const el = document.getElementById('prRng'); if (el) { const h = rngHtml(); if (h !== R.last) { el.innerHTML = h; R.last = h; } }
  for (const b of document.querySelectorAll('.pr-v')) { const w = wl()[+b.dataset.i]; if (w) b.textContent = rd(w.a, w.s); }
  // Frozen values (this session only: a new start of the game starts unfrozen) are written back four times a second.
  for (const w of wl()) if (R.frozen.has(w.a)) { const v = R.frozen.get(w.a), H = heap(), o = addrToHeap(w.a); if (H && o >= 0) for (let k = 0; k < w.s; k++) H[o + k] = (v >>> (8 * k)) & 255; }
 }

 const base = Views.emulation;
 Views.emulation = function (...a) {
  if (P.game && R.game !== P.game.id) { R.game = ''; R.ew = R.iw = -1; R.cand = null; R.seed = null; R.steps = 0; R.msg = ''; R.noRng = false; R.frozen.clear(); }
  const h = base.apply(this, a); if (!P.game) return h;
  const c = card(); if (!c) return h;
  const at = h.indexOf('<div class="card" id="playCheats">');
  return at < 0 ? h + c : h.slice(0, at) + c + h.slice(at);
 };

 globalThis.PlayRam = Object.freeze({
  async open() {
   if (!P.running) return toast('Start the game first.', true);
   R.msg = 'Looking…'; refresh();
   R.msg = await find(); if (!R.msg) { R.game = P.game.id; R.seed = null; R.steps = 0; clearInterval(R.timer); R.timer = setInterval(tick, 250); tick(); }
   refresh();
  },
  ahead(v) { R.advance = Math.max(0, Math.min(1e6, Math.floor(Number(v) || 0))); R.last = ''; tick(); },
  size(v) { R.size = Number(v); R.cand = null; refresh(); },
  search(how) {
   if (!ready()) return;
   if (how === 'all') { scanAll(R.size); return refresh(); }
   if (how === 'eq') { const el = document.getElementById('prVal'), x = Number(el && el.value); if (el && el.value === '' || !Number.isFinite(x)) return toast('Type the value to look for.', true); if (!R.cand) scanAll(R.size); narrow('eq', x); return refresh(); }
   narrow(how); refresh();
  },
  reset() { R.cand = null; refresh(); },
  watch(a, s) { const l = wl(); if (!l.some(w => w.a === a)) l.push({ a, s, label: prompt('A name for this address (optional):', '') || '' }); setWl(l); refresh(); },
  unwatch(i) { const l = wl(); l.splice(i, 1); setWl(l); refresh(); },
  async set(i) { const w = wl()[i]; if (!w) return; const v = prompt(`New value for ${w.label || hexA(w.a)}:`, String(rd(w.a, w.s))); if (v == null) return; const n = Number(v); if (!Number.isFinite(n) || n < 0) return toast('That isn’t a number.', true); await wr(w.a, w.s, n); refresh(); },
  async freeze(i) { const w = wl()[i]; if (!w) return; if (R.frozen.has(w.a)) R.frozen.delete(w.a); else { const v = rd(w.a, w.s); await wr(w.a, w.s, v); R.frozen.set(w.a, v); } refresh(); },
  _R: R, _method1: method1, _next: next, _rd: rd, _find: find
 });
 const st = document.createElement('style');
 st.textContent = '#playRam h4{margin:12px 0 4px}.pr-tab{border-collapse:collapse;font-size:12px;width:100%}.pr-tab th,.pr-tab td{text-align:left;padding:3px 6px;border-bottom:1px solid rgba(255,255,255,.08);font-family:ui-monospace,monospace}.pr-shiny td{color:#ffcb05}';
 document.head.appendChild(st);
})();
