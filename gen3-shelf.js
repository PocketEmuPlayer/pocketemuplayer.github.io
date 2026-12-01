/* gen3-shelf.js — Gen III edits are kept, not dropped, when you open another save.
   Before the Gen III editor's working copy is replaced (opening another file, the save switcher, Card Import),
   any changes not yet downloaded are stored in this browser with Gen3Editor.snapshot(). The Save Files page
   lists them; "Open with my edits" brings that exact working copy back (Gen3Editor.restore runs the download's
   own checks). Nothing here writes a save file. */
(() => {
 'use strict';
 const KEY = 'pssl-gen3-shelf-v1', MAX = 8;
 const toB64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
 const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
 const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
 const write = list => localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
 const pending = () => { try { const e = Gen3Editor._test.S; return e && e.active ? e.changes.length - Math.min(e.changes.length, e.dlChanges || 0) : 0; } catch { return 0; } };

 function keep() {
  const snap = Gen3Editor.snapshot(); if (!snap) return false;
  const row = { name: snap.name, label: Gen3Editor.label, savedAt: new Date().toISOString(), changes: snap.changes.length, notDownloaded: pending(),
   snap: { ...snap, input: toB64(snap.input), st: { small: toB64(snap.st.small), large: toB64(snap.st.large), storage: toB64(snap.st.storage) } } };
  write([row, ...read().filter(r => r.name !== row.name)]);
  return row;
 }
 /* Called instead of "drop your edits?": keeps them and says so. Falls back to asking if this browser can't store them. */
 function keepBeforeLeaving(nextName, ask) {
  const n = pending(); if (!(n > 0)) return true;
  try { const r = keep(); if (r) { toast(`Your ${n} change${n === 1 ? '' : 's'} to ${r.name} ${n === 1 ? 'is' : 'are'} kept on the Save Files page.`); return true; } } catch {}
  return ask ? ask() : confirm(`This browser couldn't keep your ${n} change${n === 1 ? '' : 's'} to the open save. Opening ${nextName} will drop them. Continue?`);
 }
 function open(name) {
  const row = read().find(r => r.name === name); if (!row) return toast('That kept save is no longer here.', true);
  try {
   if (Gen3Editor.active && Gen3Editor.name !== name && !keepBeforeLeaving(name)) return;
   const s = row.snap, snap = { ...s, input: fromB64(s.input), st: { small: fromB64(s.st.small), large: fromB64(s.st.large), storage: fromB64(s.st.storage) } };
   Gen3Editor.restore(snap);
   write(read().filter(r => r.name !== name)); // it is the open working copy again
   toast(`${name} is open again with your ${row.changes} change${row.changes === 1 ? '' : 's'}.`);
   try { UI.go('overview'); } catch {}
  } catch (e) { toast(`${name} couldn't be reopened: ${e.message || e}`, true); }
 }
 function forget(name) {
  if (!confirm(`Forget your kept edits to ${name}? The original file is not affected.`)) return;
  write(read().filter(r => r.name !== name)); try { UI.render(); } catch {}
 }
 const has = name => read().some(r => r.name === name);
 globalThis.Gen3Shelf = { keep, keepBeforeLeaving, open, forget, list: read, has };

 // The Save Files page: a card with the kept Gen III saves.
 const card = () => {
  const list = read();
  return `<div class="card" id="g3ShelfCard"><h3>Kept Gen III edits</h3>${list.length ? list.map(r => `<div class="lb-library-row"><div><b>${esc(r.name)}</b><small>${esc(r.label || '')} · ${r.changes} change${r.changes === 1 ? '' : 's'} · kept ${esc(new Date(r.savedAt).toLocaleString())}</small></div><div class="row"><button class="btn primary" type="button" data-g3open="${esc(r.name)}">Open with my edits</button><button class="btn" type="button" data-g3forget="${esc(r.name)}">Forget</button></div></div>`).join('') : '<p class="muted-note">When you switch away from a Ruby, Sapphire, Emerald, FireRed or LeafGreen save with changes you haven’t downloaded, they’re kept here.</p>'}</div>`;
 };
 const main = document.getElementById('main');
 if (main) {
  let q = false;
  new MutationObserver(() => {
   if (q || document.body.dataset.route !== 'structure') return;
   q = true;
   requestAnimationFrame(() => {
    q = false;
    const old = main.querySelector('#g3ShelfCard'), html = card();
    if (old) { if (old.outerHTML !== html) old.outerHTML = html; return; }
    const hero = main.querySelector('.page-hero, .hero, header');
    const div = document.createElement('div'); div.innerHTML = html;
    if (hero && hero.parentNode) hero.parentNode.insertBefore(div.firstChild, hero.nextSibling); else main.prepend(div.firstChild);
   });
  }).observe(main, { childList: true, subtree: true });
  main.addEventListener('click', e => {
   const o = e.target.closest && e.target.closest('[data-g3open]'), f = e.target.closest && e.target.closest('[data-g3forget]');
   if (o) open(o.getAttribute('data-g3open')); else if (f) forget(f.getAttribute('data-g3forget'));
  });
 }
})();
