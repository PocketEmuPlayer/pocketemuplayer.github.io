/* Story progress for every game (read only).
 * Reads badges and "game cleared / Hall of Fame" status for each save in this browser
 * (the Save Files shelf and every save collected in Transfer Hub) and shows them on the
 * Story Progress page. Never writes save data.
 *
 * Locations come from PKHeX (tag 25.06.09, GPL-3.0; see third-party/), e.g. SAV1Offsets.cs,
 * SAV2Offsets.cs, SAV3RS/E/FRLG.cs, SAV4*.cs, Misc5/6/7.cs, EventWork5/6/7.cs, EventWork7b.cs,
 * Misc8.cs, MyStatus8b.cs, SaveBlockAccessor8LA.cs and SaveBlockAccessor9SV.cs.
 * Where PKHeX only exposes a whole badge byte (Gen 1, Gen 4–6, Sword/Shield) the badges are
 * counted but not named, because the per-badge bit order is not confirmed.
 */
(() => {
 'use strict';
 const doc = document;
 const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const u16 = (a, p) => a[p] | a[p + 1] << 8;
 const u32 = (a, p) => (a[p] | a[p + 1] << 8 | a[p + 2] << 16 | a[p + 3] << 24) >>> 0;
 const bit = (a, p, b) => !!(a[p] >> b & 1);
 const pop = v => { let n = 0; for (; v; v &= v - 1) n++; return n; };
 const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

 /* Confidence shown next to each result. */
 const TESTED = 'tested', PARTIAL = 'partial', UNTESTED = 'untested';
 const CONF = {
  tested: 'Functional',
  partial: 'Functional on new-game saves',
  untested: 'Converter Created, Not Dev Tested'
 };

 /* ---------- Gen III (Ruby/Sapphire/Emerald/FireRed/LeafGreen) ---------- */
 const G3 = {
  frlg: { base: 0xEE0, badge: 0x820, clear: 0x82C, names: ['Boulder', 'Cascade', 'Thunder', 'Rainbow', 'Soul', 'Marsh', 'Volcano', 'Earth'], region: 'Kanto' },
  rs: { base: 0x1220, badge: 0x807, clear: 0x804, names: ['Stone', 'Knuckle', 'Dynamo', 'Heat', 'Balance', 'Feather', 'Mind', 'Rain'], region: 'Hoenn' },
  emerald: { base: 0x1270, badge: 0x867, clear: 0x864, names: ['Stone', 'Knuckle', 'Dynamo', 'Heat', 'Balance', 'Feather', 'Mind', 'Rain'], region: 'Hoenn' }
 };
 /* PKHeX "Large" block = sectors 1–4 of the newest save slot, 0xF80 bytes each. */
 function gen3Large(body) {
  const slots = [0, 14].map(start => {
   const secs = {};
   let idx = -1;
   for (let s = start; s < start + 14; s++) {
    const o = s * 0x1000;
    if (o + 0x1000 > body.length || u32(body, o + 0xff8) !== 0x08012025) continue;
    const id = u16(body, o + 0xff4);
    secs[id] = o;
    if (id === 0) idx = u32(body, o + 0xffc);
   }
   return { secs, idx };
  }).filter(s => [0, 1, 2, 3, 4].every(i => i in s.secs)).sort((a, b) => b.idx - a.idx);
  if (!slots.length) return null;
  const large = new Uint8Array(0xF80 * 4);
  for (let i = 0; i < 4; i++) large.set(body.subarray(slots[0].secs[i + 1], slots[0].secs[i + 1] + 0xF80), i * 0xF80);
  return large;
 }
 function readGen3(bytes, kind, game) {
  const info = SaveSniff.identify(bytes), body = info.raw.length > 0x20000 ? info.raw.subarray(0, 0x20000) : info.raw;
  kind = kind || info.gen3;
  const c = G3[kind];
  if (!c) throw new Error('Could not tell which Gen III game this is.');
  const L = gen3Large(body);
  if (!L) throw new Error('No complete save slot found.');
  const flag = n => bit(L, c.base + (n >> 3), n & 7);
  const badges = c.names.map((name, i) => ({ name: `${name} Badge`, got: flag(c.badge + i) }));
  const conf = PARTIAL; // all five games' saves are read and written in real games (BizHawk); badge flags follow pret
  return { region: c.region, badges, count: badges.filter(b => b.got).length, of: 8, clear: flag(c.clear), clearLabel: 'Entered the Hall of Fame', conf };
 }

 /* ---------- Unbound: the app's own reader (expanded CFRU layout) ---------- */
 function readUnbound(bytes, name) {
  const st = ConverterBoundary.import(bytes.slice(), name);
  const p = StoryService.progress(st);
  const rr = globalThis.CFRUProfile && CFRUProfile.current === 'radicalred';
  return { region: rr ? 'Kanto' : 'Borrius', badges: p.badges.map(b => ({ name: b.name, got: b.got })), count: p.count, of: 8, clear: p.champion, clearLabel: 'Champion flag', conf: TESTED };
 }

 /* ---------- Gen I / II ---------- */
 // Badge names in bit order, so every generation lists which badges it has, not only how many (5-hour loop, round 35).
 const BADGE = {
  kanto: ['Boulder', 'Cascade', 'Thunder', 'Rainbow', 'Soul', 'Marsh', 'Volcano', 'Earth'],
  johto: ['Zephyr', 'Hive', 'Plain', 'Fog', 'Storm', 'Mineral', 'Glacier', 'Rising'],
  sinnoh: ['Coal', 'Forest', 'Cobble', 'Fen', 'Relic', 'Mine', 'Icicle', 'Beacon'],
  bw: ['Trio', 'Basic', 'Insect', 'Bolt', 'Quake', 'Jet', 'Freeze', 'Legend'],
  b2w2: ['Basic', 'Toxic', 'Insect', 'Bolt', 'Quake', 'Jet', 'Legend', 'Wave']
 };
 const named = (set, byte) => BADGE[set].map((n, i) => ({ name: `${n} Badge`, got: !!((byte >> i) & 1) }));
 function readGen1(bytes) {
  const p = Gen1Inspect.profile(bytes);
  if (!p) throw new Error('Not a checksum-valid Gen I save.');
  const v = bytes[p.jp ? 0x25F8 : 0x2602], hof = bytes[p.jp ? 0x2844 : 0x284E];
  return { region: 'Kanto', badges: named('kanto', v), count: pop(v), of: 8, clear: hof > 0, clearLabel: hof > 0 ? `Hall of Fame entered (${hof} time${hof === 1 ? '' : 's'})` : 'Hall of Fame entered', conf: UNTESTED };
 }
 const G2 = { 'gen2-gs-int': [0x23E4, 0x2627], 'gen2-c-int': [0x23E5, 0x2608], 'gen2-gs-jp': [0x23C5, 0x2608], 'gen2-c-jp': [0x23C7, 0x25EA], 'gen2-gs-ko': [0x23DC, 0x25FF] };
 function readGen2(bytes) {
  const p = Gen2Inspect.profile(bytes);
  const at = p && G2[p.id];
  if (!at) throw new Error('Not a checksum-valid Gen II save.');
  return { region: 'Johto', badges: named('johto', bytes[at[0]]), count: pop(bytes[at[0]]), of: 8, extra: `Kanto: ${pop(bytes[at[0] + 1])}/8`, clear: bit(bytes, at[1], 4), clearLabel: 'Elite Four beaten', conf: UNTESTED };
 }

 /* ---------- Gen IV ---------- */
 const G4 = { dp: [0x7E, 0xFDC], pt: [0x82, 0xFEC], hgss: [0x7E, 0x10C4] };
 function readGen4(bytes) {
  const p = Gen4Inspect.profile(bytes), c = p && G4[p.id];
  if (!c) throw new Error('Not a checksum-valid Gen IV save.');
  const g = p.general.base;
  const out = { region: p.id === 'hgss' ? 'Johto' : 'Sinnoh', badges: named(p.id === 'hgss' ? 'johto' : 'sinnoh', bytes[g + c[0]]), count: pop(bytes[g + c[0]]), of: 8, clear: bit(bytes, g + c[1] + (2404 >> 3), 2404 & 7), clearLabel: 'Entered the Hall of Fame', conf: UNTESTED };
  if (p.id === 'hgss') { out.extra = `Kanto: ${pop(bytes[g + 0x83])}/8`; out.of2 = 8; }
  return out;
 }

 /* ---------- Gen V–VII and Let's Go (fixed offsets in the save file) ---------- */
 function readGen5(bytes) {
  const p = Gen5Inspect.profile(bytes);
  if (!p) throw new Error('Not a checksum-valid Gen V save.');
  const b = p.base || 0, bw = p.id === 'bw';
  const hof = u32(bytes, b + (bw ? 0x19464 : 0x1947C));
  const flag = bit(bytes, b + (bw ? 0x204A8 : 0x2038A), 0);
  return { region: 'Unova', badges: named(bw ? 'bw' : 'b2w2', bytes[b + (bw ? 0x21204 : 0x21104)]), count: pop(bytes[b + (bw ? 0x21204 : 0x21104)]), of: 8, clear: flag || hof > 0, clearLabel: hof > 0 ? `Hall of Fame entered (${hof} time${hof === 1 ? '' : 's'})` : 'Entered the Hall of Fame', conf: UNTESTED };
 }
 function readGen67(bytes) {
  const p = Gen6Inspect.profile ? Gen6Inspect.profile(bytes) : null;
  const id = p?.id;
  if (id === 'xy' || id === 'oras') return { region: id === 'xy' ? 'Kalos' : 'Hoenn', count: pop(bytes[0x420C]), of: 8, clear: id === 'xy' ? bit(bytes, 0x14E3A, 0) : bit(bytes, 0x14E44, 0), clearLabel: 'Entered the Hall of Fame', conf: UNTESTED };
  if (id === 'sm' || id === 'usum') {
   const stamps = u32(bytes, id === 'sm' ? 0x4008 : 0x4408);
   const trials = [1, 2, 3, 4].filter(i => stamps >> (4 + i - 1) & 1).length; // Stamp7: island trial completion stamps
   return { region: 'Alola', count: trials, of: 4, unit: 'island trials', note: 'Alola has no badges; this counts island-trial completion stamps.', clear: id === 'sm' ? bit(bytes, 0x2553, 4) : bit(bytes, 0x27CB, 4), clearLabel: 'Alolan Champion', conf: UNTESTED };
  }
  throw new Error('Not a recognised Gen VI or VII save.');
 }
 function readLGPE(bytes) {
  if (!Gen7bInspect.profile(bytes)) throw new Error('Not a recognised Let’s Go save.');
  const names = ['Rock', 'Water', 'Electric', 'Grass', 'Poison', 'Psychic', 'Fire', 'Ground'];
  const badges = names.map((n, i) => ({ name: `${n} gym`, got: bit(bytes, 0x21A0 + ((140 + i) >> 3), (140 + i) & 7) }));
  return { region: 'Kanto', badges, count: badges.filter(b => b.got).length, of: 8, clear: bit(bytes, 0x21B0, 0), clearLabel: 'Main story completed', conf: UNTESTED };
 }

 /* ---------- Switch games ---------- */
 function readBDSP(bytes) {
  if (!Gen8bInspect.profile(bytes)) throw new Error('Not a recognised BDSP save.');
  const n = bytes[0x79BDD];
  return { region: 'Sinnoh', count: Math.min(n, 8), of: 8, clear: bytes[0x79BE0] === 1, clearLabel: 'Game cleared', conf: UNTESTED };
 }
 const boolKey = (blocks, key) => { const b = blocks.get(key); return !b ? null : b.type === 2 ? true : b.type === 1 ? false : null; };
 async function readSwitch(bytes, profile) {
  let blocks;
  try { blocks = await Gen8Inspect.unpack(bytes); } catch { throw new Error(`Not a valid ${GAME[profile] || 'Switch'} save (its integrity hash did not match).`); }
  if (profile === 'swsh') {
   const misc = blocks.get(0x1B882B09)?.data, hof = blocks.get(0xE2F6E456)?.data;
   if (!misc) throw new Error('Badge block not found.');
   const ts = hof && hof.length >= 8 ? u32(hof, 0) + u32(hof, 4) * 2 ** 32 : 0;
   return { region: 'Galar', count: pop(misc[0]), of: 8, clear: hof ? ts > 0 : null, clearLabel: 'Hall of Fame entered', conf: UNTESTED };
  }
  if (profile === 'pla') {
   const nobles = [['Kleavor', 0x96774421], ['Lilligant', 0x3A50000C], ['Arcanine', 0xA5981A37], ['Electrode', 0x6EF3C712], ['Avalugg', 0x424E9F0D]];
   const badges = nobles.map(([n, k]) => ({ name: `Noble ${n} calmed`, got: boolKey(blocks, k) === true }));
   const d = boolKey(blocks, 0x5185ADC0), p = boolKey(blocks, 0x5E5BFD94);
   return { region: 'Hisui', badges, count: badges.filter(b => b.got).length, of: 5, unit: 'nobles', note: 'Hisui has no gym badges; this counts nobles calmed.', clear: d === null && p === null ? null : !!(d || p), clearLabel: 'Final battle won (Origin Dialga or Palkia)', conf: UNTESTED };
  }
  if (profile === 'sv') {
   const gyms = [['Bug', 0x89306FE6], ['Grass', 0xB4C3AFE6], ['Electric', 0x8205ECAD], ['Water', 0xA803FAAD], ['Normal', 0xF90EFD79], ['Ghost', 0xCDA61DED], ['Psychic', 0x3B819021], ['Ice', 0x46B6CB30]];
   const badges = gyms.map(([n, k]) => ({ name: `${n} gym`, got: boolKey(blocks, k) === true }));
   const star = [0x6C29ACC5, 0x71DB2CEB, 0xE1271327, 0x9C6FF7DD, 0x2A3AC89A].filter(k => boolKey(blocks, k) === true).length;
   const titans = [0xEC7361B7, 0x0D0602DE, 0x9C16DA94, 0xA6CDE603, 0xBDAC74B3].filter(k => boolKey(blocks, k) === true).length;
   return { region: 'Paldea', badges, count: badges.filter(b => b.got).length, of: 8, extra: `Team Star ${star}/5 · Titans ${titans}/5`, clear: boolKey(blocks, 0x92CE2CF6), clearLabel: 'Main story completed', conf: UNTESTED };
  }
  throw new Error('Unknown Switch game.');
 }

 /* ---------- Which reader for which save ---------- */
 const GAME = {
  unbound: 'Pokémon Unbound', radicalred: 'Pokémon Radical Red', firered: 'Pokémon FireRed', leafgreen: 'Pokémon LeafGreen', ruby: 'Pokémon Ruby', sapphire: 'Pokémon Sapphire', emerald: 'Pokémon Emerald',
  dp: 'Pokémon Diamond / Pearl', pt: 'Pokémon Platinum', hgss: 'Pokémon HeartGold / SoulSilver', bw: 'Pokémon Black / White', b2w2: 'Pokémon Black 2 / White 2',
  xy: 'Pokémon X / Y', oras: 'Pokémon Omega Ruby / Alpha Sapphire', sm: 'Pokémon Sun / Moon', usum: 'Pokémon Ultra Sun / Ultra Moon', lgpe: 'Pokémon Let’s Go Pikachu / Eevee',
  swsh: 'Pokémon Sword / Shield', bdsp: 'Pokémon Brilliant Diamond / Shining Pearl', pla: 'Pokémon Legends: Arceus', sv: 'Pokémon Scarlet / Violet'
 };
 async function read(bytes, profile, name) {
  const p = String(profile || '');
  if (p === 'unbound' || p === 'radicalred') return readUnbound(bytes, name);
  if (['firered', 'leafgreen'].includes(p)) return readGen3(bytes, 'frlg', p);
  if (['ruby', 'sapphire'].includes(p)) return readGen3(bytes, 'rs', p);
  if (p === 'emerald') return readGen3(bytes, 'emerald', p);
  if (p === 'gen3') return readGen3(bytes, null, '');
  if (p.startsWith('gen1')) return readGen1(bytes);
  if (p.startsWith('gen2')) return readGen2(bytes);
  if (['dp', 'pt', 'hgss'].includes(p)) return readGen4(bytes);
  if (['bw', 'b2w2'].includes(p)) return readGen5(bytes);
  if (['xy', 'oras', 'sm', 'usum'].includes(p)) return readGen67(bytes);
  if (p === 'lgpe') return readLGPE(bytes);
  if (p === 'bdsp') return readBDSP(bytes);
  if (['swsh', 'pla', 'sv'].includes(p)) return readSwitch(bytes, p);
  throw new Error('No story reader for this game yet.');
 }
 function gameName(profile, info) {
  if (GAME[profile]) return GAME[profile];
  if (String(profile).startsWith('gen1')) return 'Pokémon Red / Blue / Yellow';
  if (String(profile).startsWith('gen2-c')) return 'Pokémon Crystal';
  if (String(profile).startsWith('gen2')) return 'Pokémon Gold / Silver';
  if (profile === 'gen3') return info?.gen3 === 'frlg' ? 'Pokémon FireRed or LeafGreen' : info?.gen3 === 'rs' ? 'Pokémon Ruby or Sapphire' : 'Official Gen III game';
  return 'Unknown game';
 }

 /* Every save in this browser, de-duplicated by name: Your saves first (every game, newest version), then older stores. */
 const MS_PROFILE = { frlg: 'gen3', rs: 'ruby', gen1: 'gen1', gen2: 'gen2' };
 async function collect() {
  const out = [], seen = new Set();
  const M = globalThis.MySaves, stemOf = n => M ? M.stem(n).toLowerCase() : String(n).toLowerCase();
  if (M) {
   let mine = [];
   try { mine = (await M.list()).filter(s => !s.deleted && s.save).sort((a, b) => (b.opened || b.updated || 0) - (a.opened || a.updated || 0)); } catch {}
   for (const s of mine) {
    let bytes = null; try { bytes = new Uint8Array(await s.save.arrayBuffer()); } catch {}
    const m = s.meta || {}, p = m.blank ? 'blank' : (['firered', 'leafgreen', 'ruby', 'sapphire'].includes(m.art) ? m.art : MS_PROFILE[m.profile] || m.profile || 'unknown');
    seen.add(stemOf(s.name)); seen.add(stemOf(s.file || ''));
    out.push({ name: s.name, bytes, profile: p, info: null, label: m.game, where: 'Your saves', id: s.id, trainer: m.trainer });
   }
  }
  let shelf = [];
  try { shelf = SaveLibrary.list(); } catch {}
  for (const r of shelf) {
   if (!r.raw || seen.has(stemOf(r.name))) continue;
   seen.add(stemOf(r.name));
   const bytes = fromB64(r.raw), info = SaveSniff.identify(bytes);
   const profile = info.blank ? 'blank' : info.family === 'unbound' ? 'unbound' : info.family === 'radicalred' ? 'radicalred' : info.family === 'vanilla-gen3' ? (info.game || 'gen3') : 'unknown';
   out.push({ name: r.name, bytes, profile, info, where: 'Save Files' });
  }
  const L = globalThis.Librarian;
  for (const a of (L?.archives || [])) {
   if (seen.has(stemOf(a.name))) continue;
   seen.add(stemOf(a.name));
   let bytes = null;
   try { bytes = new Uint8Array((a.bytes ? a : await L.store.get('archives', a.id))?.bytes || []); } catch {}
   const profile = a.detectionMode === 'blank' ? 'blank' : a.profile;
   out.push({ name: a.name, bytes, profile, info: bytes?.length ? SaveSniff.identify(bytes) : null, where: 'Transfer Hub' });
  }
  return out;
 }

 /* ---------- Rendering ---------- */
 const cache = new Map();
 async function rowsHTML() {
  const saves = await collect();
  if (!saves.length) return '<p class="sw-empty">No saves in this browser yet. Open a save anywhere on the site and it shows here.</p>';
  const rows = [];
  for (const s of saves) {
   const key = `${s.name}|${s.profile}|${s.bytes?.length}|${s.bytes ? s.bytes[0x100] + ',' + s.bytes[s.bytes.length >> 1] + ',' + s.bytes[s.bytes.length - 5] : ''}`;
   let r = cache.get(key);
   if (!r) {
    try {
     if (s.profile === 'blank') r = { blank: true };
     else if (!s.bytes?.length) r = { error: 'The original file is not stored, so it cannot be read.' };
     else r = await read(s.bytes, s.profile, s.name);
    } catch (e) { r = { error: e.message || String(e) }; }
    cache.set(key, r);
   }
   rows.push(rowHTML(s, r));
  }
  return `<ul class="sw-list sp-list" role="list" data-n="${rows.length}">${rows.join('')}</ul>`;
 }
 function rowHTML(s, r) {
  const game = s.profile === 'blank' ? 'Blank save' : s.label || gameName(s.profile, s.info);
  let body;
  if (r.blank) body = '<span class="sw-meta">Nothing saved yet, so there is no progress to read.</span>';
  else if (r.error) body = `<span class="sw-meta">Progress not readable: ${esc(r.error)}</span>`;
  else {
   const pips = r.badges
    ? `<span class="sp-pips" aria-hidden="true">${r.badges.map(b => `<i class="${b.got ? 'on' : ''}" title="${esc(b.name)}${b.got ? '' : ' (not yet)'}"></i>`).join('')}</span>`
    : `<span class="sp-pips" aria-hidden="true">${Array.from({ length: r.of }, (_, i) => `<i class="${i < r.count ? 'on' : ''}"></i>`).join('')}</span>`;
   const got = r.badges ? r.badges.filter(b => b.got).map(b => b.name) : [];
   const clear = r.clear === null || r.clear === undefined ? `${r.clearLabel}: unknown` : `${r.clearLabel}: ${r.clear ? 'yes' : 'no'}`;
   body = `<span class="sp-line">${pips}<b>${r.count}/${r.of}</b> ${esc(r.unit || 'badges')}${r.extra ? ` · ${esc(r.extra)}` : ''} · ${esc(clear)}</span>`
    + (got.length ? `<span class="sw-team">${esc(got.join(', '))}</span>` : '')
    + (r.note ? `<span class="sw-meta">${esc(r.note)}</span>` : '');
  }
  const conf = r.conf ? `<span class="pill th-status ${r.conf === TESTED ? 'tested' : 'untested'}">${CONF[r.conf]}</span>` : '';
  return `<li class="sw-row"><div class="sw-main"><span class="sw-name">${esc(s.name)}</span><span class="sw-meta">${esc(game)}${s.trainer ? ' · ' + esc(s.trainer) : ''}${r.region ? ' · ' + esc(r.region) : ''} · ${esc(s.where)}</span>${body}</div><div class="sw-side">${conf}${s.id ? `<button class="btn" type="button" onclick="MySaves.open('${esc(s.id)}')">Open</button>` : ''}</div></li>`;
 }

 let busy = false, lastSig = '';
 const sig = () => { let n = ''; try { n = SaveLibrary.list().map(r => r.name + r.lastLoaded).join('|'); } catch {} return n + '#' + (globalThis.MySaves ? MySaves.ver() : '') + '#' + (globalThis.Librarian?.archives || []).map(a => a.id + a.profile).join('|'); };
 async function decorate() {
  const host = doc.getElementById('main');
  if (!host || doc.body.dataset.route !== 'story' || busy) return;
  let card = host.querySelector('.sp-card');
  const s = sig();
  if (card && card.dataset.sig === s) return;
  busy = true;
  try {
   const list = await rowsHTML();
   if (doc.body.dataset.route !== 'story') return;
   card = host.querySelector('.sp-card');
   if (!card) {
    card = doc.createElement('section');
    card.className = 'card sp-card';
    const hero = host.querySelector('.page-hero');
    if (hero) hero.after(card); else host.prepend(card);
   }
   card.dataset.sig = s;
   card.innerHTML = `<div class="sw-card-head"><div><span class="px-section-label">EVERY GAME</span><h2>Story progress in all your saves</h2><p>Badges and Hall of Fame status read from each of your saves, for every supported game. Read only: nothing here changes a save.</p></div></div>${list}`;
  } finally { busy = false; }
 }
 // with saves listed, the page doesn't also ask for one
 try { const st = doc.createElement('style'); st.textContent = '#main:has(.sp-list:not([data-n="0"])) .px-empty, #main:has(.sp-list:not([data-n="0"])) .ms-quick { display: none !important; }'; doc.head.appendChild(st); } catch {}
 const host = doc.getElementById('main');
 let q = false;
 if (host) new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; decorate(); }); }).observe(host, { childList: true, subtree: true });
 addEventListener('storage', () => decorate());
 addEventListener('mysaves', () => decorate());

 globalThis.StoryProgress = Object.freeze({ read, collect, gen3Large, refresh: () => { cache.clear(); const c = doc.querySelector('.sp-card'); if (c) c.dataset.sig = ''; return decorate(); } });
 decorate();
})();
