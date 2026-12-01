/* trainer-profiles.js — saved trainer profiles (name, Trainer ID, Secret ID, boy/girl), kept in this browser.
 * "Remember this trainer" on an open save's trainer card saves one; New Save can start a save as that trainer, so the
 * player's Pokémon count as theirs in every save they make. Nothing leaves the browser.
 */
(() => {
 'use strict';
 const KEY = 'pssl-trainers';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const list = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
 const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch { return false; } };
 const keyOf = p => `${p.name}|${p.tid}|${p.sid || 0}`;
 /* The open save's trainer, from whichever editor has it open. */
 function current() {
  try {
   if (globalThis.Gen3Editor && Gen3Editor.active) { const s = Gen3Editor._test.S.st.small, u16 = o => s[o] | s[o + 1] << 8; return { name: Gen3Classic.decode(s.slice(0, 8), 2), tid: u16(0x0a), sid: u16(0x0c), gender: s[8] ? 'girl' : 'boy', from: Gen3Editor.label }; }
   if (globalThis.ClassicEditor && ClassicEditor.active) { const S = ClassicEditor._test.S, t = S.mod.editor.trainer ? S.mod.editor.trainer.view(S.bytes) : null, v = ClassicEditor._test.view(); return { name: t ? t.name : v.trainer.name, tid: Number(t ? t.tid : v.trainer.tid) || 0, sid: t && t.sid != null ? Number(t.sid) : null, gender: t && t.gender ? (t.gender === 'female' ? 'girl' : 'boy') : null, from: v.game }; }
  } catch {}
  return null;
 }
 function remember() {
  const c = current(); if (!c || !c.name) return toast('Open a save first.', true);
  const all = list(); if (all.some(p => keyOf(p) === keyOf(c))) return toast(`${c.name} (ID ${String(c.tid).padStart(5, '0')}) is already saved.`);
  all.push({ name: c.name, tid: c.tid, sid: c.sid, gender: c.gender, from: c.from, at: new Date().toISOString() });
  if (!write(all)) return toast('This browser won’t let the site store it (private window?).', true);
  toast(`Saved trainer ${c.name} (ID ${String(c.tid).padStart(5, '0')}). New Save can now start a save as this trainer.`);
  try { UI.render(); } catch {}
 }
 function remove(i) { const all = list(); const p = all[i]; if (!p) return; if (!confirm(`Forget trainer ${p.name} (ID ${String(p.tid).padStart(5, '0')})?`)) return; all.splice(i, 1); write(all); try { UI.render(); } catch {} }
 const button = () => `<button class="btn" type="button" onclick="TrainerProfiles.remember()">Remember this trainer</button>`;
 globalThis.TrainerProfiles = Object.freeze({ list, current, remember, remove, button, label: p => `${p.name} · ID ${String(p.tid).padStart(5, '0')}${p.sid != null ? ` / ${String(p.sid).padStart(5, '0')}` : ''}${p.from ? ` (from ${p.from})` : ''}` });
})();
