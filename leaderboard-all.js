/* leaderboard-all.js — Battle Power for every game, not only Unbound.
   When no Unbound save is open, the Leaderboard scores the other save you opened most recently (or the one picked
   on the page) from the Transfer Hub's copy of its Pokémon, using the same Battle Power formula as Unbound
   (BattlePowerEngine.scorePokemon; species stats via the Unbound species table, which carries every species).
   Remember, Upload and Export then work for that save. Classification: "Hacker" when the save was built with
   "Keep original levels" (SaveProgress.wasBoosted), otherwise "Vanilla". Never writes save data. */
(() => {
 'use strict';
 if (typeof LeaderboardRuntime === 'undefined' || typeof BattlePowerEngine === 'undefined' || typeof LeaderboardUI === 'undefined') return;
 const GEN = { rb: 1, y: 1, gs: 2, c: 2, ruby: 3, sapphire: 3, emerald: 3, firered: 3, leafgreen: 3, gen3: 3, dp: 4, pt: 4, hgss: 4, bw: 5, b2w2: 5 };
 const genOf = p => { const s = String(p || ''); if (GEN[s]) return GEN[s]; if (/^gen1/.test(s)) return 1; if (/^gen2/.test(s)) return 2; return 0; };
 const sel = { id: '' };
 const extra = new Map(); // archive id -> {badges, champion, boosted}

 function archives() {
  const L = globalThis.Librarian;
  return ((L && L.archives) || []).filter(a => !a.generated && a.profile !== 'unbound' && genOf(a.profile) && (L.records || []).some(r => r.archiveId === a.id));
 }
 function pick() {
  const list = archives();
  if (!list.length) return null;
  let a = list.find(x => x.id === sel.id);
  if (!a && globalThis.Gen3Editor && Gen3Editor.active) a = list.filter(x => x.name === Gen3Editor.name).pop();
  return a || list.slice().sort((x, y) => String(y.importedAt || '').localeCompare(String(x.importedAt || '')))[0];
 }
 function monsOf(a) {
  const g = genOf(a.profile);
  return (Librarian.records || []).filter(r => r.archiveId === a.id && !r.isEgg && !r.isBadEgg).map(r => {
   let level = Number(r.level) || 0;
   if (!level) { try { const rep = r.representations && r.representations[a.profile]; level = SaveProgress.levelOf(g, rep && rep.raw ? { ...r, raw: rep.raw } : r) || 0; } catch {} }
   if (!level && r.exp) { for (let l = 100; l >= 1; l--) { try { if (SaveProgress.expFor(g, r.nationalId, l) <= r.exp) { level = l; break; } } catch { break; } } }
   const ub = Number(r.unboundSpeciesId) || (globalThis.ConverterSpeciesMap ? ConverterSpeciesMap.toUnbound(r.nationalId) : 0) || r.nationalId;
   return { speciesId: ub, species: r.species, nickname: r.nickname, level: Math.max(1, Math.min(100, level || 1)), ivs: r.ivs || {}, evs: r.evs || {}, natureId: Number(r.natureId) || 0,
    abilityIndex: Number(r.abilityIndex) || 0, itemId: Number(r.itemId) || 0, moves: r.moves || [], shiny: !!r.shiny, partySlot: r.source === 'party' ? Number(r.sourceSlot) || 1 : null };
 });
 }
 /* Same aggregate as BattlePowerEngine.scoreState, over a plain list of Pokémon. */
 function score(mons) {
  const M = LEADERBOARD_MODEL, c = BattlePowerEngine.clamp.bind(BattlePowerEngine);
  const scored = mons.map(m => ({ ...BattlePowerEngine.scorePokemon(m), partySlot: m.partySlot, speciesId: m.speciesId, species: m.species, shiny: m.shiny }));
  const roster = scored.reduce((n, m) => n + m.points, 0), party = scored.filter(m => m.partySlot != null), partyPts = party.reduce((n, m) => n + m.points, 0);
  const rf = c(roster / (M.rosterCapacity * M.pokemonPointCeiling), 0, 1), pf = c(partyPts / (M.partyCapacity * M.pokemonPointCeiling), 0, 1);
  const battlePower = Math.min(M.maxBattlePower, Math.round(M.maxBattlePower * c(rf * M.accountWeights.roster + pf * M.accountWeights.party, 0, 1)));
  const tot = { species: 0, level: 0, ivs: 0, evs: 0, nature: 0, ability: 0, moveset: 0, heldItem: 0 };
  for (const m of scored) for (const k of Object.keys(tot)) tot[k] += (m.components ? m.components[k] : 0) * M.weights[k];
  const breakdown = {}; for (const [k, v] of Object.entries(tot)) breakdown[k] = Math.round(M.maxBattlePower * M.accountWeights.roster * (v / M.rosterCapacity));
  breakdown.partyReadiness = Math.round(M.maxBattlePower * M.accountWeights.party * pf);
  const top = scored.slice().sort((a, b) => b.points - a.points);
  return { battlePower, maxBattlePower: M.maxBattlePower, relativePower: Number((battlePower / M.maxBattlePower * 100).toFixed(4)), pokemonCount: scored.length, partyCount: party.length,
   qualifiedPokemon: scored.filter(m => m.points > 0).length, topSixPower: top.slice(0, 6).reduce((n, m) => n + m.points, 0), breakdown, topPokemon: top.slice(0, 6) };
 }
 function loadExtra(a) {
  if (extra.has(a.id)) return;
  extra.set(a.id, null);
  (async () => {
   const full = await Librarian.store.get('archives', a.id), bytes = full && full.bytes ? new Uint8Array(full.bytes) : null;
   let badges = 0, champion = false, boosted = false;
   if (bytes) {
    try { const p = await StoryProgress.read(bytes, a.profile, a.name); if (p) { badges = Number(p.count ?? (p.badges || []).filter(b => b.got).length) || 0; champion = !!(p.champion || p.cleared); } } catch {}
    try { boosted = await SaveProgress.wasBoosted(bytes); } catch {}
   }
   let edited = 0;
   try { if (globalThis.Passport) { await Passport.settle(); edited = (await Passport.hubMons(a)).mons.filter(m => /made|changed/.test(Passport.verdict(Passport.byFp(Passport.fpOf(m))).cls)).length; } } catch {}
   extra.set(a.id, { badges, champion, boosted, edited });
   LeaderboardRuntime.invalidate(); try { if (document.body.dataset.route === 'leaderboard') UI.render(); } catch {}
  })();
 }
 function gen3Source() {
  const G = globalThis.Gen3Editor; if (!G || !G.active || !G._test) return null;
  const T = G._test, C = globalThis.Gen3Compat, mons = T.all().filter(m => m.valid && !m.egg).map(m => {
   const nat = C.internalToNational(m.species) || 0, ub = (globalThis.ConverterSpeciesMap ? ConverterSpeciesMap.toUnbound(nat) : 0) || nat;
   // species: the species' own name (pictures are looked up by it); a nickname would ask for a picture that doesn't exist
   return { speciesId: ub, species: (C.nationalName && C.nationalName(nat)) || m.nickname, nickname: m.nickname, level: m.level, ivs: m.ivs, evs: m.evs, natureId: m.nature, abilityIndex: m.ability, itemId: m.itemId, moves: m.moves, shiny: m.shiny, partySlot: m.where && m.where.party != null ? m.where.party + 1 : null };
  });
  const b = T.badges(), S = T.S, tr = String(G.name).replace(/\.[^.]+$/, '');
  return { id: 'gen3:' + G.name, name: G.name, profile: G.game, profileName: G.label, contentHash: 'gen3:' + G.name + ':' + S.changes.length, mons, badges: b.filter(Boolean).length, champion: false, boosted: false, trainer: tr };
 }
 function editedCount(kind, a) {
  try {
   if (!globalThis.Passport) return 0;
   if (kind !== 'gen3') return (extra.get(a.id) || {}).edited || 0; // worked out with the save's bytes in loadExtra
   return (Passport.current() || { mons: [] }).mons.filter(m => /made|changed/.test(Passport.verdict(m.passport).cls)).length;
  } catch { return 0; }
 }
 function submission() {
  const g3 = gen3Source();
  if (g3 && !sel.id) return build(g3, g3.mons, { badges: g3.badges, champion: g3.champion, boosted: g3.boosted, edited: editedCount('gen3') }, g3.trainer, 0);
  const a = pick(); if (!a) return null;
  loadExtra(a);
  const x = extra.get(a.id) || { badges: 0, champion: false, boosted: false }, first = (Librarian.records || []).find(r => r.archiveId === a.id) || {};
  return build(a, monsOf(a), { ...x, edited: editedCount('hub', a) }, String(a.trainer || a.ot || first.otName || a.name.replace(/\.[^.]+$/, '')).trim() || 'Trainer', Number(first.otid) || 0);
 }
 function build(a, mons, x, trainer, otid) {
  const s = score(mons);
  const progressionSignature = `${a.profile}|${x.badges}|${x.champion ? 1 : 0}|${mons.length}`, cls = x.boosted || x.edited ? { board: 'hacker', label: 'Hacker', eligible: true, reason: x.edited ? `${x.edited} Pokémon in this save were made or changed on this site (see Passports).` : 'Built with "Keep original levels".' } : { board: 'vanilla', label: 'Vanilla', eligible: true, reason: 'No Pokémon in this save were made or changed on this site, and no level boosts are recorded.' };
  const sub = { schema: 'pokemon-program-battlepower-submission', schemaVersion: 1, createdAt: new Date().toISOString(), modelId: LEADERBOARD_MODEL.id, profileName: LeaderboardMemory.profileName() || trainer,
   gameId: 'pokemon-' + a.profile, gameName: a.profileName || a.profile, gameVersion: a.profile, filename: a.name, trainerName: trainer, trainerNormalized: trainer.toUpperCase(), trainerId: otid,
   saveFingerprint: a.contentHash || a.id, progressionSignature, duplicateKey: `${a.profile}|${trainer.toUpperCase()}|${progressionSignature}`, requestedBoard: 'auto', classification: cls,
   integrity: { hard: [], warnings: [], vanilla: [], questRuleCoverage: 0 }, ...s,
   topPokemon: s.topPokemon.map(m => ({ speciesId: m.speciesId, species: m.species, points: m.points, shiny: m.shiny, partySlot: m.partySlot })),
   progression: { badgeCount: x.badges, champion: x.champion }, evidence: { gameId: 'pokemon-' + a.profile, saveFingerprint: a.contentHash || a.id, trainerName: trainer, progressionSignature, progression: { badgeCount: x.badges, champion: x.champion } } };
  return Object.freeze(sub);
 }
 const summary = sub => LeaderboardSubmission.summary(sub);
 const hasUnbound = () => { try { return !!state; } catch { return false; } };

 const cur = LeaderboardRuntime.current.bind(LeaderboardRuntime);
 LeaderboardRuntime.current = function () { if (hasUnbound()) return cur(); const s = submission(); return s ? summary(s) : null; };
 const wrap = (name, fn) => { const orig = LeaderboardUI[name].bind(LeaderboardUI); LeaderboardUI[name] = function (...a) { if (hasUnbound()) return orig(...a); return Promise.resolve().then(fn).catch(e => UI.toast(e.message || String(e), true)); }; };
 const need = () => { const s = submission(); if (!s) throw new Error('Open a save first (any game), then come back here.'); return s; };
 const file = s => `BP-Submission-${s.trainerName.replace(/[^A-Za-z0-9_-]+/g, '_')}-${s.gameId}.json`;
 wrap('rememberCurrent', () => { const s = need(), r = LeaderboardMemory.putSubmission(s); LeaderboardRuntime.invalidate(); UI.render(); UI.toast(`${s.trainerName} (${s.gameName}) remembered for Overall BP${r && r.replaced ? ' • replaced an exact duplicate' : ''}.`); });
 wrap('downloadCurrent', () => { const s = need(); lbDownloadJson(s, file(s)); UI.toast('Battle Power submission exported.'); });
 wrap('uploadCurrent', async () => {
  const s = need(); LeaderboardMemory.putSubmission(s); const url = LeaderboardMemory.inboxUrl();
  if (!url) { lbDownloadJson(s, file(s)); LeaderboardRuntime.invalidate(); UI.render(); UI.toast('No inbox URL configured. Submission remembered and exported locally.'); return; }
  let res = null; try { res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(s) }); } catch {}
  if (!res || !res.ok) { lbDownloadJson(s, file(s)); LeaderboardRuntime.invalidate(); UI.render(); throw new Error(`The submission inbox couldn’t take it (${res ? 'HTTP ' + res.status : 'not reachable'}). Your submission is remembered here and saved as a file instead; check the inbox address under Inbox.`); }
  LeaderboardRuntime.invalidate(); UI.render(); UI.toast(`Uploaded ${lbFmt(s.battlePower)} BP to the submission inbox.`);
 });
 globalThis.LeaderboardAll = { submission, pick: id => { sel.id = String(id || ''); LeaderboardRuntime.invalidate(); UI.render(); }, archives };

 // On the page: enable the three buttons for other games and offer a save picker.
 const main = document.getElementById('main');
 if (main) {
  let q = false;
  new MutationObserver(() => {
   if (q || document.body.dataset.route !== 'leaderboard' || hasUnbound()) return;
   q = true;
   requestAnimationFrame(() => {
    q = false;
    const list = archives(), a = pick();
    if (!a && !gen3Source()) return;
    for (const b of main.querySelectorAll('button')) if (/LeaderboardUI\.(rememberCurrent|uploadCurrent|downloadCurrent)\(/.test(b.getAttribute('onclick') || '')) b.disabled = false;
    if (a && !gen3Source() && !main.querySelector('#lbAllPick')) {
     const box = document.createElement('div');
     box.className = 'card'; box.id = 'lbAllPick';
     box.innerHTML = `<h3>Scoring a ${list.length > 1 ? 'save' : 'save'} from another game</h3><p class="muted-note">Battle Power is worked out from the Pokémon in this save, the same way as for Unbound.</p><select aria-label="Save to score" onchange="LeaderboardAll.pick(this.value)">${list.map(x => `<option value="${String(x.id).replace(/"/g, '&quot;')}" ${x.id === a.id ? 'selected' : ''}>${String(x.name).replace(/[<&"]/g, '')} · ${String(x.profileName || x.profile).replace(/[<&"]/g, '')}</option>`).join('')}</select>`;
     const hero = main.querySelector('.page-hero, .hero, header');
     if (hero && hero.parentNode) hero.parentNode.insertBefore(box, hero.nextSibling); else main.prepend(box);
    }
   });
  }).observe(main, { childList: true, subtree: true });
 }
})();
