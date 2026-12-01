/* play-cheats.js — a cheat manager on the Play page (emulation-page.js), made to keep Pokémon saves safe.
 * - Codes are kept per game in this browser (localStorage "pssl-cheats"): typed in, pasted, or read from a .cht file
 *   (the cheat-file format RetroArch and EmulatorJS use). Each code is checked for the formats its emulator reads:
 *     Game Boy / Color (Gambatte): Game Genie XXX-XXX(-XXX), GameShark 01VVAAAA
 *     Game Boy Advance (mGBA): GameShark / Action Replay "XXXXXXXX YYYYYYYY", CodeBreaker "XXXXXXXX YYYY" (mGBA's libretro
 *       build reads codes only in these two shapes, so spacing is normalised and other shapes are refused)
 *     Nintendo DS (DeSmuME): Action Replay "XXXXXXXX YYYYYYYY" (kept under DeSmuME's 1 KB limit for one code)
 * - Every code is off when a game starts. Switching the first one on keeps a copy of the save first (this slot’s History).
 * - While any code is on, the game shows "Cheats on", and saving in the game with cheats on gets a warning, since codes
 *   that change Pokémon are what makes Bad Eggs. "Check for Bad Eggs" reads the game's save (Gen III: Ruby to Emerald)
 *   and lists any Pokémon whose checksum is broken.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const P = PlayPage._state, KEY = 'pssl-cheats';
 const C = { on: new Set(), forGame: '', backedUp: '', warned: '', eggs: null, msg: '', open: false };
 const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
 const store = a => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {} };
 const key = () => P.game ? P.game.id : '';
 const list = () => load()[key()] || [];
 const setList = l => { const a = load(); a[key()] = l; store(a); };
 const ask = (playCmd, data) => new Promise(ok => { if (!P.frame) return ok({ ok: false, error: 'No game is running.' }); const id = 'c' + Math.random(); const on = e => { if (e.data && e.data.play === 'reply' && e.data.id === id) { removeEventListener('message', on); ok(e.data); } }; addEventListener('message', on); P.frame.contentWindow.postMessage({ playCmd, id, ...(data || {}) }, location.origin); setTimeout(() => { removeEventListener('message', on); ok({ ok: false, error: 'The game didn’t answer.' }); }, 15000); });

 /* ---------- codes ---------- */
 const FORMATS = {
  gb: { name: 'Game Genie (XXX-XXX or XXX-XXX-XXX) or GameShark (01VVAAAA)', line: /^([0-9A-F]{3}-[0-9A-F]{3}(-[0-9A-F]{3})?|[0-9A-F]{8})$/ },
  gba: { name: 'GameShark / Action Replay (XXXXXXXX YYYYYYYY) or CodeBreaker (XXXXXXXX YYYY)', line: /^[0-9A-F]{8} ?[0-9A-F]{4}([0-9A-F]{4})?$/ },
  desmume: { name: 'Action Replay DS (XXXXXXXX YYYYYYYY)', line: /^[0-9A-F]{8} ?[0-9A-F]{8}$/ },
  n64: { name: 'GameShark N64 (XXXXXXXX YYYY)', line: /^[0-9A-F]{8} ?[0-9A-F]{4}$/ }
 };
 const core = () => (P.game && P.game.core) || 'gba';
 // A code as lines of the emulator's format, or an error.
 function parse(text, c = core()) {
  let lines = String(text).toUpperCase().split(/[\n\r+;]+/).map(l => l.trim().replace(/\s+/g, ' ')).filter(Boolean);
  // .cht files and some lists put a code's two halves on separate lines or with "+" between them: join 8-digit halves back up.
  if (c !== 'gb') { const j = []; for (const l of lines) { const prev = j[j.length - 1]; if (prev && /^[0-9A-F]{8}$/.test(prev) && /^[0-9A-F]{4}([0-9A-F]{4})?$/.test(l)) j[j.length - 1] = prev + ' ' + l; else j.push(l); } lines = j; }
  if (!lines.length) return { error: 'Type or paste a code.' };
  const f = FORMATS[c], bad = lines.find(l => !f.line.test(l));
  if (bad) return { error: `“${bad}” isn’t a code this game’s emulator reads. It takes ${f.name}.` };
  if (c !== 'gb') lines = lines.map(l => l.replace(/^([0-9A-F]{8}) ?/, '$1 '));
  const joined = c === 'desmume' ? lines.join(' ') : lines.join('+');
  if (c === 'desmume' && joined.length > 1000) return { error: 'This code is too long for the DS emulator (it reads at most about 1,000 characters in one code). Split it into several codes.' };
  return { lines, code: joined };
 }
 // .cht files: cheatN_desc / cheatN_code (codes joined with "+").
 function readCht(text) {
  const v = {}; for (const m of String(text).matchAll(/^\s*cheat(\d+)_(desc|code)\s*=\s*"([^"]*)"/gm)) (v[m[1]] = v[m[1]] || {})[m[2]] = m[3];
  return Object.keys(v).sort((a, b) => a - b).map(k => v[k]).filter(x => x.code);
 }

 async function apply() {
  const codes = list().filter((x, i) => C.on.has(i)).map(x => x.code);
  const r = await ask('cheats', { codes });
  if (!r.ok) toast(r.error || 'The emulator didn’t take the cheats.', true);
  paintBanner(); return r.ok;
 }

 /* ---------- Bad Egg check (Gen III saves) ---------- */
 const u16 = (b, o) => b[o] | b[o + 1] << 8, u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
 function monBad(b, o) {
  let any = 0; for (let i = 0; i < 80; i++) any |= b[o + i]; if (!any) return null; // empty slot
  const pid = u32(b, o), ot = u32(b, o + 4), key = (pid ^ ot) >>> 0; let sum = 0;
  for (let i = 0; i < 48; i += 4) { const v = (u32(b, o + 32 + i) ^ key) >>> 0; sum = (sum + (v & 0xFFFF) + (v >>> 16)) & 0xFFFF; }
  return sum !== u16(b, o + 28) || (b[o + 19] & 1) ? 'bad' : 'ok';
 }
 function badEggs(sv, fr) {
  let best = -1, cnt = -1;
  for (let s = 0; s < 28; s++) { const o = s * 0x1000; if (o + 0x1000 > sv.length) break; if (u16(sv, o + 0xFF4) === 0 && u32(sv, o + 0xFF8) === 0x08012025 && u32(sv, o + 0xFFC) > cnt) { cnt = u32(sv, o + 0xFFC); best = s; } }
  if (best < 0) return null;
  const slot = Math.floor(best / 14) * 14, sec = {}; for (let k = 0; k < 14; k++) { const o = (slot + k) * 0x1000; sec[u16(sv, o + 0xFF4)] = o; }
  const out = [], [cOff, pOff] = fr ? [0x34, 0x38] : [0x234, 0x238];
  const n = Math.min(6, sv[sec[1] + cOff]); for (let i = 0; i < n; i++) if (monBad(sv, sec[1] + pOff + i * 100) === 'bad') out.push(`Party ${i + 1}`);
  const pc = new Uint8Array(9 * 0xF80); for (let k = 5; k <= 13; k++) if (sec[k] != null) pc.set(sv.subarray(sec[k], sec[k] + 0xF80), (k - 5) * 0xF80);
  for (let i = 0; i < 420; i++) if (monBad(pc, 4 + i * 80) === 'bad') out.push(`Box ${Math.floor(i / 30) + 1}, slot ${i % 30 + 1}`);
  return out;
 }

 /* ---------- view ---------- */
 function card() {
  const l = list(), c = core(), on = C.on.size;
  const rows = l.map((x, i) => `<div class="gf-row"><div><b>${E(x.desc || 'Code ' + (i + 1))}</b><small class="pc-code">${E(x.code)}</small></div><div class="row"><button class="btn ${C.on.has(i) ? 'primary' : ''}" type="button" onclick="PlayCheats.toggle(${i})">${C.on.has(i) ? 'On' : 'Off'}</button><button class="btn" type="button" onclick="PlayCheats.remove(${i})" aria-label="Delete this code">Delete</button></div></div>`).join('');
  return `<div class="card" id="playCheats"><h3>Cheats${on ? ` <span class="pc-on">${on} on</span>` : ''}</h3>
   <p class="muted-note">Codes for this game, kept on this device. All are off when the game starts. Switching the first one on keeps a copy of your save (this slot’s History). Use one code that changes Pokémon at a time, switch codes off before you save, and don’t save while walking through walls: that is how saves get Bad Eggs.</p>
   ${rows ? `<div class="gf-list">${rows}</div>` : ''}
   <div class="pc-add"><input id="pcDesc" type="text" placeholder="What it does (for example: Rare Candy in slot 1)"><textarea id="pcCode" rows="3" placeholder="${E(FORMATS[c].name)}"></textarea>
   <div class="row"><button class="btn primary" type="button" onclick="PlayCheats.add()">Add code</button><label class="btn">Open a .cht file<input type="file" hidden accept=".cht,.txt" onchange="PlayCheats.cht(this)"></label>${on ? '<button class="btn" type="button" onclick="PlayCheats.allOff()">All off</button>' : ''}${P.game && P.game.system === 'gba' ? '<button class="btn" type="button" onclick="PlayCheats.eggs()">Check for Bad Eggs</button>' : ''}</div></div>
   ${C.msg ? `<div class="notice ${C.eggs && C.eggs.length ? 'warn' : ''}">${C.msg}</div>` : ''}</div>`;
 }
 function refresh() { const el = document.getElementById('playCheats'); if (el) { const t = document.createElement('div'); t.innerHTML = card(); el.replaceWith(t.firstElementChild); } }
 function paintBanner() {
  const head = document.querySelector('.pl-stage .pl-head small'); if (!head) return;
  let b = document.getElementById('pcBanner');
  if (!C.on.size) { if (b) b.remove(); return; }
  if (!b) { b = Object.assign(document.createElement('span'), { id: 'pcBanner', className: 'pc-on' }); head.after(b); }
  b.textContent = `Cheats on (${C.on.size})`;
 }

 const base = Views.emulation;
 Views.emulation = function (...a) {
  if (key() !== C.forGame) { C.forGame = key(); C.on.clear(); C.msg = ''; C.eggs = null; }
  let h = base.apply(this, a);
  if (!P.game) return h;
  const at = h.indexOf('<div class="card" id="playMods">'), at2 = at < 0 ? h.indexOf('<div class="card"><h3>Your games</h3>') : at;
  h = at2 < 0 ? h + card() : h.slice(0, at2) + card() + h.slice(at2);
  if (C.on.size) h = h.replace(/(<div class="pl-head"><div><b>[^<]*<\/b><small>[^<]*<\/small>)/, `$1<span id="pcBanner" class="pc-on">Cheats on (${C.on.size})</span>`);
  return h;
 };
 // Cheats don't carry over a new start of the game: the emulator starts clean.
 addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || !P.frame || e.source !== P.frame.contentWindow) return;
  if (e.data.play === 'started') { C.on.clear(); C.forGame = key(); paintBanner(); refresh(); }
  if (e.data.play === 'saved' && C.on.size && C.warned !== key()) { C.warned = key(); toast('Your game saved while cheats are on. The copy from before you switched them on is under this slot’s History, if anything went wrong.', true); }
 });

 globalThis.PlayCheats = Object.freeze({
  add() {
   const d = document.getElementById('pcDesc'), t = document.getElementById('pcCode'); if (!t) return;
   const r = parse(t.value); if (r.error) return toast(r.error, true);
   const l = list(); l.push({ desc: (d && d.value.trim()) || '', code: r.code }); setList(l); C.msg = ''; refresh();
  },
  async cht(input) {
   const f = input.files && input.files[0]; input.value = ''; if (!f) return;
   const found = readCht(await f.text()); if (!found.length) return toast(`${f.name} has no cheats in the .cht format.`, true);
   const l = list(); let added = 0, skipped = 0;
   for (const x of found) { const r = parse(x.code); if (r.error) { skipped++; continue; } if (!l.some(y => y.code === r.code)) { l.push({ desc: x.desc || '', code: r.code }); added++; } }
   setList(l); C.msg = `${added} code${added === 1 ? '' : 's'} added from ${E(f.name)}${skipped ? `; ${skipped} skipped (not in a format this game’s emulator reads)` : ''}.`; refresh();
  },
  async toggle(i) {
   if (!P.frame || !P.running) return toast('Start the game first.', true);
   if (!C.on.has(i) && !C.on.size && C.backedUp !== key() && globalThis.PlayBackups) { try { await PlayBackups.snapshot(); C.backedUp = key(); toast('Kept a copy of your save from before cheats (this slot’s History).'); } catch {} }
   if (C.on.has(i)) C.on.delete(i); else C.on.add(i);
   await apply(); refresh();
  },
  async allOff() { C.on.clear(); await apply(); refresh(); },
  async remove(i) { if (!confirm('Delete this code?')) return; const l = list(); l.splice(i, 1); setList(l); const was = C.on.size; C.on = new Set([...C.on].filter(x => x !== i).map(x => x > i ? x - 1 : x)); if (was) await apply(); refresh(); },
  async eggs() {
   const r = await ask('getSave'); if (!r.ok || !r.save || !r.save.length) { C.msg = 'The game hasn’t saved yet: save in the game, then check.'; C.eggs = null; return refresh(); }
   let fam = ''; try { fam = SaveSniff.identify(r.save).family; } catch {}
   if (fam && fam !== 'vanilla-gen3') { C.msg = 'The Bad Egg check reads Ruby, Sapphire, FireRed, LeafGreen and Emerald saves. ROM hacks with a new save layout (like Radical Red and Unbound) keep Pokémon differently: open the save with Edit my save to check it there.'; C.eggs = null; return refresh(); }
   const fr = /FireRed|LeafGreen/.test((P.game.pk && P.game.pk.game) || '');
   const bad = badEggs(r.save, fr);
   C.eggs = bad; C.msg = bad == null ? 'The game’s save couldn’t be read.' : bad.length ? `Bad Eggs (broken Pokémon) in your save: ${bad.map(E).join(', ')}. Put an earlier save back (this slot’s History), or open it with Edit my save to remove them.` : 'No Bad Eggs: every Pokémon in your party and PC checks out.';
   refresh();
  },
  _parse: parse, _readCht: readCht, _badEggs: badEggs, _C: C
 });
 const st = document.createElement('style');
 st.textContent = '.pc-on{display:inline-block;font-size:11px;font-weight:700;color:#1a1300;background:#ffcb05;border-radius:999px;padding:1px 8px;margin-left:6px;vertical-align:middle}.pc-code{font-family:ui-monospace,monospace;word-break:break-all}.pc-add{display:grid;gap:6px;margin-top:8px}.pc-add input,.pc-add textarea{width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:inherit;padding:8px;font:13px/1.4 ui-monospace,monospace}';
 document.head.appendChild(st);
})();
