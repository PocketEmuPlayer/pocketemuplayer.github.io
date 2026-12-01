/* New save page: make a brand-new, just-started save for any Functional game (new-save.js), choose the
 * player's name, boy/girl where the game asks, and the progress level Pokémon added to it should arrive at.
 * Editing an existing save takes progress from that save; a new save takes it from the player's choice
 * (remembered for that exact file in this browser, see SaveProgress wrapper below).
 */
(() => {
 'use strict';
 const routes = globalThis.PxRoutes;
 if (!routes || typeof Views === 'undefined' || !globalThis.NewSave) return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch { alert(m); } };
 const S = { profile: -1, game: '', name: '', gender: 'boy', level: 5, made: null, busy: false };

 /* ---------- chosen progress for files made here ---------- */
 const KEY = 'pssl-chosen-progress';
 const fp = b => { let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16) + ':' + b.length; };
 const chosen = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
 function remember(bytes, level) { try { const m = chosen(); m[fp(bytes)] = { level, at: Date.now() }; const keys = Object.keys(m); if (keys.length > 200) delete m[keys[0]]; localStorage.setItem(KEY, JSON.stringify(m)); } catch {} }
 const base = globalThis.SaveProgress;
 if (base) {
  globalThis.SaveProgress = Object.freeze({ ...base, of(input, name, hint) {
   const r = base.of(input, name, hint);
   try {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input), c = chosen()[fp(bytes)];
    if (c && r && r.from === 'new') return { ...r, level: c.level, from: 'chosen' };
   } catch {}
   return r;
  } });
 }

 /* ---------- page ---------- */
 routes.newsave = { name: 'New Save', group: 'Advanced', desc: 'Start a brand-new save for any Functional game, with your name, ready to fill with Pokémon.', mode: 'Create', icon: 'spark', steps: [['Choose a game', 'Any game from Red to White 2.'], ['Name and start level', 'Your trainer name, boy or girl where the game asks, and the level Pokémon you add should arrive at.'], ['Download or fill it', 'Download it as is, or add Pokémon from your cards or Transfer Hub first.']], related: ['cards', 'converter'] };
 const games = () => NewSave.games;
 const game = () => games().find(g => g.id === S.game);
 const profiles = () => (globalThis.TrainerProfiles ? TrainerProfiles.list() : []);
 const NAME_OK = /^[A-Za-z0-9 .,!?'\-♂♀]*$/;
 Views.newsave = function () {
  const g = game();
  const gl = games().map(x => `<option value="${E(x.id)}"${x.id === S.game ? ' selected' : ''}>${E(x.label)}</option>`).join('');
  const badName = S.name && !NAME_OK.test(S.name);
  return `${pageHero('newsave', 'New Save', '')}
  <div class="card"><h3>1. Game</h3><label>Game <select onchange="NewSavePage.set('game',this.value)"><option value="">Choose a game…</option>${gl}</select></label>
   <p class="muted-note">Every game here was checked in the real game: the new save loads, shows your name on Continue and on the Trainer Card, and starts at home.</p></div>
  ${g ? `<div class="card"><h3>2. You</h3>
   ${profiles().length ? `<label>Start as <select onchange="NewSavePage.profile(Number(this.value))"><option value="-1">A new trainer (random ID)</option>${profiles().map((p, i) => `<option value="${i}"${S.profile === i ? ' selected' : ''}>${E(TrainerProfiles.label(p))}</option>`).join('')}</select></label>` : ''}
   <label>Trainer name <input maxlength="${g.maxName}" value="${E(S.name)}" placeholder="Up to ${g.maxName} letters" oninput="NewSavePage.set('name',this.value)"></label>
   <small class="muted-note">${badName ? '<b>Letters, numbers, space and . , ! ? \' - ♂ ♀ only.</b>' : S.profile >= 0 && profiles()[S.profile] ? 'Same Trainer ID as your saved trainer, so Pok\u00e9mon you move between your saves count as yours.' : `Up to ${g.maxName} letters. A new Trainer ID is picked at random. Open one of your saves and choose \u201cRemember this trainer\u201d to reuse your ID here.`}</small>
   ${g.gender ? `<div class="row"><label><input type="radio" name="ns-g" ${S.gender === 'boy' ? 'checked' : ''} onchange="NewSavePage.set('gender','boy')"> Boy</label><label><input type="radio" name="ns-g" ${S.gender === 'girl' ? 'checked' : ''} onchange="NewSavePage.set('gender','girl')"> Girl</label></div>` : ''}
   <label>Start level for Pokémon you add <input type="number" min="5" max="100" value="${S.level}" oninput="NewSavePage.set('level',this.value)"></label>
   <small class="muted-note">Pokémon you add to this save from cards or Transfer Hub arrive at this level (never below the lowest level each Pokémon can have). Leaderboards rank by progress, so a high start level counts as a head start.</small>
   <div class="row"><button class="btn primary" type="button" onclick="NewSavePage.make()" ${S.name && !badName && !S.busy ? '' : 'disabled'}>Make my save</button></div></div>` : ''}
  ${S.made ? `<div class="card"><h3>3. Your new save</h3><p><b>${E(S.made.file)}</b> · ${E(S.made.label)} · ${E(S.made.name)}, ID ${String(S.made.tid).padStart(5, '0')} · start level ${S.made.level}</p>
   <div class="row"><button class="btn primary" type="button" onclick="NewSavePage.download()">Download</button><button class="btn" type="button" onclick="NewSavePage.toCards()">Add Pokémon from cards</button><button class="btn" type="button" onclick="NewSavePage.toHub()">Add Pokémon from Transfer Hub</button>${S.made.gen === 3 ? '<button class="btn" type="button" onclick="NewSavePage.toEditor()">Open in the editor</button>' : ''}</div>
   <p class="muted-note">Put the file where your emulator keeps saves, named like your game file (e.g. <i>Pokemon FireRed.sav</i>), then choose Continue in the game.</p></div>` : ''}`;
 };
 const file = () => new File([S.made.bytes], S.made.file);
 globalThis.NewSavePage = {
  set(k, v) {
   if (k === 'level') { S.level = Math.max(5, Math.min(100, Math.round(Number(v) || 5))); return; }
   S[k] = k === 'name' ? String(v) : v;
   if (k === 'game') S.made = null;
   if (k === 'name') { const b = document.querySelector('[onclick="NewSavePage.make()"]'); if (b) b.disabled = !S.name || !NAME_OK.test(S.name); return; }
   UI.render();
  },
  profile(i) {
   const p = profiles()[i]; S.profile = p ? i : -1;
   if (p) { S.name = p.name; if (p.gender) S.gender = p.gender; }
   UI.render();
  },
  async make() {
   const g = game(); if (!g || S.busy) return;
   S.busy = true;
   try {
    const prof = S.profile >= 0 ? profiles()[S.profile] : null;
    const bytes = await NewSave.make(g.id, { name: S.name.trim(), gender: g.gender ? S.gender : undefined, ...(prof ? { tid: prof.tid, sid: prof.sid == null ? undefined : prof.sid } : {}) });
    const info = NewSave.info(bytes, g.id);
    remember(bytes, S.level);
    S.made = { bytes, file: `${g.label.replace(/^Pokémon\s*/i, '').replace(/[^A-Za-z0-9]+/g, '')}_${info.name.replace(/[^A-Za-z0-9]+/g, '') || 'new'}_new.${String(g.ext || 'sav').replace(/^[.]/, '')}`, label: g.label, name: info.name, tid: info.tid, level: S.level, gen: g.gen };
    toast(`Made a new ${g.label} save for ${info.name}.`);
   } catch (e) { toast(e.message || String(e), true); }
   finally { S.busy = false; UI.render(); }
  },
  download() {
   const url = URL.createObjectURL(new Blob([S.made.bytes], { type: 'application/octet-stream' }));
   const a = Object.assign(document.createElement('a'), { href: url, download: S.made.file });
   document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  },
  async toCards() { UI.go('cards'); await CardImportUI.dest({ files: [file()], value: '' }); },
  async toHub() { const L = globalThis.Librarian; if (!L) return; if (!L.ready) { try { await L.init(); } catch {} } UI.go('converter'); await L.action(() => L.intake([file()], 'auto')); toast(`${S.made.file} is in Transfer Hub: choose it as the destination.`); },
  toEditor() { HomeGallery.loadFiles([file()]); },
  _state: S
 };
})();
