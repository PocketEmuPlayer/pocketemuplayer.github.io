/* site-stats.js: the heart and the site numbers in the top bar, like TimeSkipChess's (owner request 2026-12-03).
 * Heart: one click per browser adds one to a public count; it stays filled and says thanks.
 * Visitors: counted once per browser. Saves opened: each different save file counted once per browser.
 * The counts are anonymous numbers on a free counter (abacus.jasoncameron.dev). Nothing from the save is sent: a save is
 * told apart from others by a short fingerprint that never leaves this browser. Counting only happens on the live site.
 */
(() => {
 'use strict';
 const doc = document, NS = 'pocketemuplayer.github.io', CNT = 'https://abacus.jasoncameron.dev';
 const live = /^https?:$/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname);
 const LOVE = 'px_love_v1', VISIT = 'px_counted_v1', SAVES = 'px_saves_seen_v1';
 const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: k => { try { localStorage.removeItem(k); } catch {} } };
 async function hit(key) { try { const r = await fetch(`${CNT}/hit/${encodeURIComponent(NS)}/${key}`, { cache: 'no-store' }); return (await r.json()).value; } catch { return null; } }
 async function get(key) { try { const r = await fetch(`${CNT}/get/${encodeURIComponent(NS)}/${key}`, { cache: 'no-store' }); const j = await r.json(); return typeof j.value === 'number' ? j.value : 0; } catch { return null; } }

 const css = doc.createElement('style');
 css.textContent = `
 .pxs{display:flex;gap:16px;align-items:center;margin-left:auto;font-size:12.5px;color:#9fa6ad;white-space:nowrap}
 .pxs-n b{font:800 15px system-ui,"Segoe UI",sans-serif;color:#eef0ed;margin-right:4px}
 .pxs-love{display:inline-flex;align-items:center;gap:8px;position:relative;padding-right:14px}
 .pxs-love .px-new{width:36px;top:-16px;right:-14px}
 .pxs-btn{appearance:none;background:none;border:0;padding:2px 4px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:1px;border-radius:8px;min-height:0}
 .pxs-btn svg{fill:none;stroke:#e0245e;stroke-width:2;transition:transform .15s}
 .pxs-btn:hover svg{transform:scale(1.12)}
 .pxs-btn b{font:800 12px system-ui,"Segoe UI",sans-serif;color:#e6e6e3;line-height:1}
 .pxs-btn.on{cursor:default}.pxs-btn.on svg{fill:#e0245e}.pxs-btn.on:hover svg{transform:none}
 .pxs-btn.pop svg{animation:pxslove .5s ease-out}
 @keyframes pxslove{0%{transform:scale(1)}35%{transform:scale(1.35)}100%{transform:scale(1)}}
 @media (prefers-reduced-motion:reduce){.pxs-btn.pop svg{animation:none}}
 .pxs-cap{font-size:11.5px;line-height:1.3;color:#9fa6ad}
 .pxs .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
 @media(max-width:1250px){.pxs-cap{display:none}}
 @media(max-width:850px){.pxs{gap:12px;font-size:11.5px}.pxs-n b{font-size:13px}}
 @media(max-width:560px){.pxs-n{display:none}}`;
 doc.head.appendChild(css);

 const box = doc.createElement('div'); box.className = 'pxs'; box.setAttribute('aria-label', 'Site numbers');
 box.innerHTML = `<span class="pxs-love"><button type="button" class="pxs-btn" aria-pressed="false"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20.5s-7.6-4.6-9.9-9.2C.5 8 2.5 4.2 6.2 4.2c2.3 0 3.8 1.3 4.8 2.9 1-1.6 2.5-2.9 4.8-2.9 3.7 0 5.7 3.8 4.1 7.1-2.3 4.6-9.9 9.2-9.9 9.2z"/></svg><b data-n="loves">–</b><span class="sr">likes</span></button><span class="pxs-cap"></span></span>
  <span class="pxs-n"><b data-n="visitors">–</b><span>visitors</span></span><span class="pxs-n"><b data-n="saves">–</b><span>saves opened</span></span>`;
 const crumb = doc.getElementById('crumb'); if (crumb) crumb.after(box); else return;
 const btn = box.querySelector('.pxs-btn'), cap = box.querySelector('.pxs-cap');
 const LABEL = { visitors: ['visitor', 'visitors'], saves: ['save opened', 'saves opened'] };
 function show(key, v) {
  const b = box.querySelector(`[data-n="${key}"]`); b.textContent = v == null ? '–' : Number(v).toLocaleString();
  if (LABEL[key]) b.nextElementSibling.textContent = LABEL[key][v === 1 ? 0 : 1];
 }
 const loved = () => !!ls.get(LOVE);
 function loveState() {
  const on = loved(); btn.setAttribute('aria-pressed', String(on)); btn.classList.toggle('on', on);
  btn.title = on ? 'Thank you! Your heart is counted.' : 'Love the site? Click this once. It keeps the dev going.';
  cap.innerHTML = on ? 'Thank you for the love!<br>It keeps the dev going.' : 'Love the site? Click this once.<br>It keeps the dev going.';
  if (on) { const n = +ls.get(LOVE); if (n > 0) show('loves', n); }
 }
 btn.addEventListener('click', async () => {
  if (loved()) return; ls.set(LOVE, 'pending'); btn.classList.add('pop'); setTimeout(() => btn.classList.remove('pop'), 600);
  const cur = parseInt((box.querySelector('[data-n="loves"]').textContent || '').replace(/\D/g, ''), 10);
  show('loves', isNaN(cur) ? 1 : cur + 1); loveState();   // feels instant; the real count follows
  if (!live) return; const v = await hit('loves');
  if (v != null) { ls.set(LOVE, String(v)); show('loves', v); }
  else { ls.del(LOVE); show('loves', isNaN(cur) ? null : cur); loveState(); }   // couldn't reach the counter: undo, so it can be clicked again
 });
 loveState();

 (async () => {
  let v = null; if (live && !ls.get(VISIT)) { v = await hit('visitors'); if (v != null) ls.set(VISIT, '1'); }
  if (v == null) v = await get('visitors'); show('visitors', v); show('saves', await get('saves'));
  if (!loved()) show('loves', await get('loves'));
 })();

 // Saves opened: a file picked or dropped onto the page that the page then reports as loaded. Each different file counts
 // once per browser; it is told apart by a short fingerprint made here, and nothing from it is sent.
 const SAVE_EXT = /\.(sav|srm|dsv|sa1|sa2|fla|eep|dat|sps|bin|gci|rawsav)$/i;
 async function fingerprint(file) { const raw = new Uint8Array(await file.arrayBuffer()); let h = 2166136261; for (let i = 0; i < raw.length; i += 1) { h ^= raw[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + raw.length; }
 const loadedNow = () => /SAVE LOADED|EDITED/.test((doc.getElementById('saveBadge') || {}).textContent || '');
 async function maybeCount(file) {
  if (!live || !file || !SAVE_EXT.test(file.name) || file.size > 4 << 20) return;
  const t0 = Date.now(); let k; try { k = await fingerprint(file); } catch { return; }
  while (!loadedNow() && Date.now() - t0 < 8000) await new Promise(r => setTimeout(r, 300));   // only once the page has actually opened it
  if (!loadedNow()) return;
  let seen; try { seen = JSON.parse(ls.get(SAVES) || '[]'); } catch { seen = []; }
  if (seen.includes(k)) return; seen.push(k); ls.set(SAVES, JSON.stringify(seen.slice(-300)));
  const n = await hit('saves'); if (n != null) show('saves', n);
 }
 addEventListener('change', e => { const t = e.target; if (t && t.type === 'file' && t.files && t.files[0]) maybeCount(t.files[0]); }, true);
 addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) maybeCount(f); }, true);
})();
