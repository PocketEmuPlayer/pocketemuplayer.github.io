/* gifts.js — Mystery Gift & Pokémon files (route `gifts`).
 * - Official events: pick one from PKHeX's own list of real distributions for the open save's game (Gen III–V) and
 *   receive it, or save it as a gift file (Gen IV/V cards: .pgt / .pcd / .pgf).
 * - Files: open any single-Pokémon file (.pk1–.pk9, .ck3, .xk3, .bk4, .pb7, .pb8, .pa8 …) or gift file (.pgt, .pcd,
 *   .pgf, .wc4, .wc6–.wc9, .wc6full, .wc7full …). PKHeX reads it and checks it. A Pokémon file can go into the open save
 *   (moved forward the way PKHeX transfers do); a gift can be received, or saved as a Pokémon file.
 * - Out of the save: the gift cards stored in it, and any of its Pokémon, as files.
 * PKHeX makes and checks everything; the editor writes a Pokémon into the first empty PC slot through its own checks.
 * Item gifts (tickets, berries) can be read and saved, not received; the Event islands card on Story Progress covers the tickets.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const routes = globalThis.PxRoutes;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const ui = { save: '', list: null, gen: 0, busy: '', q: '', error: '', file: null, cards: null, cardsFor: '', mons: null, monsFor: '' };
 const kind = () => (globalThis.Gen3Editor && Gen3Editor.active ? 'gen3' : globalThis.ClassicEditor && ClassicEditor.active ? 'classic' : '');
 const open = () => (globalThis.PKHeXCheck ? PKHeXCheck.openSave() : null);
 const saveGen = () => { try { return kind() === 'gen3' ? 3 : kind() === 'classic' ? ClassicEditor._test.S.gen : 0; } catch { return 0; } };
 function receive(r, via) {
  if (!r.ok) throw new Error(r.error);
  r.via = via || 'Mystery Gift';
  const at = kind() === 'gen3' ? Gen3Editor.receiveGift(r) : ClassicEditor.receiveGift(r);
  toast(`${r.name}${via ? '' : ` from “${r.encounter}”`} is in Box ${at.box}, slot ${at.slot}.${r.legal ? '' : ' PKHeX flags it, so it may not be allowed in online play or HOME.'}${r.egg ? ' It arrives as an Egg, as the event gave it.' : ''}`, !r.legal);
 }
 const busy = async (what, fn) => { ui.busy = what; UI.render(); try { await fn(); } catch (e) { toast(e.message || String(e), true); } ui.busy = ''; UI.render(); };
 const dis = () => (ui.busy ? 'disabled' : '');

 if (routes) routes.gifts = { name: 'Mystery Gift & Pokémon files', group: 'Advanced', desc: 'Receive official events, and read or write gift files (.pgt, .pcd, .pgf, .wc6 …) and Pokémon files (.pk3, .pk4 …).', mode: 'Create', icon: 'spark', steps: [['Open a save', 'Red to White 2, for putting Pokémon in.'], ['Pick an event or a file', 'Or save one from your save.'], ['Receive', 'It goes into your PC.']], related: ['creation', 'passports'] };

 /* ---------- the file card ---------- */
 function fileInfoHTML(o) {
  const f = ui.file; if (!f) return '';
  const x = f.info, gen = saveGen(), canSave = o && !o.unsupported;
  if (x.kind === 'pk') {
   const legal = x.legal ? '<span class="pill verified">PKHeX: legal</span>' : `<span class="pill warn">PKHeX flags it</span><ul class="gf-reasons">${x.reasons.slice(0, 4).map(r => `<li>${E(r)}</li>`).join('')}</ul>`;
   const why = !canSave ? (o && o.unsupported ? E(o.unsupported) : 'Open a save from Red to White 2 to put it in.') : x.format > gen ? `This Pokémon file is from a Generation ${x.format} game; your save is Generation ${gen}. Pokémon only move forward to newer games.` : '';
   return `<div class="gf-file"><div><b>${E(x.nickname || x.name)}${x.nickname && x.nickname.toLowerCase() !== x.name.toLowerCase() ? ` (${E(x.name)})` : ''}${x.shiny ? ' ★' : ''}${x.egg ? ' (Egg)' : ''}</b>
    <small>Pokémon file ${E(x.ext ? '.' + x.ext : '')} · Generation ${x.format} · Lv.${x.level}${x.ot ? ` · OT ${E(x.ot)} (${x.tid})` : ''}${x.nature ? ` · ${E(x.nature)}` : ''}${x.item ? ` · holds ${E(x.item)}` : ''}</small>
    <small>${x.moves.map(E).join(' · ')}</small>${legal}</div>
    <div class="row">${why ? `<span class="muted-note">${why}</span>` : `<button class="btn primary" type="button" onclick="GiftsPage.importFile()" ${dis()}>Put into my save</button>`}</div></div>`;
  }
  const what = x.entity ? `${E(x.name)}${x.shiny ? ' ★' : ''}${x.egg ? ' (Egg)' : ''} · Lv.${x.level}${x.ot ? ` · OT ${E(x.ot)}` : ''}` : `Item: ${E(x.item || 'an item')}${x.quantity > 1 ? ` ×${x.quantity}` : ''}`;
  const recv = x.entity && canSave && gen === x.generation ? `<button class="btn primary" type="button" onclick="GiftsPage.receiveFile()" ${dis()}>Receive into my save</button>` : '';
  const note = !x.entity ? 'Item gifts can be read here, not received.' : !canSave ? (o && o.unsupported ? E(o.unsupported) : `Open a Generation ${x.generation} save to receive it, or save it as a Pokémon file.`) : gen !== x.generation ? `This gift is for Generation ${x.generation} games; your save is Generation ${gen}. You can still save it as a Pokémon file.` : '';
  return `<div class="gf-file"><div><b>${E(x.title)}</b><small>Gift file ${E(x.ext ? '.' + x.ext : '')} · ${E(x.type)} · Generation ${x.generation}${x.cardId ? ` · card #${x.cardId}` : ''}${x.used ? ' · already received' : ''}</small><small>${what}</small>${x.moves && x.moves.length ? `<small>${x.moves.map(E).join(' · ')}</small>` : ''}</div>
   <div class="row">${recv}${x.entity ? `<button class="btn" type="button" onclick="GiftsPage.giftToPk()" ${dis()}>Save as a Pokémon file</button>` : ''}${note ? `<span class="muted-note">${note}</span>` : ''}</div></div>`;
 }
 const fileCard = o => `<div class="card"><h3>Open a Pokémon file or gift file</h3><p class="muted-note">Pokémon files: .pk1 to .pk9, .ck3, .xk3, .bk4, .pb7, .pb8, .pa8. Gift files: .pgt, .pcd, .wc4 (Diamond to SoulSilver), .pgf (Black/White), .wc6 to .wc9 and .wc6full / .wc7full (X/Y onward). PKHeX reads and checks it in this browser; nothing is uploaded.</p>
  <div class="row"><label class="btn${ui.busy ? ' disabled' : ''}">Choose a file<input type="file" hidden onchange="GiftsPage.file(this)"></label>${ui.busy === 'file' ? '<span class="muted-note">Reading…</span>' : ''}</div>${fileInfoHTML(o)}</div>`;

 /* ---------- Showdown / PokéPaste text into the save ---------- */
 function pasteCard(o) {
  const can = o && !o.unsupported;
  const res = ui.sd ? `<div class="gf-list">${ui.sd.map(r => r.ok ? `<div class="gf-row"><div><b>${E(r.name)} Lv.${r.level}${r.shiny ? ' ★' : ''}</b><small>${r.added ? `In Box ${r.box}, slot ${r.slot}` : 'Not added'} · ${r.legal ? 'PKHeX: legal' : 'PKHeX flags it'}${r.encounter ? ` · from ${E(r.encounter)}` : ''}</small>${r.legal ? '' : `<small>${r.reasons.map(E).join(' · ')}</small>`}</div></div>` : `<div class="gf-row"><div><b>${E(r.label)}</b><small>${E(r.error)}</small></div></div>`).join('')}</div>` : '';
  return `<div class="card"><h3>Paste a team (Showdown format)</h3><p class="muted-note">The text damage calculators, team builders and PokéPaste use. Each Pokémon is made from a real encounter of your game that allows its moves, then given the set’s level, moves, nature, IVs, EVs, item and ability, and checked by PKHeX. Up to 30 at once, into the first empty PC slots.</p>
   <textarea id="gfSd" class="gf-sd" rows="8" placeholder="Pikachu @ Light Ball&#10;Level: 50&#10;Timid Nature&#10;- Thunderbolt&#10;- Quick Attack">${E(ui.sdText || '')}</textarea>
   <div class="row">${can ? `<button class="btn primary" type="button" onclick="GiftsPage.paste()" ${dis()}>${ui.busy === 'paste' ? 'Making…' : 'Add to my save'}</button>` : `<span class="muted-note">${o && o.unsupported ? E(o.unsupported) : 'Open a save from Ruby to White 2 first.'}</span>`}</div>${res}</div>`;
 }

 /* ---------- out of the save ---------- */
 function outCard(o) {
  const gen = saveGen();
  const cards = ui.cardsFor === o.name ? ui.cards : null, mons = ui.monsFor === o.name ? ui.mons : null;
  const cardPart = gen >= 4 ? `<h4>Gift cards kept in your save</h4>${cards ? (cards.length ? `<div class="gf-list">${cards.map((c, i) => `<div class="gf-row"><div><b>${E(c.info.title)}</b><small>${E(c.info.type)} · ${c.info.entity ? `${E(c.info.name)} Lv.${c.info.level}` : `Item: ${E(c.info.item)}`}${c.info.used ? ' · already received' : ''}</small></div><button class="btn" type="button" onclick="GiftsPage.saveCard(${i})">Save as file</button></div>`).join('')}</div>` : '<p class="muted-note">This save keeps no gift cards.</p>') : `<div class="row"><button class="btn" type="button" onclick="GiftsPage.cards()" ${dis()}>${ui.busy === 'cards' ? 'Reading…' : 'Show the cards'}</button></div>`}` : '';
  const monPart = `<h4>A Pokémon from your save as a file</h4>${mons ? `<div class="row"><select id="gfMon" class="bl-select" aria-label="Pokémon to save">${mons.map((m, i) => `<option value="${i}">${E(m.where)}: ${E(m.nickname)} Lv.${m.level}</option>`).join('')}</select><button class="btn" type="button" onclick="GiftsPage.exportMon()" ${dis()}>Save as a Pokémon file</button></div>` : `<div class="row"><button class="btn" type="button" onclick="GiftsPage.listMons()" ${dis()}>${ui.busy === 'mons' ? 'Reading…' : 'List my Pokémon'}</button></div>`}<p class="muted-note">The file is PKHeX’s own format for this game (.pk${gen || ''}), with your edits so far.</p>`;
  return `<div class="card"><h3>Save from ${E(o.name)} as files</h3>${cardPart}${monPart}</div>`;
 }

 Views.gifts = function () {
  let hero = ''; try { hero = pageHero('gifts', 'Mystery Gift & Pokémon files', 'Receive official event Pokémon made exactly as the real distribution gave them, and read or write gift files and Pokémon files.'); } catch {}
  const o = open();
  if (!o || o.unsupported) return `${hero}${fileCard(o)}<div class="card"><p>${o ? E(o.unsupported) : 'Open a save from Red to White 2 to receive events, put Pokémon files into it, or save its Pokémon and gift cards as files.'}</p>${o ? '' : '<button class="btn primary" type="button" onclick="HomeGallery.load()">Load a save</button>'}</div>`;
  const gen = saveGen();
  if (gen && gen < 3) return `${hero}${fileCard(o)}${outCard(o)}<div class="card"><p class="muted-note">Red, Blue, Yellow, Gold, Silver and Crystal had no Mystery Gift events the site can use.</p></div>`;
  const list = ui.save === o.name ? ui.list : null, q = ui.q.trim().toLowerCase();
  const head = `<div class="card"><h3>Official events for ${E(o.name)}</h3><p class="muted-note">The list comes from PKHeX: every real distribution it knows for this game. The first time, PKHeX downloads into this browser (about 5 MB).${gen >= 4 ? ' “Save file” keeps the event as a gift file (.pgt, .pcd or .pgf).' : ''}</p>${list ? '' : `<div class="row"><button class="btn primary" type="button" onclick="GiftsPage.load()" ${dis()}>${ui.busy === 'list' ? 'Loading events…' : 'Show events'}</button></div>`}${ui.error ? `<div class="notice warn">${E(ui.error)}</div>` : ''}`;
  const top = ui.file ? fileCard(o) : '', bottom = ui.file ? '' : fileCard(o);
  if (!list) return `${hero}${top}${head}</div>${bottom}${pasteCard(o)}${outCard(o)}`;
  const rows = list.filter(x => !q || `${x.name} ${x.title} ${x.ot}`.toLowerCase().includes(q));
  return `${hero}${top}${head}<div class="row"><input class="ft-search" placeholder="Search events or Pokémon…" value="${E(ui.q)}" oninput="GiftsPage.search(this.value)" aria-label="Search events"><span class="muted-note">${rows.length} of ${list.length}${rows.length > 300 ? ' (showing the first 300: search to find the rest)' : ''}</span></div>
   <div class="gf-list">${rows.slice(0, 300).map(x => `<div class="gf-row"><div><b>${E(x.name)}${x.shiny ? ' ★' : ''}${x.egg ? ' (Egg)' : ''}</b><small>${E(x.title)} · Lv.${x.level}${x.ot ? ` · OT ${E(x.ot)}` : ''}</small></div><div class="row">${ui.gen >= 4 ? `<button class="btn" type="button" onclick="GiftsPage.saveEvent(${x.i})" ${dis()}>Save file</button>` : ''}<button class="btn" type="button" onclick="GiftsPage.receive(${x.i})" ${dis()}>Receive</button></div></div>`).join('') || '<p class="muted-note">No events match.</p>'}</div></div>${bottom}${pasteCard(o)}${outCard(o)}`;
 };

 const where = w => { const p = /^Party (\d+)$/.exec(w); if (p) return `party:${p[1]}`; const b = /^Box (\d+) slot (\d+)$/.exec(w); return b ? `box:${b[1]}:${b[2]}` : ''; };
 async function readInto(f) {
  if (f.size > 0x40000) throw new Error(`${f.name} is too big to be a Pokémon or gift file.`);
  const file = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
  const r = await PKHeXCheck.readFile(file);
  if (!r.ok) throw new Error(`${f.name}: ${r.error}`);
  ui.file = { ...file, info: r.info };
 }
 globalThis.GiftsPage = Object.freeze({
  async load() {
   const o = open(); if (!o || o.unsupported) return;
   ui.busy = 'list'; ui.error = ''; UI.render();
   try { const r = await PKHeXCheck.events(o.bytes, o.name); if (!r.ok) throw new Error(r.error); ui.list = r.events; ui.gen = r.generation; ui.save = o.name; if (!r.events.length) ui.error = 'PKHeX has no event Pokémon for this game.'; }
   catch (e) { ui.error = `PKHeX couldn’t list events: ${e.message || e}`; }
   ui.busy = ''; UI.render();
  },
  search(v) { ui.q = v; clearTimeout(ui.t); ui.t = setTimeout(() => { UI.render(); const i = document.querySelector('#main .ft-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); },
  receive(i) { const o = open(); if (!o || o.unsupported) return; return busy('gift', async () => receive(await PKHeXCheck.gift(o.bytes, o.name, { index: i }))); },
  saveEvent(i) { const o = open(); if (!o || o.unsupported) return; return busy('gift', async () => { const r = await PKHeXCheck.giftFile(o.bytes, o.name, i); if (!r.ok) throw new Error(r.error); PKHeXCheck.save(r.file); toast(`Saved ${r.file.fileName}.`); }); },
  /* Any file: read it and show it (the old "gift file" button did this and received at once; now the card shows first). */
  file(input) { const f = input.files && input.files[0]; input.value = ''; if (!f) return; return busy('file', () => readInto(f)); },
  /* Files dropped on "Load a save" that are Pokémon or gift files come here. */
  async openFiles(files) { try { UI.go('gifts'); } catch {} const f = files[0]; if (f) await busy('file', () => readInto(f)); if (files.length > 1) toast('One file at a time here: the first one is open.'); },
  receiveFile() { const o = open(), f = ui.file; if (!o || o.unsupported || !f) return; return busy('gift', async () => receive(await PKHeXCheck.gift(o.bytes, o.name, { file: f }))); },
  importFile() { const o = open(), f = ui.file; if (!o || o.unsupported || !f) return; return busy('gift', async () => receive(await PKHeXCheck.importPk(o.bytes, o.name, f), 'Pokémon file')); },
  giftToPk() { const f = ui.file; if (!f) return; const o = open(); return busy('gift', async () => { const r = await PKHeXCheck.giftToPk(f, o && !o.unsupported ? o : null); if (!r.ok) throw new Error(r.error); PKHeXCheck.save(r.file); toast(`Saved ${r.file.fileName}.${r.info.legal ? '' : ' PKHeX flags it.'}`, !r.info.legal); }); },
  cards() { const o = open(); if (!o || o.unsupported) return; return busy('cards', async () => { const r = await PKHeXCheck.saveGifts(o.bytes, o.name); if (!r.ok) throw new Error(r.error); ui.cards = r.gifts; ui.cardsFor = o.name; }); },
  saveCard(i) { const c = ui.cards && ui.cards[i]; if (c) { PKHeXCheck.save(c.file); toast(`Saved ${c.file.fileName}.`); } },
  listMons() { const o = open(); if (!o || o.unsupported) return; return busy('mons', async () => { const r = await PKHeXCheck.check(o.bytes, o.name); if (!r || !r.ok) throw new Error((r && r.error) || 'PKHeX couldn’t read this save.'); ui.mons = r.mons.filter(m => where(m.where)); ui.monsFor = o.name; }); },
  exportMon() {
   const o = open(), sel = document.getElementById('gfMon'), m = ui.mons && sel && ui.mons[Number(sel.value)]; if (!o || o.unsupported || !m) return;
   return busy('gift', async () => { const r = await PKHeXCheck.exportPk(o.bytes, o.name, where(m.where)); if (!r.ok) throw new Error(r.error); PKHeXCheck.save(r.file); toast(`Saved ${r.file.fileName}.`); });
  },
  async paste() {
   const o = open(), el = document.getElementById('gfSd'); if (!o || o.unsupported || !el) return;
   ui.sdText = el.value; if (!ui.sdText.trim()) return toast('Paste a team first.', true);
   return busy('paste', async () => {
    const r = await PKHeXCheck.showdown(o.bytes, o.name, ui.sdText); if (!r.ok) throw new Error(r.error);
    const made = r.results.filter(x => x.ok);
    if (made.length) {
     if (kind() === 'gen3') for (const x of made) { try { const at = Gen3Editor.receiveGift({ ...x, via: 'Showdown paste' }); x.added = true; x.box = at.box; x.slot = at.slot; } catch (e) { x.added = false; x.reasons = [`The editor refused it: ${e.message || e}`, ...(x.reasons || [])]; x.legal = false; } }
     else { ClassicEditor.receiveGift({ bytes: r.bytes, name: `${made.length} Pokémon`, encounter: 'Showdown paste', box: made[0].box, slot: made[0].slot, via: 'Showdown paste' }); made.forEach(x => { x.added = true; }); }
    }
    ui.sd = r.results;
    const added = made.filter(x => x.added !== false);
    toast(`${added.length} of ${r.results.length} added to your PC.${made.some(x => !x.legal) ? ' Some are flagged or not added (see the list).' : ''}`, made.some(x => !x.legal) || added.length < r.results.length);
   });
  },
  _ui: ui
 });
 const st = document.createElement('style');
 st.textContent = '.gf-list{display:grid;gap:6px;margin-top:10px;max-height:70vh;overflow:auto}.gf-row{display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 10px}.gf-row b,.gf-row small{display:block}.gf-row small{font-size:12px;color:var(--th-muted)}.gf-row .row{flex-wrap:nowrap}.gf-file{display:grid;gap:8px;margin-top:12px;border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:10px 12px}.gf-file b,.gf-file small{display:block}.gf-file small{font-size:12px;color:var(--th-muted);margin-top:2px}.gf-reasons{margin:6px 0 0 18px;font-size:12px}.gf-sd{width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:inherit;padding:8px;font:13px/1.4 ui-monospace,monospace;margin:6px 0}@media (max-width:560px){.gf-row{flex-wrap:wrap}}';
 document.head.appendChild(st);
})();
