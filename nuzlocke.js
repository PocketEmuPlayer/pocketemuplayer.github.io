/* nuzlocke.js — Nuzlocke tracker that reads the run straight from the save (route `nuzlocke`).
 * PKHeX (pkhex-check.js) reads every Pokémon with where it was met, its level, ball, HP and whether it is shiny or an
 * Egg. From that the page shows the team, who has fallen (fainted in the party, or put in the "graveyard" box the
 * player picks), and the first catch on every route, flagging routes with more than one catch. The rules and the
 * graveyard box are remembered per save in this browser. Nothing is written to the save.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const routes = globalThis.PxRoutes;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const KEY = 'pssl-nuzlocke', LOGKEY = 'pssl-runlog';
 /* Run log written by Play's Live view (play-live.js): events per save name, newest last. */
 const RunLog = globalThis.RunLog = Object.freeze({
  all() { try { return JSON.parse(localStorage.getItem(LOGKEY) || '{}'); } catch { return {}; } },
  get(save) { return this.all()[save] || []; },
  add(save, ev) { const a = this.all(), l = a[save] || (a[save] = []); if (ev.kind === 'fainted' && l.some(e => e.kind === 'fainted' && e.pid === ev.pid)) return; if (ev.kind !== 'fainted' && l.some(e => e.kind !== 'fainted' && e.pid === ev.pid)) return; l.push({ ...ev, t: Date.now() }); if (l.length > 500) l.splice(0, l.length - 500); try { localStorage.setItem(LOGKEY, JSON.stringify(a)); } catch {} },
  clear(save) { const a = this.all(); delete a[save]; try { localStorage.setItem(LOGKEY, JSON.stringify(a)); } catch {} }
 });
 const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
 const store = all => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {} };
 const ui = { save: '', busy: false, result: null };
 const name = n => { try { return Gen4Inspect.creation.speciesName(n, 2, 5); } catch { return `#${n}`; } };
 const RULES = [['dupes', 'Dupes clause: a species you already caught doesn’t use up the route'], ['shiny', 'Shiny clause: a shiny can always be caught'], ['gifts', 'Gifts and eggs don’t count as the route’s catch']];
 function settings(save) { const all = load(); return Object.assign({ grave: 0, dupes: true, shiny: true, gifts: true, dead: {} }, all[save] || {}); }
 function saveSettings(save, s) { const all = load(); all[save] = s; store(all); }
 const isGift = m => /egg|gift|trade|link|faraway|day.?care|hatched|fateful/i.test(m.met || '') || m.egg;

 function analyse(mons, s, log) {
  const box = s.grave ? `Box ${s.grave} ` : null;
  // Live view deaths: matched by species and level met (the save's own data has no personality value here).
  const logDead = (log || []).filter(e => e.kind === 'fainted'), liveDead = m => logDead.some(e => e.species === m.species && e.metLevel === (m.metLevel || 0));
  const alive = [], dead = [], routesMap = new Map();
  const ordered = mons.filter(m => !m.egg).slice().sort((a, b) => (a.metLevel || 0) - (b.metLevel || 0));
  const seenSpecies = new Set();
  for (const m of ordered) {
   const fainted = m.party && m.maxHp > 0 && m.hp === 0, inGrave = box && m.where.startsWith(box), marked = !!s.dead[m.where + '|' + m.species], live = !fainted && !inGrave && !marked && liveDead(m);
   (fainted || inGrave || marked || live ? dead : alive).push({ ...m, why: fainted ? 'fainted in your party' : inGrave ? `in the graveyard box` : marked ? 'marked by you' : live ? 'fainted while playing (Live view)' : '' });
   const loc = m.met || 'Unknown place';
   if (s.gifts && isGift(m)) continue;
   const r = routesMap.get(loc) || { loc, catches: [] };
   const dupe = s.dupes && seenSpecies.has(m.species), shinyOk = s.shiny && m.shiny;
   r.catches.push({ ...m, free: dupe || shinyOk, freeWhy: shinyOk ? 'shiny' : dupe ? 'dupe' : '' });
   seenSpecies.add(m.species); routesMap.set(loc, r);
  }
  const list = [...routesMap.values()].map(r => ({ ...r, counted: r.catches.filter(c => !c.free) })).sort((a, b) => a.loc.localeCompare(b.loc));
  return { alive, dead, routes: list, routesKnown: list.filter(r => r.loc !== 'Unknown place').length, broken: list.filter(r => r.counted.length > 1 && r.loc !== 'Unknown place') };
 }

 if (routes) routes.nuzlocke = { name: 'Nuzlocke Tracker', group: 'Advanced', desc: 'Your Nuzlocke run read from the save: team, fallen Pokémon and catches per route.', mode: 'Read', icon: 'spark', steps: [['Open a save', 'Gen I–V official games.'], ['Read the run', 'PKHeX reads where each Pokémon was met.'], ['Keep going', 'Rules are remembered for this save.']], related: ['passports'] };
 Views.nuzlocke = function () {
  let hero = ''; try { hero = pageHero('nuzlocke', 'Nuzlocke Tracker', 'Your run, read from the save: team, fallen Pokémon and the first catch on every route.'); } catch {}
  const o = globalThis.PKHeXCheck ? PKHeXCheck.openSave() : null;
  if (!o) return `${hero}<div class="card" data-ms-quick><p>Open a save first. The tracker reads Red/Blue/Yellow through Black 2/White 2.</p><button class="btn primary" type="button" onclick="HomeGallery.load()">Load a save</button></div>`;
  if (o.unsupported) return `${hero}<div class="card"><p>${E(o.unsupported)} The Nuzlocke tracker needs PKHeX to read where each Pokémon was caught.</p></div>`;
  const s = settings(o.name), r = ui.result && ui.save === o.name ? ui.result : null;
  const rules = `<div class="row g3-inline">${RULES.map(([k, t]) => `<label class="nz-rule"><input type="checkbox" ${s[k] ? 'checked' : ''} onchange="NuzlockePage.rule('${k}', this.checked)"> ${E(t)}</label>`).join('')}<label>Graveyard box <select onchange="NuzlockePage.rule('grave', Number(this.value))"><option value="0">None</option>${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}" ${s.grave === i + 1 ? 'selected' : ''}>Box ${i + 1}</option>`).join('')}</select></label></div>`;
  const head = `<div class="card"><h3>${E(o.name)}</h3>${rules}<div class="row" style="margin-top:8px"><button class="btn primary" type="button" onclick="NuzlockePage.read()" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Reading…' : r ? 'Read again' : 'Read my run'}</button>${r && r.ok ? '<button class="btn" type="button" onclick="NuzlockePage.copy()">Copy a summary</button>' : ''}</div><p class="muted-note">The first read downloads PKHeX (about 5 MB) into this browser. Nothing is written to your save.</p></div>`;
  if (!r) return hero + head;
  if (!r.ok) return `${hero}${head}<div class="notice warn">PKHeX couldn’t read this save: ${E(r.error || 'unknown error')}</div>`;
  const log = RunLog.get(o.name), a = analyse(r.mons, s, log), gbNoMet = r.mons.length && r.mons.every(m => !m.met);
  const mon = m => `<div class="nz-mon${m.shiny ? ' shiny' : ''}"><b>${E(m.nickname || name(m.species))}</b><small>${E(name(m.species))} · Lv.${m.level}${m.shiny ? ' · ★' : ''}</small><small>${E(m.where)}${m.met ? ' · ' + E(m.met) : ''}</small>${m.why ? `<small class="nz-why">${E(m.why)}</small>` : ''}<button class="nz-mark" type="button" onclick="NuzlockePage.mark('${E(m.where)}', ${m.species})">${m.why === 'marked by you' ? 'Alive after all' : m.why ? '' : 'Mark as fallen'}</button></div>`;
  return `${hero}${head}
   <div class="card"><div class="ft-dex-stats"><div><small>Alive</small><b>${a.alive.length}</b></div><div><small>Fallen</small><b>${a.dead.length}</b></div><div><small>Routes with a catch</small><b>${a.routesKnown}</b></div><div><small>Routes broken</small><b>${a.broken.length}</b></div></div>
   ${a.broken.length ? `<div class="notice warn">More than one counted catch on: ${a.broken.map(x => E(x.loc)).join(', ')}.</div>` : ''}${gbNoMet ? '<p class="muted-note">This game doesn’t record where Pokémon were caught, so routes can’t be told apart. Team and fallen still work.</p>' : ''}</div>
   <div class="card"><h3>Team</h3><div class="nz-grid">${a.alive.filter(m => m.party).map(mon).join('') || '<p class="muted-note">Nobody alive in your party.</p>'}</div></div>
   <div class="card"><h3>Fallen</h3><div class="nz-grid">${a.dead.map(mon).join('') || '<p class="muted-note">Nobody has fallen. Keep it that way.</p>'}</div></div>
   <div class="card"><h3>Routes</h3><div class="pp-list">${a.routes.map(x => `<div class="pp-row"><div class="pp-head">${x.loc === 'Unknown place' ? '<span class="pp-pill pp-unknown">not counted</span>' : `<span class="pp-pill ${x.counted.length > 1 ? 'pp-changed' : 'pp-found'}">${x.counted.length} counted</span>`}<b>${E(x.loc)}</b><small>${x.loc === 'Unknown place' ? `${x.catches.length} Pokémon with no recorded catch place` : x.catches.map(c => `${E(name(c.species))}${c.freeWhy ? ` (${c.freeWhy})` : ''}`).join(', ')}</small></div></div>`).join('')}</div></div>
   ${log.length ? `<div class="card"><h3>Logged while playing</h3><p class="muted-note">From Play’s Live view: each time a party Pokémon fainted or a new one joined. A Pokémon that fainted counts as fallen here even if you healed it before saving.</p><ol class="nz-log">${log.slice().reverse().map(e => `<li><b>${E(e.name)}</b> Lv. ${e.level} ${e.kind}${e.place ? ` · ${E(e.place)}` : ''} <small>${new Date(e.t).toLocaleString()}</small></li>`).join('')}</ol></div>` : ''}
   <div class="card"><h3>In the PC, alive</h3><div class="nz-grid">${a.alive.filter(m => !m.party).map(mon).join('') || '<p class="muted-note">Empty.</p>'}</div></div>`;
 };
 globalThis.NuzlockePage = Object.freeze({
  async read() {
   const o = PKHeXCheck.openSave(); if (!o || o.unsupported) return toast(o ? o.unsupported : 'Open a save first.', true);
   ui.save = o.name; ui.busy = true; UI.render();
   try { ui.result = await PKHeXCheck.check(o.bytes, o.name); } catch (e) { ui.result = { ok: false, error: e.message || String(e) }; }
   ui.busy = false; UI.render();
  },
  rule(k, v) { const o = PKHeXCheck.openSave(); if (!o || o.unsupported) return; const s = settings(o.name); s[k] = v; saveSettings(o.name, s); UI.render(); },
  mark(where, species) { const o = PKHeXCheck.openSave(); if (!o) return; const s = settings(o.name), k = where + '|' + species; if (s.dead[k]) delete s.dead[k]; else s.dead[k] = 1; saveSettings(o.name, s); UI.render(); },
  async copy() {
   const o = PKHeXCheck.openSave(); if (!o || !ui.result || !ui.result.ok) return;
   const a = analyse(ui.result.mons, settings(o.name), RunLog.get(o.name)), line = m => `${m.nickname || name(m.species)} (${name(m.species)} Lv.${m.level}${m.met ? ', ' + m.met : ''})`;
   const text = `Nuzlocke: ${o.name}\nTeam: ${a.alive.filter(m => m.party).map(line).join('; ') || 'none'}\nFallen (${a.dead.length}): ${a.dead.map(line).join('; ') || 'none'}\nRoutes: ${a.routes.length}${a.broken.length ? ` (broken: ${a.broken.map(x => x.loc).join(', ')})` : ''}\n`;
   try { await navigator.clipboard.writeText(text); toast('Copied your run summary.'); } catch { toast('Couldn’t copy. Your browser blocked the clipboard.', true); }
  },
  _analyse: analyse
 });
 const st = document.createElement('style');
 st.textContent = '.nz-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px}.nz-mon{border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:8px}.nz-mon b,.nz-mon small{display:block}.nz-mon small{font-size:11px;color:var(--th-muted)}.nz-mon.shiny{border-color:#ffcb05}.nz-why{color:#ff9a8a!important}.nz-mark{margin-top:4px;font-size:11px;background:transparent;border:1px solid rgba(255,255,255,.2);border-radius:999px;color:inherit;padding:2px 8px;cursor:pointer}.nz-mark:empty{display:none}.nz-rule{font-size:13px}.nz-log{margin:4px 0 0 18px;font-size:13px}.nz-log small{color:var(--th-muted)}';
 document.head.appendChild(st);
})();
