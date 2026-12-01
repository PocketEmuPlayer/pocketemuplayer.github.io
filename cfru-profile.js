/* cfru-profile.js — one editor, two CFRU games. Pokémon Unbound and Pokémon Radical Red are both built on the
 * Complete FireRed Upgrade engine: the same unencrypted Pokémon records, the same 25-box PC layout and the same party
 * layout (checked on real Radical Red saves made in the game). What differs is the game data (Radical Red adds and
 * renames Pokémon, moves, abilities and items, and rebalances stats) and the save signature (Radical Red keeps
 * FireRed's 0x08012025). CFRUProfile.use('radicalred' | 'unbound') swaps the editor's tables and the signature before a
 * save is read; save-sniff.js picks the profile from the file.
 * While Radical Red is open, the words "Pokémon Unbound" / "Unbound" on the page read "Pokémon Radical Red", and the
 * pages that depend on Unbound's own story, gyms or bag layout are locked (lock-stickers.js) until they are checked.
 */
(() => {
 'use strict';
 if (typeof SaveEngine === 'undefined' || typeof SPECIES_NAMES === 'undefined') return;
 const dec = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
 const UB = { species: { ...SPECIES_NAMES }, items: { ...ITEM_NAMES }, abilities: { ...ABILITY_NAMES }, forms: { ...FORM_META }, moves: { ...MOVE_NAMES }, growth: UNBOUND_GROWTH, pp: [...(globalThis.UnboundMovePP || [])], sig: SaveEngine.SIGNATURE };
 const swap = (obj, src) => { for (const k of Object.keys(obj)) delete obj[k]; Object.assign(obj, src); };
 let cur = 'unbound', rrCache = null;
 const LIVE = typeof UnboundLiveData !== 'undefined' ? { ensure: UnboundLiveData.ensure } : {};
 /* Radical Red's level-up moves and evolutions, read from its ROM (radicalred-data.js), in the shapes the Unbound
    readers of Learnsets.c / Evolution Table.c produce, so every page that uses them works the same way. */
 const EVO = ['EVO_NONE', 'EVO_FRIENDSHIP', 'EVO_FRIENDSHIP_DAY', 'EVO_FRIENDSHIP_NIGHT', 'EVO_LEVEL', 'EVO_TRADE', 'EVO_TRADE_ITEM', 'EVO_ITEM', 'EVO_LEVEL_ATK_GT_DEF', 'EVO_LEVEL_ATK_EQ_DEF', 'EVO_LEVEL_ATK_LT_DEF', 'EVO_LEVEL_SILCOON', 'EVO_LEVEL_CASCOON', 'EVO_LEVEL_NINJASK', 'EVO_LEVEL_SHEDINJA', 'EVO_BEAUTY', 'EVO_RAINY_FOGGY_OW', 'EVO_MOVE_TYPE', 'EVO_TYPE_IN_PARTY', 'EVO_MAP', 'EVO_MALE_LEVEL', 'EVO_FEMALE_LEVEL', 'EVO_LEVEL_NIGHT', 'EVO_LEVEL_DAY', 'EVO_HOLD_ITEM_NIGHT', 'EVO_HOLD_ITEM_DAY', 'EVO_MOVE', 'EVO_OTHER_PARTY_MON', 'EVO_LEVEL_SPECIFIC_TIME_RANGE', 'EVO_FLAG_SET', 'EVO_CRITICAL_HIT', 'EVO_NATURE_HIGH', 'EVO_NATURE_LOW', 'EVO_DAMAGE_LOCATION', 'EVO_ITEM_LOCATION', 'EVO_LEVEL_HOLD_ITEM', 'EVO_ITEM_HOLD_ITEM', 'EVO_MOVE_MALE', 'EVO_MOVE_FEMALE', 'EVO_ITEM_NIGHT'];
 const TYPES = ['Normal', 'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel', 'Mystery', 'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark', '', '', '', '', '', 'Fairy'];
 const token = (kind, name) => kind + '_' + String(name || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
 function rrLevelData() {
  const R = globalThis.RadicalRedData, learnsets = new Map(), evolutions = new Map();
  const b = dec(R.learnB64 || ''); let o = 0;
  (R.learnCount || []).forEach((n, sp) => {
   const events = [];
   for (let i = 0; i < n; i++, o++) { const id = b[o * 3] | b[o * 3 + 1] << 8, level = b[o * 3 + 2]; if (id && R.moves[id]) events.push({ level, moveId: id, move: R.moves[id], moveToken: token('MOVE', R.moves[id]), pp: R.pp[id] || 0 }); }
   if (events.length) { events.sort((x, y) => x.level - y.level); learnsets.set(sp, { name: R.species[sp], events, source: 'Pokémon Radical Red ROM' }); }
  });
  for (const [from, m, prm, to, ex] of R.evos || []) {
   const method = m === 0xFE ? 'EVO_MEGA' : m === 0xFD ? 'EVO_GIGANTAMAX' : EVO[m]; if (!method || !R.species[to]) continue;
   const param = /ITEM/.test(method) || method === 'EVO_MEGA' || method === 'EVO_GIGANTAMAX' || method === 'EVO_TRADE_ITEM' ? token('ITEM', R.items[prm]) : /^EVO_MOVE(_MALE|_FEMALE)?$/.test(method) ? token('MOVE', R.moves[prm]) : method === 'EVO_OTHER_PARTY_MON' ? token('SPECIES', R.species[prm]) : method === 'EVO_MOVE_TYPE' ? (TYPES[prm] || String(prm)) : String(prm);
   const extra = method === 'EVO_LEVEL_HOLD_ITEM' || method === 'EVO_ITEM_HOLD_ITEM' ? token('ITEM', R.items[ex]) : '';
   if (!evolutions.has(from)) evolutions.set(from, []);
   evolutions.get(from).push({ method, param, toSpeciesId: to, to: R.species[to], extra });
  }
  return { learnsets, evolutions };
 }
 function liveData(name) {
  if (typeof UnboundLiveData === 'undefined') return;
  const L = UnboundLiveData;
  L.learnsets.clear(); L.evolutions.clear(); L.promise = null; L.error = '';
  if (name === 'radicalred') {
   const d = rr().level || (rr().level = rrLevelData());
   for (const [k, v] of d.learnsets) L.learnsets.set(k, v);
   for (const [k, v] of d.evolutions) L.evolutions.set(k, v);
   L.status = 'ready';
   L.ensure = async function () { return true; };
  } else { L.status = 'idle'; if (LIVE.ensure) L.ensure = LIVE.ensure; }
 }
 function rr() {
  const R = globalThis.RadicalRedData; if (!R) throw new Error('Radical Red data isn’t loaded.');
  if (!rrCache) rrCache = { species: R.species, items: R.items, abilities: R.abilities, forms: R.forms, moves: R.moves, growth: R.growth, pp: R.pp, sig: 0x08012025, stats: dec(R.statsB64), abil: dec(R.abilityMetaB64) };
  return rrCache;
 }
 function use(name) {
  name = name === 'radicalred' ? 'radicalred' : 'unbound';
  if (name === cur) return;
  const d = name === 'radicalred' ? rr() : { ...UB, stats: null, abil: null };
  swap(SPECIES_NAMES, d.species); swap(ITEM_NAMES, d.items); swap(ABILITY_NAMES, d.abilities); swap(FORM_META, d.forms); swap(MOVE_NAMES, d.moves);
  try { const set = UNBOUND_ITEMS_POCKET; if (!UB.pocketSet) UB.pocketSet = [...set]; set.clear(); for (const id of name === 'radicalred' ? Object.keys(d.items).map(Number).filter(i => i && d.items[i] && d.items[i] !== '????????') : UB.pocketSet) set.add(id); } catch {}
  UNBOUND_GROWTH = d.growth; UNBOUND_STATS_CACHE = d.stats; UNBOUND_ABIL_CACHE = d.abil;
  const pp = globalThis.UnboundMovePP; if (pp) { pp.length = 0; pp.push(...d.pp); }
  SaveEngine.SIGNATURE = d.sig;
  globalThis.CFRU_EXP = name === 'radicalred' ? (globalThis.RadicalRedData.exp || null) : null;
  // Learnsets and evolutions: Unbound's come from its source files online, Radical Red's from its ROM data.
  try { liveData(name); } catch {}
  try { if (typeof LevelEventIndex !== 'undefined') { LevelEventIndex.speciesByToken.clear(); LevelEventIndex.moveByToken.clear(); } } catch {}
  cur = name;
  document.documentElement.dataset.cfru = name;
  relabel();
 }
 /* Page text: "Pokémon Unbound" -> "Pokémon Radical Red" while Radical Red is open (text only, never inputs). */
 const WORDS = [[/Pokémon Unbound/g, 'Pokémon Radical Red'], [/\bUnbound\b/g, 'Radical Red']];
 function relabel(root) {
  if (cur !== 'radicalred') return;
  for (const host of root ? [root] : [document.getElementById('main'), document.querySelector('header'), document.getElementById('nav')]) {
   if (!host) continue;
   const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
   for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement && n.parentElement.closest('textarea,script,style')) continue; let t = n.nodeValue; if (!/Unbound/.test(t)) continue; for (const [re, to] of WORDS) t = t.replace(re, to); n.nodeValue = t; }
  }
 }
 new MutationObserver(() => { if (cur === 'radicalred') { relabel(); bagText(); } }).observe(document.body, { childList: true, subtree: true });
 /* The bag page and its Add Item box describe Unbound's 94-slot Items pocket; for Radical Red every pocket is shown. */
 function bagText() {
  const m = document.querySelector('#modalBody #ftItemId'); const n = m && m.parentElement.querySelector('small.muted-note');
  if (n && /Items-pocket items only/.test(n.textContent)) n.textContent = 'Any item: it goes into its own bag pocket (Items, Key Items, Poké Balls, TMs & HMs or Berries). Setting 0 removes it.';
 }
 try {
  const inv = Views.inventory;
  Views.inventory = function (...a) {
   let h = inv.apply(this, a);
   if (cur !== 'radicalred') return h;
   const rows = (() => { try { return bagRows(state) || []; } catch { return []; } })();
   h = h.replace(/This page edits the Items pocket \(94 slots, up to 999 each\)\. Poké Balls, TMs, Berries and Key Items live in other pockets and are not shown here\./, 'This page edits every bag pocket: Items (450 slots), Key Items (75), Poké Balls (50), TMs &amp; HMs (128) and Berries (75), up to 999 each. A new item goes into its own pocket.');
   return h.replace(/#(\d+) • stack (\d+)/g, (all, id, n) => { const r = rows[Number(n) - 1]; return r ? `#${id} • ${r.pocketName}` : all; });
  };
 } catch {}
 /* Every reader goes through SaveEngine.parse (editor, save switcher, session restore, checks): it picks the profile
    from the file itself, then, once the current task is done, lines the profile back up with the save the editor holds. */
 const profileOf = bytes => { try { const f = SaveSniff.identify(bytes).family; return f === 'radicalred' ? 'radicalred' : f === 'unbound' ? 'unbound' : ''; } catch { return ''; } };
 const parse = SaveEngine.parse.bind(SaveEngine);
 SaveEngine.parse = function (bytes, ...rest) {
  const p = profileOf(bytes); if (p) use(p);
  try { return parse(bytes, ...rest); }
  finally { setTimeout(() => { try { if (typeof state !== 'undefined' && state && state.raw) { const q = profileOf(state.raw); if (q) use(q); } } catch {} }, 0); }
 };
 /* Radical Red's bag (found by saving marked items in the game): the Items pocket (450 slots) starts in save section 13
    at 0xAD8 and runs on into sector 30, which also holds Key Items (75), Poké Balls (50), TMs & HMs (128) and Berries (75).
    Each slot is u16 item + u16 quantity, not scrambled. Sector 30 is a single copy with no checksum (the PC boxes use
    its tail from 0xB0C). The item's own pocket number in the ROM (1-5) says which pocket it belongs in. */
 const BAG = [
  { pocket: 1, name: 'Items', parts: [[13, 0xAD8, 326], [30, 0, 124]] },
  { pocket: 2, name: 'Key Items', parts: [[30, 0x1F0, 75]] },
  { pocket: 3, name: 'Poké Balls', parts: [[30, 0x31C, 50]] },
  { pocket: 4, name: 'TMs & HMs', parts: [[30, 0x3E4, 128]] },
  { pocket: 5, name: 'Berries', parts: [[30, 0x5E4, 75]] }
 ];
 function bagRows(st) {
  if (cur !== 'radicalred' || !st || !st.raw) return null;
  const s13 = SaveEngine.activeSection(st, 13); if (!s13 || st.raw.length < 31 * 0x1000) return [];
  const out = []; let slot = 0;
  for (const p of BAG) for (const [sec, off, n] of p.parts) {
   const base = sec === 13 ? s13.offset : sec * 0x1000;
   for (let i = 0; i < n; i++) { const o = base + off + i * 4; out.push({ slot: slot++, id: st.raw[o] | st.raw[o + 1] << 8, qty: st.raw[o + 2] | st.raw[o + 3] << 8, offset: o, pocket: p.pocket, pocketName: p.name }); }
  }
  return out;
 }
 const pocketOf = id => { const R = globalThis.RadicalRedData; return R && R.pockets ? Number(R.pockets[id]) || 1 : 1; };
 /* Whether an empty bag slot may take this item (Unbound: any slot of its Items pocket). */
 const bagSlotFits = (row, id) => cur !== 'radicalred' || !row.pocket || row.pocket === pocketOf(id);
 /* Radical Red is set in Kanto: FireRed's badge flags (0x820-0x827, pret pokefirered) under FireRed's gym names. */
 const KANTO = Object.freeze(['Boulder', 'Cascade', 'Thunder', 'Rainbow', 'Soul', 'Marsh', 'Volcano', 'Earth'].map((n, i) => Object.freeze({ name: n + ' Badge', gym: ['Pewter', 'Cerulean', 'Vermilion', 'Celadon', 'Fuchsia', 'Saffron', 'Cinnabar', 'Viridian'][i] + ' Gym', flag: 0x820 + i, through: i + 1 })));
 const badges = () => (cur === 'radicalred' ? KANTO : null);
 /* Card Import works in Unbound's numbers; Radical Red numbers some species and moves its own way (it replaced some
    moves), so an Unbound species or move is matched to Radical Red's by name. 0 = Radical Red has no such thing. */
 const NAMEIDX = {};
 const nm = v => String(v || '').toLowerCase().replace(/\s*\(#\d+\)\s*$/, '').replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, '');
 function fromUnbound(kind, ubId) {
  const R = globalThis.RadicalRedData; if (!R || !ubId) return 0;
  const src = kind === 'species' ? R.species : R.moves, ub = kind === 'species' ? UB.species : UB.moves;
  if (!NAMEIDX[kind]) { const m = new Map(); for (const [id, n] of Object.entries(src)) { const k = nm(n); if (k && !m.has(k)) m.set(k, Number(id)); } NAMEIDX[kind] = m; }
  return NAMEIDX[kind].get(nm(ub[ubId])) || 0;
 }
 globalThis.CFRUProfile = Object.freeze({ fromUnbound, badges, use, get current() { return cur; }, label: () => (cur === 'radicalred' ? 'Pokémon Radical Red' : 'Pokémon Unbound'), bagRows, bagSlotFits, pocketOf, BAG });
})();
