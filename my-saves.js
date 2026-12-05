/* my-saves.js — Your saves: every save you open in the editors is kept on this device, with its versions.
 * - Loading a save keeps it (a card per save: game, trainer, play time, badges, team, last opened).
 * - Every edited download is kept as a new version of that save, and becomes what Open loads next time.
 * - Closing the page with edits not downloaded yet keeps them as a version too.
 * - Versions: the original file is always kept, plus the last 20 versions. Any version can be opened or downloaded.
 * - Delete moves a save to Trash for 30 days. Export everything: one .zip of every save's newest version.
 * Shown on the home page (no save open), on Save Files and on Save Manager.
 * Storage: IndexedDB "pssl-my-saves" on this device only; nothing is uploaded. Play keeps its own slots (play-slots.js).
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const KEEP = 20, TRASH_DAYS = 30, DAY = 864e5;
 const PS = () => globalThis.PlaySlots || null;

 /* ---------- storage ---------- */
 let dbp = null;
 const db = () => dbp || (dbp = new Promise((ok, no) => {
  const r = indexedDB.open('pssl-my-saves', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('saves', { keyPath: 'id' }); const v = r.result.createObjectStore('versions', { keyPath: 'id' }); v.createIndex('save', 'save'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
 }));
 const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
 const os = async (name, mode) => (await db()).transaction(name, mode).objectStore(name);
 const D = {
  saves: async () => (await req((await os('saves', 'readonly')).getAll())) || [],
  get: async id => req((await os('saves', 'readonly')).get(id)),
  put: async s => { await req((await os('saves', 'readwrite')).put(s)); bump(); return s; },
  drop: async id => { await req((await os('saves', 'readwrite')).delete(id)); for (const v of await D.versions(id)) await req((await os('versions', 'readwrite')).delete(v.id)); bump(); },
  versions: async id => ((await req((await os('versions', 'readonly')).index('save').getAll(id))) || []).sort((a, b) => b.at - a.at),
  addVersion: async v => req((await os('versions', 'readwrite')).put(v)),
  dropVersion: async id => req((await os('versions', 'readwrite')).delete(id))
 };
 const T = { list: null, ver: 0 };
 function bump() { T.ver++; T.list = null; schedule(); try { dispatchEvent(new Event('mysaves')); } catch {} }
 async function all() { if (!T.list) T.list = await D.saves(); return T.list; }
 const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
 const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());
 const same = (a, b) => { if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
 const crc = b => { try { return RomPatch.hex8(RomPatch.crc32(b)); } catch { let h = 0; for (let i = 0; i < b.length; i += 7) h = (h * 31 + b[i]) | 0; return String(h >>> 0) + ':' + b.length; } };

 /* ---------- which save is this? ---------- */
 // Foo.sav, Foo_edited.sav, Foo_edited_3.sav and Foo_edited (1).sav are all the save "Foo".
 const stem = n => String(n || '').split(/[\\/]/).pop().replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '').replace(/\s*\(edited\)$/i, '').replace(/(?:[_ -]+edited)(?:[_ -]*\d+)?$/i, '').replace(/[_ -]?PEP$/, '').replace(/\s*\(\d+\)$/, '').trim() || 'save';
 const GAME = {
  emerald: ['Pokémon Emerald', 'emerald', 3], frlg: ['Pokémon FireRed / LeafGreen', 'firered', 3], rs: ['Pokémon Ruby / Sapphire', 'ruby', 3],
  firered: ['Pokémon FireRed', 'firered', 3], leafgreen: ['Pokémon LeafGreen', 'leafgreen', 3], ruby: ['Pokémon Ruby', 'ruby', 3], sapphire: ['Pokémon Sapphire', 'sapphire', 3],
  unbound: ['Pokémon Unbound', 'unbound', 3, true], radicalred: ['Pokémon Radical Red', 'radicalred', 3, true],
  gen1: ['Pokémon Red / Blue / Yellow', 'gen1', 1], gen2: ['Pokémon Gold / Silver / Crystal', 'gen2', 2],
  dp: ['Pokémon Diamond / Pearl', 'dp', 4], pt: ['Pokémon Platinum', 'pt', 4], hgss: ['Pokémon HeartGold / SoulSilver', 'hgss', 4],
  bw: ['Pokémon Black / White', 'bw', 5], b2w2: ['Pokémon Black 2 / White 2', 'b2w2', 5]
 };
 // The file name often says which of two games sharing a save format it is.
 const NAMEHINT = [[/leaf\s*green|(?<![a-z])lg(?![a-z])/i, 'Pokémon LeafGreen', 'leafgreen'], [/fire\s*red|(?<![a-z])fr(?![a-z])/i, 'Pokémon FireRed', 'firered'], [/sapphire/i, 'Pokémon Sapphire', 'sapphire'], [/ruby/i, 'Pokémon Ruby', 'ruby'],
  [/yellow/i, 'Pokémon Yellow'], [/(?<![a-z])blue(?![a-z])/i, 'Pokémon Blue'], [/(?<![a-z])red(?![a-z])/i, 'Pokémon Red'], [/crystal/i, 'Pokémon Crystal'], [/(?<![a-z])gold(?![a-z])/i, 'Pokémon Gold'], [/silver/i, 'Pokémon Silver'],
  [/diamond/i, 'Pokémon Diamond'], [/pearl/i, 'Pokémon Pearl'], [/heart\s*gold/i, 'Pokémon HeartGold'], [/soul\s*silver/i, 'Pokémon SoulSilver'],
  [/black\s*2|black2/i, 'Pokémon Black 2'], [/white\s*2|white2/i, 'Pokémon White 2'], [/black/i, 'Pokémon Black'], [/white/i, 'Pokémon White']];
 const FAMILY = { frlg: ['firered', 'leafgreen'], rs: ['ruby', 'sapphire'], gen1: ['Red', 'Blue', 'Yellow'], gen2: ['Gold', 'Silver', 'Crystal'], dp: ['Diamond', 'Pearl'], hgss: ['HeartGold', 'SoulSilver'], bw: ['Black', 'White'], b2w2: ['Black 2', 'White 2'] };
 function gameOf(profile, name) {
  const g = GAME[profile]; if (!g) return { game: profile ? 'Pokémon save' : 'Save file', art: 'default', gen: 0, hack: false };
  let label = g[0], art = g[1];
  if (FAMILY[profile]) for (const [re, l, a] of NAMEHINT) if (re.test(name) && FAMILY[profile].some(x => l.includes(x) || x === a)) { label = l; art = a || art; break; }
  return { game: label, art, gen: g[2], hack: !!g[3] };
 }
 async function describe(b, name) {
  let m = { trainer: '', hours: null, minutes: null, badges: null, of: 8, party: [], profile: '' };
  try { if (PS()) m = await PS().summarize(b); } catch {}
  let profile = m.profile || '';
  if (!profile) { try { const i = SaveSniff.identify(b); profile = i.game || i.family || ''; if (i.blank) m.blank = true; } catch {} }
  if (profile === 'gen3' || profile === 'vanilla-gen3') { try { profile = SaveSniff.identify(b).gen3 || 'frlg'; } catch { profile = 'frlg'; } }
  return { ...m, profile, ...gameOf(profile, name || '') };
 }
 const NOT_SAVE = /\.(zip|7z|rar|gz|json|txt|csv|html?|png|jpe?g|gif|webp|pk\d|pb[78]|wc\d(full)?|pgf|pgt|pcd|wb7|gba|gbc|gb|nds|ips|ups|bps|xdelta|state\d*|ss\d|st\d)$/i;

 /* ---------- keep: a save that was loaded, downloaded or left with edits ---------- */
 // why: 'Opened', 'Edited download', 'Edits not downloaded (page closed)', 'Restored version' …
 const busy = new Map(); // serialize per stem so two quick downloads don't make two cards
 async function keep(bytes, name, why, opts = {}) {
  if (why === 'Opened') openedByHand = true;
  if (!bytes || bytes.length < 0x2000 || NOT_SAVE.test(name || '')) return null;
  const k = stem(name).toLowerCase();
  const prev = busy.get(k) || Promise.resolve();
  const run = prev.then(() => keepNow(bytes, name, why, opts)).catch(e => { console.warn('my-saves keep', e); return null; });
  busy.set(k, run.finally(() => { if (busy.get(k) === run) busy.delete(k); }));
  return run;
 }
 async function keepNow(bytes, name, why, opts) {
  const meta = await describe(bytes, name);
  if (meta.blank) return null;
  if (!meta.profile && !/\.(sav|srm|dsv|sps|dat|fla|bin|sa\d)$/i.test(name || '')) return null;
  const list = await all(), k = stem(name).toLowerCase(), sum = crc(bytes), now = Date.now();
  // Same name stem and the same trainer (or one side unknown) is the same save; another trainer is a separate card.
  let s = list.find(x => x.stem === k && (!x.meta.trainer || !meta.trainer || x.meta.trainer === meta.trainer) && (!x.meta.profile || !meta.profile || x.meta.gen === meta.gen) && (!x.deleted || opts.revive));
  if (s && s.deleted && opts.revive) s.deleted = 0;
  if (why === 'Opened' && s) { try { localStorage.setItem('pssl-mysaves-last', s.id); } catch {} } // the save to open again next visit
  if (s && s.crc === sum) { s.opened = opts.touch === false ? s.opened : now; if (why !== 'Opened') s.file = String(name).split(/[\\/]/).pop(); await D.put(s); return s; }
  const blob = new Blob([bytes.slice()], { type: 'application/octet-stream' });
  if (!s) {
   s = { id: newId('m'), stem: k, name: stem(name), file: String(name).split(/[\\/]/).pop(), created: now, updated: now, opened: why === 'Opened' ? now : 0, crc: sum, size: bytes.length, save: blob, meta, deleted: 0, versions: 0, ...(why === 'From your game folder' ? { fromFolder: 1 } : {}) };
   await D.addVersion({ id: newId('v'), save: s.id, at: now, why: why === 'Opened' ? 'Original file' : why, crc: sum, size: bytes.length, file: s.file, bytes: blob, meta, pinned: true });
  } else {
   // The save it replaces is already a version (every save that becomes current is stored as one), so only add the new one.
   await D.addVersion({ id: newId('v'), save: s.id, at: now, why: why === 'Opened' ? 'Loaded from a file' : why, crc: sum, size: bytes.length, file: String(name).split(/[\\/]/).pop(), bytes: blob, meta });
   Object.assign(s, { updated: now, crc: sum, size: bytes.length, save: blob, meta, file: String(name).split(/[\\/]/).pop() });
   if (why === 'Opened') s.opened = now;
   await prune(s.id);
  }
  s.versions = (await D.versions(s.id)).length;
  await D.put(s);
  if (why === 'Opened') { try { localStorage.setItem('pssl-mysaves-last', s.id); } catch {} }
  return s;
 }
 async function prune(id) {
  const vs = await D.versions(id), loose = vs.filter(v => !v.pinned);
  for (const v of loose.slice(KEEP)) await D.dropVersion(v.id);
 }

 /* ---------- catch every save the site downloads (edited saves from all editors) ---------- */
 const blobs = new Map();
 const mk = URL.createObjectURL.bind(URL), rv = URL.revokeObjectURL.bind(URL);
 URL.createObjectURL = function (o) { const u = mk(o); try { if (o instanceof Blob && o.size >= 0x2000 && o.size <= 4 << 20 && !/zip|json|image|text/.test(o.type || '')) { blobs.set(u, o); if (blobs.size > 20) blobs.delete(blobs.keys().next().value); } } catch {} return u; };
 URL.revokeObjectURL = function (u) { setTimeout(() => blobs.delete(u), 2000); return rv(u); };
 const seen = new Map();
 function caught(a) {
  try {
   if (!a || !a.download || !blobs.has(a.href)) return;
   const route = document.body.dataset.route || '';
   if (route === 'emulation' || /_library_|^(PokeLoom|PocketEmuPlayer) saves/i.test(a.download)) return; // Play keeps its own slots; Export everything is ours
   const key = a.href + '|' + a.download; if (seen.has(key) && Date.now() - seen.get(key) < 3000) return; seen.set(key, Date.now());
   const blob = blobs.get(a.href);
   bytesOf(blob).then(b => keep(b, a.download, 'Edited download', { touch: false, revive: true }));
  } catch {}
 }
 addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[download]'); if (a) caught(a); }, true);
 const aclick = HTMLAnchorElement.prototype.click;
 HTMLAnchorElement.prototype.click = function () { caught(this); return aclick.call(this); }; // the click listener may see it too; caught() takes each download once

 /* ---------- edits not downloaded when the page closes ---------- */
 let lastLeft = '';
 function unsavedNow() {
  try { if (globalThis.Gen3Editor && Gen3Editor.active) { const b = Gen3Editor.unsaved && Gen3Editor.unsaved(); return b ? [b, Gen3Editor.name] : null; } } catch {}
  try { if (globalThis.ClassicEditor && ClassicEditor.active) { const b = ClassicEditor.unsaved && ClassicEditor.unsaved(); return b ? [b, ClassicEditor.name] : null; } } catch {}
  try { if (globalThis.Gen67Items && Gen67Items.active) { const b = Gen67Items.unsaved(); return b ? [b, Gen67Items.name] : null; } } catch {}
  try { if (typeof state !== 'undefined' && state && state.raw && state.filename && (state.changes || []).length && state.dirty !== false) return [state.raw, state.filename]; } catch {}
  return null;
 }
 function keepUnsaved() {
  const u = unsavedNow(); if (!u) return;
  const tag = crc(u[0]); if (tag === lastLeft) return; lastLeft = tag;
  keep(u[0], u[1], 'Edits not downloaded yet', { touch: false });
 }
 addEventListener('pagehide', keepUnsaved);
 // edits are also kept a moment after you stop changing things, so a reload or a closed tab never loses them
 let pend = '';
 setInterval(() => { if (document.hidden) return; const u = unsavedNow(); if (!u) { pend = ''; return; } const t = crc(u[0]); if (t === lastLeft) return; if (t === pend) keepUnsaved(); else pend = t; }, 2000);
 document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepUnsaved(); });
 // Switching to another save: the editors keep their own edits, and a version is kept here as well.
 try { ProgramEvents.on('saveLoaded', () => { setTimeout(schedule, 50); }); } catch {}

 /* ---------- open, versions, rename, export, trash ---------- */
 async function openBytes(bytes, name) {
  keepUnsaved();
  const f = new File([bytes], name || 'save.sav');
  if (globalThis.HomeGallery && HomeGallery.loadFiles) return HomeGallery.loadFiles([f]);
  toast('The loader is still starting. Try again in a moment.', true);
 }
 async function open(id) { const s = await D.get(id); if (!s) return toast('That save isn’t on this device any more.', true); localStorage.setItem('pssl-mysaves-last', id); await openBytes(await bytesOf(s.save), s.file || s.name + '.sav'); }
 /* Coming back to the site: the save you had open opens again by itself, on the page you were on (owner 2026-11-26).
    Your edits since the last download were kept here when the page closed (keepUnsaved), so that's what comes back. */
 let openedByHand = false; // a save the person opens themselves wins over reopening the last one
 const bootRoute = (location.hash || '').replace(/^#\/?/, ''); // the page the site was opened on
 async function reopenLast() {
  try {
   const busy = (() => { try { if (typeof state !== 'undefined' && state) return true; } catch {} return !!((globalThis.Gen3Editor && Gen3Editor.active) || (globalThis.ClassicEditor && ClassicEditor.active) || (globalThis.Gen67Items && Gen67Items.active)); })();
   if (busy || openedByHand) return;
   const id = localStorage.getItem('pssl-mysaves-last'); if (!id) return;
   const s = await D.get(id); if (!s || s.deleted || !s.save) return;
   const route = bootRoute || 'overview';
   await openBytes(await bytesOf(s.save), s.file || s.name + '.sav');
   for (const t of [300, 900, 1800]) setTimeout(() => { try { if (document.body.dataset.route !== route) UI.go(route); } catch {} }, t);
  } catch {}
 }
 setTimeout(reopenLast, 1200);
 async function openVersion(vid) {
  const v = (await D.versions(V.versions)).find(x => x.id === vid); const s = await D.get(V.versions);
  if (!v || !s) return;
  // Opening an older version makes it the newest; the one it replaces stays in Versions.
  await keep(await bytesOf(v.bytes), s.file || v.file, `Restored version from ${new Date(v.at).toLocaleString()}`, { touch: false });
  V.versions = ''; await open(s.id);
 }
 const safe = s => String(s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
 const day = t => new Date(t || Date.now()).toISOString().slice(0, 10);
 const ext = s => ((s.file || '').match(/\.[a-z0-9]+$/i) || ['.sav'])[0];
 const fileName = s => `${safe(s.meta.game)} - ${safe(s.name)}${s.meta.trainer ? ' - ' + safe(s.meta.trainer) : ''} - ${day(s.updated)}${ext(s)}`;
 function download(blob, name) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000); }
 async function exportAll() {
  const list = (await all()).filter(s => !s.deleted && s.save);
  if (!list.length) return toast('No saves yet.', true);
  const used = new Set(), files = [];
  for (const s of list) { let n = fileName(s), i = 2; while (used.has(n.toLowerCase())) n = fileName(s).replace(/(\.[^.]+)$/, ` (${i++})$1`); used.add(n.toLowerCase()); files.push({ name: n, bytes: await bytesOf(s.save) }); }
  download(PS()._zip(files), `PocketEmuPlayer saves - ${day()}.zip`);
  toast(`${files.length} save${files.length === 1 ? '' : 's'} in one .zip.`);
 }

 /* ---------- view ---------- */
 const V = { q: '', sort: 'opened', chip: '', versions: '', vrows: null, trash: false, menu: '' };
 try { const o = JSON.parse(localStorage.getItem('pssl-mysaves-view') || '{}'); if (o.sort) V.sort = o.sort; if (o.chip != null) V.chip = o.chip; } catch {}
 const remember = () => { try { localStorage.setItem('pssl-mysaves-view', JSON.stringify({ sort: V.sort, chip: V.chip })); } catch {} };
 const ago = t => PS() ? PS().ago(t) : new Date(t).toLocaleString();
 const timeText = m => m && m.hours != null ? `${m.hours}:${String(m.minutes || 0).padStart(2, '0')}` : '';
 function sprite(m) { try { if (typeof spriteUrl === 'function' && m.name) return `<img src="${spriteUrl({ species: m.name })}" alt="${E(m.name)}" title="${E(m.name)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ms-mon-x',textContent:'${E(m.name.slice(0, 2))}'}))">`; } catch {} return `<span class="ms-mon-x">${E((m.name || '?').slice(0, 2))}</span>`; }
 const CHIPS = [['', 'All'], ['1', 'Gen I'], ['2', 'Gen II'], ['3', 'Gen III'], ['4', 'Gen IV'], ['5', 'Gen V'], ['hack', 'Hacks']];
 const openName = () => { try { if (globalThis.Gen3Editor && Gen3Editor.active) return Gen3Editor.name; if (globalThis.ClassicEditor && ClassicEditor.active) return ClassicEditor.name; if (globalThis.Gen67Items && Gen67Items.active) return Gen67Items.name; return state && state.filename || ''; } catch { return ''; } };
 function filtered(list) {
  const q = V.q.trim().toLowerCase();
  let out = list.filter(s => !s.deleted);
  if (V.chip === 'hack') out = out.filter(s => s.meta.hack); else if (V.chip) out = out.filter(s => String(s.meta.gen) === V.chip && !s.meta.hack);
  if (q) out = out.filter(s => [s.name, s.file, s.meta.game, s.meta.trainer, ...(s.meta.party || []).map(m => m.name)].join(' ').toLowerCase().includes(q));
  const by = { opened: (a, b) => Math.max(b.opened || 0, b.updated) - Math.max(a.opened || 0, a.updated), name: (a, b) => a.name.localeCompare(b.name), game: (a, b) => a.meta.gen - b.meta.gen || a.meta.game.localeCompare(b.meta.game) || a.name.localeCompare(b.name) }[V.sort];
  return out.sort(by);
 }
 // box art of the save's game (play-covers.js; a ROM hack shows its first team member), instead of a painted picture
 const cover = m => globalThis.PlayCovers ? PlayCovers.tag({ game: m.game, gen: m.gen, hack: m.hack, sprite: m.hack ? '-' : '' }) : '';
 function card(s, openNow) {
  const m = s.meta || {}, t = timeText(m);
  const info = [m.trainer ? `<b>${E(m.trainer)}</b>` : '', t ? `${t} played` : '', m.badges != null ? `${m.badges}/${m.of || 8} badges` : ''].filter(Boolean).join(' · ');
  return `<article class="ms-card${openNow ? ' on' : ''}" data-ms-id="${E(s.id)}" data-bx-host style="--ms-art:none">
   <div class="ms-art" aria-hidden="true"></div><span class="ms-cover">${cover(m)}</span>
   <div class="ms-body"><span class="ms-game">${E(m.game || 'Save file')}${openNow ? ' <i class="ms-tag">Open now</i>' : ''}</span><h4 title="${E(s.file || s.name)}">${E(s.name)}</h4>
    <p class="ms-info">${info || 'Details show once the game has saved'}</p>
    <div class="ms-team">${(m.party || []).slice(0, 6).map(sprite).join('')}</div>
    <p class="ms-when">${s.fromFolder && (s.versions || 1) === 1 ? `Read from your game folder ${ago(s.created)}` : s.updated > (s.opened || 0) + 1000 ? `Edited ${ago(s.updated)}` : `Opened ${ago(s.opened || s.created)}`} · ${s.versions || 1} version${(s.versions || 1) === 1 ? '' : 's'}</p></div>
   <div class="ms-btns"><button class="btn primary" type="button" onclick="MySaves.open('${E(s.id)}')"${openNow ? ' disabled' : ''}>${openNow ? 'Open now' : 'Open'}</button>
    <button class="btn" type="button" onclick="MySaves.versions('${E(s.id)}')">Versions</button>
    <details class="ms-more"><summary class="btn" aria-label="More for ${E(s.name)}">⋯</summary><div class="ms-more-list">
     <button class="btn" type="button" onclick="MySaves.rename('${E(s.id)}')">Rename</button><button class="btn" type="button" onclick="MySaves.exportOne('${E(s.id)}')">Download</button><button class="btn ms-del" type="button" onclick="MySaves.remove('${E(s.id)}')">Delete</button></div></details></div>
  </article>`;
 }
 function versionsView(s) {
  const rows = V.vrows;
  return `<div class="ms-panel" role="region" aria-label="Versions of ${E(s.name)}"><div class="ms-panel-head"><h3>Versions of ${E(s.name)}</h3><button class="btn" type="button" onclick="MySaves.versions('')">Close</button></div>
   <p class="muted-note">The file as you first loaded it is always kept, plus the last ${KEEP} versions: every edited download, and edits you hadn’t downloaded when the page closed. Opening an older version makes it the newest; the one it replaces stays here.</p>
   ${!rows ? '<p class="muted-note">Loading…</p>' : `<ol class="ms-vlist">${rows.map((v, i) => `<li><div><b>${E(v.why)}</b>${i === 0 ? ' <i class="ms-tag">Newest</i>' : ''}<small>${E(new Date(v.at).toLocaleString())} · ${E(v.file || '')} · ${[v.meta && v.meta.trainer, v.meta && timeText(v.meta) && timeText(v.meta) + ' played', v.meta && v.meta.badges != null ? v.meta.badges + ' badges' : ''].filter(Boolean).map(E).join(' · ')}</small></div>
    <div class="row">${i === 0 ? '' : `<button class="btn" type="button" onclick="MySaves.openVersion('${E(v.id)}')">Open this version</button>`}<button class="btn" type="button" onclick="MySaves.exportVersion('${E(v.id)}')">Download</button></div></li>`).join('')}</ol>`}</div>`;
 }
 function trashView(list) {
  const gone = list.filter(s => s.deleted).sort((a, b) => b.deleted - a.deleted);
  return `<div class="ms-panel" role="region" aria-label="Trash"><div class="ms-panel-head"><h3>Trash</h3><button class="btn" type="button" onclick="MySaves.trash(false)">Close</button></div>
   <p class="muted-note">Deleted saves stay here with all their versions for ${TRASH_DAYS} days.</p>
   ${gone.length ? `<ol class="ms-vlist">${gone.map(s => `<li><div><b>${E(s.name)}</b><small>${E(s.meta.game)}${s.meta.trainer ? ' · ' + E(s.meta.trainer) : ''} · deleted ${E(ago(s.deleted))} · gone for good in ${Math.max(0, Math.ceil((s.deleted + TRASH_DAYS * DAY - Date.now()) / DAY))} days</small></div><div class="row"><button class="btn primary" type="button" onclick="MySaves.undelete('${E(s.id)}')">Restore</button><button class="btn" type="button" onclick="MySaves.purge('${E(s.id)}')">Delete now</button></div></li>`).join('')}</ol>` : '<p class="muted-note">Trash is empty.</p>'}</div>`;
 }
 const ST = { used: 0, kept: null };
 function html(where, list) {
  if (!list) return `<div class="ms-head"><h3>Your saves</h3></div><p class="muted-note">Loading your saves…</p>`;
  const live = list.filter(s => !s.deleted), shown = filtered(list), on = openName(), trashN = list.length - live.length;
  const onId = on ? (live.find(s => s.file === on) || live.find(s => s.stem === stem(on).toLowerCase()) || {}).id : '';
  let lastId = ''; try { lastId = localStorage.getItem('pssl-mysaves-last') || ''; } catch {}
  const last = !on && (live.find(s => s.id === lastId) || filtered(live).sort((a, b) => Math.max(b.opened || 0, b.updated) - Math.max(a.opened || 0, a.updated))[0]);
  const compact = where === 'manager';
  if (!live.length && !trashN) return `<div class="ms-head"><h3>Your saves</h3></div><p class="muted-note">Every save you load is kept here on this device, with its edited versions, so you can pick it up again without finding the file. Load a save to start.</p>`;
  const vs = V.versions && live.find(s => s.id === V.versions);
  return `<div class="ms-head"><div><h3>Your saves <small>${live.length}</small></h3><p class="muted-note">Kept on this device with every edited version. Your files on disk are never changed.</p></div>
    <div class="row"><button class="btn" type="button" onclick="MySaves.exportAll()">Export everything</button>${trashN ? `<button class="btn" type="button" onclick="MySaves.trash(true)">Trash (${trashN})</button>` : ''}</div></div>
   ${last && !compact ? `<button class="ms-continue" type="button" onclick="MySaves.open('${E(last.id)}')" data-bx-host style="--ms-art:none"><span class="ms-ccover">${cover(last.meta)}</span><span class="ms-ctext"><small>Pick up where you left off</small><b>${E(last.name)}</b><span>${E([last.meta.game, last.meta.trainer, timeText(last.meta) && timeText(last.meta) + ' played'].filter(Boolean).join(' · '))}</span></span><span class="ms-cgo">Open</span></button>` : ''}
   ${live.length > 3 ? `<div class="ms-tools"><input class="ms-search" type="search" placeholder="Search saves, trainers, Pokémon…" aria-label="Search your saves" value="${E(V.q)}" oninput="MySaves.search(this.value)">
    <label class="ms-sort">Sort <select aria-label="Sort saves" onchange="MySaves.sort(this.value)">${[['opened', 'Last used'], ['name', 'Name'], ['game', 'Game']].map(([k, l]) => `<option value="${k}"${V.sort === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="ms-chips" role="group" aria-label="Filter by game">${CHIPS.filter(([k]) => !k || live.some(s => k === 'hack' ? s.meta.hack : String(s.meta.gen) === k && !s.meta.hack)).map(([k, l]) => `<button class="ms-chip" type="button" aria-pressed="${V.chip === k}" onclick="MySaves.chip('${k}')">${l}</button>`).join('')}</div></div>` : ''}
   ${V.trash ? trashView(list) : ''}${vs ? versionsView(vs) : ''}
   <div class="ms-grid">${(compact ? shown.slice(0, 6) : shown).map(s => card(s, s.id === onId)).join('') || '<p class="muted-note">No saves match.</p>'}</div>
   ${compact && shown.length > 6 ? `<button class="btn" type="button" onclick="UI.go('structure')">See all ${shown.length} saves</button>` : ''}
   <p class="ms-foot">${ST.used ? `This site uses ${(ST.used / 1048576).toFixed(1)} MB on this device. ` : ''}${ST.kept ? 'The browser will keep it.' : `<button class="ms-link" type="button" onclick="MySaves.keepStorage()">Ask the browser to keep it</button> (it can otherwise clear site data when space runs low).`}</p>`;
 }
 let pending = 0;
 function schedule() { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; paint(); }); }
 async function paint() {
  const spots = document.querySelectorAll('[data-ms]'); if (!spots.length) return;
  const list = await all();
  for (const el of document.querySelectorAll('[data-ms]')) {
   const focus = document.activeElement && el.contains(document.activeElement) && document.activeElement.classList.contains('ms-search');
   const pos = focus ? document.activeElement.selectionStart : 0;
   el.innerHTML = html(el.dataset.ms, list);
   if (focus) { const i = el.querySelector('.ms-search'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch {} } }
  }
 }
 const section = where => { setTimeout(paint, 0); return `<section class="card ms" data-ms="${where}" aria-label="Your saves">${html(where, T.list)}</section>`; };

 /* ---------- pages that show it ---------- */
 // Home with no save open: above the games. Save Files: the whole library. Save Manager: the six most recent.
 const place = (out, where) => {
  if (where === 'home') return out.includes('<p class="hg-note">') ? out.replace('<p class="hg-note">', section(where) + '<p class="hg-note">') : out;
  const h = out.indexOf('class="page-hero"'), end = h < 0 ? -1 : out.indexOf('</section>', h);
  return end < 0 ? section(where) + out : out.slice(0, end + 10) + section(where) + out.slice(end + 10);
 };
 const hook = (name, where) => { try { const base = Views[name]; if (typeof base !== 'function') return; Views[name] = function () { const out = base.apply(this, arguments); return typeof out === 'string' ? place(out, where) : out; }; } catch {} };
 hook('overview', 'home');
 hook('structure', 'files');
 hook('manager', 'manager');
 // Any page that is waiting for a save ("Your save goes here"): one click reopens your last one.
 async function quick() {
  const box = document.querySelector('#main .px-empty, #main [data-ms-quick]');
  if (!box || box.previousElementSibling && box.previousElementSibling.classList.contains('ms-quick') || openName()) return;
  const live = (await all()).filter(s => !s.deleted); if (!live.length || !document.contains(box) || box.previousElementSibling?.classList.contains('ms-quick')) return;
  let lastId = ''; try { lastId = localStorage.getItem('pssl-mysaves-last') || ''; } catch {}
  const recent = live.slice().sort((a, b) => Math.max(b.opened || 0, b.updated) - Math.max(a.opened || 0, a.updated));
  const last = live.find(s => s.id === lastId) || recent[0];
  const el = document.createElement('div'); el.className = 'ms-quick';
  el.innerHTML = `<button class="ms-continue" type="button" onclick="MySaves.open('${E(last.id)}')" data-bx-host style="--ms-art:none"><span class="ms-ccover">${cover(last.meta)}</span><span class="ms-ctext"><small>Open one of your saves</small><b>${E(last.name)}</b><span>${E([last.meta.game, last.meta.trainer, timeText(last.meta) && timeText(last.meta) + ' played'].filter(Boolean).join(' · '))}</span></span><span class="ms-cgo">Open</span></button>
   ${recent.length > 1 ? `<div class="ms-quick-more">${recent.filter(s => s !== last).slice(0, 4).map(s => `<button class="btn" type="button" onclick="MySaves.open('${E(s.id)}')">${E(s.name)}<small>${E(s.meta.game.replace(/^Pokémon /, ''))}</small></button>`).join('')}<button class="btn" type="button" onclick="UI.go('structure')">All ${live.length} saves</button></div>` : ''}`;
  box.before(el);
 }
 let qt = 0;
 new MutationObserver(() => { clearTimeout(qt); qt = setTimeout(quick, 60); }).observe(document.body, { childList: true, subtree: true });
 document.addEventListener('click', e => { if (!e.target.closest('.ms-more')) document.querySelectorAll('.ms-more[open]').forEach(d => d.removeAttribute('open')); });

 /* ---------- first run: bring in saves the site already kept ---------- */
 async function migrate() {
  try { if (localStorage.getItem('pssl-mysaves-migrated')) return; } catch { return; }
  let n = 0;
  try { for (const r of (globalThis.SaveLibrary ? SaveLibrary.list() : [])) { if (!r.raw) continue; const b = Uint8Array.from(atob(r.raw), c => c.charCodeAt(0)); if (await keep(b, r.name, 'Opened', { touch: false })) n++; } } catch {}
  try { for (const r of JSON.parse(localStorage.getItem('pssl-classic-shelf-v1') || '[]')) { const un = x => Uint8Array.from(atob(x), c => c.charCodeAt(0)); if (r.input) await keep(un(r.input), r.name, 'Opened', { touch: false }); if (r.bytes && await keep(un(r.bytes), r.name, 'Edits not downloaded yet', { touch: false })) n++; } } catch {}
  try { localStorage.setItem('pssl-mysaves-migrated', String(Date.now())); } catch {}
  return n;
 }
 async function purgeOld() { for (const s of await all()) if (s.deleted && Date.now() - s.deleted > TRASH_DAYS * DAY) await D.drop(s.id); }
 (async () => { try { await migrate(); await purgeOld(); const e = PS() ? await PS().storage(false) : null; if (e) { ST.used = e.used; ST.kept = e.kept; } } catch {} schedule(); })();

 /* ---------- which Pokémon each save holds (Living Dex across all your saves) ----------
    While a save is open its party + PC species are noted on its card: { national number: 1 owned, 3 owned and shiny }. */
 const DEXMAX = 649;
 let names = null;
 const byName = n => {
  if (!names) { names = new Map(); try { for (let i = 1; i <= DEXMAX; i++) names.set(String(Gen4Inspect.creation.speciesName(i, 2, 5)).toLowerCase(), i); } catch {} }
  n = String(n || '').toLowerCase(); return names.get(n) || names.get(n.split(/[-\s(]/)[0]) || 0;
 };
 const changesNow = () => { try { if (globalThis.Gen3Editor && Gen3Editor.active) return Gen3Editor._test.S.changes.length; if (globalThis.ClassicEditor && ClassicEditor.active) return ClassicEditor.changes; return (state && state.changes || []).length; } catch { return 0; } };
 let dexSig = '';
 async function noteSpecies() {
  const name = openName(); if (!name || document.hidden) return;
  const sig = name + '|' + changesNow(); if (sig === dexSig) return;
  const c = globalThis.Passport && Passport.current(); if (!c || !c.mons) return;
  const own = {}, mons = [];
  for (const m of c.mons) {
   const n = /^n\d+$/.test(m.sp) ? Number(m.sp.slice(1)) : byName(m.species);
   // All my Pokémon (all-pc.js): every Pokémon in the save, small enough to keep on the save's card
   let l = Number(m.level) || 0;
   if (!l && /^u\d+$/.test(m.sp) && m.exp && globalThis.UnboundData) try { const id = Number(m.sp.slice(1)); l = UnboundData.level(m.exp >>> 0, UnboundData.growthRate(id)) || 0; } catch {}
   mons.push({ s: String(m.species || ''), n: n || 0, l, sh: m.shiny ? 1 : 0, w: m.where || '', k: String(m.nickname || '') });
   if (!n || n > DEXMAX) continue; own[n] = (own[n] || 0) | (m.shiny ? 3 : 1);
  }
  const k = stem(name).toLowerCase(), s = (await all()).filter(x => !x.deleted && x.stem === k).sort((a, b) => (b.opened || 0) - (a.opened || 0))[0];
  if (!s) return; // kept a moment later: try again next time
  dexSig = sig;
  const before = JSON.stringify([s.dex || null, s.mons || null]), now = JSON.stringify([own, mons]);
  if (before !== now) { s.dex = own; s.mons = mons; s.monsGame = c.game || ''; s.dexAt = Date.now(); await D.put(s); try { if (T.list) { const i = T.list.findIndex(x => x.id === s.id); if (i >= 0) T.list[i] = s; } } catch {} }
 }
 setInterval(() => { noteSpecies().catch(() => {}); }, 1000);

 globalThis.MySaves = Object.freeze({
  keep: (b, n, why, o) => keep(b, n, why || 'Opened', o || {}), open, openVersion, list: () => all(), stem, describe, ver: () => T.ver, cached: () => T.list, noteSpecies: () => { dexSig = ''; return noteSpecies(); },
  async versions(id) { V.versions = id; V.vrows = null; V.trash = false; schedule(); if (id) { V.vrows = await D.versions(id); schedule(); } },
  async exportVersion(vid) { const v = (await D.versions(V.versions)).find(x => x.id === vid), s = await D.get(V.versions); if (v && s) download(v.bytes, `${safe(s.meta.game)} - ${safe(s.name)} - ${new Date(v.at).toISOString().slice(0, 16).replace(/[T:]/g, '-')}${ext(s)}`); },
  async exportOne(id) { const s = await D.get(id); if (s) download(s.save, fileName(s)); },
  async rename(id) { const s = await D.get(id); if (!s) return; const n = prompt('Name for this save:', s.name); if (n && n.trim()) { s.name = n.trim().slice(0, 60); await D.put(s); } },
  async remove(id) { const s = await D.get(id); if (!s) return; s.deleted = Date.now(); await D.put(s); toast(`${s.name} moved to Trash. You can restore it for ${TRASH_DAYS} days.`); },
  async undelete(id) { const s = await D.get(id); if (!s) return; s.deleted = 0; await D.put(s); toast(`${s.name} is back.`); },
  async purge(id) { const s = await D.get(id); if (s && confirm(`Delete ${s.name} and all its versions for good? This can't be undone.`)) await D.drop(id); },
  trash(on) { V.trash = !!on; V.versions = ''; schedule(); },
  search(q) { V.q = q; schedule(); }, sort(k) { V.sort = k; remember(); schedule(); }, chip(k) { V.chip = V.chip === k ? '' : k; remember(); schedule(); },
  exportAll, async keepStorage() { const e = await PS().storage(true); ST.used = e.used; ST.kept = e.kept; schedule(); toast(e.kept ? 'The browser will keep this site’s saves.' : 'The browser said no for now. Exporting everything now and then keeps a copy safe.', !e.kept); },
  section, _D: D, _V: V, _keepUnsaved: keepUnsaved
 });

 const css = `.ms{display:grid;gap:12px}
.ms-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 16px}.ms-head h3{margin:0}.ms-head h3 small{font-size:.8rem;opacity:.7;font-weight:600;margin-left:6px}.ms-head .muted-note{margin:2px 0 0}
.ms-continue{position:relative;isolation:isolate;overflow:hidden;display:flex;align-items:center;gap:14px;width:100%;min-height:92px;padding:14px 18px;border:1px solid rgba(255,255,255,.14);border-radius:14px;cursor:pointer;text-align:left;font:inherit;color:#fff;background:#14171e}
.ms-continue:before{content:"";position:absolute;inset:0;z-index:-2;background:var(--ms-art) 70% 40%/cover no-repeat}.ms-continue:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,rgba(13,16,22,.95) 0,rgba(13,16,22,.8) 45%,rgba(13,16,22,.2))}
.ms-ctext{display:grid;gap:2px;flex:1;min-width:0}.ms-ctext small{font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:#ffcb05;font-weight:800}.ms-ctext b{font-size:1.2rem}.ms-ctext span{opacity:.9;font-size:.9rem}
.ms-cgo{flex:none;padding:10px 20px;border-radius:999px;background:#ffcb05;color:#1a1300;font-weight:800}
.ms-continue:hover .ms-cgo,.ms-continue:focus-visible .ms-cgo{filter:brightness(1.1)}
.ms-tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.ms-search{flex:1 1 220px;min-width:0;padding:9px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.35);color:inherit;font:inherit}
.ms-sort{display:inline-flex;gap:6px;align-items:center;font-size:13px}
.ms-chips{display:flex;flex-wrap:wrap;gap:6px}.ms-chip{padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:inherit;font:600 13px system-ui;cursor:pointer}.ms-chip[aria-pressed=true]{background:#ffcb05;color:#1a1300;border-color:#ffcb05}
.ms-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.ms-card{position:relative;isolation:isolate;overflow:visible;display:grid;grid-template-rows:1fr auto;border-radius:14px;background:#14171e;border:1px solid rgba(255,255,255,.1);min-width:0}
.ms-card.on{border-color:#ffcb05;box-shadow:0 0 0 1px #ffcb05}
.ms-art{position:absolute;inset:0 0 auto 0;height:86px;z-index:-1;border-radius:14px 14px 0 0;background:var(--ms-art) 60% 35%/cover no-repeat;opacity:.55;-webkit-mask:linear-gradient(#000 30%,transparent);mask:linear-gradient(#000 30%,transparent)}
.ms-body{display:grid;gap:3px;padding:12px 78px 4px 14px;min-width:0}
.ms-cover{position:absolute;top:10px;right:10px;width:60px;height:60px;z-index:1}.ms-cover .bx,.ms-ccover .bx{width:100%;height:100%}
.ms-ccover{flex:none;width:64px;height:64px;margin-right:12px}.ms-continue{display:flex;align-items:center}
.ms-art{filter:blur(10px) saturate(1.2)}
.ms-game{font-size:.7rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#ffcb05;text-shadow:0 1px 2px #000}
.ms-card h4{margin:0;font-size:1.1rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 1px 3px #000}
.ms-info{margin:0;font-size:.88rem}.ms-when{margin:0;font-size:.78rem;opacity:.7}
.ms-team{display:flex;gap:2px;min-height:40px;align-items:center}.ms-team img{width:40px;height:40px;image-rendering:pixelated;object-fit:contain}
.ms-mon-x{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.08);font-size:11px}
.ms-tag{font-style:normal;font-size:.68rem;padding:1px 6px;border-radius:6px;background:#ffcb05;color:#1a1300;letter-spacing:0;text-transform:none;margin-left:4px;text-shadow:none}
.ms-btns{display:flex;flex-wrap:wrap;gap:6px;padding:8px 14px 12px;align-items:center}
.ms-more{position:relative}.ms-more>summary{list-style:none;cursor:pointer}.ms-more>summary::-webkit-details-marker{display:none}
.ms-more-list{position:absolute;right:0;bottom:calc(100% + 6px);z-index:20;display:grid;gap:4px;padding:6px;border-radius:10px;background:#1b1f28;border:1px solid rgba(255,255,255,.15);box-shadow:0 10px 30px rgba(0,0,0,.5);min-width:140px}
.ms-del{color:#ff9b9b}
.ms-panel{padding:12px 14px;border-radius:12px;border:1px solid rgba(255,203,5,.35);background:rgba(255,203,5,.05)}
.ms-panel-head{display:flex;justify-content:space-between;align-items:center;gap:10px}.ms-panel-head h3{margin:0}
.ms-vlist{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:6px}.ms-vlist li{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 12px;padding:8px 10px;border-radius:10px;background:rgba(0,0,0,.25)}
.ms-vlist small{display:block;opacity:.75;font-size:.78rem}
.ms-quick{display:grid;gap:8px;margin:12px 0}.ms-quick-more{display:flex;flex-wrap:wrap;gap:6px}.ms-quick-more .btn small{display:block;font-size:.7rem;opacity:.7;font-weight:500}
.ms-foot{margin:0;font-size:12px;color:#aab2bf}.ms-link{background:none;border:0;padding:0;color:#e9ecf2;font:inherit;text-decoration:underline;cursor:pointer}
@media (max-width:640px){.ms-grid{grid-template-columns:1fr}.ms-continue{min-height:76px;padding:12px}.ms-cgo{padding:8px 14px}}
:root[data-theme=light] .ms-card,:root[data-theme=light] .ms-continue{color:#fff}`;
 const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
 try { const r = document.body.dataset.route || 'overview'; if (r === 'overview' || r === 'structure' || r === 'manager') UI.render(); } catch {}
})();
