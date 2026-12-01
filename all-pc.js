/* all-pc.js — All my Pokémon (owner request 2026-11-26): every Pokémon in every save kept in Your saves, on one page,
 * grouped by save, with search, shiny / game filters and sorting. Look only: nothing here writes to a save. Each save's
 * list is noted on its card by my-saves.js while the save is open (party + every PC box, the same reading Passports
 * and the Living Dex use), so a save shows here once it has been opened at least once since this page was added.
 */
(() => {
 'use strict';
 const routes = globalThis.PxRoutes;
 if (!routes || typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 routes.allpc = { name: 'All my Pokémon', group: 'Your save', desc: 'Every Pokémon in every save you keep here, in one place.', mode: 'Look', icon: 'spark', steps: [['Open your saves', 'Each save you open here adds its party and PC boxes.'], ['Search and sort', 'Find a Pokémon by name, nickname, shiny or game.'], ['Open its save', 'Go straight to the save that has it.']], related: ['perfectdex', 'passports'] };
 const ui = { q: '', shiny: false, game: '', sort: 'place', full: new Set() }; // full: saves showing every match, not the first PER
 const PER = 60;
 let asking = false;
 const pic = m => { try { if (!m.s || typeof spriteUrl !== 'function') return ''; return `<img class="ap-pic" src="${E(spriteUrl({ species: m.s, shiny: !!m.sh }, true))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`; } catch { return ''; } };
 // "Party 2" before "Box 1 slot 1"; boxes and slots in number order
 const placeKey = w => { const p = /^Party (\d+)/.exec(w); if (p) return +p[1]; const b = /^Box (\d+) slot (\d+)/.exec(w); return b ? 100 + (+b[1]) * 100 + (+b[2]) : 99999; };
 const gameOf = s => (s.meta && s.meta.game) || s.monsGame || 'Pokémon save';
 // a real nickname, not the species name in other capitals or without its accents (FLABEBE / Flabébé)
 const plain = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
 const nick = m => !!m.k && plain(m.k) !== plain(m.s);
 const SORTS = { place: 'Party and box order', dex: 'Pokédex number', level: 'Highest level' };

 function view() {
  let hero = ''; try { hero = pageHero('allpc', 'All my Pokémon', 'Every Pokémon in every save you keep here, in one place. Looking only: nothing in your saves changes.'); } catch {}
  const M = globalThis.MySaves; if (!M) return hero;
  const list = M.cached && M.cached();
  if (!list) { if (!asking) { asking = true; M.list().then(() => { asking = false; if (document.body.dataset.route === 'allpc') UI.render(); }).catch(() => { asking = false; }); } return hero + '<div class="card"><p class="muted-note">Reading your saves…</p></div>'; }
  const live = list.filter(s => !s.deleted && s.save), counted = live.filter(s => Array.isArray(s.mons)), waiting = live.filter(s => !Array.isArray(s.mons));
  if (!live.length) return hero + '<div class="card"><h3>No saves yet</h3><p class="muted-note">Open a save anywhere on the site and its party and PC boxes show here, together with every other save you open.</p><div class="row"><button class="btn primary" type="button" onclick="UI.go(\'overview\')">Go to Home</button></div></div>';
  const games = [...new Set(counted.map(gameOf))].sort();
  const q = ui.q.trim().toLowerCase();
  const match = m => (!ui.shiny || m.sh) && (!q || m.s.toLowerCase().includes(q) || m.k.toLowerCase().includes(q) || String(m.n) === q.replace(/^#/, ''));
  const all = counted.flatMap(s => s.mons), shinies = all.filter(m => m.sh).length, species = new Set(all.map(m => m.n || m.s)).size;
  const groups = counted.filter(s => !ui.game || gameOf(s) === ui.game).map(s => {
   const mons = s.mons.filter(match).slice().sort(ui.sort === 'dex' ? (a, b) => (a.n || 9999) - (b.n || 9999) || placeKey(a.w) - placeKey(b.w) : ui.sort === 'level' ? (a, b) => b.l - a.l || placeKey(a.w) - placeKey(b.w) : (a, b) => placeKey(a.w) - placeKey(b.w));
   if (!mons.length) return '';
   const part = ui.full.has(s.id) ? mons : mons.slice(0, PER);
   return `<section class="card ap-save"><div class="ap-head"><div><h3>${E(s.name)}</h3><small class="muted-note">${E(gameOf(s))} · ${s.mons.length} Pokémon${mons.length !== s.mons.length ? ` · ${mons.length} match` : ''}</small></div><button class="btn" type="button" onclick="AllPC.open('${E(s.id)}')">Open this save</button></div>
    <div class="ap-grid">${part.map(m => `<div class="ap-mon${m.sh ? ' sh' : ''}" title="${E(m.w)}">${pic(m)}<b>${m.sh ? '★ ' : ''}${E(nick(m) ? m.k : m.s)}</b><small>${nick(m) ? E(m.s) + ' · ' : ''}Lv. ${m.l || '?'}</small><small>${E(m.w)}</small></div>`).join('')}</div>${part.length < mons.length ? `<div class="row"><button class="btn" type="button" onclick="AllPC.all('${E(s.id)}')">Show all ${mons.length}</button></div>` : ''}</section>`;
  }).join('');
  const wait = waiting.length ? `<div class="card"><p class="muted-note">${waiting.length === 1 ? '1 save isn’t' : `${waiting.length} saves aren’t`} listed yet: open ${waiting.length === 1 ? 'it' : 'each'} once and ${waiting.length === 1 ? 'its' : 'their'} Pokémon show here.</p><div class="row">${waiting.slice(0, 8).map(s => `<button class="btn" type="button" onclick="MySaves.open('${E(s.id)}')">Open ${E(s.name)}</button>`).join('')}</div></div>` : '';
  return `${hero}<div class="card"><div class="ft-dex-stats"><div><small>Pokémon</small><b>${all.length.toLocaleString()}</b></div><div><small>Species</small><b>${species}</b></div><div><small>Shiny</small><b>${shinies}</b></div><div><small>Saves</small><b>${counted.length}</b></div></div>
   <div class="ft-toolbar"><input class="ft-search ap-search" placeholder="Search a Pokémon, nickname or number…" value="${E(ui.q)}" oninput="AllPC.search(this.value)" aria-label="Search all your Pokémon">
   <button class="btn${ui.shiny ? ' primary' : ''}" type="button" onclick="AllPC.shiny()" aria-pressed="${ui.shiny}">★ Shiny only</button>
   <label class="ap-pick">Game <select onchange="AllPC.game(this.value)"><option value="">All games</option>${games.map(g => `<option${g === ui.game ? ' selected' : ''}>${E(g)}</option>`).join('')}</select></label>
   <label class="ap-pick">Sort <select onchange="AllPC.sort(this.value)">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}"${k === ui.sort ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
   <p class="muted-note">Eggs aren’t listed. A save’s list is as it was the last time you opened it here. See which species you’re missing in <button class="linkbtn" type="button" onclick="UI.go('perfectdex')">Living Dex</button>.</p></div>
   ${wait}${groups || (counted.length ? '<div class="card"><p class="muted-note">No Pokémon match.</p></div>' : '')}
`;
 }
 Views.allpc = view;
 addEventListener('mysaves', () => { if (document.body.dataset.route === 'allpc') setTimeout(() => { if (MySaves.cached()) UI.render(); else MySaves.list().then(() => UI.render()).catch(() => {}); }, 0); });

 const rerender = () => { ui.full.clear(); UI.render(); };
 globalThis.AllPC = Object.freeze({
  search(v) { ui.q = v; clearTimeout(ui.t); ui.t = setTimeout(() => { ui.full.clear(); UI.render(); const i = document.querySelector('#main .ap-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); },
  shiny() { ui.shiny = !ui.shiny; rerender(); },
  game(g) { ui.game = g; rerender(); },
  sort(s) { ui.sort = SORTS[s] ? s : 'place'; rerender(); },
  all(id) { ui.full.add(String(id)); UI.render(); },
  async open(id) { await MySaves.open(id); setTimeout(() => { try { UI.go('boxes'); } catch {} }, 300); }
 });

 const st = document.createElement('style');
 st.textContent = `
.ap-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}.ap-head h3{margin:0}
.ap-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px}
.ap-mon{display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px;padding:8px 6px;border-radius:12px;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.08);min-width:0}
.ap-mon b{font-size:13px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ap-mon small{font-size:11px;opacity:.75}
.ap-mon.sh{border-color:#ffcb05;box-shadow:inset 0 0 0 1px rgba(255,203,5,.35)}
.ap-pic{width:56px;height:56px;image-rendering:pixelated;object-fit:contain}
.ap-pick{display:inline-flex;align-items:center;gap:6px;font-size:13px}.ap-pick select{padding:7px 8px;border-radius:9px;background:#1b1f28;color:inherit;border:1px solid rgba(255,255,255,.18)}
.linkbtn{background:none;border:0;padding:0;color:#7cc4ff;text-decoration:underline;cursor:pointer;font:inherit}
@media (max-width:640px){.ap-grid{grid-template-columns:repeat(auto-fill,minmax(96px,1fr))}.ap-pic{width:44px;height:44px}}`;
 document.head.appendChild(st);
})();
