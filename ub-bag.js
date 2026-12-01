/* ub-bag.js — the Unbound / Radical Red editor (index.html `state`) on the Inventory page every editor shares
 * (bag-page.js). Unbound: the Items pocket; Radical Red: all five pockets (cfru-profile.js bagRows). Writes go through
 * the editor's own checked FullInventoryService (setStack / setQuantity).
 */
(() => {
 'use strict';
 if (!globalThis.BagPage || typeof Views === 'undefined') return;
 const U = { pocket: '' };
 const rr = () => { try { return globalThis.CFRUProfile && CFRUProfile.current === 'radicalred'; } catch { return false; } };
 function allowed(pocketName, pocketNo) {
  if (!rr()) return unboundPocketItemChoices().map(x => [x.id, x.name]);
  const R = globalThis.RadicalRedData, out = [];
  for (const [id, n] of Object.entries(ITEM_NAMES || {})) { const i = Number(id); if (!i || !n || n === '????????') continue; if ((R && R.pockets ? Number(R.pockets[i]) || 1 : 1) === pocketNo) out.push([i, n]); }
  return out.sort((a, b) => String(a[1]).localeCompare(String(b[1])));
 }
 function pockets() {
  const rows = InventoryRepository.rows(state), by = new Map();
  for (const r of rows) { const name = r.pocketName || 'Items'; if (!by.has(name)) by.set(name, { id: name, name, no: r.pocket || 1, slots: 0, maxQty: FullInventoryService.maxStack || 999, hasQty: true, items: [] }); const p = by.get(name); p.slots++; if (r.id && r.qty) p.items.push({ item: r.id, name: UnboundData.item(r.id), qty: r.qty, key: r.offset }); }
  const list = [...by.values()]; list.forEach(p => { p.allowed = allowed(p.name, p.no); }); return list;
 }
 /* Money: save section 1 at 0x290, as in FireRed, XOR the security key at section 0 + 0xF20 (0 in Unbound: CFRU turns
    the scrambling off). Found in CasuallyUnbound (₽962,719 on the trainer card) and checked in the game. */
 const u32 = (r, o) => (r[o] | r[o + 1] << 8 | r[o + 2] << 16 | r[o + 3] << 24) >>> 0;
 const moneyKey = () => { const s0 = SaveEngine.activeSection(state, 0); return s0 ? u32(state.raw, s0.offset + 0xF20) : 0; };
 const readMoney = () => { const s1 = SaveEngine.activeSection(state, 1); return s1 ? (u32(state.raw, s1.offset + 0x290) ^ moneyKey()) >>> 0 : 0; };
 BagPage.use('unbound', {
  pick(id) { U.pocket = id; UI.render(); },
  set(p, item, qty, key) { FullInventoryService.setStack(state, key, item, qty); UI.render(); },
  add(p, item, qty) {
   try { FullInventoryService.setQuantity(state, item, qty); }
   catch (e) { if (/capacity/i.test(e.message || '')) { const pk = pockets().find(x => x.id === p); throw new Error(`${p} is full${pk ? ` (${pk.items.length} of ${pk.slots})` : ''}. Remove an item first, then add ${UnboundData.item(item)}.`); } throw e; }
   UI.render(); UI.toast(`${UnboundData.item(item)}: ${qty}.`);
  },
  money(v) {
   const before = readMoney(); if (v === before) return UI.toast(`Money is already ${v.toLocaleString()}.`);
   const s1 = SaveEngine.activeSection(state, 1), w = new Uint8Array(4), x = (v ^ moneyKey()) >>> 0; w[0] = x & 255; w[1] = x >> 8 & 255; w[2] = x >> 16 & 255; w[3] = x >>> 24;
   TransactionService.run(state, `Money ${before.toLocaleString()} → ${v.toLocaleString()}`, tx => tx.write(s1.offset + 0x290, w, 'money'), cand => { const t = SaveEngine.activeSection(cand, 1); return !!t && ((cand.raw[t.offset + 0x290] | cand.raw[t.offset + 0x291] << 8 | cand.raw[t.offset + 0x292] << 16 | cand.raw[t.offset + 0x293] << 24) >>> 0) === x; });
   UI.render(); UI.toast(`Money is now ${v.toLocaleString()}.`);
  }
 });
 /* Trainer card for Unbound / Radical Red (5-hour loop, round 72): name (7 letters + end mark) at section 0 + 0x00 and
    boy/girl at + 0x08, as in FireRed; written through TransactionService like money (section checksums fixed, then read
    back). Shown on Story Progress, beside the badges. */
 const trRead = () => { const s0 = SaveEngine.activeSection(state, 0); if (!s0 || !globalThis.Gen3Classic) return null; return { name: Gen3Classic.decode(state.raw.subarray(s0.offset, s0.offset + 8), 2) || '', girl: !!state.raw[s0.offset + 8], s0 }; };
 globalThis.UbTrainer = Object.freeze({
  html() { let t = null; try { t = state && trRead(); } catch {} if (!t) return '';
   return `<section class="card"><h3>Trainer card</h3><div class="row g3-inline"><label>Name <input id="ubTrName" maxlength="7" value="${String(t.name).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}" aria-label="Trainer name"></label><label>Player <select id="ubTrGender" aria-label="Player character"><option value="0"${t.girl ? '' : ' selected'}>Boy</option><option value="1"${t.girl ? ' selected' : ''}>Girl</option></select></label><button class="btn primary" type="button" onclick="UbTrainer.save()">Save trainer card</button></div><p class="muted-note">Pokémon you already caught keep the trainer name they were caught with, just as in the game.</p></section>`; },
  save() {
   try {
    const t = trRead(); if (!t) throw new Error('Open your save first.');
    const name = String(document.getElementById('ubTrName')?.value || '').trim(), girl = document.getElementById('ubTrGender')?.value === '1';
    if (!name) throw new Error('Type a trainer name.');
    const enc = Gen3Classic.encode(name, 7, 2); if (!enc) throw new Error('That name uses a letter the game can’t show.');
    const w = new Uint8Array(8).fill(0xFF); w.set(enc.subarray ? enc.subarray(0, 7) : enc.slice(0, 7));
    if (name === t.name && girl === t.girl) return UI.toast('The trainer card is already like that.');
    TransactionService.run(state, `Trainer card: ${t.name} → ${name}`, tx => { tx.write(t.s0.offset, w, 'trainer name'); tx.write(t.s0.offset + 8, new Uint8Array([girl ? 1 : 0]), 'trainer gender'); },
     cand => { const c0 = SaveEngine.activeSection(cand, 0); return !!c0 && Gen3Classic.decode(cand.raw.subarray(c0.offset, c0.offset + 8), 2) === name && !!cand.raw[c0.offset + 8] === girl; });
    UI.render(); UI.toast(`Trainer card saved: ${name}.`);
   } catch (e) { UI.toast(e.message || String(e), true); }
  }
 });
 addEventListener('DOMContentLoaded', () => {
  { const sb = Views.story; if (sb) Views.story = function (...a) { const h = sb.apply(this, a); let st = null; try { st = state; } catch {} return st && st.raw ? h.replace(/(<\/div>\s*)?$/, m => UbTrainer.html() + m) : h; }; }
  const base = Views.inventory;
  Views.inventory = function (...a) {
   let st = null; try { st = state; } catch {}
   if (!st || !st.raw) return base.apply(this, a);
   const ps = pockets(); if (!ps.length) return base.apply(this, a);
   const hero = (() => { try { return pageHero('inventory', 'Inventory', 'Your bag. Every change is checked and can be undone in Save Manager.'); } catch { return '<h1>Inventory</h1>'; } })();
   return hero + BagPage.html({ ed: 'unbound', money: { value: readMoney(), max: 999999 }, pockets: ps, current: U.pocket || ps[0].id });
  };
 });
})();
