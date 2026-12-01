/* App safety net (behaviour fixes that wrap the app; no save-format logic here).
 *  1. Per-game stat rules: before a Transfer Hub output is downloaded, its Pokémon are re-read
 *     with that game's own reader and checked against what the game's format really has.
 *     Rules from PKHeX (PK1/PK2 DVs + stat exp; PK3–PK5 IV 0–31, EV ≤255, total ≤510;
 *     PK6+ EV ≤252; PB7 EVs must be 0; PA8 GVs ≤10). A definite violation blocks the download.
 *  2. Rare Candy: refuse at the start, not after every prompt, while item writes are blocked.
 *  3. Story Progress: don't call flags "verified" when the save failed its integrity checks.
 */
(() => {
 'use strict';
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch { alert(m); } };

 /* ---------- 1. Stat systems per game ---------- */
 const SYSTEMS = {
  gb: { label: 'DVs 0–15 and stat experience 0–65 535 (no IVs or EVs)' },
  g35: { label: 'IVs 0–31, EVs 0–255 each, 510 total', iv: 31, ev: 255, total: 510 },
  g6p: { label: 'IVs 0–31, EVs 0–252 each, 510 total', iv: 31, ev: 252, total: 510 },
  lgpe: { label: 'IVs 0–31, EVs always 0, AVs 0–200', iv: 31, ev: 0, total: 0 },
  pla: { label: 'IVs 0–31, effort levels 0–10 (EVs carried for other games, 252/510)', iv: 31, ev: 252, total: 510 }
 };
 function systemFor(profile) {
  const p = String(profile || '');
  if (p.startsWith('gen1') || p.startsWith('gen2')) return 'gb';
  if (['unbound', 'firered', 'leafgreen', 'ruby', 'sapphire', 'emerald', 'dp', 'pt', 'hgss', 'bw', 'b2w2'].includes(p)) return 'g35';
  if (['xy', 'oras', 'sm', 'usum', 'swsh', 'bdsp', 'sv'].includes(p)) return 'g6p';
  if (p === 'lgpe') return 'lgpe';
  if (p === 'pla') return 'pla';
  return null;
 }

 /* Read every Pokémon in a save with the game's own reader. Returns null if the game has no
    reader that exposes stats (then nothing is claimed either way). */
 async function readMons(bytes, profile) {
  const p = String(profile || ''), all = st => [...(st.party || []), ...(st.boxes || []).flat()].filter(Boolean);
  if (p.startsWith('gen1')) return all(Gen1Inspect.parse(bytes));
  if (p.startsWith('gen2')) return all(Gen2Inspect.parse(bytes));
  if (['unbound', 'firered', 'leafgreen', 'ruby', 'sapphire', 'emerald'].includes(p)) {
   const d = FullTreeConverter.decode(bytes, p, 'check.sav');
   return TransferHub.recordsFromDecoded(d, { id: 'stat-check', profile: p, name: 'check.sav' });
  }
  if (['dp', 'pt', 'hgss'].includes(p)) return all(Gen4Inspect.parse(bytes));
  if (['bw', 'b2w2'].includes(p)) return all(Gen5Inspect.parse(bytes));
  if (['xy', 'oras', 'sm', 'usum'].includes(p)) return all(Gen6Inspect.parse(bytes));
  if (p === 'swsh') return all(await Gen8Inspect.parse(bytes));
  if (p === 'pla') return all(await Gen8aInspect.parse(bytes));
  if (p === 'bdsp') return all(Gen8bInspect.parse(bytes));
  if (p === 'sv') return all(await Gen9Inspect.parse(bytes));
  return null; // e.g. Let's Go: outputs are byte copies of Let's Go records, checked by its own reader
 }

 const num = v => Number.isFinite(Number(v)) ? Number(v) : NaN;
 function checkMon(m, sys) {
  const who = `${m.nickname || m.species || 'Pokémon'}${m.slot ? ` (slot ${m.slot})` : ''}`, bad = [];
  const S = SYSTEMS[sys];
  if (sys === 'gb') {
   const dvs = Object.values(m.dvs || {}).map(num), se = Object.values(m.statExperience || {}).map(num);
   if (dvs.some(v => !(v >= 0 && v <= 15))) bad.push(`${who}: DV outside 0–15`);
   if (se.some(v => !(v >= 0 && v <= 65535))) bad.push(`${who}: stat experience outside 0–65 535`);
   if (m.ivs && Object.keys(m.ivs).length || m.evs && Object.keys(m.evs).length) bad.push(`${who}: has IV/EV data, which this game does not store`);
   return bad;
  }
  const ivs = Object.values(m.ivs || {}).map(num), evs = Object.values(m.evs || {}).map(num);
  if (ivs.length && ivs.some(v => !(v >= 0 && v <= S.iv))) bad.push(`${who}: IV outside 0–${S.iv}`);
  if (evs.length) {
   if (evs.some(v => !(v >= 0 && v <= S.ev))) bad.push(S.ev === 0 ? `${who}: has EVs, which this game does not use` : `${who}: EV above ${S.ev}`);
   const t = evs.reduce((a, b) => a + b, 0);
   if (S.total && t > S.total) bad.push(`${who}: EV total ${t} is above ${S.total}`);
  }
  const gvs = Object.values(m.gvs || m.ganbaru || {}).map(num);
  if (sys === 'pla' && gvs.some(v => !(v >= 0 && v <= 10))) bad.push(`${who}: effort level outside 0–10`);
  return bad;
 }

 /* Every game: species and moves must exist in that game, at least one move, no duplicates.
    Highest national species / move number per game (moves include each game's full move list). */
 const LIMITS = {
  gen1: [151, 165], gen2: [251, 251], unbound: [null, 'unbound'], firered: [null, 354], leafgreen: [null, 354], ruby: [null, 354], sapphire: [null, 354], emerald: [null, 354],
  dp: [493, 467], pt: [493, 467], hgss: [493, 467], bw: [649, 559], b2w2: [649, 559], xy: [721, 621], oras: [721, 621],
  sm: [802, 720], usum: [807, 728], swsh: [898, 826], bdsp: [493, 826], pla: [905, 850], sv: [1025, 919]
 };
 const limitsFor = p => { p = String(p || ''); return LIMITS[p] || (p.startsWith('gen1') ? LIMITS.gen1 : p.startsWith('gen2') ? LIMITS.gen2 : null); };
 function checkIds(m, profile) {
  const lim = limitsFor(profile); if (!lim || m.isEgg) return [];
  const who = `${m.nickname || m.species || 'Pokémon'}${m.slot ? ` (slot ${m.slot})` : ''}`, bad = [];
  const nat = num(m.nationalId);
  if (lim[0] && Number.isFinite(nat) && !(nat >= 1 && nat <= lim[0])) bad.push(`${who}: species #${nat} doesn't exist in this game`);
  if (Array.isArray(m.moves) && m.moves.length) {
   const ids = m.moves.map(x => num(typeof x === 'object' ? (x.id ?? x.move) : x)).filter(Number.isFinite);
   const used = ids.filter(Boolean);
   if (!used.length) bad.push(`${who}: has no moves`);
   if (new Set(used).size !== used.length) bad.push(`${who}: knows the same move twice`);
   const real = lim[1] === 'unbound' ? id => (globalThis.UnboundMovePP?.[id] || 0) > 0 : id => id >= 1 && id <= lim[1];
   for (const id of used) if (!real(id)) bad.push(`${who}: move #${id} doesn't exist in this game`);
  }
  return bad;
 }

 async function checkSave(bytes, profile) {
  const sys = systemFor(profile);
  if (!sys) return { checked: false, reason: 'no stat rules for this game' };
  let mons;
  try { mons = await readMons(bytes, profile); } catch (e) { return { checked: false, ok: false, problems: [`The output could not be re-read: ${e.message || e}`], system: SYSTEMS[sys].label }; }
  if (!mons) return { checked: false, reason: 'this game’s reader does not expose stats', system: SYSTEMS[sys].label };
  const problems = mons.flatMap(m => [...checkMon(m, sys), ...checkIds(m, profile)]);
  return { checked: true, ok: !problems.length, problems, count: mons.length, system: SYSTEMS[sys].label };
 }

 const L = globalThis.Librarian;
 if (L && typeof L.download === 'function') {
  const download = L.download;
  L.download = async function (id, kind = 'save', ...rest) {
   if (kind === 'save') {
    const a = await this.store.get('archives', id);
    if (a?.bytes && a.report && !TESTED_DEST.has(String(a.profile)) && !advanced()) {
     toast(`Download blocked to protect your game: ${a.profileName || a.profile} is "Converter Created, Not Dev Tested". An adult can turn on "Not dev tested games" in Transfer Hub.`, true);
     return;
    }
    if (a?.bytes) {
     const r = await checkSave(new Uint8Array(a.bytes), a.profile);
     if (r.problems?.length) {
      toast(`Download blocked to protect your game: this ${a.profileName || a.profile} file has a problem. ${r.problems.slice(0, 3).join('; ')}${r.problems.length > 3 ? `; and ${r.problems.length - 3} more` : ''}. Nothing was downloaded.`, true);
      return;
     }
    }
   }
   return download.call(this, id, kind, ...rest);
  };
 }

 /* ---------- 1b. Untested destinations stay off unless an adult turns on Advanced mode ----------
    Writing into a game has only been proven with real saves for these games. Everything else is
    built from PKHeX's formats but never checked on a real save, so a child can't use it by accident. */
 const TESTED_DEST = new Set(['unbound', 'ruby', 'sapphire', 'firered', 'leafgreen', 'emerald', 'gen1-int', 'gen2-gs-int', 'gen2-c-int', 'dp', 'pt', 'hgss', 'bw', 'b2w2']);
 const ADV_KEY = 'pssl-advanced-transfers';
 const advanced = () => { try { return localStorage.getItem(ADV_KEY) === '1'; } catch { return false; } };
 if (L && typeof L.prepare === 'function') {
  const prepare = L.prepare;
  L.prepare = async function (destinationId, ...rest) {
   const a = await this.store.get('archives', destinationId);
   if (a && !TESTED_DEST.has(String(a.profile)) && !advanced())
    throw new Error(`Copying into ${a.profileName || a.profile} is "Converter Created, Not Dev Tested", so it's switched off to keep your game safe. An adult can turn on "Not dev tested games" in Transfer Hub.`);
   return prepare.call(this, destinationId, ...rest);
  };
 }
 function advancedCard() {
  const host = document.getElementById('main');
  if (!host || document.body.dataset.route !== 'converter' || host.querySelector('.sg-adv')) return;
  const anchor = host.querySelector('.px-hero, .page-hero, section, .card');
  if (!anchor) return;
  const box = document.createElement('div');
  box.className = 'card sg-adv';
  box.innerHTML = `<label class="sg-adv-row"><input type="checkbox" ${advanced() ? 'checked' : ''}><span><b>Not dev tested games (adults only)</b><small>Copying into Unbound, Ruby, Sapphire, FireRed, LeafGreen, Emerald, the English Red, Blue, Yellow, Gold, Silver and Crystal, and the US Diamond, Pearl, Platinum, HeartGold, SoulSilver, Black, White, Black 2 and White 2 is Functional (checked with real saves). Other games are Converter Created, Not Dev Tested: built from PKHeX's formats but not yet checked in the real game. Turn this on only if you keep a backup of the save you copy into.</small></span></label>`;
  box.querySelector('input').addEventListener('change', e => { try { localStorage.setItem(ADV_KEY, e.target.checked ? '1' : '0'); } catch {} toast(e.target.checked ? 'Not dev tested games are on. Keep a backup of any save you copy into.' : 'Not dev tested games are off.', e.target.checked); });
  anchor.after(box);
 }
 try { const host = document.getElementById('main'); if (host) new MutationObserver(() => advancedCard()).observe(host, { childList: true }); } catch {}

 /* ---------- 2. Rare Candy: say so up front while item writes are blocked ---------- */
 try {
  const begin = GameStrengthFlow.begin;
  GameStrengthFlow.begin = function (...args) {
   try { InventorySafety.assertWritable(); }
   catch (e) { toast(`${e.message || e} Rare Candy uses items from your bag, so it is unavailable for now.`, true); return; }
   return begin.apply(this, args);
  };
 } catch {}

 /* ---------- 3. Story Progress labels follow the save's integrity audit ---------- */
 try {
  const story = Views.story;
  Views.story = function (...args) {
   let html = story.apply(this, args);
   const st = (() => { try { return state; } catch { return null; } })();
   if (st?.audit?.fail) {
    html = html.replace(/VERIFIED CORE/g, 'UNVERIFIED').replace(/VERIFIED FLAG/g, 'UNVERIFIED FLAG')
     .replace('<div class="ft-story-head">', '<div class="notice warn" style="margin-bottom:12px"><b>This save failed its integrity checks.</b> Badge and Champion readings may be wrong until the save passes.</div><div class="ft-story-head">');
   }
   return html;
  };
 } catch {}

 globalThis.AppSafety = Object.freeze({ systemFor, checkSave, checkMon, checkIds, SYSTEMS, TESTED_DEST, advanced });
})();
