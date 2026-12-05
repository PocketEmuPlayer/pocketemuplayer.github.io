/* play.js — runs inside emulator/play.html (the frame the Play tab shows). EmulatorJS 4.2.3 (GPL-3.0, data/) runs the
 * player's own game file; nothing is uploaded and the site provides no games. The page talks to the site by message:
 *   start   { rom: File, core, gameId, name, save?: Uint8Array }   boot the game (with this save, if given)
 *   getSave                                                           -> { save: Uint8Array|null } the game's save right now
 *   putSave { save }                                                  write a save into the game and restart it
 *   pause / resume
 *   screenshot                                                       -> { png: Uint8Array } the game screen
 *   input   { what: 'choose' | 'edit' }                                open the input chooser / button editor (play-input.js)
 *   speed   { x }                                                     game speed: 0.5, 1, 2, 4 or 8
 *   shader  { name }                                                  display filter ('disabled', '2xScaleHQ.glslp', 'crt-easymode.glslp' …)
 *   cheats  { codes: string[] }                                       replace the cheats in use with these codes
 * A game only reads its save when it starts, so putting a save in restarts the game (the player picks Continue).
 */
(() => {
  'use strict';
  const parentOrigin = location.origin;
  let started = false, pendingSave = null;
  const reply = (id, data) => parent.postMessage({ play: 'reply', id, ...data }, parentOrigin);
  const tell = (what, data) => parent.postMessage({ play: what, ...(data || {}) }, parentOrigin);
  const gm = () => (window.EJS_emulator && window.EJS_emulator.gameManager) || null;
  /* Sound unlock. Browsers keep sound off until the player interacts with this frame, and the emulator keeps time by its
     sound, so until then the game doesn't run (white screen). EmulatorJS's own "click to start" button normally takes
     care of it, but this page starts the game straight away, so: every sound engine the emulator makes is noted, a
     "Click or tap to start" sign shows while sound is still off, and the first click, tap or key press turns it on. */
  const audios = [];
  // Battery saver → Steadier sound ('pssl-perf' { sound: true }): the browser's "playback" sound setting, a bigger sound
  // buffer. On phones the default small buffer can run dry when the device is busy, which crackles; "playback" also uses
  // less power. The cost is sound arriving a little later (about a tenth of a second). Browsers that ignore it are unchanged.
  let steady = false; try { steady = !!JSON.parse(localStorage.getItem('pssl-perf') || '{}').sound; } catch {}
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    const A = window[k]; if (!A) continue;
    // A menu preview borrows the site page's sound engine: the page has had the player's click, which the browser needs
    // before it plays sound, and a frame of its own never gets one (the preview takes no clicks). Closed with the preview.
    const W = function (...args) { let c; if (steady && !(args[0] && args[0].latencyHint)) args[0] = { ...(args[0] || {}), latencyHint: 'playback' }; try { c = window.__parentSound && parent !== window && parent[k] ? new parent[k](...args) : null; } catch { c = null; } if (!c) c = new A(...args); audios.push(c); return c; };
    W.prototype = A.prototype; Object.setPrototypeOf(W, A); window[k] = W;
  }
  const locked = () => audios.some(c => c.state === 'suspended');
  window.__closeSound = () => { for (const c of audios) try { if (c.state !== 'closed') c.close().catch(() => {}); } catch {} };
  addEventListener('pagehide', () => window.__closeSound());
  /* Fast forward past the screen's refresh rate. The emulator advances one game frame per requestAnimationFrame, so on
     a 60 Hz screen "fast forward" could never go faster than normal (and only 2x on 120 Hz). While fast forward is on,
     frame requests are answered at once (through a MessageChannel) instead of at the next refresh; the emulator's own
     fast-forward limit then holds the chosen speed. Normal speed uses the browser's own requestAnimationFrame. */
  const nRAF = window.requestAnimationFrame.bind(window), nCAF = window.cancelAnimationFrame.bind(window);
  let turbo = false, nextId = 1e9; const queued = new Map(), mc = new MessageChannel();
  mc.port1.onmessage = () => { const now = performance.now(), cbs = [...queued.values()]; queued.clear(); for (const cb of cbs) { try { cb(now); } catch (e) { setTimeout(() => { throw e; }); } } };
  /* Normal speed and slow motion: the game runs at its own frame rate (59.73 a second; the DS 59.83) times the speed,
     whatever the screen's refresh rate. One game frame per screen refresh is only right on a 60 Hz screen: on a 120 or
     144 Hz screen the game ran 2 to 2.4 times too fast at "1x", and sound and picture drifted apart. A screen that
     refreshes at about 60 Hz keeps exactly one game frame per refresh (the smoothest). A device that falls behind skips
     the backlog instead of rushing to catch up. (EmulatorJS's own slow motion ignores its ratio and sticks, so it's not used.)
     A screen at a whole multiple of 60 (120, 180, 240 Hz) shows every game frame for exactly 2, 3 or 4 refreshes: even.
     Any other rate (144, 165 Hz) can't divide 60 frames evenly (on 165 Hz each frame stays 3, 3, then 2 refreshes), so
     motion judders when the map scrolls. Smooth motion fixes that: every refresh shows the last two game frames blended
     by how far time has moved between them, so movement advances evenly with the screen (one frame later, which can't
     be felt). On unless the player unticks Smooth motion ("pssl-play-blend" = 'off'). It only acts on screens that aren't a
     whole multiple of 60 Hz. A short hitch in the browser (up to a quarter second) is caught up by running the missed
     frames, a few per refresh, so the game keeps its exact speed and the sound has no gap. */
  let slow = 1, pacing = false, t0 = 0, done = 0, last = 0, hz = 60, hzN = 0, nth = 0; const pend = new Map();
  const gameFps = () => /desmume|melonds/.test(window.EJS_core || '') ? 59.8261 : /mupen|n64/.test(window.EJS_core || '') ? 60 : 59.7275;
  window.__tick = nRAF; // the refresh signal (tests swap it to act like a 144 Hz screen)
  // Game frames actually run per second (normal speed only), so the page can tell when this device can't keep up.
  let fN = 0, fT = 0, gfps = 0;
  const runAll = now => { window.__frames = (window.__frames || 0) + 1; fN++; if (!fT) fT = now; else if (now - fT >= 2000) { gfps = fN * 1000 / (now - fT); fN = 0; fT = now; } const cbs = [...pend.values()]; pend.clear(); for (const cb of cbs) { try { cb(now); } catch (e) { nST(() => { throw e; }); } } };
  const B = { want: 'auto', a: null, b: null, ov: null, ctx: null, tk: 0, n: 0 };
  try { B.want = localStorage.getItem('pssl-play-blend') === 'off' ? 'off' : 'auto'; } catch { B.want = 'auto'; } // on unless the player turns it off
  const mult = () => Math.round(hz / 60), locked60 = () => slow === 1 && hzN > 30 && mult() >= 1 && Math.abs(hz - 60 * mult()) < 1.5 * mult();
  const blending = () => !turbo && B.want !== 'off' && hzN > 30 && !locked60() && (hz > 70 || slow < 1);
  const mk = c => { const x = document.createElement('canvas'); x.width = c.width; x.height = c.height; return x; };
  function grab(now) { // right after the game draws a frame: the only moment its picture can be read
   const c = window.EJS_emulator && window.EJS_emulator.canvas; if (!c || !c.width) return;
   if (!B.a || B.a.width !== c.width || B.a.height !== c.height) { B.a = mk(c); B.b = mk(c); B.n = 0; }
   const t = B.a; B.a = B.b; B.b = t; // a: the frame before, b: the newest
   B.b.getContext('2d').drawImage(c, 0, 0); B.tk = now; B.n++;
  }
  function show(now, period) {
   const c = window.EJS_emulator && window.EJS_emulator.canvas; if (!c || !B.a || B.n < 2) return;
   if (!B.ov) { B.ov = document.createElement('canvas'); B.ov.className = 'pl-blend'; B.ctx = B.ov.getContext('2d', { alpha: false }); }
   const par = c.parentElement; if (B.ov.parentElement !== par) { if (getComputedStyle(par).position === 'static') par.style.position = 'relative'; par.appendChild(B.ov); }
   if (B.ov.width !== c.width || B.ov.height !== c.height) { B.ov.width = c.width; B.ov.height = c.height; }
   const css = `position:absolute;left:${c.offsetLeft}px;top:${c.offsetTop}px;width:${c.clientWidth}px;height:${c.clientHeight}px;pointer-events:none;image-rendering:${getComputedStyle(c).imageRendering}`;
   if (B.css !== css) { B.css = css; B.ov.style.cssText = css; }
   const ph = Math.max(0, Math.min(1, (now - B.tk) / period));
   B.ctx.globalAlpha = 1; B.ctx.drawImage(B.a, 0, 0);
   if (ph > 0) { B.ctx.globalAlpha = ph; B.ctx.drawImage(B.b, 0, 0); }
  }
  function blendOff() { if (B.ov) B.ov.remove(); B.ov = null; B.css = ''; B.n = 0; }
  window.__blend = v => { B.want = v; if (v === 'off') blendOff(); };
  function pace(now) {
   pacing = false;
   const gap = now - last; last = now;
   if (gap > 2 && gap < 50) { hz += (1000 / gap - hz) * 0.05; hzN++; }
   if (!pend.size) return;
   if (locked60()) { t0 = 0; if (B.ov) blendOff(); if (++nth >= mult()) { nth = 0; runAll(now); } }
   else {
    const bl = blending(); if (!bl && B.ov) blendOff();
    const rate = gameFps() * slow;
    if (!t0 || gap > 250) { t0 = now - 1000 / rate; done = 0; } // the first frame now; start over after a pause or a hidden tab
    for (let k = 0; k < 4 && pend.size && Math.floor((now - t0) * rate / 1000) > done; k++) { runAll(now); done++; if (bl) grab(t0 + done * 1000 / rate); }
    if (bl) show(now, 1000 / rate);
    const want = Math.floor((now - t0) * rate / 1000); if (want - done > 15) done = want; // a short hitch is caught up (no lost frames or sound); only a long stall is skipped
   }
   if (pend.size && !pacing) { pacing = true; window.__tick(pace); }
  }
  window.requestAnimationFrame = cb => {
   const id = ++nextId;
   if (turbo) { queued.set(id, cb); if (queued.size === 1) mc.port2.postMessage(0); return id; }
   pend.set(id, cb); if (!pacing) { pacing = true; window.__tick(pace); }
   return id;
  };
  window.cancelAnimationFrame = id => { if (!queued.delete(id) && !pend.delete(id)) nCAF(id); };
  window.__pace = () => ({ hz: Math.round(hz * 10) / 10, vsync: locked60(), every: locked60() ? mult() : 0, blend: !!B.ov, slow, turbo, fps: turbo || slow !== 1 ? 0 : Math.round(gfps * 10) / 10, want: gameFps() });
  // In fast forward the emulator schedules its loop with setTimeout instead (a 10 ms delay, about 70 a second, a new
  // function each time). Short delays asked for many times a second are the loop: while turbo is on, they run at once.
  const nST = window.setTimeout.bind(window), nCT = window.clearTimeout.bind(window), seen = new Map(), fastIds = new Map();
  let stId = 2e9;
  window.setTimeout = function (fn, ms, ...args) {
   if (turbo && typeof fn === 'function' && !(ms > 20)) {
    // the loop passes a new function each time but the same short delay: count by delay
    const key = Math.round(ms || 0), now = performance.now(), rec = seen.get(key) || { n: 0, t: now };
    if (now - rec.t > 1000) { rec.n = 0; rec.t = now; }
    rec.n++; seen.set(key, rec);
    if (rec.n > 30) { const id = ++stId; fastIds.set(id, () => fn(...args)); if (fastIds.size === 1) mc2.port2.postMessage(0); return id; }
   }
   return nST(fn, ms, ...args);
  };
  window.clearTimeout = id => { if (!fastIds.delete(id)) nCT(id); };
  const mc2 = new MessageChannel();
  mc2.port1.onmessage = () => { const f = [...fastIds.values()]; fastIds.clear(); window.__turboN = (window.__turboN || 0) + f.length; for (const x of f) { try { x(); } catch (e) { nST(() => { throw e; }); } } };
  let sign = null;
  function unlock() { for (const c of audios) if (c.state === 'suspended') c.resume().catch(() => {}); if (sign) { sign.remove(); sign = null; } }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, unlock, { capture: true, passive: true });
  // Phones (iPhone Safari above all) can leave the sound off after a tab switch or screen lock: try to wake it on return,
  // and if the browser still holds it, show the same tap-to-continue sign.
  // While the page is hidden the game doesn't run, so its sound engines are put to sleep too (saves battery on phones).
  addEventListener('visibilitychange', () => { if (document.hidden) { if (!window.__parentSound) for (const c of audios) if (c.state === 'running') c.suspend().catch(() => {}); fT = 0; fN = 0; return; } unlock(); nST(() => { if (locked()) watchLock(); }, 400); });
  function watchLock() {
    let n = 0; const t = setInterval(() => {
      if (++n > 120) return clearInterval(t);
      if (locked() && !sign) {
        sign = document.createElement('button'); sign.type = 'button'; sign.className = 'pl-unlock'; sign.textContent = '▶  Click or tap to start';
        sign.onclick = unlock; document.body.appendChild(sign); tell('locked');
      } else if (!locked() && sign) { sign.remove(); sign = null; }
      if (audios.length && !locked() && n > 10) clearInterval(t);
    }, 250);
  }


  /* DeSmuME (DS) keeps saves as .dsv: the raw save plus a 122-byte footer, which it needs to read the save. In: add the
     footer to a raw save. Out: drop it, so the site and other emulators get the plain save. */
  const TAIL = '|-DESMUME SAVE-|', SNIP = '|<--Snip above here to create a raw sav by excluding this DeSmuME savedata footer:';
  const isDS = () => window.EJS_core === 'desmume';
  const hasFooter = b => b.length > 122 && String.fromCharCode(...b.subarray(b.length - 16)) === TAIL;
  function addFooter(b) {
    if (hasFooter(b)) return b;
    const out = new Uint8Array(b.length + 122), dv = new DataView(out.buffer);
    out.set(b, 0);
    for (let i = 0; i < SNIP.length; i++) out[b.length + i] = SNIP.charCodeAt(i);
    const o = b.length + 82;
    dv.setUint32(o, b.length, true); dv.setUint32(o + 4, b.length, true); dv.setUint32(o + 8, 0, true);
    dv.setUint32(o + 12, 3, true); dv.setUint32(o + 16, b.length, true); dv.setUint32(o + 20, 0, true);
    for (let i = 0; i < 16; i++) out[o + 24 + i] = TAIL.charCodeAt(i);
    return out;
  }
  const dropFooter = b => (hasFooter(b) ? b.slice(0, b.length - 122) : b);

  function writeSave(bytes) {
    const g = gm(); if (!g) throw new Error('The game isn’t running yet.');
    if (isDS()) bytes = addFooter(new Uint8Array(bytes));
    const path = g.getSaveFilePath(), dir = path.slice(0, path.lastIndexOf('/'));
    try { g.FS.mkdirTree(dir); } catch {}
    g.FS.writeFile(path, new Uint8Array(bytes));
    g.loadSaveFiles();
    g.restart();
    if (window.EJS_emulator) window.EJS_emulator.play(); // a save put in while paused (Edit my save pauses) starts running again
  }

  function start(m) {
    if (started) return;
    started = true;
    // 1x is the game's real speed, set only by Play's speed buttons. EmulatorJS keeps its own settings for each game and
    // puts them back every time it starts: fast forward, slow motion, rewind (saves a snapshot every frame, which makes
    // play jerky), VSync off, and the cores' frame skipping would all change speed or smoothness underneath 1x. Those
    // saved settings are cleared here, so the emulator starts at its normal defaults.
    try {
      const SPEED = /^(fastForward|ff-ratio|slowMotion|sm-ratio|rewindEnabled|rewind-granularity|vsync)$|frameskip|frame_skip|runahead|run_ahead/i;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i); let v; try { v = JSON.parse(localStorage.getItem(k)); } catch { continue; }
        if (!v || typeof v !== 'object' || !v.settings || typeof v.settings !== 'object') continue;
        let changed = false; for (const n in v.settings) if (SPEED.test(n)) { delete v.settings[n]; changed = true; }
        if (changed) localStorage.setItem(k, JSON.stringify(v));
      }
    } catch {}
    window.EJS_player = '#game';
    window.EJS_core = m.core;
    window.EJS_gameUrl = m.rom;
    window.EJS_gameID = m.gameId;
    window.EJS_gameName = m.name;
    window.EJS_pathtodata = 'data/';
    window.EJS_language = 'en-US';
    window.EJS_startOnLoaded = true;
    window.EJS_color = '#ffcb05';
    window.EJS_backgroundColor = '#000000';
    // Compatibility mode (Battery saver menu, 'pssl-perf' { legacy: true }): the cores built for older graphics (WebGL 1).
    // For phones, tablets and school laptops where the game screen stays black, flickers or the game won't start.
    try { if (JSON.parse(localStorage.getItem('pssl-perf') || '{}').legacy) window.EJS_forceLegacyCores = true; } catch {}
    // A menu preview (play-console.js) runs the game's opening for its music: its own storage, no saving, no input chooser.
    if (!m.preview) window.EJS_fixedSaveInterval = 15000; // the game's save is copied out of the emulator every 15 s as well
    else { window.EJS_volume = m.mute ? 0 : 0.6; window.EJS_noAutoFocus = true; window.__parentSound = true; window.__blend('off'); const st = document.createElement('style'); st.textContent = '.ejs_menu_bar,.ejs_context_menu,.ejs_virtualGamepad_parent{display:none!important}'; document.head.appendChild(st); }
    pendingSave = m.save || null;
    window.EJS_onGameStart = () => {
      // How the player plays (keyboard, controller or a touch pad shaped like the console): play-input.js. Its chooser is
      // also the click that lets the browser play sound, which the game needs to run.
      // the emulator's own copy of this save file, before the slot's save goes in: the page keeps it if it's different
      let prior = null;
      if (!m.preview) { try { const g = gm(), b = g && g.getSaveFile(false); if (b && b.length) prior = isDS() ? dropFooter(new Uint8Array(b)) : new Uint8Array(b); } catch {} }
      if (pendingSave) { try { writeSave(pendingSave); } catch (e) { tell('error', { error: String(e.message || e) }); } pendingSave = null; }
      tell('started', prior ? { prior } : null);
      // EmulatorJS's own menu can't switch speed settings on underneath Play's speed buttons
      try { const e = window.EJS_emulator, ch = e.changeSettingOption.bind(e), SPEED = /^(fastForward|ff-ratio|slowMotion|sm-ratio|rewindEnabled|rewind-granularity|vsync)$|frameskip|runahead/i; e.changeSettingOption = (k, v, ...r) => (SPEED.test(String(k)) ? undefined : ch(k, v, ...r)); } catch {}
      if (m.preview) { unlock(); return; }
      if (window.PlayInput) window.PlayInput.start(m.core); else watchLock();
    };
    window.EJS_onSaveUpdate = () => tell('saved');
    const s = document.createElement('script');
    s.src = 'data/loader.js?v=1';
    s.onerror = () => tell('error', { error: 'The emulator files could not be loaded.' });
    document.body.appendChild(s);
  }

  addEventListener('message', e => {
    if (e.origin !== parentOrigin || !e.data || !e.data.playCmd) return;
    const m = e.data, id = m.id;
    try {
      if (m.playCmd === 'start') { start(m); return reply(id, { ok: true }); }
      const g = gm();
      if (m.playCmd === 'getSave') {
        if (!g) return reply(id, { ok: false, error: 'The game isn’t running yet.' });
        g.saveSaveFiles();
        let b = g.getSaveFile(false);
        if (b && isDS()) b = dropFooter(new Uint8Array(b));
        return reply(id, { ok: true, save: b ? new Uint8Array(b) : null, file: g.getSaveFilePath().split('/').pop() });
      }
      if (m.playCmd === 'putSave') { writeSave(m.save); return reply(id, { ok: true }); }
      // Cheats: the cores can't switch one code off (mGBA and DeSmuME ignore "enabled"), so the whole list is cleared and
      // the codes that are on are put back each time.
      if (m.playCmd === 'cheats') {
        if (!g) return reply(id, { ok: false, error: 'The game isn’t running yet.' });
        g.resetCheat(); (m.codes || []).forEach((c, i) => g.setCheat(i, 1, String(c)));
        return reply(id, { ok: true, count: (m.codes || []).length });
      }
      // A picture of the game screen (PNG bytes), and the display filter (EmulatorJS's own shaders; 'disabled' = sharp pixels).
      if (m.playCmd === 'screenshot') {
        if (!g) return reply(id, { ok: false, error: 'The game isn’t running yet.' });
        g.screenshot().then(png => reply(id, { ok: true, png: new Uint8Array(png) }), err => reply(id, { ok: false, error: String(err && err.message || err) }));
        return;
      }
      // Game speed: 0.5 = half speed (slow motion), 1 = normal, 2 / 4 / 8 = fast forward (as fast as the device allows).
      if (m.playCmd === 'speed') {
        if (!g) return reply(id, { ok: false, error: 'The game isn’t running yet.' });
        const x = Number(m.x) || 1;
        // (EmulatorJS's slow motion is never used: switching it, even off, holds fast forward back)
        g.toggleFastForward(0); turbo = x > 1 && m.turbo !== false; slow = x < 1 ? x : 1; t0 = 0;
        // like EmulatorJS's own setting: the new ratio first, fast forward back on a moment later (at once, it keeps the old ratio)
        if (x > 1) { g.setFastForwardRatio(m.ratio != null ? m.ratio : x); nST(() => g.toggleFastForward(1), 60); }
        if (window.EJS_emulator) { window.EJS_emulator.isFastForward = x > 1; window.EJS_emulator.isSlowMotion = x < 1; }
        return reply(id, { ok: true, x });
      }
      if (m.playCmd === 'shader') {
        if (!window.EJS_emulator || !g) return reply(id, { ok: false, error: 'The game isn’t running yet.' });
        window.EJS_emulator.enableShader(String(m.name || 'disabled'));
        return reply(id, { ok: true });
      }
      if (m.playCmd === 'input') { if (window.PlayInput) window.PlayInput.open(m.what); return reply(id, { ok: !!window.PlayInput, method: window.PlayInput && window.PlayInput.method() }); }
      if (m.playCmd === 'unlock') { unlock(); return reply(id, { ok: true, locked: locked() }); }
      if (m.playCmd === 'volume') { try { window.EJS_emulator.setVolume(Number(m.v)); } catch {} return reply(id, { ok: true }); }
      if (m.playCmd === 'unlocked') return reply(id, { ok: true, locked: locked(), engines: audios.length });
      if (m.playCmd === 'perf') { if ('rewind' in m && window.PlayRewind) window.PlayRewind.enable(m.rewind); return reply(id, { ok: true }); }
      if (m.playCmd === 'blend') { window.__blend(m.v === 'on' ? 'auto' : 'off'); return reply(id, { ok: true }); }
      if (m.playCmd === 'pause') { if (B.ov && B.b) { B.ctx.globalAlpha = 1; B.ctx.drawImage(B.b, 0, 0); } if (window.EJS_emulator) window.EJS_emulator.pause(); return reply(id, { ok: true }); }
      if (m.playCmd === 'resume') { if (window.EJS_emulator) window.EJS_emulator.play(); return reply(id, { ok: true }); }
      reply(id, { ok: false, error: 'Unknown command.' });
    } catch (err) { reply(id, { ok: false, error: String(err.message || err) }); }
  });
  tell('ready');
})();
