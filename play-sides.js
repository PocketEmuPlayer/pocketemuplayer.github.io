/* play-sides.js — while a game plays (owner's sketch 2026-11-25): its save files in a column on the left, the game in the
 * middle, the team on the right.
 * - Save files: this game's slots (play-slots.js). The one playing is marked; choosing another keeps the running save
 *   first (PlaySlots.start backs it up) and switches. "New game in a new slot" starts one beside the others.
 * - Team: the party in the slot's newest save (read each time the game saves, by play-slots.js summarize), so it shows
 *   the team as of the last in-game save.
 * On narrow screens the two columns go under the game, side by side.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || !globalThis.PlaySlots || typeof Views === 'undefined') return;
 const P = PlayPage._state, PS = PlaySlots;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const S = { list: null, ver: -1, slot: '', hist: null };

 const mine = () => { const g = P.game; if (!g || !S.list) return []; return PS.live(S.list, PS.keyOf(g)).sort((a, b) => (a.n || 0) - (b.n || 0)); };
 const cur = () => mine().find(s => P.slot && s.id === P.slot.id) || null;
 function sprite(m) {
  let src = ''; try { if (typeof spriteUrl === 'function' && m.name) src = spriteUrl({ species: m.name }); } catch {}
  const two = E((m.name || '?').slice(0, 2));
  return src ? `<img src="${src}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ps-x',textContent:'${two}'}))">` : `<span class="ps-x">${two}</span>`;
 }
 // Left column (owner 2026-11-26): every time you save in the game, that point is listed here; one click goes back to it.
 // The save it replaces stays in the list, so going back can be undone too.
 function savesHtml() {
  if (!S.hist) return '<p class="ps-note">Save in the game and it shows here.</p>';
  if (!S.hist.length) return '<p class="ps-note">Nothing yet. Each time you save in the game, that moment is kept here so you can go back to it in one click.</p>';
  const when = t => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  return `<ul class="ps-list">${S.hist.map((h, i) => `<li class="${i === 0 ? 'ps-on' : ''}">${i === 0 ? `<div class="ps-row"><b>${when(h.at)}</b><small>${E(h.label || 'Saved in the game')}</small><span class="ps-tag">Now</span></div>`
   : `<button type="button" class="ps-row" onclick="PlaySides.back(${JSON.stringify(h.key)})"><b>${when(h.at)}</b><small>${E(h.label || 'Saved in the game')}</small><span class="ps-tag">Go back here</span></button>`}</li>`).join('')}</ul>`;
 }

 // Level cap (owner's 5-hour loop, round 9): the strongest Pokémon of the next gym leader, from the badges in the last
 // in-game save. Official games' gym leaders, Red to White 2 (and Unbound's own caps); other hacks change the gyms, so
 // they show nothing (Radical Red's caps aren't confirmed yet).
 const KANTO = ['Brock', 'Misty', 'Lt. Surge', 'Erika', 'Koga', 'Sabrina', 'Blaine', 'Giovanni'];
 const CAPS = {
  rby: { names: KANTO, lv: [14, 21, 24, 29, 43, 43, 47, 50], champ: 65 },
  frlg: { names: KANTO, lv: [14, 21, 24, 29, 43, 43, 47, 50], champ: 63 },
  gsc: { names: ['Falkner', 'Bugsy', 'Whitney', 'Morty', 'Chuck', 'Jasmine', 'Pryce', 'Clair'], lv: [9, 16, 20, 25, 30, 35, 31, 40], champ: 50 },
  rs: { names: ['Roxanne', 'Brawly', 'Wattson', 'Flannery', 'Norman', 'Winona', 'Tate & Liza', 'Wallace'], lv: [15, 18, 23, 28, 31, 33, 42, 43], champ: 58 },
  e: { names: ['Roxanne', 'Brawly', 'Wattson', 'Flannery', 'Norman', 'Winona', 'Tate & Liza', 'Juan'], lv: [15, 19, 24, 29, 31, 33, 42, 46], champ: 58 },
  y: { names: KANTO, lv: [12, 21, 28, 32, 50, 50, 54, 55], champ: 65 },
  dp: { names: ['Roark', 'Gardenia', 'Maylene', 'Crasher Wake', 'Fantina', 'Byron', 'Candice', 'Volkner'], lv: [14, 22, 30, 30, 36, 39, 42, 49], champ: 66 },
  pt: { names: ['Roark', 'Gardenia', 'Fantina', 'Maylene', 'Crasher Wake', 'Byron', 'Candice', 'Volkner'], lv: [14, 22, 26, 32, 37, 41, 44, 50], champ: 62 },
  hgss: { names: ['Falkner', 'Bugsy', 'Whitney', 'Morty', 'Chuck', 'Jasmine', 'Pryce', 'Clair'], lv: [13, 17, 19, 25, 31, 35, 34, 41], champ: 50 },
  bw: { names: ['Cilan, Chili or Cress', 'Lenora', 'Burgh', 'Elesa', 'Clay', 'Skyla', 'Brycen', 'Drayden or Iris'], lv: [14, 20, 23, 27, 31, 35, 39, 43], champ: 54, champName: 'N and Ghetsis' },
  b2w2: { names: ['Cheren', 'Roxie', 'Burgh', 'Elesa', 'Clay', 'Skyla', 'Drayden', 'Marlon'], lv: [13, 18, 24, 30, 33, 39, 48, 51], champ: 59 }
 };
 function capTable(g) {
  const name = (globalThis.PlaySlots && PlaySlots.displayName ? PlaySlots.displayName(g) : g.title || '') + '';
  if (/unbound/i.test(name) && typeof UNBOUND_GYMS !== 'undefined') return { names: UNBOUND_GYMS.map(x => x.leader), lv: UNBOUND_GYMS.map(x => x.levelCap), champ: null };
  if (g.patch || g.hack) return null;
  const k = ((g.pk && g.pk.game) || '').toLowerCase();
  if (/^(red|blue|green)/.test(k)) return CAPS.rby;
  if (/^yellow/.test(k)) return CAPS.y;
  if (/^(diamond|pearl)/.test(k)) return CAPS.dp;
  if (/^platinum/.test(k)) return CAPS.pt;
  if (/heartgold|soulsilver/.test(k)) return CAPS.hgss;
  if (/^(black|white) 2/.test(k)) return CAPS.b2w2;
  if (/^(black|white)/.test(k)) return CAPS.bw;
  if (/firered|leafgreen/.test(k)) return CAPS.frlg;
  if (/^(gold|silver|crystal)/.test(k)) return CAPS.gsc;
  if (/^(ruby|sapphire)/.test(k)) return CAPS.rs;
  if (/^emerald/.test(k)) return CAPS.e;
  return null;
 }
 function capHtml(s, party) {
  const g = P.game, m = s && s.meta; if (!g || !m || m.badges == null) return '';
  const T = capTable(g); if (!T) return '';
  const n = m.badges, lv = n < T.lv.length ? T.lv[n] : T.champ; if (!lv) return '';
  const who = n < T.names.length ? T.names[n] : (T.champName || 'the Champion');
  const top = party.reduce((a, x) => Math.max(a, x.level || 0), 0);
  const over = top > lv;
  return `<p class="ps-cap${over ? ' ps-over' : ''}" title="The strongest Pokémon of your next big fight. Nuzlocke players keep their team at or under it.">Level cap <b>Lv. ${lv}</b> · next: ${E(who)}${top ? `<br><small>Your highest: Lv. ${top}${over ? ' — over the cap' : ''}</small>` : ''}</p>`;
 }
 function teamHtml() {
  const s = cur(), party = (s && s.meta && s.meta.party) || [];
  const cells = [];
  for (let i = 0; i < 6; i++) { const m = party[i]; cells.push(m ? `<li>${sprite(m)}<span>${E(m.name || '#' + m.id)}</span></li>` : '<li class="ps-empty"><span>—</span></li>'); }
  const when = s && s.updated ? `As of your last save in the game, ${PS.ago(s.updated)}.` : 'Shows once the game has saved.';
  return `<ul class="ps-team">${cells.join('')}</ul>${capHtml(s, party)}<p class="ps-note">${E(when)}</p>`;
 }
 function paint() {
  const a = document.getElementById('psSaves'), b = document.getElementById('psTeam');
  if (a) a.innerHTML = savesHtml() + splitsHtml(); if (b) b.innerHTML = teamHtml();
 }
 const sum = new Map(), facts = new Map(); // what each kept save shows: time played, badges, team size (facts: minutes played and badges, for badge times)
 async function labelOf(x) {
  if (sum.has(x.key)) return sum.get(x.key);
  let t = ''; try { const m = await PS.summarize(new Uint8Array(await x.blob.arrayBuffer())); if (m.hours != null && m.badges != null) facts.set(x.key, { min: m.hours * 60 + (m.minutes || 0), badges: m.badges }); const tt = PS.timeText ? PS.timeText(m) : ''; t = [tt && tt + ' played', m.badges != null ? `${m.badges} badge${m.badges === 1 ? '' : 's'}` : '', m.party && m.party.length ? `${m.party.length} in party` : ''].filter(Boolean).join(' · '); } catch {}
  sum.set(x.key, t); return t;
 }
 // Badge times (5-hour loop, round 52; research round 51): the in-game time of the first kept save that had each badge,
 // and how that compares with this game's other slots (ahead in green, behind in red), like a speedrun's splits.
 async function splitsOf(slotId, slot) {
  const list = await PlayBackups.listFor(slotId), out = {};
  const m = slot && slot.meta; if (m && m.hours != null && m.badges) for (let b = 1; b <= m.badges; b++) out[b] = m.hours * 60 + (m.minutes || 0); // the slot's current save counts too
  for (const x of list) { await labelOf(x); const f = facts.get(x.key); if (!f) continue; for (let b = 1; b <= f.badges; b++) if (out[b] == null || f.min < out[b]) out[b] = f.min; }
  return out;
 }
 const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
 async function loadSplits() {
  try {
   if (!P.slot || !globalThis.PlayBackups) { S.splits = null; return; }
   const me = await splitsOf(P.slot.id, cur()), others = [];
   for (const s of mine()) if (s.id !== P.slot.id) { try { others.push(await splitsOf(s.id, s)); } catch {} }
   S.splits = Object.keys(me).map(Number).sort((a, b) => a - b).map(b => { const best = others.map(o => o[b]).filter(v => v != null); const ref = best.length ? Math.min(...best) : null; return { b, t: me[b], d: ref == null ? null : me[b] - ref }; });
  } catch { S.splits = null; }
 }
 function splitsHtml() {
  if (!S.splits || !S.splits.length) return '';
  return `<h4 class="ps-sub">Badge times</h4><ul class="ps-splits">${S.splits.map(x => `<li><span>Badge ${x.b}</span><b>${hm(x.t)}</b>${x.d == null ? '' : `<small class="${x.d < 0 ? 'ps-ahead' : x.d > 0 ? 'ps-behind' : ''}">${x.d < 0 ? '−' : x.d > 0 ? '+' : '±'}${hm(Math.abs(x.d))}</small>`}</li>`).join('')}</ul><p class="ps-note">In-game time when each badge was first saved${S.splits.some(x => x.d != null) ? ', against your best other slot of this game' : ''}.</p>`;
 }
 async function load() { try { S.hist = P.slot && globalThis.PlayBackups ? await Promise.all((await PlayBackups.listFor(P.slot.id)).map(async x => ({ key: x.key, at: x.at, label: await labelOf(x) }))) : null; } catch { S.hist = null; } S.list = await PS.slots().catch(() => []); S.ver = PS._T ? PS._T.ver : 0; S.slot = P.slot ? P.slot.id : ''; await loadSplits(); paint(); }
 // keep the columns current: a new in-game save (slot updated) or another slot started
 // (Battery saver's "Quiet page while playing": every 15 s instead while the game runs unpaused)
 let sideN = 0;
 setInterval(() => {
  if (!P.game || !document.getElementById('psSaves')) return;
  let quiet = false; try { quiet = P.running && !P.paused && globalThis.PlayExtras && PlayExtras._perf().quiet; } catch {}
  if (quiet && ++sideN % 5) return; sideN = 0; load();
 }, 3000);

 const base = Views.emulation;
 Views.emulation = function (...a) {
  const h = base.apply(this, a);
  if (!P.game) return h;
  if (!S.list || S.slot !== (P.slot ? P.slot.id : '')) load();
  return h.replace(/<div id="playSlot"[^>]*><\/div>/, m => `<div class="ps-wrap"><aside class="ps-side ps-left" aria-label="Your saves in this game"><h4>Your in-game saves</h4><div id="psSaves">${savesHtml()}</div></aside><div class="ps-mid">${m}</div><aside class="ps-side ps-right" aria-label="Team"><h4>Team</h4><div id="psTeam">${teamHtml()}</div></aside></div>`);
 };

 globalThis.PlaySides = Object.freeze({
  back(key) { if (P.slot) PS.restore(P.slot.id, key).then(() => setTimeout(load, 800)); },
  switchTo(id) { if (P.slot && id === P.slot.id) return; PS.start(id); },
  newSlot() { if (P.game) PS.newGame(P.game.id); },
  refresh: load
 });

 const st = document.createElement('style');
 st.textContent = `
.ps-wrap{display:grid;grid-template-columns:minmax(150px,210px) minmax(0,1fr) minmax(150px,210px);gap:14px;align-items:start}
.ps-mid{min-width:0}
.ps-side{display:grid;gap:8px;padding:10px;border-radius:14px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.08);min-width:0}
.ps-side h4{margin:0;font:800 12px system-ui;letter-spacing:.08em;text-transform:uppercase;opacity:.8}
.ps-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ps-row{display:grid;gap:2px;width:100%;text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:inherit;font:inherit;cursor:default}
button.ps-row{cursor:pointer}button.ps-row:hover,button.ps-row:focus-visible{border-color:#ffcb05}
.ps-row b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ps-row small{font-size:11px;opacity:.8;line-height:1.3}
.ps-on .ps-row{border-color:#ffcb05;background:rgba(255,203,5,.1)}
.ps-tag{justify-self:start;font:700 11px system-ui;padding:1px 8px;border-radius:999px;background:rgba(255,255,255,.1)}.ps-on .ps-tag{background:#ffcb05;color:#1a1300}
.ps-new{width:100%}
.ps-team{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ps-team li{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);min-height:48px}
.ps-team img{width:44px;height:44px;object-fit:contain;image-rendering:pixelated;flex:none}.ps-team span{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ps-team .ps-empty{opacity:.35;justify-content:center}
.ps-x{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:8px;background:rgba(255,255,255,.08);font-weight:800}
.ps-note{margin:0;font-size:12px;opacity:.75}
.ps-sub{margin:8px 0 0}.ps-splits{list-style:none;margin:0;padding:0;display:grid;gap:3px}.ps-splits li{display:flex;gap:8px;align-items:baseline;font-size:13px}.ps-splits span{opacity:.8;min-width:62px}.ps-splits small{margin-left:auto;font-weight:800}.ps-ahead{color:#4ade80}.ps-behind{color:#f87171}
.ps-cap{margin:0;padding:6px 8px;border-radius:10px;background:rgba(255,203,5,.1);border:1px solid rgba(255,203,5,.35);font-size:13px}.ps-cap small{opacity:.8}.ps-over{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.6)}
@media (max-width:1000px){.ps-wrap{grid-template-columns:1fr 1fr}.ps-mid{grid-column:1 / -1;order:-1}}
@media (max-width:520px){.ps-wrap{grid-template-columns:1fr}}`;
 document.head.appendChild(st);
})();
