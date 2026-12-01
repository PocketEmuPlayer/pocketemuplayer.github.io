/* Battle Lab: plan for the next gym.
 * Reads which badges the save has, picks the next gym, and ranks every party and PC Pokémon
 * against that leader's team using move types, same-type bonus, resistances and level.
 * Type data comes from battle-data.js; gym teams are in UNBOUND_GYMS below. Read-only: changes
 * are made in Party, Training or PC Boxes. */
(() => {
 'use strict';
 const BD = globalThis.BattleData;
 const N = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/♂/g, 'm').replace(/♀/g, 'f').toLowerCase().replace(/[^a-z0-9]/g, '');
 const E = typeof esc === 'function' ? esc : s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

 /* ---------- Gym data (filled from the research step) ---------- */
 const UNBOUND_GYMS = globalThis.UNBOUND_GYMS || [];

 /* ---------- Type helpers ---------- */
 function speciesTypes(name) {
  if (!name) return [];
  let s = String(name).replace(/\s*\(#\d+\)\s*$/, '');
  const regional = s.match(/^(Alolan|Galarian|Hisuian|Paldean|Mega)\s+(.+)$/i);
  const tries = [];
  if (regional) tries.push(N(regional[2]) + { alolan: 'alola', galarian: 'galar', hisuian: 'hisui', paldean: 'paldea', mega: 'mega' }[regional[1].toLowerCase()], N(regional[2]));
  tries.push(N(s));
  for (const t of tries) if (BD.species[t]) return BD.species[t];
  return [];
 }
 const monTypes = m => { const t = speciesTypes(m.species); return t.length ? t : (BattleAdvisor.types(m) || []); };
 function moveInfo(nameOrId) {
  const name = typeof nameOrId === 'number' ? moveName(nameOrId) : nameOrId;
  const n = N(name);
  const d = BD.moves[n] || BD.moves[BD.alias[n]];
  return d ? { name, type: d[0], cat: d[1], bp: d[2] } : null;
 }
 let RULES = {};
 const eff = (atk, defTypes) => {
  let x = defTypes.reduce((v, d) => {
   let e = (BD.eff[atk] || {})[d] ?? 1;
   if (RULES.inverse) e = e === 0 ? 2 : e === 2 ? 0.5 : e === 0.5 ? 2 : e;
   return v * e;
  }, 1);
  if (RULES.levitate && atk === 'Ground' && defTypes.some(t => t === 'Electric' || t === 'Steel')) x = 0;
  return x;
 };
 /* Polder Gym: a Pokémon takes the types of its first two moves. */
 const ruleTypes = (types, moves) => {
  if (!RULES.moveTypes || !moves || !moves.length) return types;
  const t = [...new Set(moves.slice(0, 2).map(m => (typeof m === 'object' ? m : moveInfo(m))?.type).filter(Boolean))];
  return t.length ? t : types;
 };
 const damaging = mi => mi && mi.cat !== 'S' && (mi.bp > 0 || mi.bp === undefined);

 /* Best hit from attacker (types + move list) onto defender types. Returns {mult, move}. */
 function bestHit(atkTypes, moves, defTypes) {
  let best = { mult: 0, move: null, raw: 0 };
  const list = (moves || []).map(m => (typeof m === 'object' ? m : moveInfo(m))).filter(damaging);
  if (!list.length) for (const t of atkTypes) list.push({ name: `${t}-type attack`, type: t, cat: 'P', bp: 70, guess: true });
  for (const mi of list) {
   const e = eff(mi.type, defTypes);
   const stab = atkTypes.includes(mi.type) ? 1.5 : 1;
   const power = mi.bp >= 60 || mi.guess ? 1 : 0.7;
   const v = e * stab * power;
   if (v > best.mult) best = { mult: v, move: mi, raw: e };
  }
  return best;
 }

 /* Score one of our Pokémon against a gym team. */
 function rate(m, gym, team) {
  const myMoves = (m.moves || []).filter(Boolean).map(id => moveInfo(Number(id))).filter(Boolean)
   .filter(mi => !(gym.disableTypes || []).includes(mi.type));
  const myTypes = ruleTypes(monTypes(m), myMoves);
  const cap = gym.levelCap || Math.max(...team.map(e => e.level || 0));
  let off = 0, def = 0;
  const beats = [], fears = [];
  for (const e of team) {
   const et = ruleTypes(e.types && e.types.length ? e.types : speciesTypes(e.species), e.moves);
   const hit = bestHit(myTypes, myMoves, et);
   const threat = bestHit(et, e.moves || [], myTypes);
   off += Math.min(hit.mult, 6);
   def += threat.mult;
   if (hit.raw >= 2 && hit.move && !hit.move.guess) beats.push({ foe: e.species, move: hit.move.name });
   if (threat.raw >= 2) fears.push({ foe: e.species, move: threat.move && !threat.move.guess ? threat.move.name : `${threat.move?.type || ''} moves` });
  }
  off /= team.length; def /= team.length;
  // Being under-levelled matters a lot: every 6 levels below the cap costs about one "super-effective hit".
  const lv = Math.max(-6, Math.min(0.6, ((m.level || 1) - cap) / 6));
  const stat = Math.min(1.2, BattleAdvisor.score(m) / 600);
  const score = off * 1.0 - def * 0.6 + lv + stat * 0.3;
  return { m, types: myTypes, score, off, def, beats, fears };
 }

 /* ---------- Which gym is next ---------- */
 function badgeInfo() {
  try { const p = StoryService.progress(state); return { count: p.count, got: p.badges.map(b => b.got) }; } catch { return { count: 0, got: [] }; }
 }
 const LS_GYM = 'pssl-battle-gym', LS_DIFF = 'pssl-battle-difficulty';
 const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
 const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

 globalThis.ftBattleTab = 'gym';
 globalThis.BattleLab2 = {
  pickGym(i) { put(LS_GYM, String(i)); UI.render(); },
  pickDiff(d) { put(LS_DIFF, d); UI.render(); },
  rate, speciesTypes, moveInfo, eff
 };

 const typeChip = t => `<span class="bl-type t-${E(String(t).toLowerCase())}">${E(t)}</span>`;
 const where = m => state.party.some(p => ftMonKey(p) === ftMonKey(m)) ? 'In your party' : ftLocation(m);
 const speciesIdOf = name => { try { return UnboundLiveData.speciesId(String(name).replace(/\s*\(#\d+\)\s*$/, '')) || 0; } catch { return 0; } };

 function gymPane() {
  if (!UNBOUND_GYMS.length) return '<div class="card"><div class="notice warn">Gym data is not loaded.</div></div>';
  const b = badgeInfo();
  const nextIdx = Math.min(b.got.findIndex(x => !x) === -1 ? UNBOUND_GYMS.length - 1 : b.got.findIndex(x => !x), UNBOUND_GYMS.length - 1);
  const chosen = Number(get(LS_GYM, ''));
  const gi = Number.isInteger(chosen) && chosen >= 0 && chosen < UNBOUND_GYMS.length && get(LS_GYM, '') !== '' ? chosen : nextIdx;
  const gym = UNBOUND_GYMS[gi];
  const diffs = Object.keys(gym.teams || {});
  const diff = diffs.includes(get(LS_DIFF, '')) ? get(LS_DIFF, '') : (diffs.includes('Expert') ? 'Expert' : diffs[0]);
  const team = (gym.teams && gym.teams[diff]) || [];
  RULES = { inverse: !!gym.inverse, levitate: !!gym.levitate, moveTypes: !!gym.moveTypes };
  const all = PerfectdexEngine.all(state).filter(m => !m.isEgg && m.speciesId);
  const seen = new Set();
  const rated = all.filter(m => { const k = ftMonKey(m); if (seen.has(k)) return false; seen.add(k); return true; }).map(m => rate(m, gym, team)).sort((x, y) => y.score - x.score);
  const best = rated.slice(0, 6);
  const partyRated = state.party.map(p => rated.find(r => ftMonKey(r.m) === ftMonKey(p))).filter(Boolean);
  const bestKeys = new Set(best.map(r => ftMonKey(r.m)));
  const verdict = r => r.score >= best[best.length - 1].score ? ['strong', 'Great pick'] : r.fears.length > r.beats.length ? ['risky', 'Risky'] : ['ok', 'Usable'];

  const gymSel = `<select class="bl-select" aria-label="Gym" onchange="BattleLab2.pickGym(this.value)">${UNBOUND_GYMS.map((g, i) => `<option value="${i}" ${i === gi ? 'selected' : ''}>${i + 1}. ${E(g.leader)} · ${E(g.gym)}${b.got[i] ? ' (beaten)' : i === nextIdx ? ' (next)' : ''}</option>`).join('')}</select>`;
  const diffSel = diffs.length > 1 ? `<select class="bl-select" aria-label="Difficulty" onchange="BattleLab2.pickDiff(this.value)">${diffs.map(d => `<option ${d === diff ? 'selected' : ''}>${E(d)}</option>`).join('')}</select>` : (diff ? `<span class="pill">${E(diff)}</span>` : '');
  const foe = e => { const id = speciesIdOf(e.species); const t = e.types && e.types.length ? e.types : speciesTypes(e.species); return `<div class="bl-foe">${id ? pcSmallSprite({ speciesId: id, species: e.species }) : ''}<span><b>${E(e.species)}</b><small>Lv.${E(e.level ?? '?')}</small><span class="bl-types">${t.map(typeChip).join('')}</span></span></div>`; };
  const card = r => { const [cls, label] = verdict(r); return `<div class="bl-pick ${cls}"><div class="bl-pick-head">${pcSmallSprite(r.m)}<span><b>${E(r.m.nickname)}</b><small>Lv.${r.m.level} · ${E(where(r.m))}</small><span class="bl-types">${r.types.map(typeChip).join('')}</span></span></div>${r.beats.length ? `<p class="bl-good">Hits hard: ${r.beats.slice(0, 3).map(x => `${E(x.foe)} <i>(${E(x.move)})</i>`).join(', ')}</p>` : '<p class="bl-mid">No super-effective moves against this team.</p>'}${r.fears.length ? `<p class="bl-bad">Watch out: ${r.fears.slice(0, 3).map(x => E(x.foe)).join(', ')}</p>` : '<p class="bl-good">Not weak to this team.</p>'}</div>`; };
  const partyRow = r => { const [cls, label] = verdict(r); return `<div class="bl-prow"><span class="bl-verdict ${cls}">${label}</span>${pcSmallSprite(r.m)}<b>${E(r.m.nickname)}</b><small>Lv.${r.m.level}</small><small class="bl-pnote">${r.beats.length ? `beats ${r.beats.length} of ${team.length}` : 'no super-effective hits'}${r.fears.length ? ` · weak to ${r.fears.length}` : ''}</small></div>`; };
  const swapIns = best.filter(r => !state.party.some(p => ftMonKey(p) === ftMonKey(r.m)));

  return `<div class="card bl-gym">
   <div class="bl-gym-head"><div><span class="px-section-label">${b.count >= UNBOUND_GYMS.length ? 'All badges earned' : `Next gym · badge ${gi + 1} of ${UNBOUND_GYMS.length}`}</span><h2>${E(gym.leader)} <small>${E(gym.gym)}${gym.city ? ' · ' + E(gym.city) : ''}</small></h2><div class="bl-types">${(gym.types || []).map(typeChip).join('')}${gym.levelCap ? `<span class="pill">Level cap ${gym.levelCap}</span>` : ''}</div>${gym.quirks ? `<p class="bl-quirk">${E(gym.quirks)}</p>` : ''}</div><div class="bl-gym-controls">${gymSel}${diffSel}</div></div>
   <div class="bl-foes">${team.map(foe).join('') || '<div class="muted-note">No team data for this gym yet.</div>'}</div>
  </div>
  <div class="bl-two">
   <section class="card"><h3>Bring these six</h3><p class="muted-note">Best matchups from your party and PC against ${E(gym.leader)}'s team.</p><div class="bl-picks">${best.map(card).join('')}</div>${swapIns.length ? `<div class="notice bl-swapnote">${swapIns.length} of these ${swapIns.length === 1 ? 'is' : 'are'} in your PC: ${swapIns.map(r => `<b>${E(r.m.nickname)}</b> (${E(ftLocation(r.m))})`).join(', ')}. <button class="btn" type="button" onclick="UI.go('party')">Change party</button></div>` : '<div class="notice bl-swapnote">Your current party already is the best six for this gym.</div>'}</section>
   <section class="card"><h3>Your party against this gym</h3>${partyRated.map(partyRow).join('')}</section>
  </div>`;
 }

 /* ---------- View ---------- */
 const key = m => (m ? ftMonKey(m) : '');
 function inspector(m) {
  if (!m) return '<div class="muted-note">No Pokémon selected.</div>';
  const st = PartyStats.calculate(m.speciesId, m.level, m.ivs, m.evs, m.natureId), ty = monTypes(m), wk = BattleAdvisor.weaknesses(m);
  return `<div class="party-inspector-head">${spriteHTML(m)}<div><div class="party-inspector-name">${E(m.nickname)}</div><div class="party-inspector-sub">${E(m.species)} · Lv.${m.level} · ${E(BattleAdvisor.role(m))} · ${E(where(m))}</div><div class="bl-types">${ty.map(typeChip).join('')}</div></div></div><div class="party-stat-strip">${STAT_KEYS.map(k => `<div class="party-stat-mini"><small>${k}</small><b>${st?.[k] ?? '–'}</b></div>`).join('')}</div><div class="ft-battle-notes"><div><small>Weak to</small><b>${wk.length ? wk.map(E).join(' · ') : 'No bundled type match'}</b></div><div><small>Moves</small><b>${m.moves.map(moveName).map(E).join(' / ')}</b></div></div>`;
 }
 function otherPane(tab, a, pick) {
  const select = (m, t) => `ftBattleSelectedPid='${key(m)}';${t ? `ftBattleTab='${t}';` : ''}UI.render()`;
  const row = (x, extra, t) => `<button type="button" class="bl-row${key(pick) === key(x.m) ? ' on' : ''}" onclick="${select(x.m, t)}">${extra || ''}${pcSmallSprite(x.m)}<span class="bl-name"><b>${E(x.m.nickname)}</b><small>`;
  if (tab === 'team') return `<div class="bl-grid"><div class="card bl-list"><h3>Your party</h3>${a.party.map(x => row(x) + `${E(x.m.species)} · Lv.${x.m.level}</small></span><i class="bl-tag">${E(x.role)}</i></button>`).join('')}</div><div class="card">${inspector(pick)}</div></div>`;
  if (tab === 'weak') {
   const counts = {}; a.party.forEach(x => x.weak.forEach(t => (counts[t] = (counts[t] || 0) + 1)));
   const ranked = Object.entries(counts).sort((p, q) => q[1] - p[1]);
   return `<div class="card"><h3>Types that hit the most party members</h3><div class="bl-weak-sum">${ranked.map(([t, n]) => `<span class="bl-weak${n >= 3 ? ' hot' : n === 2 ? ' warm' : ''}"><b>${E(t)}</b> × ${n}</span>`).join('') || '<span class="muted-note">No bundled type data for this party.</span>'}</div></div><div class="card bl-list"><h3>Each party member</h3>${a.party.map(x => row(x, '', 'team') + `${E(x.types.join(' / ') || 'Types unknown')}</small></span><span class="bl-weak-list">${x.weak.map(t => `<i class="${(counts[t] || 0) >= 3 ? 'hot' : ''}">${E(t)}</i>`).join('') || '<i>none</i>'}</span></button>`).join('')}</div>`;
  }
  const cands = a.candidates.slice(0, 10), weakest = a.party.slice().sort((p, q) => p.score - q.score)[0], pickInPC = pick && !state.party.some(p => key(p) === key(pick));
  return `<div class="bl-grid"><div class="card bl-list"><h3>Strongest in your PC</h3>${cands.map((x, i) => row(x, `<span class="bl-rank">#${i + 1}</span>`) + `${E(ftLocation(x.m))} · ${E(x.role)}</small></span><span class="bl-score">${x.score}</span></button>`).join('') || '<div class="muted-note">No PC candidates found.</div>'}</div><div class="card">${inspector(pickInPC ? pick : cands[0]?.m)}${weakest ? `<div class="notice bl-compare">Your lowest stat total in the party is <b>${E(weakest.m.nickname)}</b> (${weakest.score}).${pickInPC ? ` ${E(pick.nickname)} has ${BattleAdvisor.score(pick)}.` : ''} Make the swap in Change party or PC Boxes.</div>` : ''}</div></div>`;
 }

 Views.battle = function () {
  if (!state) return UI.noSave('Battle Lab');
  const a = BattleAdvisor.analyze(state), all = PerfectdexEngine.all(state);
  const pick = all.find(m => ftMonKey(m) === ftBattleSelectedPid) || state.party[0] || all[0];
  const partyPick = pick && state.party.find(p => key(p) === key(pick));
  const hasGyms = UNBOUND_GYMS.length > 0;
  const tab = ['gym', 'team', 'weak', 'swap'].includes(ftBattleTab) ? (ftBattleTab === 'gym' && !hasGyms ? 'team' : ftBattleTab) : 'gym';
  const tabs = [['gym', '★', 'Next gym', 'Who to bring and why'], ['team', '1', 'Inspect the team', 'Stats, role and moves'], ['weak', '2', 'Weak spots', 'Types that hit your team hardest'], ['swap', '3', 'Strongest in PC', 'Best Pokémon waiting in boxes']].filter(t => t[0] !== 'gym' || hasGyms);
  const top = `<div class="card bl-top"><div class="bl-tabs four" role="tablist" aria-label="Battle Lab">${tabs.map(([k, n, t, d]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="bl-tab${k === tab ? ' on' : ''}" onclick="ftBattleTab='${k}';UI.render()"><span class="bl-num">${n}</span><span><b>${t}</b><small>${d}</small></span></button>`).join('')}</div><div class="bl-actions-btns">${partyPick && tab !== 'gym' ? `<button class="btn primary" type="button" onclick="UI.editParty(${partyPick.slot})">Edit ${E(partyPick.nickname)}: moves, item, stats</button>` : ''}<button class="btn" type="button" onclick="UI.go('party')">Change party</button><button class="btn" type="button" onclick="UI.go('strength')">Train</button><button class="btn" type="button" onclick="UI.go('boxes')">PC Boxes</button></div></div>`;
  const pane = tab === 'gym' ? gymPane() : otherPane(tab, a, pick);
  return `${pageHero('battle', 'Battle Lab', 'Plan for your next gym: see the leader\'s team and which of your Pokémon match up best. Read-only; changes happen in Party, Training or PC Boxes.', '<span class="pill verified">NO WRITE</span>')}${top}${pane}${UpdateHistory.render('battle')}`;
 };
})();
