/* gen67-items.js — the Inventory page for X/Y, Omega Ruby/Alpha Sapphire, Sun/Moon, Ultra Sun/Ultra Moon and Let's Go
 * (the games the site's own editors don't cover). The bag's pockets, money, and the items your Pokémon hold, with
 * Mega Stones (and the Red/Blue Orb for Primal Groudon and Kyogre) matched to the Pokémon that use them.
 * Everything is read and written by PKHeX (pkhex-check.js items / setItems): it knows which items each game has, which
 * pocket each goes in and which can be held, and it fixes the save's checksums. Works on a copy in memory; the
 * original file is never changed. Every change can be undone; Download gives the edited save.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch { alert(m); } };
 const refresh = () => { try { UI.render(); } catch {} };
 const PROFILES = { xy: 'Pokémon X or Y', oras: 'Pokémon Omega Ruby or Alpha Sapphire', sm: 'Pokémon Sun or Moon', usum: 'Pokémon Ultra Sun or Ultra Moon', lgpe: 'Pokémon Let’s Go, Pikachu! or Let’s Go, Eevee!' };
 const GAME = { X: 'Pokémon X', Y: 'Pokémon Y', OR: 'Pokémon Omega Ruby', AS: 'Pokémon Alpha Sapphire', SN: 'Pokémon Sun', MN: 'Pokémon Moon', US: 'Pokémon Ultra Sun', UM: 'Pokémon Ultra Moon', GP: 'Pokémon Let’s Go, Pikachu!', GE: 'Pokémon Let’s Go, Eevee!' };
 const supports = p => Object.prototype.hasOwnProperty.call(PROFILES, String(p || ''));

 const S = { active: false, busy: false, name: '', profile: '', input: null, bytes: null, info: null, hist: [], changes: [], dl: 0, pocket: '', q: '', all: false };
 const active = () => { let st = null; try { st = state; } catch {} return S.active && !st && !(globalThis.Gen3Editor && Gen3Editor.active) && !(globalThis.ClassicEditor && ClassicEditor.active); };
 const pending = () => S.changes.length - Math.min(S.changes.length, S.dl);
 const nameOf = id => (S.info && S.info.names && S.info.names[id]) || (id ? `Item #${id}` : '');
 const gameName = () => (S.info && GAME[S.info.game]) || PROFILES[S.profile] || 'this game';
 const whereLabel = w => { const p = String(w).split(':'); return p[0] === 'party' ? `Party slot ${p[1]}` : `Box ${p[1]}, slot ${p[2]}`; };

 /* ---------- opening ---------- */
 async function load(bytes) { const r = await PKHeXCheck.items(bytes, S.name); if (!r.ok) throw new Error(r.error || 'PKHeX couldn’t read this save.'); return r; }
 async function open(bytes, name, profile) {
  if (!supports(profile)) throw new Error(`Editing ${name} isn't available.`);
  if (!globalThis.PKHeXCheck || !PKHeXCheck.items) throw new Error('The item editor needs PKHeX, which didn’t load.');
  if (S.active && pending() && S.name !== name && !confirm(`You have ${pending()} change${pending() === 1 ? '' : 's'} to ${S.name} that you haven't downloaded. Opening ${name} will drop them. Continue?`)) return false;
  const u = new Uint8Array(bytes);
  S.name = name; // PKHeX reads some saves by their file name (main), so it's set before the first read
  const info = await load(u);
  // one editor at a time, like the other editors do it
  try { if (globalThis.Gen3Editor && Gen3Editor.active) { if (globalThis.Gen3Shelf && !Gen3Shelf.keepBeforeLeaving(name)) return false; Gen3Editor.close(); } } catch {}
  try { if (globalThis.ClassicEditor && ClassicEditor.active) ClassicEditor.close(); } catch {}
  Object.assign(S, { active: true, busy: false, name, profile, input: u.slice(), bytes: u.slice(), info, hist: [], changes: [], dl: 0, pocket: '', q: '', all: false, signErr: '' });
  // Sun/Moon and Ultra Sun/Ultra Moon: find out now, not at the first edit, whether this save can be signed again
  if (/^(sm|usum)$/.test(profile) && globalThis.Gen7Sign) { const input = S.input; Gen7Sign.selfTest(input).then(() => { if (S.input === input) S.signFor = input; }, e => { if (S.input === input) { S.signErr = e.message || String(e); refresh(); } }); }
  const n = (info.megas || []).length;
  try { ThemeLayer.refresh(); } catch {}
  toast(`Opened ${name} (${gameName()}) in Inventory: its bag${info.canHold ? ', held items' : ''} and ${n} Mega Stone${n === 1 ? '' : 's'}. Your original file stays unchanged.`);
  try { UI.go('inventory'); } catch { refresh(); }
  return true;
 }
 async function openArchive(id) {
  const L = globalThis.Librarian; if (!L) return false;
  const a = await L.store.get('archives', id); if (!a || !a.bytes || !supports(a.profile)) return false;
  return open(new Uint8Array(a.bytes), a.name, a.profile);
 }
 function close() {
  if (S.active && pending() && !confirm(`You have ${pending()} change${pending() === 1 ? '' : 's'} to ${S.name} that you haven't downloaded. Close it anyway?`)) return;
  S.active = false; try { ThemeLayer.refresh(); } catch {} refresh();
 }

 /* ---------- changes (PKHeX writes; the result is read back before it's kept) ---------- */
 async function apply(change, text) {
  if (S.busy) return toast('Still saving the last change…', true);
  S.busy = true; refresh();
  try {
   const r = await PKHeXCheck.setItems(S.bytes, S.name, change);
   if (!r.ok) throw new Error(r.error || 'PKHeX didn’t make the change.');
   if (r.needsSign) r.bytes = await sign7(r.bytes);
   const info = await load(r.bytes);
   S.hist.push({ bytes: S.bytes, info: S.info }); if (S.hist.length > 100) S.hist.shift();
   S.bytes = r.bytes; S.info = info; S.changes.push({ text, at: new Date().toLocaleTimeString() });
   toast(text + (r.notes && r.notes.length ? ` Note: ${r.notes[0]}` : ''), !!(r.notes && r.notes.length));
  } catch (e) { toast(`${e.message || e} Nothing was changed.`, true); }
  finally { S.busy = false; refresh(); }
 }
 /* Sun/Moon and Ultra Sun/Ultra Moon: PKHeX sets every checksum and the signature is made here with Web Crypto
    (gen7-sign.js), with the same safety checks as the site's Gen 7 box tools: the signer must first reproduce this
    save's own signature, and signing may change nothing but the signature. */
 async function sign7(out) {
  if (!globalThis.Gen7Sign) throw new Error('The Gen 7 signer didn’t load.');
  const start = (out.length === 0x6cc00 ? 0x6c000 : 0x6ba00) + 0x100;
  if (S.signErr) throw new Error(S.signErr);
  if (S.signFor !== S.input) { await Gen7Sign.selfTest(S.input); S.signFor = S.input; }
  const signed = await Gen7Sign.sign(out);
  if (signed.length !== out.length) throw new Error('Signing changed the save’s size.');
  for (let i = 0; i < signed.length; i++) if (signed[i] !== out[i] && (i < start || i >= start + 128)) throw new Error('Signing changed more than the signature.');
  return signed;
 }
 const pouch = type => S.info.pouches.find(p => p.type === type);
 const pouchFor = id => S.info.pouches.find(p => p.legal.includes(id));
 // a pocket's list with one item set to qty (0 removes it); a new item goes in the first free place
 function withItem(p, id, qty) {
  const list = p.items.map(x => ({ id: x.id, count: x.count })), at = list.findIndex(x => x.id === id);
  if (qty <= 0) { if (at >= 0) list.splice(at, 1); }
  else if (at >= 0) list[at].count = qty;
  else { if (list.length >= p.slots) throw new Error(`${p.name} is full (${p.slots} different items).`); list.push({ id, count: qty }); }
  return list;
 }

 const A = {
  undo() { const h = S.hist.pop(); if (!h) return; S.bytes = h.bytes; S.info = h.info; const c = S.changes.pop(); if (S.dl > S.changes.length) S.dl = S.changes.length; toast(`Undone: ${c ? c.text : 'last change'}`); refresh(); },
  download() {
   const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([S.bytes], { type: 'application/octet-stream' })), download: S.name });
   document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
   S.dl = S.changes.length; toast(`Downloaded ${S.name} with your changes. Put it back where the game (or your save manager) reads it.`); refresh();
  },
  // Every Mega Stone this game has (and the orbs), one of each, into the pocket each belongs in
  async allStones() {
   const megas = S.info.megas || []; if (!megas.length) return toast('This game has no Mega Stones.', true);
   const by = new Map();
   for (const m of megas) {
    const p = pouchFor(m.item); if (!p) continue;
    const list = by.get(p.type) || p.items.map(x => ({ id: x.id, count: x.count }));
    if (!list.some(x => x.id === m.item)) list.push({ id: m.item, count: 1 });
    by.set(p.type, list);
   }
   for (const [type, list] of by) { const p = pouch(type); if (list.length > p.slots) return toast(`${p.name} has room for ${p.slots} different items; it would need ${list.length}.`, true); }
   const added = megas.filter(m => { const p = pouchFor(m.item); return p && !p.items.some(x => x.id === m.item); }).length;
   if (!added) return toast('You already have every Mega Stone this game has.');
   await apply({ bag: [...by].map(([type, items]) => ({ type, items })) }, `Added ${added} Mega Stone${added === 1 ? '' : 's'} to the bag.`);
  },
  // Give a Pokémon an item to hold (0 takes it). A stone also goes into the bag if it isn't there, so it's "owned".
  async give(where, item) {
   item = Number(item) | 0;
   const m = S.info.mons.find(x => x.where === where); if (!m) return;
   const nick = m.nickname || m.name;
   await apply({ held: [{ where, item }] }, item ? `${nick} (${whereLabel(where)}) now holds ${nameOf(item)}.` : `${nick} (${whereLabel(where)}) isn't holding anything now.`);
  },
  giveTyped(where) {
   const el = document.getElementById('g67held-' + where.replace(/:/g, '-')); const v = String(el && el.value || '').trim().toLowerCase();
   if (!v) return A.give(where, 0);
   const id = (S.info.held || []).find(i => nameOf(i).toLowerCase() === v || String(i) === v.replace(/^#/, ''));
   if (!id) return toast('Choose an item from the list (only items this game lets Pokémon hold).', true);
   A.give(where, id);
  },
  // Every Pokémon in the party that can Mega Evolve gets its stone (X for Charizard and Mewtwo unless it holds Y)
  async partyStones() {
   const ch = [];
   for (const m of S.info.mons) { if (!m.where.startsWith('party') || m.egg || !m.stones.length || m.stones.includes(m.item)) continue; ch.push({ where: m.where, item: m.stones[0] }); }
   if (!ch.length) return toast('No one in your party can Mega Evolve without their stone (or they already hold it).');
   await apply({ held: ch }, `${ch.length} Pokémon in your party now hold their Mega Stone${ch.length === 1 ? '' : 's'}.`);
  },
  search(v) { S.q = v; const keep = document.activeElement && document.activeElement.id === 'g67q'; refresh(); if (keep) { const s = document.getElementById('g67q'); if (s) { s.focus(); s.setSelectionRange(v.length, v.length); } } },
  showAll(v) { S.all = !!v; refresh(); },
  close
 };

 if (globalThis.BagPage) BagPage.use('g67', {
  pick(id) { S.pocket = id; refresh(); },
  set(type, item, qty) { const p = pouch(type); if (!p) return; qty = Math.min(p.max, qty); apply({ bag: [{ type, items: withItem(p, item, qty) }] }, qty ? `${nameOf(item)}: ${qty} in ${p.name}.` : `Removed ${nameOf(item)} from ${p.name}.`); },
  add(type, item, qty) { const p = pouch(type); if (!p) return; apply({ bag: [{ type, items: withItem(p, item, qty) }] }, `${nameOf(item)}: ${qty} in ${p.name}.`); },
  money(v) { apply({ money: v }, `Money set to ${Number(v).toLocaleString()}.`); }
 });

 /* ---------- the page ---------- */
 function megaCard() {
  const I = S.info, megas = I.megas || [];
  if (!megas.length) return '';
  const have = new Set(I.pouches.flatMap(p => p.items.map(x => x.id)));
  const missing = megas.filter(m => !have.has(m.item)).length;
  const q = S.q.trim().toLowerCase();
  const lgpe = !I.canHold;
  // Let’s Go keeps every Pokémon in one storage list and the party only points into it: list each one once
  const mons = I.mons.filter(m => !m.egg && !(lgpe && m.where.startsWith('party')) && (S.all || m.stones.length) && (!q || `${m.name} ${m.nickname}`.toLowerCase().includes(q)));
  const shown = mons.slice(0, 150);
  const opts = `<datalist id="g67heldList">${(I.held || []).map(i => `<option value="${E(nameOf(i))}"></option>`).join('')}</datalist>`;
  const row = m => {
   const id = 'g67held-' + m.where.replace(/:/g, '-');
   const stoneBtns = m.stones.map(s => m.item === s ? `<span class="g67-ok">✓ holds ${E(nameOf(s))}</span>` : `<button class="btn primary" type="button" ${S.busy ? 'disabled' : ''} onclick="Gen67Items.give('${m.where}',${s})">Give ${E(nameOf(s))}</button>`).join('');
   return `<div class="g67-mon"><div><b>${E(m.nickname || m.name)}</b>${m.nickname && m.nickname !== m.name ? ` <small>(${E(m.name)})</small>` : ''}<small> · Lv.${m.level}${lgpe ? '' : ` · ${E(whereLabel(m.where))}`}</small><small class="g67-held">${lgpe ? m.stones.map(s => `${E(nameOf(s))}: ${have.has(s) ? 'in your bag ✓' : 'not in your bag yet'}`).join(' · ') : `Holding: ${m.item ? E(nameOf(m.item)) : 'nothing'}`}</small></div>
    <div class="row">${I.canHold ? stoneBtns : ''}${I.canHold ? `<input id="${id}" list="g67heldList" placeholder="Other item…" aria-label="Item for ${E(m.nickname || m.name)} to hold" style="max-width:12rem"><button class="btn" type="button" ${S.busy ? 'disabled' : ''} onclick="Gen67Items.giveTyped('${m.where}')">Hold</button>${m.item ? `<button class="btn" type="button" ${S.busy ? 'disabled' : ''} onclick="Gen67Items.give('${m.where}',0)">Take item</button>` : ''}` : ''}</div></div>`;
  };
  return `<div class="card g67-mega"><h3>Mega Stones</h3>
   <p class="muted-note">${E(gameName())} has ${megas.length} Mega Stone${megas.length === 1 ? '' : 's'}${megas.some(m => /Orb$/.test(m.itemName)) ? ' (counting the Red and Blue Orbs for Primal Groudon and Kyogre)' : ''}. You have ${megas.length - missing}.
   ${lgpe ? 'In Let’s Go, Pokémon don’t hold Mega Stones: having the stone in your bag is enough to Mega Evolve (after you get the Mega Bracelet).' : 'A Pokémon Mega Evolves in battle while it holds its own stone, once you have the Mega Ring (or Key Stone) from the story. Rayquaza needs the move Dragon Ascent instead of a stone.'}</p>
   <div class="row"><button class="btn primary" type="button" ${S.busy || !missing ? 'disabled' : ''} onclick="Gen67Items.allStones()">${missing ? `Add the ${missing} missing stone${missing === 1 ? '' : 's'} to the bag` : 'You have every stone'}</button>${lgpe ? '' : `<button class="btn" type="button" ${S.busy ? 'disabled' : ''} onclick="Gen67Items.partyStones()">Give my party their stones</button>`}</div>
   <details class="g67-list"${q || S.all ? ' open' : ''}><summary>Which stone is whose (${megas.length})</summary><div class="g67-stones">${megas.map(m => `<span class="${have.has(m.item) ? 'have' : ''}">${E(m.itemName)} → ${E(m.name)}${/Primal/.test(m.form) ? ' (Primal)' : ''}</span>`).join('')}</div></details>
   <h4>${lgpe ? 'Your Pokémon that can Mega Evolve' : 'Held items'}</h4>
   <div class="row"><input id="g67q" type="search" value="${E(S.q)}" placeholder="Find a Pokémon…" aria-label="Find a Pokémon" oninput="Gen67Items.search(this.value)" style="max-width:14rem">${lgpe ? '' : `<label><input type="checkbox" ${S.all ? 'checked' : ''} onchange="Gen67Items.showAll(this.checked)"> Every Pokémon, not only the ones that can Mega Evolve</label>`}</div>
   ${opts}<div class="g67-mons">${shown.map(row).join('') || `<div class="notice">${q ? 'No Pokémon matches.' : S.all ? 'No Pokémon in this save.' : 'None of your Pokémon can Mega Evolve. Tick “Every Pokémon” to give items to the others.'}</div>`}</div>
   ${mons.length > shown.length ? `<p class="muted-note">Showing the first ${shown.length} of ${mons.length}. Search to find the others.</p>` : ''}</div>`;
 }
 function page() {
  const I = S.info, cur = I.pouches.find(p => p.type === S.pocket) ? S.pocket : (I.pouches.find(p => p.legal.length) || I.pouches[0]).type;
  const head = `<div class="card g67-head"><div><h2>Inventory</h2><p class="muted-note">${E(S.name)} · ${E(gameName())}. Changes are made by PKHeX on a copy; your original file stays unchanged.${S.busy ? ' <b>Saving…</b>' : ''}</p>${S.signErr ? `<p class="notice">${E(S.signErr)} You can still look through the bag and Pokémon.</p>` : ''}</div>
   <div class="row"><button class="btn" type="button" ${S.hist.length && !S.busy ? '' : 'disabled'} onclick="Gen67Items.undo()">Undo</button><button class="btn primary" type="button" ${S.busy ? 'disabled' : ''} onclick="Gen67Items.download()">Download save${pending() ? ` (${pending()} change${pending() === 1 ? '' : 's'})` : ''}</button><button class="btn" type="button" onclick="Gen67Items.close()">Close</button></div></div>`;
  const bag = BagPage.html({
   ed: 'g67', money: I.maxMoney ? { value: I.money, max: I.maxMoney } : null, current: cur,
   pockets: I.pouches.filter(p => p.legal.length).map(p => ({ id: p.type, name: p.name, slots: p.slots, maxQty: p.max, hasQty: p.max > 1, items: p.items.map(x => ({ item: x.id, name: nameOf(x.id), qty: x.count })), allowed: p.legal.map(i => [i, nameOf(i)]).filter(a => a[1] && a[1] !== '???' && !/^\(?None\)?$/.test(a[1])) }))
  });
  return head + megaCard() + bag;
 }
 const base = Views.inventory;
 Views.inventory = function (...a) {
  if (!active() || !S.info) return base.apply(this, a);
  try { return page(); } catch (e) { return `<div class="notice">The bag couldn’t be shown: ${E(e.message || e)}</div>`; }
 };
 addEventListener('beforeunload', e => { if (S.active && pending()) { e.preventDefault(); e.returnValue = ''; } });

 { const st = document.createElement('style'); st.textContent = '.g67-head{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center}.g67-head h2{margin:0}.g67-mons{display:grid;gap:8px;margin-top:8px}.g67-mon{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}.g67-mon>div:first-child{display:grid}.g67-held{opacity:.8}.g67-ok{color:#9fd99a;font-weight:600}.g67-stones{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.g67-stones span{font-size:12px;padding:3px 8px;border-radius:999px;border:1px solid rgba(255,255,255,.15);opacity:.65}.g67-stones span.have{opacity:1;border-color:#9fd99a}.g67-list summary{cursor:pointer;margin:6px 0}'; document.head.appendChild(st); }
 globalThis.Gen67Items = Object.freeze({ supports, open, openArchive, close, ...A, unsaved: () => (S.active && pending() ? S.bytes.slice() : null), get active() { return active(); }, get name() { return S.active ? S.name : ''; }, get profile() { return S.active ? S.profile : ''; }, get game() { return S.active ? gameName() : ''; }, _S: S });
})();
