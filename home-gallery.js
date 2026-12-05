/* Home page: a scrollable list of every game's banner (painted region art), and one universal
 * "Load a save" button that works out which game a file is from and sends it to the right place:
 *  - Pokémon Unbound, Ruby, Sapphire, Emerald, FireRed, LeafGreen: opened in the editor.
 *  - every other game (and several files at once): collected in Transfer Hub.
 * The list shows only while no save is open; nothing here reads or writes save bytes itself.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof Views.overview !== 'function') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch { alert(m); } };

 // Oldest to newest. key = theme / painting key; what = what the site can do with that game today.
 const GAMES = [
  ['gen1', 'Kanto', 'Pokémon Red / Blue / Yellow', 'tested', 'Transfer Hub · Card Import'],
  ['gen2', 'Johto', 'Pokémon Gold / Silver / Crystal', 'tested', 'Transfer Hub · Card Import'],
  ['ruby', 'Hoenn', 'Pokémon Ruby', 'tested', 'Editor · Transfer Hub · Card Import'],
  ['sapphire', 'Hoenn', 'Pokémon Sapphire', 'tested', 'Editor · Transfer Hub · Card Import'],
  ['firered', 'Kanto', 'Pokémon FireRed', 'tested', 'Editor · Transfer Hub · Card Import'],
  ['leafgreen', 'Kanto', 'Pokémon LeafGreen', 'tested', 'Editor · Transfer Hub · Card Import'],
  ['emerald', 'Hoenn', 'Pokémon Emerald', 'tested', 'Editor · Transfer Hub · Card Import'],
  ['unbound', 'Borrius', 'Pokémon Unbound', 'tested', 'Editor · Transfer Hub · Card Import'],
  ['radicalred', 'Kanto', 'Pokémon Radical Red', 'tested', 'Editor · Card Import'],
  ['dp', 'Sinnoh', 'Pokémon Diamond / Pearl', 'tested', 'Transfer Hub · Card Import'],
  ['pt', 'Sinnoh', 'Pokémon Platinum', 'tested', 'Transfer Hub · Card Import'],
  ['hgss', 'Johto', 'Pokémon HeartGold / SoulSilver', 'tested', 'Transfer Hub · Card Import'],
  ['bw', 'Unova', 'Pokémon Black / White', 'tested', 'Transfer Hub · Card Import'],
  ['b2w2', 'Unova', 'Pokémon Black 2 / White 2', 'tested', 'Transfer Hub · Card Import'],
  ['xy', 'Kalos', 'Pokémon X / Y', 'untested', 'Transfer Hub'],
  ['oras', 'Hoenn', 'Pokémon Omega Ruby / Alpha Sapphire', 'untested', 'Transfer Hub'],
  ['sm', 'Alola', 'Pokémon Sun / Moon', 'untested', 'Transfer Hub'],
  ['usum', 'Alola', 'Pokémon Ultra Sun / Ultra Moon', 'untested', 'Transfer Hub'],
  ['lgpe', 'Kanto', 'Pokémon Let’s Go Pikachu / Eevee', 'untested', 'Transfer Hub'],
  ['swsh', 'Galar', 'Pokémon Sword / Shield', 'untested', 'Transfer Hub'],
  ['bdsp', 'Sinnoh', 'Pokémon Brilliant Diamond / Shining Pearl', 'untested', 'Transfer Hub'],
  ['pla', 'Hisui', 'Pokémon Legends: Arceus', 'untested', 'Transfer Hub'],
  ['sv', 'Paldea', 'Pokémon Scarlet / Violet', 'untested', 'Transfer Hub']
 ];
 const STATUS = { tested: 'Functional', untested: 'Converter Created, Not Dev Tested', planned: 'Unbuilt' };
 // Same framing of each painting as the workspace banner (theme.js PAINTED).
 const POS = { gen1: '50% 93%', gen2: '50% 6%', ruby: '50% 20%', sapphire: '50% 33%', firered: '50% 22%', leafgreen: '50% 74%', emerald: '50% 68%', unbound: '60% 100%', radicalred: '50% 62%', dp: '50% 0%', pt: '50% 20%', hgss: '50% 22%', bw: '50% 0%', b2w2: '50% 42%', xy: '50% 22%', oras: '50% 25%', sm: '50% 85%', usum: '50% 6%', lgpe: '50% 95%', swsh: '50% 10%', bdsp: '50% 92%', pla: '50% 22%', sv: '50% 58%' };

 /* Each game's accent colour comes from its palette in theme.css (html[data-th=<key>]{--s-accent:...}). */
 let accents = null;
 function accentOf(key) {
  if (!accents) {
   accents = {};
   for (const sh of document.styleSheets) {
    let rules; try { rules = sh.cssRules; } catch { continue; }
    for (const r of rules || []) {
     const m = /html\[data-th=["']?([a-z0-9]+)["']?\]$/.exec(r.selectorText || '');
     if (m) { const a = r.style.getPropertyValue('--s-accent').trim(); if (a) accents[m[1]] = a; }
    }
   }
  }
  return accents[key] || '#9dbcff';
 }

 const saveOpen = () => {
  try { if (globalThis.Gen3Editor && Gen3Editor.active) return true; } catch {}
  try { return !!(state && state.filename); } catch { return false; }
 };

 /* ---------- Universal loader ---------- */
 function chooseFiles() {
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true });
  input.onchange = () => load([...input.files]);
  input.click();
 }
 async function load(files) {
  if (!files.length) return;
  try {
   // Unzip, fix mangled names, stop save states / ROMs / pictures with plain words (file-help.js).
   if (globalThis.FileHelp) { const r = await FileHelp.prepare([...files]); FileHelp.report(r); if (!r.files.length) return; files = r.files; }
   // Keep every save that comes in (my-saves.js: Your saves, with versions). It never blocks loading.
   if (globalThis.MySaves) for (const f of files) { try { MySaves.keep(new Uint8Array(await f.arrayBuffer()), f.name, 'Opened'); } catch {} }
   if (files.length === 1) {
    const f = files[0], bytes = new Uint8Array(await f.arrayBuffer());
    if (!bytes.length) return toast(`${f.name} is empty (0 bytes). Export the save again.`, true);
    let info = null; try { info = SaveSniff.identify(bytes); } catch {}
    if (info && info.blank) return toast(`${f.name} is a blank save: the game has never saved to it. Save in the game first.`, true);
    const editor = info && (info.family === 'unbound' || info.family === 'radicalred' || (info.family === 'vanilla-gen3' && globalThis.Gen3Editor && Gen3Editor.supports(info)));
    if (editor) {
     // Hand the file to the site's own loader, exactly as if it had been picked there.
     const pick = document.getElementById('filePick');
     if (pick && typeof DataTransfer === 'function') {
      try { UI.go('overview'); } catch {}
      const dt = new DataTransfer(); dt.items.add(f); pick.files = dt.files;
      pick.dispatchEvent(new Event('change', { bubbles: true }));
      return;
     }
    }
   }
   // Everything else, and several files at once: collect them in Transfer Hub.
   const L = globalThis.Librarian;
   if (!L) return toast('Transfer Hub is still starting. Try again in a moment.', true);
   if (!L.ready) { try { await L.init(); } catch {} }
   UI.go('converter');
   await L.action(() => L.intake(files, 'auto'));
   const res = L.intakeResults || [];
   // A refused file used to get "X is in Transfer Hub. <why it was refused>", and a file no reader
   // understood got a plain "X is in Transfer Hub." (what-if A7). Say what really happened.
   const unread = r => r && (r.error || r.status === 'Archived only');
   const ok = res.filter(r => r && !unread(r)).length, kept = res.filter(r => r && !r.error && r.status === 'Archived only').length;
   const one = res[0], arch = one && globalThis.Librarian && (L.archives || []).find(a => a.id === one.id);
   if (files.length === 1 && arch && !one.error && globalThis.ClassicEditor && ClassicEditor.supports(arch.profile)) { try { if (await ClassicEditor.openArchive(arch.id)) return; } catch (e) { toast(`${files[0].name} is in Transfer Hub, but the editor couldn't open it: ${e.message || e}`, true); return; } }
   // X/Y, ORAS, Sun/Moon, Ultra Sun/Moon, Let's Go: their bag, held items and Mega Stones open in Inventory (gen67-items.js)
   if (files.length === 1 && arch && !one.error && globalThis.Gen67Items && Gen67Items.supports(arch.profile)) { try { if (await Gen67Items.openArchive(arch.id)) return; } catch (e) { toast(`${files[0].name} is in Transfer Hub, but its bag couldn't be opened: ${e.message || e}`, true); return; } }
   toast(files.length === 1
    ? one && one.error ? `${files[0].name} wasn't added: ${one.error}`
     : one && one.status === 'Archived only' ? `${files[0].name} isn't a save the site can read${arch && arch.error && !/No current adapter/.test(arch.error) ? ` (${arch.error.replace(/\.$/, '')})` : ''}. It is stored in Transfer Hub only as a file; no Pokémon can be moved from it.`
     : `${files[0].name} is in Transfer Hub.${arch && /damaged|writing is disabled|newest copy/i.test(arch.error || '') ? ' ' + arch.error : ''}`
    : `${ok} of ${files.length} files collected in Transfer Hub.${kept ? ` ${kept} couldn't be read and ${kept === 1 ? 'is' : 'are'} stored as files only.` : ''}${res.length - ok - kept ? ` ${res.length - ok - kept} ${res.length - ok - kept === 1 ? 'was' : 'were'} not added (Transfer Hub lists why).` : ''}`, !!(res.length && !ok));
  } catch (e) { toast(e.message || String(e), true); }
 }

 /* ---------- Page ---------- */
 const card = ([key, region, name, st, what]) => `<article class="hg-card" style="--hg-img:url('backgrounds/painted/${key}.jpg?v=4');--hg-pos:${POS[key] || '50% 50%'};--hg-accent:${accentOf(key)}">
   <div class="hg-art" aria-hidden="true"></div>
   <div class="hg-copy"><span class="hg-kicker">${E(region)}</span><span class="hg-title" role="heading" aria-level="3">${E(name)}</span><span class="hg-sub">${E(what)}</span></div>
   <span class="hg-chip ${st}"><i></i>${E(STATUS[st])}</span>
  </article>`;
 function gallery() {
  return `<section class="hg" aria-label="Games">
   <div class="hg-bar"><div><b>PocketEmuPlayer</b><span>Drop in a save from any of these games. The site works out which one it is.</span><span class="hg-trust">Your save never leaves this device, and your original file is never changed: every edit goes into a new download.</span></div>
    <div class="hg-actions"><button class="btn primary hg-load" type="button" onclick="HomeGallery.load()">Load a save</button><button class="btn" type="button" onclick="UI.go('newsave')">New save</button><button class="btn" type="button" onclick="UI.go('cards')">Card Import</button><button class="btn" type="button" onclick="UI.go('converter')">Transfer Hub</button><button class="btn hg-help" type="button" onclick="globalThis.Explain ? Explain.savehelp() : UI.go('savehelp')">Where’s my save?</button><button class="btn hg-report" type="button" onclick="UI.go('feedback')">Report or request</button></div></div>
   <p class="hg-note"><span class="hg-chip tested"><i></i>Functional</span> proven in the real games · <span class="hg-chip untested"><i></i>Converter Created, Not Dev Tested</span> built, not yet checked in a real game</p>
   <div class="hg-list"><div class="hg-loop">${GAMES.map(card).join('')}</div></div>
   <div class="hg-end" aria-hidden="true"></div>
  </section>`;
 }
 /* Infinite scroll: when the end of the list comes into view, the games start over (another copy
    of the list is added). Old copies far above are removed so the page never grows without limit. */
 function grow() {
  const end = document.querySelector('.hg-end'), list = document.querySelector('.hg-list');
  if (!end || !list || !document.body.classList.contains('hg-on')) return;
  let guard = 0;
  while (end.getBoundingClientRect().top < innerHeight + 1500 && guard++ < 3) {
   const copy = document.createElement('div'); copy.className = 'hg-loop'; copy.setAttribute('aria-hidden', 'true');
   copy.innerHTML = GAMES.map(card).join(''); list.appendChild(copy);
   const loops = list.querySelectorAll('.hg-loop');
   if (loops.length > 4) {
    // Drop the oldest copy and keep the view exactly where it was.
    const first = loops[0], h = first.getBoundingClientRect().height + (parseFloat(getComputedStyle(list).rowGap) || 0);
    const sc = document.scrollingElement || document.documentElement, before = sc.scrollTop;
    first.remove(); loops[1].removeAttribute('aria-hidden');
    sc.scrollTo({ top: before - h, behavior: 'instant' });
   }
  }
 }
 let ticking = false;
 addEventListener('scroll', () => { if (ticking) return; ticking = true; requestAnimationFrame(() => { ticking = false; grow(); }); setTimeout(() => { if (ticking) { ticking = false; grow(); } }, 120); }, { passive: true });
 addEventListener('resize', () => grow(), { passive: true });
 const loopSoon = () => setTimeout(grow, 0);
 const baseOverview = Views.overview;
 Views.overview = function () {
  const show = !saveOpen();
  document.body.classList.toggle('hg-on', show);
  document.documentElement.style.overflowAnchor = show ? 'none' : ''; // the endless list keeps its own place
  if (show) loopSoon();
  return show ? gallery() : baseOverview.apply(this, arguments);
 };
 // Leaving the home page brings the normal banner back.
 const baseGo = UI.go.bind(UI);
 UI.go = function (id) { if (id !== 'overview') { document.body.classList.remove('hg-on'); document.documentElement.style.overflowAnchor = ''; } return baseGo(id); };
 // The workspace banner's own "Load a save" button uses the universal loader too.
 document.addEventListener('click', e => {
  const a = e.target.closest('[data-th-act="load"]');
  if (!a) return;
  e.stopImmediatePropagation(); e.preventDefault(); chooseFiles();
 }, true);

 // Every "Load Save" button on the site goes through the same universal loader.
 try { UI.chooseSave = chooseFiles; } catch {}
 globalThis.HomeGallery = Object.freeze({ load: chooseFiles, loadFiles: load, games: GAMES.map(g => g[0]) });

 const css = `
.hg{display:grid;gap:14px}
.hg-bar{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:14px;background:color-mix(in srgb,#0d1016 88%,transparent);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.08)}
.hg-bar b{display:block;font-size:1.05rem}.hg-bar span{font-size:.85rem;opacity:.8}
.hg-actions{display:flex;flex-wrap:wrap;gap:8px}
.hg-trust{display:block;font-size:12px;opacity:.8;margin-top:2px}
.hg-list,.hg-loop{display:grid;gap:12px}.hg-list,.hg-loop{overflow-anchor:none}.hg-end{height:1px}
.hg-card{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;height:200px;padding:0 24px;border-radius:14px;border:1px solid rgba(255,255,255,.12);box-shadow:0 8px 30px rgba(0,0,0,.35)}
.hg-art{position:absolute;inset:0;z-index:-1;background:var(--hg-img) var(--hg-pos)/cover no-repeat}
.hg-art:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(13,16,22,.92) 0,rgba(13,16,22,.85) calc(max(38%,260px)),rgba(13,16,22,0) calc(max(38%,260px) + 220px))}
.hg-copy{display:grid;gap:4px;max-width:max(38%,260px);min-width:0}
.hg-kicker{font-size:.72rem;font-weight:750;letter-spacing:.16em;text-transform:uppercase;color:var(--hg-accent)}
.hg-title{margin:0!important;font-size:1.75rem!important;line-height:1.15!important;font-weight:750!important;color:#fff!important;text-shadow:0 1px 3px rgba(0,0,0,.7)}
.hg-sub{font-size:.9rem;color:#e8ebf2;text-shadow:0 1px 2px rgba(0,0,0,.8)}
.hg-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;font-size:.72rem;font-weight:700;background:rgba(13,16,22,.82);border:1px solid rgba(255,255,255,.14);color:#fff;white-space:nowrap}
.hg-chip i{width:8px;height:8px;border-radius:50%;background:#3ddc84;box-shadow:0 0 10px #3ddc84}
.hg-chip.untested i{background:#ff9f43;box-shadow:0 0 10px #ffa64d}
.hg-chip.planned i{background:#9aa3b2;box-shadow:none}
.hg-card .hg-chip{align-self:end;margin-bottom:18px}
.hg-note{font-size:.8rem;opacity:.85;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
@media (max-width:640px){.hg-card{height:150px;padding:0 16px;grid-template-columns:1fr}.hg-title{font-size:1.2rem!important}.hg-card .hg-chip{position:absolute;right:10px;bottom:10px;margin:0}.hg-copy{max-width:70%}}`;
 const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
 try { if (document.body.dataset.route === 'overview' || !document.body.dataset.route) UI.render(); } catch {}
})();
