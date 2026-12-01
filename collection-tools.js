/* collection-tools.js
 * 1) "Export team (Showdown)": on the Party page of every editor (Unbound, Gen III, Gen I/II/IV/V), copies the party
 *    as Pokémon Showdown text (the format teambuilders, damage calculators and Pokepaste use) and offers a .txt.
 * 2) Living dex for every game: the Pokédex page, for a Gen III or Gen I/II/IV/V save, shows which species the open
 *    save owns (party + PC) against that game's Pokédex: owned, missing, shiny, with search. Unbound keeps its own page.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const NATURES = ['Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky'];
 const SD = { HP: 'HP', Atk: 'Atk', Def: 'Def', SpA: 'SpA', SpD: 'SpD', Spe: 'Spe' }, ORDER = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
 const natName = n => { try { if (kind() === 'unbound' && globalThis.UbDex) return UbDex.name(n); } catch {} try { return Gen4Inspect.creation.speciesName(n, 2, 5); } catch { return `#${n}`; } };
 const kind = () => { try { if (state) return 'unbound'; } catch {} if (globalThis.Gen3Editor && Gen3Editor.active) return 'gen3'; if (globalThis.ClassicEditor && ClassicEditor.active) return 'classic'; return ''; };

 /* ---------- party in one shape: { species, nickname, item, ability, level, shiny, nature, evs, ivs, moves[] } ---------- */
 function party() {
  const k = kind();
  if (k === 'unbound') return (state.party || []).filter(m => m && m.speciesId).map(m => ({ species: m.species, nickname: m.nickname, item: m.itemId ? UnboundData.item(m.itemId) : '', ability: (() => { try { return UnboundData.abilityName(m.speciesId, m.abilityIndex); } catch { return ''; } })(), level: m.level, shiny: m.shiny, nature: NATURES[m.natureId] || m.nature || '', evs: m.evs, ivs: m.ivs, moves: (m.moves || []).filter(Boolean).map(id => moveName(id)), gb: false }));
  if (k === 'gen3') {
   const T = Gen3Editor._test, D = Gen3Data, C = Gen3Compat;
   return T.all().filter(m => m && m.valid && !m.egg && m.where && m.where.party != null).map(m => { const nat = C.internalToNational(m.species), info = D.species[m.species] || []; return { species: natName(nat), nickname: m.nickname, item: m.itemId ? ((globalThis.Gen3Items && Gen3Items[m.itemId] && Gen3Items[m.itemId][0]) || '') : '', ability: ((info[3] || [])[m.ability] && info[3][m.ability] !== '-------' ? info[3][m.ability] : (info[3] || [])[0]) || '', level: m.level, shiny: m.shiny, nature: NATURES[m.nature], evs: m.evs, ivs: m.ivs, moves: m.moves.filter(Boolean).map(id => (D.moves[id] || [`Move #${id}`])[0]), gb: false }; });
  }
  if (k === 'classic') {
   const S = ClassicEditor._test.S, ed = S.mod.editor, mv = new Map(ed.moveNames()), it = new Map(ed.itemNames ? ed.itemNames() : []), gb = S.gen <= 2;
   return ClassicEditor._test.view().party.filter(m => m && !m.isEgg).map(m => ({ species: natName(m.nationalId), nickname: m.nickname, item: m.itemId ? it.get(m.itemId) || '' : '', ability: '', level: m.level, shiny: m.shiny, nature: m.natureId != null ? NATURES[m.natureId] : '', evs: m.evs, ivs: m.ivs, moves: m.moves.filter(Boolean).map(id => mv.get(id) || `Move #${id}`), gb }));
  }
  return [];
 }
 /* Showdown text. Gen I/II DVs (0-15) become IVs as Showdown expects (DV x 2 + 1, 15 -> 31); stat experience isn't an EV, so it's left out. */
 function showdown(list) {
  return list.map(m => {
   const name = m.nickname && m.nickname.toLowerCase() !== String(m.species).toLowerCase() ? `${m.nickname} (${m.species})` : m.species;
   const lines = [`${name}${m.item ? ` @ ${m.item}` : ''}`];
   if (m.ability) lines.push(`Ability: ${m.ability}`);
   if (m.level && m.level !== 100) lines.push(`Level: ${m.level}`);
   if (m.shiny) lines.push('Shiny: Yes');
   if (!m.gb) { const ev = ORDER.filter(k => Number((m.evs || {})[k]) > 0).map(k => `${m.evs[k]} ${SD[k]}`); if (ev.length) lines.push(`EVs: ${ev.join(' / ')}`); }
   if (m.nature) lines.push(`${m.nature} Nature`);
   const iv = ORDER.map(k => [k, m.gb ? Math.min(31, Number((m.ivs || {})[k]) * 2 + 1) : Number((m.ivs || {})[k])]).filter(([, v]) => Number.isFinite(v) && v < 31).map(([k, v]) => `${v} ${SD[k]}`);
   if (iv.length) lines.push(`IVs: ${iv.join(' / ')}`);
   for (const mv of m.moves) lines.push(`- ${mv}`);
   return lines.join('\n');
  }).join('\n\n') + '\n';
 }
 async function exportTeam() {
  const list = party(); if (!list.length) return toast('Your party is empty.', true);
  const text = showdown(list);
  let copied = false; try { await navigator.clipboard.writeText(text); copied = true; } catch {}
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'team-showdown.txt' }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast(`${copied ? 'Copied your team in Showdown format, and saved' : 'Saved'} team-showdown.txt. Paste it into Showdown’s teambuilder (Import from text).`);
 }

 /* ---------- living dex ---------- */
 const DEX = { 1: 151, 2: 251, 3: 386, 4: 493, 5: 649 };
 const ui = { q: '', show: 'missing' };
 function collection() {
  if (kind() === 'unbound' && globalThis.UbDex) { // Unbound / Radical Red: their own National numbering (ub-dex.js)
   const own = new Map(), mons = [...(state.party || []), ...Array.from({ length: 24 }, (_, b) => PokemonRepository.boxMons(state, b + 1)).flat()].filter(Boolean);
   for (const m of mons) { const n = UbDex.natOf(m.speciesId); if (!n) continue; const o = own.get(n) || { n, count: 0, shiny: false }; o.count++; if (m.shiny) o.shiny = true; own.set(n, o); }
   let game = 'Pokémon Unbound'; try { game = CFRUProfile.label(); } catch {}
   return { save: state.filename || '', game, gen: 0, size: UbDex.size(), own };
  }
  const c = globalThis.Passport && Passport.current(); if (!c) return null;
  const gen = kind() === 'gen3' ? 3 : ClassicEditor._test.S.gen, size = DEX[gen] || 386, own = new Map();
  for (const m of c.mons) { const n = Number(String(m.sp).replace(/^n/, '')); if (!n || n > size) continue; const o = own.get(n) || { n, count: 0, shiny: false }; o.count++; if (m.shiny) o.shiny = true; own.set(n, o); }
  return { save: c.save, game: c.game, gen, size, own };
 }
 /* The save's own Pokédex flags (seen / caught), where the editor can write them. */
 const dexApi = () => { const k = kind(); if (k === 'unbound') return (globalThis.UbDex && UbDex.available) ? UbDex : null; if (k === 'gen3') return Gen3Editor.dex || null; if (k === 'classic') return (ClassicEditor.dex && ClassicEditor.dex.available) ? ClassicEditor.dex : null; return null; };
 function dexState() { const d = dexApi(); if (!d) return null; try { const v = d.view(); return { seen: new Set(v.seen), caught: new Set(v.caught), size: v.size }; } catch { return null; } }
 function dexApply(seen, caught, text) { const d = dexApi(); if (!d) return; d.set([...seen], [...caught], text); UI.render(); }
 /* ---------- every save at once: species owned in any of Your saves ---------- */
 const GENS = { 1: [1, 151], 2: [152, 251], 3: [252, 386], 4: [387, 493], 5: [494, 649] }, ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
 const u2 = { q: '', show: 'missing', gen: 0 };
 let asking = false;
 function allSaves() {
  const M = globalThis.MySaves; if (!M) return '';
  const list = M.cached && M.cached();
  if (!list) { if (!asking) { asking = true; M.list().then(() => { asking = false; if (document.body.dataset.route === 'perfectdex') UI.render(); }).catch(() => { asking = false; }); } return '<div class="card cd-all"><h3>All your saves</h3><p class="muted-note">Reading your saves…</p></div>'; }
  const live = list.filter(s => !s.deleted && s.save), counted = live.filter(s => s.dex), waiting = live.filter(s => !s.dex);
  const own = new Map();
  for (const s of counted) for (const [n, f] of Object.entries(s.dex)) { const o = own.get(+n) || { shiny: false, in: [] }; o.in.push(s.name); if (f & 2) o.shiny = true; own.set(+n, o); }
  const [lo, hi] = u2.gen ? GENS[u2.gen] : [1, 649], range = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const owned = range.filter(n => own.has(n)), shinies = owned.filter(n => own.get(n).shiny), q = u2.q.trim().toLowerCase();
  const shown = (u2.show === 'missing' ? range.filter(n => !own.has(n)) : u2.show === 'shiny' ? shinies : owned).filter(n => !q || natName(n).toLowerCase().includes(q) || String(n) === q);
  const pct = (owned.length / range.length * 100).toFixed(1), scope = u2.gen ? `Generation ${ROMAN[u2.gen]} (#${lo}–${hi})` : `National Pokédex #1–649`;
  const wait = waiting.length ? `<div class="cd-wait"><p class="muted-note">${waiting.length === 1 ? '1 save isn’t' : `${waiting.length} saves aren’t`} counted yet: open ${waiting.length === 1 ? 'it' : 'each'} once and ${waiting.length === 1 ? 'its' : 'their'} Pokémon are added here.</p><div class="row">${waiting.slice(0, 8).map(s => `<button class="btn" type="button" onclick="MySaves.open('${E(s.id)}')">Open ${E(s.name)}</button>`).join('')}</div></div>` : '';
  if (!live.length) return `<div class="card cd-all"><h3>All your saves</h3><p class="muted-note">Open a save anywhere on the site and its Pokémon count here, together with every other save you open.</p></div>`;
  return `<div class="card cd-all"><h3>All your saves</h3><p class="muted-note">Species owned in any of your saves (party and PC), counted together. Counted from ${counted.length} of ${live.length} save${live.length === 1 ? '' : 's'}.</p>
   <div class="ft-dex-stats"><div><small>Owned species</small><b>${owned.length}/${range.length}</b></div><div><small>Living dex</small><b>${pct}%</b></div><div><small>Missing</small><b>${range.length - owned.length}</b></div><div><small>Shiny species</small><b>${shinies.length}</b></div></div>
   <div class="cd-bar"><i style="width:${pct}%"></i></div>${wait}
   <div class="ft-toolbar"><input class="ft-search cd-all-search" placeholder="Search a Pokémon or number…" value="${E(u2.q)}" oninput="CollectionTools.allSearch(this.value)" aria-label="Search Pokémon in all your saves">${['missing', 'owned', 'shiny'].map(x => `<button class="btn${u2.show === x ? ' primary' : ''}" type="button" onclick="CollectionTools.allShow('${x}')">${{ missing: 'Missing', owned: 'Owned', shiny: 'Shiny' }[x]}</button>`).join('')}</div>
   <div class="row cd-gens">${[0, 1, 2, 3, 4, 5].map(g => `<button class="btn${u2.gen === g ? ' primary' : ''}" type="button" onclick="CollectionTools.allGen(${g})">${g ? 'Gen ' + ROMAN[g] : 'All'}</button>`).join('')}</div>
   <div class="cd-grid">${shown.map(n => { const o = own.get(n); return `<div class="cd-mon${o ? ' on' : ''}"><small>#${String(n).padStart(3, '0')}</small><b>${E(natName(n))}</b>${o ? `<small title="${E(o.in.join(', '))}">in ${E(o.in.slice(0, 2).join(', '))}${o.in.length > 2 ? ` +${o.in.length - 2}` : ''}${o.shiny ? ' · ★ shiny' : ''}</small>` : '<small>Not owned</small>'}</div>`; }).join('') || '<p class="muted-note">Nothing here.</p>'}</div>
   <p class="muted-note">Counted against ${E(scope)}. Eggs aren’t counted, and neither are species after #649 (some ROM hacks have them).</p></div>`;
 }
 const base = Views.perfectdex;
 Views.perfectdex = function (...a) {
  const k = kind();
  if (!k) { let hero = ''; try { hero = pageHero('perfectdex', 'Living Dex', 'Which Pokémon you own across all your saves, counting each party and every PC box.'); } catch {} return hero + allSaves(); }
  return one.apply(this, a) + allSaves();
 };
 function one(...a) {
  const k = kind(); if (k !== 'gen3' && k !== 'classic' && !(k === 'unbound' && globalThis.UbDex)) return base.apply(this, a);
  const col = collection(); if (!col) return base.apply(this, a);
  const q = ui.q.trim().toLowerCase(), all = Array.from({ length: col.size }, (_, i) => i + 1), owned = all.filter(n => col.own.has(n)), shinies = owned.filter(n => col.own.get(n).shiny);
  const list = (ui.show === 'missing' ? all.filter(n => !col.own.has(n)) : ui.show === 'shiny' ? shinies : owned).filter(n => !q || natName(n).toLowerCase().includes(q) || String(n) === q);
  let hero = ''; try { hero = pageHero('perfectdex', 'Living Dex', 'Which Pokémon your save owns, counting your party and every PC box.'); } catch {}
  const pct = (owned.length / col.size * 100).toFixed(1);
  const dx = dexState(), dexCard = dx ? `<div class="card"><h3>Your in-game Pokédex</h3><div class="ft-dex-stats"><div><small>Seen</small><b>${dx.seen.size}</b></div><div><small>Caught</small><b>${dx.caught.size}</b></div></div>
   <div class="row g3-inline"><button class="btn primary" type="button" onclick="CollectionTools.dex('owned')">Mark everything I own as caught</button><button class="btn" type="button" onclick="CollectionTools.dex('seen')">Mark all as seen</button><button class="btn" type="button" onclick="CollectionTools.dex('all')">Mark all as caught</button><button class="btn danger" type="button" onclick="CollectionTools.dex('clear')">Clear the Pokédex</button></div>
   <p class="muted-note">This changes only what the Pokédex shows. Tap the Pokédex line under any Pokémon below to switch it between not seen, seen and caught. Some games give rewards (like the Diploma) for a full Pokédex.</p></div>` : '';
  return `${hero}<div class="card"><h3>${E(col.save)} · ${E(col.game)}</h3>
   <div class="ft-dex-stats"><div><small>Owned species</small><b>${owned.length}/${col.size}</b></div><div><small>Living dex</small><b>${pct}%</b></div><div><small>Missing</small><b>${col.size - owned.length}</b></div><div><small>Shiny species</small><b>${shinies.length}</b></div></div>
   <div class="cd-bar"><i style="width:${pct}%"></i></div>
   <div class="ft-toolbar"><input class="ft-search" placeholder="Search a Pokémon or number…" value="${E(ui.q)}" oninput="CollectionTools.search(this.value)" aria-label="Search Pokémon">${['missing', 'owned', 'shiny'].map(s => `<button class="btn${ui.show === s ? ' primary' : ''}" type="button" onclick="CollectionTools.show('${s}')">${{ missing: 'Missing', owned: 'Owned', shiny: 'Shiny' }[s]}</button>`).join('')}</div>
   <div class="cd-grid">${list.map(n => { const o = col.own.get(n), st = dx ? (dx.caught.has(n) ? 'caught' : dx.seen.has(n) ? 'seen' : 'none') : ''; return `<div class="cd-mon${o ? ' on' : ''}"><small>#${String(n).padStart(3, '0')}</small><b>${E(natName(n))}</b>${o ? `<small>${o.count} owned${o.shiny ? ' · ★ shiny' : ''}</small>` : '<small>Not owned</small>'}${dx ? `<button class="cd-dex ${st}" type="button" onclick="CollectionTools.cycle(${n})" title="Change what your in-game Pokédex shows">Pokédex: ${{ caught: 'caught', seen: 'seen', none: 'not seen' }[st]}</button>` : ''}</div>`; }).join('') || '<p class="muted-note">Nothing here.</p>'}</div>
   <p class="muted-note">Counted against ${E(col.game)}’s National Pokédex (#1–${col.size}). Eggs aren’t counted.</p></div>${dexCard}`;
 }
 globalThis.CollectionTools = Object.freeze({
  exportTeam, showdown: () => showdown(party()),
  search(v) { ui.q = v; clearTimeout(ui.t); ui.t = setTimeout(() => { UI.render(); const i = document.querySelector('#main .ft-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); },
  show(s) { ui.show = s; UI.render(); },
  allShow(s) { u2.show = s; UI.render(); },
  allGen(g) { u2.gen = g; UI.render(); },
  allSearch(v) { u2.q = v; clearTimeout(u2.t); u2.t = setTimeout(() => { UI.render(); const i = document.querySelector('#main .cd-all-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); },
  dex(what) {
   const d = dexState(), col = collection(); if (!d || !col) return;
   const all = Array.from({ length: Math.min(d.size, col.size) }, (_, i) => i + 1), owned = [...col.own.keys()];
   if (what === 'clear' && !confirm('Clear every seen and caught mark in your in-game Pokédex?')) return;
   if (what === 'owned') return dexApply(new Set([...d.seen, ...owned]), new Set([...d.caught, ...owned]), `Pokédex: marked the ${owned.length} species you own as caught`);
   if (what === 'seen') return dexApply(new Set(all), d.caught, 'Pokédex: marked every Pokémon as seen');
   if (what === 'all') return dexApply(new Set(all), new Set(all), 'Pokédex: marked every Pokémon as caught');
   if (what === 'clear') return dexApply(new Set(), new Set(), 'Pokédex: cleared');
  },
  cycle(n) {
   const d = dexState(); if (!d) return;
   const name = natName(n);
   if (d.caught.has(n)) { d.caught.delete(n); d.seen.delete(n); dexApply(d.seen, d.caught, `Pokédex: ${name} not seen`); }
   else if (d.seen.has(n)) { d.caught.add(n); dexApply(d.seen, d.caught, `Pokédex: ${name} caught`); }
   else { d.seen.add(n); dexApply(d.seen, d.caught, `Pokédex: ${name} seen`); }
  }
 });

 // The Party page of every editor gets the export button.
 const main = document.getElementById('main');
 if (main) {
  let q = false;
  new MutationObserver(() => {
   if (q || document.body.dataset.route !== 'party' || !kind()) return; q = true;
   requestAnimationFrame(() => {
    q = false; if (main.querySelector('#cdExport')) return;
    const b = Object.assign(document.createElement('button'), { id: 'cdExport', type: 'button', className: 'btn', textContent: 'Export team (Showdown)' });
    b.addEventListener('click', exportTeam);
    const bar = main.querySelector('.g3-bar .g3-bar-btns, .g3-bar') || main.querySelector('.page-hero, .hero, header');
    if (bar && bar.classList.contains('g3-bar-btns')) bar.appendChild(b); else { const wrap = document.createElement('div'); wrap.className = 'row'; wrap.style.margin = '8px 0'; wrap.appendChild(b); if (bar && bar.parentNode) bar.parentNode.insertBefore(wrap, bar.nextSibling); else main.prepend(wrap); }
   });
  }).observe(main, { childList: true, subtree: true });
 }
 addEventListener('mysaves', () => { if (document.body.dataset.route === 'perfectdex' && !(document.activeElement && document.activeElement.classList.contains('ft-search'))) UI.render(); });
 const st = document.createElement('style');
 st.textContent = `.cd-bar{height:10px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;margin:10px 0}.cd-bar i{display:block;height:100%;background:linear-gradient(90deg,#3fb67a,#ffcb05)}
.cd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px;margin-top:10px}.cd-mon{border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:6px 8px;opacity:.6}.cd-mon.on{opacity:1;border-color:#3fb67a}.cd-mon b,.cd-mon small{display:block}.cd-dex{margin-top:4px;font-size:11px;padding:2px 6px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:transparent;color:inherit;cursor:pointer}.cd-dex.caught{border-color:#3fb67a;color:#7be0a8}.cd-dex.seen{border-color:#ffcb05;color:#ffe07a}.cd-mon small{font-size:11px;color:var(--th-muted)}`;
 st.textContent += '.cd-all{margin-top:14px}.cd-gens{margin:8px 0 0;gap:6px}.cd-wait{margin:8px 0}.cd-wait .row{gap:6px;flex-wrap:wrap}';
 document.head.appendChild(st);
})();
