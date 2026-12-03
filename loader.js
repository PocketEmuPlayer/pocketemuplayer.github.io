/* loader.js — a loading screen (owner 2026-11-26) for the times the site has something to fetch, so it's smooth after.
 * - First visit (once per version of this list): the files the slow parts need are fetched while it shows, so the
 *   offline cache (sw.js) and the browser have them: the emulator and its Game Boy / GBA / DS engines, and the page
 *   backgrounds. "Skip" carries on in the background. PKHeX (about 5 MB, runs .NET) warms up afterwards, unseen.
 * - Whenever something loads for a while: Loading.task(text, promise) shows it until the promise settles (Play while a
 *   game starts, PKHeX the first time it's used). Short waits (under 0.4 s) never show it.
 * Page changes themselves are instant (everything is already in the page), so they don't use it.
 */
(() => {
 'use strict';
 const READY_KEY = 'pssl-ready', READY_V = '1';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 let el = null, depth = 0, showT = 0;

 function ensure() {
  if (el) return el;
  el = document.createElement('div'); el.id = 'pxLoading'; el.hidden = true; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<div class="pl-ld-card"><div class="pl-ld-ball" aria-hidden="true"><i></i></div><b id="pxLdText">Loading…</b><div class="pl-ld-bar" id="pxLdBar" hidden><i></i></div><small id="pxLdSub"></small><button type="button" class="btn" id="pxLdSkip" hidden>Skip</button></div>`;
  document.body.appendChild(el); return el;
 }
 function set(text, sub, frac) {
  ensure();
  document.getElementById('pxLdText').textContent = text || 'Loading…';
  document.getElementById('pxLdSub').textContent = sub || '';
  const bar = document.getElementById('pxLdBar'); bar.hidden = frac == null; if (frac != null) bar.firstElementChild.style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
 }
 function show(text, sub, frac) { set(text, sub, frac); el.hidden = false; }
 function hide() { if (el) el.hidden = true; }
 // shows only if it takes a moment; several at once share the screen
 function task(text, promise, sub) {
  depth++;
  clearTimeout(showT); showT = setTimeout(() => { if (depth > 0) show(text, sub); }, 400);
  const done = () => { depth = Math.max(0, depth - 1); if (!depth) { clearTimeout(showT); hide(); } };
  const cap = new Promise(r => setTimeout(r, 30000)); // never stuck on screen
  Promise.race([Promise.resolve(promise), cap]).then(done, done);
  return promise;
 }

 /* first visit */
 const FILES = [
  'emulator/data/loader.js', 'emulator/data/emulator.min.js', 'emulator/data/emulator.min.css', 'emulator/data/compression/extractzip.js',
  'emulator/data/cores/mgba-wasm.data', 'emulator/data/cores/gambatte-wasm.data', 'emulator/data/cores/desmume-wasm.data',
  ...['default', 'gen1', 'gen2', 'firered', 'leafgreen', 'ruby', 'sapphire', 'emerald', 'dp', 'pt', 'hgss', 'bw', 'b2w2', 'unbound', 'radicalred'].map(n => `backgrounds/painted/${n}.jpg?v=4`)
 ];
 async function firstVisit() {
  let done = false; try { done = localStorage.getItem(READY_KEY) === READY_V; } catch {}
  if (done || navigator.webdriver && !globalThis.__loaderTest) return;
  let skipped = false, n = 0, finished = false;
  ensure(); const skip = document.getElementById('pxLdSkip'); skip.onclick = () => { skipped = true; hide(); };
  // only if it takes a moment (a fast connection is done before anything would show)
  const t = setTimeout(() => { if (finished || document.querySelector('.pxi')) return; /* the intro film is playing: fetch quietly behind it */ show('Getting PocketEmuPlayer ready', 'First visit only: fetching the game player and pictures so everything is quick after this.', n / FILES.length); skip.hidden = false; }, 400);
  const one = async f => { try { const r = await fetch(f, { cache: 'force-cache' }); if (r.ok) await r.arrayBuffer(); } catch {} n++; if (!skipped && !el.hidden) set('Getting PocketEmuPlayer ready', 'First visit only: fetching the game player and pictures so everything is quick after this.', n / FILES.length); };
  const pool = FILES.slice(); await Promise.all([0, 1, 2, 3].map(async () => { while (pool.length) await one(pool.shift()); }));
  finished = true; clearTimeout(t); skip.hidden = true; hide();
  try { localStorage.setItem(READY_KEY, READY_V); } catch {}
  // PKHeX after that, unseen, when the browser is idle
  const warm = () => { try { globalThis.PKHeXCheck && PKHeXCheck.warm && PKHeXCheck.warm(); } catch {} };
  if ('requestIdleCallback' in globalThis) requestIdleCallback(warm, { timeout: 15000 }); else setTimeout(warm, 5000);
 }

 const st = document.createElement('style');
 st.textContent = `
#pxLoading{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;background:rgba(6,8,12,.82);backdrop-filter:blur(6px)}
#pxLoading[hidden]{display:none}
.pl-ld-card{display:grid;justify-items:center;gap:12px;padding:28px 34px;border-radius:20px;background:#111620;border:1px solid rgba(255,255,255,.12);box-shadow:0 20px 60px rgba(0,0,0,.6);color:#eef1f6;max-width:min(440px,90vw);text-align:center}
.pl-ld-card b{font:800 18px system-ui}.pl-ld-card small{opacity:.75;line-height:1.4}
.pl-ld-ball{position:relative;width:64px;height:64px;border-radius:50%;border:4px solid #e9ecf2;background:linear-gradient(#e3350d 0 46%,#e9ecf2 46% 54%,#fafafa 54%);animation:plspin 1s linear infinite;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.pl-ld-ball i{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px;border-radius:50%;background:#fafafa;border:4px solid #e9ecf2;box-shadow:0 0 0 3px #222}
.pl-ld-ball:after{content:"";position:absolute;left:0;right:0;top:calc(50% - 3px);height:6px;background:#222;z-index:-0}
.pl-ld-ball i{z-index:1}
.pl-ld-bar{width:240px;height:6px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden}.pl-ld-bar i{display:block;height:100%;width:0;background:#ffcb05;transition:width .25s}
@keyframes plspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.pl-ld-ball{animation:none}}`;
 document.head.appendChild(st);

 globalThis.Loading = Object.freeze({ show, hide, task, firstVisit });
 if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => setTimeout(firstVisit, 300)); else setTimeout(firstVisit, 300);
})();
