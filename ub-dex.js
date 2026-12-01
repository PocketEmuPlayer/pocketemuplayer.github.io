/* ub-dex.js — Pokédex (seen / caught) and badges for the Unbound / Radical Red editor, so the shared Living Dex and Story
 * Progress pages can edit them like every other game's.
 * Found 2026-11-26 by matching the species in real saves against bit-fields (CasuallyUnbound: all 143 owned species set,
 * caught ⊆ seen): save section 1, one bit per National Pokédex number (bit n-1):
 *   Unbound      seen 0x310, caught 0x38D (125 bytes each)
 *   Radical Red  seen 0x310, caught 0x3B4 (164 bytes each)
 * Species -> National number: each ROM's own table (cfru-dex-data.js). Badges: the flags the editor already reads
 * (StoryService.eventFlag; FireRed's 0x820–0x827 in both games). All writes go through TransactionService, which checks
 * the result and keeps the section checksums right.
 */
(() => {
 'use strict';
 if (!globalThis.CfruDex) return;
 const has = () => { try { return !!(state && state.raw); } catch { return false; } };
 const isRR = () => { try { return CFRUProfile.current === 'radicalred'; } catch { return false; } };
 const L = () => isRR() ? { seen: 0x310, caught: 0x3B4, bytes: 164, table: CfruDex.radicalred, data: () => globalThis.RadicalRedData && RadicalRedData.species } : { seen: 0x310, caught: 0x38D, bytes: 125, table: CfruDex.unbound };
 const size = () => { const l = L(); return Math.min(l.bytes * 8, Math.max(...l.table)); };
 const natOf = speciesId => L().table[Number(speciesId) - 1] || 0;
 let names = null, namesFor = '';
 function name(n) { // the game's own name for a National number
  const key = isRR() ? 'rr' : 'ub';
  if (namesFor !== key) { names = new Map(); namesFor = key; L().table.forEach((v, i) => { if (v && !names.has(v)) { let s = ''; try { s = String(UnboundData.species(i + 1) || '').replace(/\s*\(#\d+\)\s*$/, ''); } catch {} if (s && s !== '?') names.set(v, s); } }); }
  return names.get(n) || `#${n}`;
 }
 function bits(raw, off, nbytes) { const out = []; for (let n = 1; n <= nbytes * 8; n++) if (raw[off + ((n - 1) >> 3)] >> ((n - 1) & 7) & 1) out.push(n); return out; }
 function pack(list, nbytes) { const b = new Uint8Array(nbytes); for (const n of list) if (n >= 1 && n <= nbytes * 8) b[(n - 1) >> 3] |= 1 << ((n - 1) & 7); return b; }
 const UbDex = {
  get available() { return has(); },
  natOf, name, size,
  view() { const l = L(), sec = SaveEngine.activeSection(state, 1); if (!sec) throw new Error('The save’s Pokédex section can’t be found.'); return { seen: bits(state.raw, sec.offset + l.seen, l.bytes), caught: bits(state.raw, sec.offset + l.caught, l.bytes), size: size() }; },
  set(seen, caught, text) {
   const l = L(), c = [...new Set(caught)], s = [...new Set([...seen, ...c])]; // caught ones are seen too
   const sb = pack(s, l.bytes), cb = pack(c, l.bytes);
   TransactionService.run(state, text || 'Pokédex', tx => { const sec = SaveEngine.activeSection(state, 1); tx.write(sec.offset + l.seen, sb, 'Pokédex seen flags'); tx.write(sec.offset + l.caught, cb, 'Pokédex caught flags'); },
    cand => { const sec = SaveEngine.activeSection(cand, 1); return !!sec && sb.every((v, i) => cand.raw[sec.offset + l.seen + i] === v) && cb.every((v, i) => cand.raw[sec.offset + l.caught + i] === v); });
  }
 };
 /* Badges: set or clear a badge flag (same place the editor reads it). */
 function flagAt(id) { const chunks = [0xff0, 0xff0, 0xff0, 0xd98], sids = [1, 2, 3, 4]; let rel = CFG.FLAG_BASE + (id >> 3); for (let i = 0; i < chunks.length; i++) { if (rel < chunks[i]) { const sec = SaveEngine.activeSection(state, sids[i]); return sec ? { off: sec.offset + rel, sid: sids[i], rel } : null; } rel -= chunks[i]; } return null; }
 function setFlag(id, on, text) {
  const a = flagAt(id); if (!a) throw new Error('That flag isn’t in this save.');
  const v = on ? state.raw[a.off] | (1 << (id & 7)) : state.raw[a.off] & ~(1 << (id & 7));
  if (v === state.raw[a.off]) return false;
  TransactionService.run(state, text, tx => tx.write(a.off, new Uint8Array([v]), `flag ${id}`), cand => { const sec = SaveEngine.activeSection(cand, a.sid); return !!sec && cand.raw[sec.offset + a.rel] === v; });
  return true;
 }
 const UbStory = {
  badges() { return StoryService.progress(state).badges; },
  setBadge(i, on) { const b = UbStory.badges()[i]; if (!b) return; if (setFlag(b.flag, on, `${on ? 'Gave' : 'Took'} the ${b.name}`)) { UI.render(); UI.toast(`${on ? 'Got' : 'Removed'} the ${b.name}.`); } },
  allBadges(on) { const list = UbStory.badges(); let n = 0; for (const b of list) if (setFlag(b.flag, on, `${on ? 'Gave' : 'Took'} the ${b.name}`)) n++; UI.render(); UI.toast(n ? `${on ? 'All badges given' : 'All badges taken away'}.` : 'Nothing to change.'); }
 };
 // Story Progress for Unbound / Radical Red: the badges can be switched now (it was read only)
 addEventListener('DOMContentLoaded', () => {
  const base = Views.story;
  Views.story = function (...a) {
   const h = base.apply(this, a); if (!has()) return h;
   let list = []; try { list = UbStory.badges(); } catch { return h; }
   const card = `<div class="card ub-badges"><h3>Badges</h3><div class="ft-item-grid">${list.map((b, i) => `<label class="ft-item-card" style="cursor:pointer"><div><b>${b.name}</b><small>${b.gym || ''}</small></div><input type="checkbox"${b.got ? ' checked' : ''} onchange="UbStory.setBadge(${i}, this.checked)" aria-label="${b.name}"></label>`).join('')}</div><div class="row"><button class="btn" type="button" onclick="UbStory.allBadges(true)">Give all badges</button><button class="btn" type="button" onclick="UbStory.allBadges(false)">Take all badges</button></div><p class="muted-note">A badge changes what the game lets you do (obedience, field moves). The gym battles themselves stay as they are.</p></div>`;
   return h.replace(/Read-only progression intelligence\. This branch is forbidden from changing story flags, badges, quests, or unlocks\./, 'Your badges and how far the story has gone. Badges can be switched below.').replace(/READ ONLY [^<]*HARD RULE/, 'BADGES EDITABLE') + card;
  };
 });
 globalThis.UbDex = Object.freeze(UbDex);
 globalThis.UbStory = Object.freeze(UbStory);
})();
