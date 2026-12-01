/* play-mods.js — bring anything to Play (emulation-page.js): games, ROM hacks (already patched, or as a patch file), saves,
 * or a .zip holding any of these, chosen with one button or dropped anywhere on the Play page. Everything is sorted here,
 * in this browser (rom-patch.js); nothing is uploaded and the site provides neither games nor patches.
 * - A Pokémon game (main series Red to White 2, or a hack of one) goes into Your games; the last one starts.
 * - A patch (.ips .ups .bps .xdelta) is put together with the clean game it needs: one chosen with it, or one already in
 *   Your games (UPS and BPS carry its CRC32, so the right one is picked by itself; xdelta checks each part as it goes;
 *   IPS can't tell). A wrong game is refused, naming the revision needed. With no game to hand, the patch waits in
 *   "Finish your hack" until one is chosen. The result is kept in Your games, marked with the patch it came from.
 * - A save goes into the editor, and the game starts with it.
 * - Anything else (readmes, programs, pictures) is skipped and said so; .7z and .rar can't be opened in a browser.
 * - A new version of a hack can start with the newest kept save of an earlier one. Whether it works is up to the hack
 *   (many have their own save layout and erase any other save as damaged), so the save is kept in the new game's
 *   history first and the page says so.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || !globalThis.RomPatch || typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const M = { patch: null, info: null, base: '', baseFile: null, carry: '', busy: false, msg: '', bad: false, withSaves: null, crcs: new Map() };
 const P = PlayPage._state;
 const hex = n => RomPatch.hex8(n);

 async function crcOf(g) { if (g.pk && g.pk.crc) return g.pk.crc; if (M.crcs.has(g.id)) return M.crcs.get(g.id); const c = hex(RomPatch.crc32(new Uint8Array(await g.blob.arrayBuffer()))); M.crcs.set(g.id, c); return c; }

 /* ---------- the "Finish your hack" card: a patch waiting for its game ---------- */
 function card() {
  if (!M.patch && !M.msg) return '<div id="playMods"></div>';
  const games = P.games || [], i = M.info;
  const needs = i ? (i.want != null ? `It needs ${i.needs ? `<b>${E(i.needs)}</b>` : 'a particular game file'} (CRC32 ${hex(i.want)}).` : i.madeFrom ? `It was made from a file called <b>${E(i.madeFrom)}</b>; xdelta patches check the game as they go.` : 'IPS patches don’t say which game they need: use the clean game the hack’s page names.') : '';
  const baseOpts = games.map(g => `<option value="${E(g.id)}" ${M.base === g.id ? 'selected' : ''}>${E(g.title)} · ${E(g.pk ? g.pk.name : g.label)}</option>`).join('');
  const carry = (M.withSaves || []).map(x => `<option value="${E(x.game)}" ${M.carry === x.game ? 'selected' : ''}>The newest save of ${E(x.title)}</option>`).join('');
  return `<div class="card" id="playMods">${M.patch ? `<h3>Finish your hack</h3>
   <p class="muted-note"><b>${E(M.patch.name)}</b> is a ${E(i ? i.format : '')} patch: it’s put together with your own clean game here in your browser, checked, and the hack starts. ${needs}</p>
   <div class="row"><label class="pl-save">Your game: <select onchange="PlayMods.base(this.value)">${baseOpts}<option value="file" ${M.base === 'file' ? 'selected' : ''}>${M.baseFile ? `File: ${E(M.baseFile.name)}` : 'A game file I choose…'}</option></select></label></div>
   <div class="row"><label class="pl-save">Start with: <select onchange="PlayMods.carry(this.value)"><option value="">${carry ? 'A new game (or the save already kept for this hack)' : 'The game’s own save'}</option>${carry}</select></label></div>
   ${carry ? '<p class="muted-note">Only carry a save over when the hack’s author says saves work between those versions: many hacks have their own save layout and say “the save file has been erased” for any other save. A copy of the save you choose is kept in this game’s Earlier saves first, so nothing is lost.</p>' : ''}
   <div class="row"><button class="btn primary" type="button" onclick="PlayMods.go()" ${M.busy ? 'disabled' : ''}>${M.busy ? 'Patching…' : 'Patch and play'}</button><button class="btn" type="button" onclick="PlayMods.cancel()">Cancel</button></div>` : '<h3>What you brought</h3>'}
   ${M.msg ? `<div class="notice ${M.bad ? 'warn' : ''}">${M.msg}</div>` : ''}</div>`;
 }
 function refresh() { const el = document.getElementById('playMods'); if (el) { const t = document.createElement('div'); t.innerHTML = card(); el.replaceWith(t.firstElementChild); } else { try { UI.render(); } catch {} } }

 // On the page: the card above Your games; Your games' button takes anything; files can be dropped on the page.
 const base = Views.emulation;
 Views.emulation = function (...a) {
  let h = base.apply(this, a);
  h = h.replace(/<label class="btn primary">Add a game file<input type="file" hidden accept="[^"]*" onchange="PlayPage\.add\(this\)">/,
   '<label class="btn primary">Add games, hacks or saves<input type="file" hidden multiple onchange="PlayMods.bring(this)">');
  const at = h.indexOf('<div class="card"><h3>Your games</h3>');
  return at < 0 ? h + card() : h.slice(0, at) + card() + h.slice(at);
 };
 let dragDepth = 0;
 // Home takes drops too (5-hour loop, round 23): a game, hack, patch or .zip goes to Play and starts; saves alone open in the editor.
 const onPlay = () => /^(emulation|overview)$/.test(document.body.dataset.route || '');
 const GAMEFILE = /\.(gb|gbc|gba|nds|zip|7z|ips|ups|bps|xdelta|vcdiff)$/i;
 addEventListener('dragover', e => { if (onPlay() && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('pl-dropping'); } });
 addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('pl-dropping'); });
 addEventListener('drop', e => {
  document.body.classList.remove('pl-dropping'); if (!onPlay() || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault();
  const files = [...e.dataTransfer.files];
  if (document.body.dataset.route === 'overview') {
   if (!files.some(f => GAMEFILE.test(f.name)) && globalThis.HomeGallery) return void HomeGallery.loadFiles(files);
   UI.go('emulation'); return void setTimeout(() => bring(files), 300);
  }
  bring(files);
 });

 /* ---------- sorting what was brought ---------- */
 const isZip = b => b[0] === 0x50 && b[1] === 0x4B && b[2] === 0x03 && b[3] === 0x04;
 const is7z = b => b[0] === 0x37 && b[1] === 0x7A && b[2] === 0xBC && b[3] === 0xAF;
 const isRar = b => b[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72 && b[3] === 0x21;
 async function expand(files) {
  const out = [], notes = [];
  for (const f of files) {
   const b = new Uint8Array(await f.arrayBuffer());
   if (isZip(b)) {
    let ents = []; try { ents = await RomPatch.unzip(b); } catch { notes.push(`${f.name} couldn’t be opened (damaged zip?).`); continue; }
    for (const z of ents) out.push({ name: z.name.split('/').pop(), bytes: z.bytes, from: f.name });
    if (!ents.length) notes.push(`${f.name} is empty, or packed in a way a browser can’t open.`);
   } else if (is7z(b) || isRar(b) || /\.(7z|rar)$/i.test(f.name)) notes.push(`${f.name} is a ${is7z(b) || /\.7z$/i.test(f.name) ? '.7z' : '.rar'} archive, which a browser can’t open: unpack it on your device first, then choose what’s inside (or make it a .zip).`);
   else out.push({ name: f.name, bytes: b });
  }
  return { items: out, notes };
 }
 function sort(items) {
  const games = [], patches = [], saves = [], skipped = [], notPokemon = [];
  for (const x of items) {
   const k = RomPatch.identify(x.bytes);
   if (k) { (k.pokemon ? games : notPokemon).push({ ...x, id: k }); continue; }
   if (RomPatch.kind(x.bytes)) { patches.push({ ...x, info: RomPatch.info(x.bytes) }); continue; }
   let save = false; try { save = globalThis.FileHelp && FileHelp.isSave(x.bytes, x.name); } catch {}
   if (save) { saves.push(x); continue; }
   skipped.push(x.name);
  }
  return { games, patches, saves, skipped, notPokemon };
 }
 // Put a patch and a game together; returns the made File and what to say, or throws with plain words.
 function makeHack(src, baseName, patch) {
  const was = RomPatch.identify(src);
  if (!was || !was.pokemon) throw new Error(`${baseName} isn’t a Pokémon game file.`);
  const r = RomPatch.apply(src, patch.bytes);
  if (r.mismatch) {
   const have = RomPatch.KNOWN[hex(r.have)];
   throw new Error(`${patch.name} was made for a different game file. ${r.want != null ? `It needs ${r.needs ? r.needs : 'the file with CRC32 ' + hex(r.want)}` : `It was made from ${r.madeFrom || 'another file'}`}; ${baseName} is ${have || RomPatch.describe(was) + ' (not a known clean copy)'}, CRC32 ${hex(r.have)}. Use the exact game the hack’s page names (same region and revision, not already patched).`);
  }
  const now = RomPatch.identify(r.out);
  if (!now || !now.pokemon) throw new Error(`${patch.name} doesn’t make a Pokémon game. It may be for another game.`);
  const title = patch.name.replace(/\.[^.]+$/, '').trim() || 'ROM hack', ext = { gba: 'gba', gbc: 'gbc', gb: 'gb', nds: 'nds' }[now.system];
  return { file: new File([r.out], `${title}.${ext}`), extra: { title, crc: hex(RomPatch.crc32(r.out)), patch: { name: patch.name, format: r.format, base: RomPatch.describe(was), baseCrc: hex(RomPatch.crc32(src)), checked: r.checked } }, note: `${E(title)}: patched with ${E(r.format)}${r.checked ? ' and checked' : ' (IPS can’t be checked; if the game misbehaves, the base game was probably the wrong one)'}` };
 }
 // The game for a patch: chosen with it (CRC match first, else the only one), else one in Your games.
 async function baseFor(patch, games) {
  const want = patch.info.want != null ? hex(patch.info.want) : '';
  if (want) { const g = games.find(x => hex(RomPatch.crc32(x.bytes)) === want); if (g) return { bytes: g.bytes, name: g.name, used: g }; }
  else if (games.length === 1) return { bytes: games[0].bytes, name: games[0].name, used: games[0] };
  if (want) { if (!P.games) P.games = await PlayPage._lib.list(); for (const g of P.games) if (await crcOf(g) === want) return { bytes: new Uint8Array(await g.blob.arrayBuffer()), name: g.title }; }
  return null;
 }

 async function bring(files) {
  files = [...(files || [])]; if (!files.length) return;
  M.msg = 'Looking at what you brought…'; M.bad = false; refresh();
  const said = [], warn = [];
  const { items, notes } = await expand(files); warn.push(...notes);
  const s = sort(items);
  // a game chosen on its own while a patch waits: it may be the game that patch needs
  if (M.patch && !s.patches.length && s.games.length) s.patches.push({ ...M.patch, info: M.info });
  // saves: into a new slot of the game whose page is open, or of the one game brought with them; otherwise the editor
  const used = new Set(); let start = null, startSave, savesDone = false;
  const pageGame = globalThis.PlaySlots && !P.game && PlaySlots._V.game;
  if (s.saves.length && pageGame) {
   for (const x of s.saves) { const dt = new DataTransfer(); dt.items.add(new File([x.bytes], x.name)); await PlaySlots.importFile(pageGame, { files: dt.files, value: '' }); }
   savesDone = true; said.push(`${s.saves.map(x => E(x.name)).join(', ')}: put in new slot${s.saves.length === 1 ? '' : 's'}.`);
  } else if (s.saves.length === 1 && (s.games.length === 1 || s.patches.length === 1)) { startSave = s.saves[0].bytes; savesDone = true; said.push(`${E(s.saves[0].name)}: the game starts with it, in a new slot.`); }
  if (s.saves.length && !savesDone && globalThis.HomeGallery) {
   try { await HomeGallery.loadFiles(s.saves.map(x => new File([x.bytes], x.name))); said.push(`Save ${s.saves.map(x => E(x.name)).join(', ')} opened in the editor. To play it, open its game and choose “Load a save file into a new slot”.`); } catch (e) { warn.push(E(e.message || String(e))); }
   try { UI.go('emulation'); } catch {}
  }
  for (const p of s.patches) {
   const hk = globalThis.PlayCatalog && PlayCatalog.hackFor(p.name), hkLink = hk && hk.url ? ` <a href="${E(hk.url)}" target="_blank" rel="noopener noreferrer">${E(hk.name)}’s official page ↗</a>` : '';
   const b = await baseFor(p, s.games);
   if (!b) { // no game for it yet: it waits for one
    M.patch = { bytes: p.bytes, name: p.name }; M.info = p.info; M.base = ''; await pickBase(); warn.push(`${hk ? `This is the patch for <b>${E(hk.name)}</b>.` : `${E(p.name)} is a patch.`} It needs your own clean ${p.info.needs ? `<b>${E(p.info.needs)}</b>` : hk && hk.base ? `<b>${E(hk.base)}</b>` : 'game'}: choose it below, or drop it here.${hkLink}`);
    continue;
   }
   try { const h = makeHack(b.bytes, b.name, p); if (hk) { h.extra.title = hk.name; h.file = new File([h.file], hk.name + h.file.name.slice(h.file.name.lastIndexOf('.'))); } start = h; said.push((hk ? `<b>${E(hk.name)}</b> is ready. ` : '') + h.note + '.'); if (b.used) used.add(b.used); if (M.patch && M.patch.name === p.name) { M.patch = null; M.info = null; } }
   catch (e) { warn.push(E(e.message || String(e))); }
  }
  // games: kept in Your games (a clean game used for a patch is kept too, it's useful again)
  const games = s.games;
  for (let k = 0; k < games.length; k++) {
   const g = games[k], last = !start && k === games.length - 1;
   const f = new File([g.bytes], g.name);
   // a game on its own goes into the library and its page opens (New game or a slot starts it); with a save, it starts
   if (last && startSave) start = { file: f, extra: {} };
   else { const added = await PlayPage._addGame(f, {}, undefined, true); if (last && added && globalThis.PlaySlots) PlayPage.play(added.id); }
   said.push(`${E(g.name)}: ${E(RomPatch.describe(g.id))}${used.has(g) ? ' (the clean game for the patch, kept for next time)' : ''}.`);
  }
  if (s.notPokemon.length) warn.push(`${s.notPokemon.map(x => E(x.name)).join(', ')} ${s.notPokemon.length === 1 ? 'isn’t a Pokémon game' : 'aren’t Pokémon games'}: Play runs Pokémon games only: the main games from Red to White 2, ROM hacks of them, and spin-offs on Game Boy, GBA, DS and N64.`);
  const junk = s.skipped.filter(n => !/^(readme|changelog|credits)|\.(txt|md|html?|pdf|png|jpe?g|gif|exe|dll|bat|sh|url|nfo|diz|ini|json)$/i.test(n));
  if (s.skipped.length) said.push(`Skipped ${s.skipped.length} other file${s.skipped.length === 1 ? '' : 's'} (${s.skipped.slice(0, 4).map(E).join(', ')}${s.skipped.length > 4 ? '…' : ''}).`);
  if (junk.length && !s.games.length && !s.patches.length && !s.saves.length) warn.push(`Nothing here is a game, a patch or a save this page knows (${junk.slice(0, 3).map(E).join(', ')}).`);
  if (!items.length && !notes.length) warn.push('Nothing to add.');
  if (start) {
   const g0 = start.extra && start.extra.patch ? null : start;
   if (startSave && globalThis.PlaySlots && g0) { let pk = {}; try { const k = RomPatch.identify(new Uint8Array(await start.file.arrayBuffer())); if (k) pk = { game: k.game, gen: k.gen, clean: !!RomPatch.KNOWN[RomPatch.hex8(RomPatch.crc32(new Uint8Array(await start.file.arrayBuffer())))] }; } catch {} const why = PlaySlots.mismatch({ pk, fileName: start.file.name, title: start.file.name }, startSave); if (why) toast(`${why} It’s kept in the new slot; the game may start as if there were no save.`, true); }
   await PlayPage._addGame(start.file, start.extra, startSave || undefined);
  }
  M.msg = [...said, ...warn].join('<br>'); M.bad = warn.length > 0;
  refresh();
  if (warn.length) toast(warn.map(w => w.replace(/<[^>]+>/g, '')).join(' '), true); else if (said.length) toast(said[0].replace(/<[^>]+>/g, ''));
 }
 async function pickBase() {
  if (!P.games) P.games = await PlayPage._lib.list();
  try { M.withSaves = globalThis.PlayBackups ? await PlayBackups.gamesWithSaves() : []; } catch { M.withSaves = []; }
  if (M.info.want != null) { for (const g of P.games) if (await crcOf(g) === hex(M.info.want)) { M.base = g.id; break; } }
  if (!M.base) { const clean = P.games.find(g => g.pk && g.pk.clean); M.base = clean ? clean.id : (P.games[0] ? P.games[0].id : 'file'); }
 }

 globalThis.PlayMods = Object.freeze({
  bring(input) { const f = input && input.files ? [...input.files] : input; if (input && input.files) input.value = ''; return bring(f); },
  // older entry point: a patch file on its own
  patch(input) { return this.bring(input); },
  async base(v) {
   if (v === 'file') {
    const f = await new Promise(ok => { const i = Object.assign(document.createElement('input'), { type: 'file' }); i.onchange = () => ok(i.files && i.files[0]); i.click(); });
    if (f) { try { M.baseFile = await PlayPage._gameFile(f); } catch (e) { return toast(e.message, true); } }
   }
   M.base = v; refresh();
  },
  carry(v) { M.carry = v; },
  cancel() { M.patch = null; M.info = null; M.msg = ''; refresh(); },
  async go() {
   if (!M.patch || M.busy) return;
   M.busy = true; M.msg = ''; refresh();
   try {
    let src, baseName;
    if (M.base === 'file') { if (!M.baseFile) throw new Error('Choose your game file first.'); src = new Uint8Array(await M.baseFile.arrayBuffer()); baseName = M.baseFile.name; }
    else { const g = (P.games || []).find(x => x.id === M.base); if (!g) throw new Error('Choose your game first.'); src = new Uint8Array(await g.blob.arrayBuffer()); baseName = g.title; }
    const h = makeHack(src, baseName, { ...M.patch, info: M.info });
    let save = null;
    if (M.carry && globalThis.PlayBackups) save = await PlayBackups.latest(M.carry);
    await PlayPage._addGame(h.file, h.extra, save || undefined);
    M.msg = h.note + '.'; M.bad = !h.extra.patch.checked;
    M.patch = null; M.info = null;
   } catch (e) { M.msg = e.message || String(e); M.bad = true; }
   M.busy = false; refresh();
  },
  _M: M, _sort: sort
 });
 const st = document.createElement('style');
 st.textContent = 'body.pl-dropping[data-route="emulation"]::after{content:"Drop to add: games, hacks, patches or saves"}body.pl-dropping[data-route="overview"]::after{content:"Drop a game to play it, or a save to edit it"}body.pl-dropping[data-route="emulation"]::after,body.pl-dropping[data-route="overview"]::after{position:fixed;inset:12px;z-index:200;display:grid;place-items:center;border:3px dashed #ffcb05;border-radius:18px;background:rgba(8,10,14,.78);color:#fff;font:700 22px system-ui,sans-serif;pointer-events:none}';
 document.head.appendChild(st);
})();
