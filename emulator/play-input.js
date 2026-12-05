/* play-input.js — how the player plays, inside the game frame (play.html; play.js calls PlayInput.start when a game starts).
 * - "How will you play?": Keyboard, Controller or Touch. The choice is remembered (localStorage "pssl-input", shared with the
 *   site). Next time, if that way is available, one click starts the game with it; if not (no controller found, no touch
 *   screen), the full chooser shows again. The click is also what lets the browser play sound, which the game needs to run.
 * - Touch: a pad shaped like the console (Game Boy, GBA, DS, N64): D-pad (8 ways), round buttons, Start/Select, shoulders,
 *   and for N64 an analog stick and C buttons. Several fingers at once, sliding from button to button, a short buzz on
 *   press. Portrait: the game on top, the pad below. Landscape: the pad on both sides over the game, see-through.
 * - Edit: every button can be given another key or controller button, the pad can be made bigger or more see-through,
 *   and the buzz turned off. Mappings are kept per kind of console.
 * Buttons go to EmulatorJS the way its own controls do: keys and controller buttons through EJS_emulator.controls,
 * The left stick also moves on Game Boy, GBA and DS (polled here, sent through simulateInput); touch goes
 * through gameManager.simulateInput (ids: A 8, B 0, X 9, Y 1, L 10, R 11, Select 2, Start 3, D-pad 4-7;
 * N64: A 0, B 1, Z 12, stick 16-19, C 20-23).
 */
(() => {
 'use strict';
 const KEY = 'pssl-input';
 const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
 const store = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
 const S = Object.assign({ method: '', keys: {}, pad: {}, touch: { size: 1, opacity: 0.85, haptics: true } }, load());
 const tellParent = (what, data) => { try { parent.postMessage({ play: what, ...(data || {}) }, location.origin); } catch {} };
 let scheme = 'gba', overlay = null, padEl = null, live = false; // live: a game being played (not a menu preview)

 // ---------- buttons per console ----------
 const BTN = {
  gb: [[8, 'A'], [0, 'B'], [3, 'Start'], [2, 'Select'], [4, 'Up'], [5, 'Down'], [6, 'Left'], [7, 'Right']],
  gba: [[8, 'A'], [0, 'B'], [10, 'L'], [11, 'R'], [3, 'Start'], [2, 'Select'], [4, 'Up'], [5, 'Down'], [6, 'Left'], [7, 'Right']],
  nds: [[8, 'A'], [0, 'B'], [9, 'X'], [1, 'Y'], [10, 'L'], [11, 'R'], [3, 'Start'], [2, 'Select'], [4, 'Up'], [5, 'Down'], [6, 'Left'], [7, 'Right']],
  n64: [[0, 'A'], [1, 'B'], [12, 'Z'], [10, 'L'], [11, 'R'], [3, 'Start'], [19, 'Stick up'], [18, 'Stick down'], [17, 'Stick left'], [16, 'Stick right'], [23, 'C up'], [22, 'C down'], [21, 'C left'], [20, 'C right'], [4, 'D-pad up'], [5, 'D-pad down'], [6, 'D-pad left'], [7, 'D-pad right']]
 };
 // keyboard defaults (key codes): arrows, Z/X/A/S, Q/E, Enter, Backspace; N64: arrows = stick, IJKL = C buttons
 const KDEF = {
  gb: { 8: 90, 0: 88, 3: 13, 2: 8, 4: 38, 5: 40, 6: 37, 7: 39 },
  gba: { 8: 90, 0: 88, 10: 81, 11: 69, 3: 13, 2: 8, 4: 38, 5: 40, 6: 37, 7: 39 },
  nds: { 8: 90, 0: 88, 9: 83, 1: 65, 10: 81, 11: 69, 3: 13, 2: 8, 4: 38, 5: 40, 6: 37, 7: 39 },
  n64: { 0: 90, 1: 88, 12: 65, 10: 81, 11: 69, 3: 13, 19: 38, 18: 40, 17: 37, 16: 39, 23: 73, 22: 75, 21: 74, 20: 76, 4: 84, 5: 71, 6: 70, 7: 72 }
 };
 // controller defaults (EmulatorJS's standard gamepad names; Nintendo layout: A right, B bottom)
 const PDEF = {
  gb: { 8: 'BUTTON_2', 0: 'BUTTON_1', 3: 'START', 2: 'SELECT', 4: 'DPAD_UP', 5: 'DPAD_DOWN', 6: 'DPAD_LEFT', 7: 'DPAD_RIGHT' },
  gba: { 8: 'BUTTON_2', 0: 'BUTTON_1', 10: 'LEFT_TOP_SHOULDER', 11: 'RIGHT_TOP_SHOULDER', 3: 'START', 2: 'SELECT', 4: 'DPAD_UP', 5: 'DPAD_DOWN', 6: 'DPAD_LEFT', 7: 'DPAD_RIGHT' },
  nds: { 8: 'BUTTON_2', 0: 'BUTTON_1', 9: 'BUTTON_4', 1: 'BUTTON_3', 10: 'LEFT_TOP_SHOULDER', 11: 'RIGHT_TOP_SHOULDER', 3: 'START', 2: 'SELECT', 4: 'DPAD_UP', 5: 'DPAD_DOWN', 6: 'DPAD_LEFT', 7: 'DPAD_RIGHT' },
  n64: { 0: 'BUTTON_1', 1: 'BUTTON_3', 12: 'LEFT_BOTTOM_SHOULDER', 10: 'LEFT_TOP_SHOULDER', 11: 'RIGHT_TOP_SHOULDER', 3: 'START', 19: 'LEFT_STICK_Y:-1', 18: 'LEFT_STICK_Y:+1', 17: 'LEFT_STICK_X:-1', 16: 'LEFT_STICK_X:+1', 23: 'RIGHT_STICK_Y:-1', 22: 'RIGHT_STICK_Y:+1', 21: 'RIGHT_STICK_X:-1', 20: 'RIGHT_STICK_X:+1', 4: 'DPAD_UP', 5: 'DPAD_DOWN', 6: 'DPAD_LEFT', 7: 'DPAD_RIGHT' }
 };
 const keys = () => Object.assign({}, KDEF[scheme], S.keys[scheme] || {});
 const pads = () => Object.assign({}, PDEF[scheme], S.pad[scheme] || {});
 const KEYNAME = c => ({ 8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt', 32: 'Space', 37: '←', 38: '↑', 39: '→', 40: '↓', 186: ';', 188: ',', 190: '.', 191: '/', 219: '[', 221: ']', 222: "'" }[c] || (c >= 48 && c <= 90 ? String.fromCharCode(c) : c >= 96 && c <= 105 ? 'Num ' + (c - 96) : c ? '#' + c : '—'));
 const PADNAME = v => String(v || '—').replace('BUTTON_', 'Button ').replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase());
 const em = () => window.EJS_emulator, gm = () => (em() && em().gameManager) || null;

 // ---------- apply to EmulatorJS ----------
 function apply() {
  const e = em(); if (!e) return;
  const k = keys(), p = pads(), c = { 0: {}, 1: {}, 2: {}, 3: {} };
  for (const [id] of BTN[scheme]) c[0][id] = { value: S.method === 'touch' ? '' : k[id] || '', value2: p[id] || '' };
  // hotkeys EmulatorJS keeps on 24+ (save/load state…) are left out: the site has its own save tools
  e.controls = c;
  try { e.setupKeys && e.setupKeys(); } catch {}
  try { e.checkGamepadInputs && e.checkGamepadInputs(); } catch {}
  try { e.saveSettings && e.saveSettings(); } catch {}
  // EmulatorJS's own on-screen pad stays hidden: this page draws its own
  if (e.virtualGamepad) { e.touch = false; e.virtualGamepad.style.display = 'none'; }
  showPad(S.method === 'touch');
  tellParent('input', { method: S.method });
 }

 // ---------- availability ----------
 const hasTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
 const pads0 = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
 const available = m => m === 'keyboard' ? true : m === 'touch' ? hasTouch() : m === 'controller' ? pads0().length > 0 : false;
 const LABEL = { keyboard: 'Keyboard', controller: 'Controller', touch: 'Touch' };

 // ---------- the chooser ----------
 function close() { if (overlay) { overlay.remove(); overlay = null; } }
 function choose(m, remember = true) {
  S.method = m; if (remember) store(S); else store(Object.assign(load(), { keys: S.keys, pad: S.pad, touch: S.touch }));
  close(); apply();
  try { (document.querySelector('#game canvas') || document.body).focus(); } catch {}
 }
 function chooser(full) {
  close();
  overlay = document.createElement('div'); overlay.className = 'pi-overlay';
  const quick = !full && S.method && available(S.method);
  if (quick) {
   overlay.innerHTML = `<div class="pi-card pi-quick"><button type="button" class="pi-go" data-m="${S.method}">▶ Play with ${LABEL[S.method]}</button><button type="button" class="pi-link" data-act="full">Change how I play</button></div>`;
  } else {
   const pad = pads0()[0];
   const coarse = matchMedia('(pointer: coarse)').matches; // phones and tablets: Touch first, and "Tap"
   overlay.innerHTML = `<div class="pi-card"><h2>${coarse ? 'Tap' : 'Click'} here to choose how you play</h2>
    ${S.method && !available(S.method) ? `<p class="pi-note">Your usual way, ${LABEL[S.method]}, isn’t available right now${S.method === 'controller' ? ' (no controller found: plug it in or press one of its buttons)' : ''}.</p>` : ''}
    <div class="pi-opts">
     ${coarse ? '' : `<button type="button" class="pi-opt" data-m="keyboard"><span class="pi-ico">⌨</span><b>Keyboard</b><small>Arrows to move, Z = A, X = B, Enter = Start</small></button>`}
     <button type="button" class="pi-opt" data-m="controller"><span class="pi-ico">🎮</span><b>Controller</b><small class="pi-padst">${pad ? 'Found: ' + pad.id.replace(/\(.*?\)/g, '').trim().slice(0, 40) : 'Plug in a controller and press any of its buttons'}</small></button>
     <button type="button" class="pi-opt" data-m="touch"${coarse ? ' style="order:-1"' : ''}><span class="pi-ico">👆</span><b>Touch</b><small>A ${({ gb: 'Game Boy', gba: 'Game Boy Advance', nds: 'DS', n64: 'Nintendo 64' })[scheme]} pad on the screen</small></button>
     ${coarse ? `<button type="button" class="pi-opt" data-m="keyboard"><span class="pi-ico">⌨</span><b>Keyboard</b><small>Arrows to move, Z = A, X = B, Enter = Start</small></button>` : ''}
    </div>
    <label class="pi-rem"><input type="checkbox" checked> Remember my choice</label>
    <button type="button" class="pi-link" data-act="edit">Edit buttons…</button></div>`;
  }
  overlay.addEventListener('click', e => {
   const b = e.target.closest('button'); if (!b) return;
   if (b.dataset.act === 'full') return chooser(true);
   if (b.dataset.act === 'edit') return editor();
   if (b.dataset.m) { const rem = overlay.querySelector('.pi-rem input'); choose(b.dataset.m, !rem || rem.checked); }
  });
  document.body.appendChild(overlay);
 }
 // a controller found while the chooser is up (browsers only show it after one of its buttons is pressed)
 addEventListener('gamepadconnected', e => {
  const st = overlay && overlay.querySelector('.pi-padst'); if (st) st.textContent = 'Found: ' + e.gamepad.id.replace(/\(.*?\)/g, '').trim().slice(0, 40);
  if (overlay && S.method === 'controller' && !overlay.querySelector('.pi-quick')) chooser(false);
  tellParent('input', { method: S.method, controller: e.gamepad.id });
  // playing with the touch pad and a controller turns up: the pad steps aside for this session (5-hour loop, round 27)
  if (S.method === 'touch' && padEl && !overlay) { choose('controller', false); try { parent.UI.toast('Controller found: the on-screen pad is hidden. Input switches back.'); } catch {} }
 });

 // ---------- the controller you use is player 1 ----------
 // EmulatorJS gives controllers player slots in the order they connect, and only player 1 controls these games. With two
 // controller devices (a pad plus a virtual one, e.g. DS4Windows or Steam), the real one can end up as player 2 and
 // nothing happens. So: whichever controller is being pressed becomes player 1, and one found while none is player 1
 // takes the slot.
 const activePad = g => g && (g.buttons.some(b => b.pressed || b.value > 0.5) || g.axes.some(v => Math.abs(v) > 0.5));
 setInterval(() => {
  if (!navigator.getGamepads || !pads0().length) return;
  const e = em(); if (!e || !e.gamepadSelection || !e.started) return;
  const list = pads0(); if (!list.length) return;
  const key = g => g.id + '_' + g.index, sel = e.gamepadSelection;
  const use = list.find(activePad) || (!sel[0] || sel[0] === 'notconnected' || !list.some(g => key(g) === sel[0]) ? list[0] : null);
  if (!use || sel[0] === key(use)) return;
  for (let i = 0; i < sel.length; i++) if (sel[i] === key(use)) sel[i] = '';
  sel[0] = key(use);
  try { e.checkGamepadInputs && e.checkGamepadInputs(); } catch {}
  // the press that picked this controller happened while it wasn't player 1 yet: send what it's holding now
  const ctl = e.controls && e.controls[0] || {}, g = gm();
  if (g) use.buttons.forEach((b, i) => { if (!(b.pressed || b.value > 0.5) || !STD[i]) return; for (const id in ctl) if (ctl[id] && ctl[id].value2 === STD[i]) try { g.simulateInput(0, Number(id), 1); } catch {} });
  tellParent('input', { method: S.method, controller: use.id });
 }, 300);

 // ---------- the left stick moves too ----------
 // Each button has one controller binding and the directions are on the D-pad, so on Game Boy, GBA and DS the left stick
 // also presses the directions (N64 has its own stick). Pushed past halfway it presses, back under a third it lets go;
 // a direction the D-pad is also holding isn't let go. Skipped if the player has put a stick direction on a button.
 const DIRS = [[4, 1, -1, 12], [5, 1, 1, 13], [6, 0, -1, 14], [7, 0, 1, 15]]; // id, axis, sign, D-pad button
 const stickOn = new Set();
 // Checked 100 times a second, so on a phone with no controller it's skipped: browsers announce a controller (gamepadconnected)
 // the first time it's pressed, so nothing is missed.
 let padCount = 0;
 addEventListener('gamepadconnected', () => { padCount++; });
 addEventListener('gamepaddisconnected', () => { padCount = Math.max(0, padCount - 1); });
 setInterval(() => {
  if (!padCount && !stickOn.size) return;
  const e = em(), g = gm();
  if (!live || !e || !g || !e.started || scheme === 'n64' || e.paused) { if (stickOn.size && g) { for (const id of stickOn) try { g.simulateInput(0, id, 0); } catch {} stickOn.clear(); } return; }
  if (Object.values(pads()).some(v => /STICK_[XY]/.test(String(v)))) return;
  const list = pads0(), sel = e.gamepadSelection && e.gamepadSelection[0];
  const pad = list.find(p => p.id + '_' + p.index === sel) || list[0];
  for (const [id, axis, sign, dpad] of DIRS) {
   const v = pad ? (pad.axes[axis] || 0) * sign : 0, on = stickOn.has(id);
   if (!on && v > 0.5) { stickOn.add(id); try { g.simulateInput(0, id, 1); } catch {} }
   else if (on && v < 0.33) { stickOn.delete(id); if (!(pad && pad.buttons[dpad] && pad.buttons[dpad].pressed)) try { g.simulateInput(0, id, 0); } catch {} }
  }
 }, 10);

 // ---------- editor ----------
 let capture = null;
 function editor() {
  close();
  overlay = document.createElement('div'); overlay.className = 'pi-overlay';
  const k = keys(), p = pads();
  overlay.innerHTML = `<div class="pi-card pi-edit"><h2>Buttons</h2><p class="pi-note">Click a key or controller box, then press the key or button you want for it.${scheme === 'n64' ? '' : ' On a controller the left stick moves as well as the D-pad.'}</p>
   <div class="pi-table"><b>Button</b><b>Keyboard</b><b>Controller</b>${BTN[scheme].map(([id, n]) => `<span>${n}</span><button type="button" data-k="${id}">${KEYNAME(k[id])}</button><button type="button" data-p="${id}">${PADNAME(p[id])}</button>`).join('')}</div>
   <div class="pi-touchset"><b>Touch pad</b><label>Size <input type="range" min="0.75" max="1.4" step="0.05" value="${S.touch.size}" data-t="size"></label><label>See-through <input type="range" min="0.3" max="1" step="0.05" value="${S.touch.opacity}" data-t="opacity"></label><label><input type="checkbox" ${S.touch.haptics ? 'checked' : ''} data-t="haptics"> Buzz on press</label><button type="button" class="pi-link" data-act="move">Move buttons…</button></div>
   <div class="pi-row"><button type="button" class="pi-go" data-act="done">Done</button><button type="button" class="pi-link" data-act="reset">Back to the usual buttons</button></div></div>`;
  overlay.addEventListener('click', e => {
   const b = e.target.closest('button'); if (!b) return;
   if (b.dataset.act === 'done') { store(S); close(); apply(); return; }
   if (b.dataset.act === 'move') { store(S); close(); apply(); setTimeout(() => moveMode(true), 50); return; }
   if (b.dataset.act === 'reset') { delete S.keys[scheme]; delete S.pad[scheme]; store(S); return editor(); }
   if (b.dataset.k || b.dataset.p) { overlay.querySelectorAll('.pi-wait').forEach(x => x.classList.remove('pi-wait')); b.classList.add('pi-wait'); b.textContent = b.dataset.k ? 'Press a key…' : 'Press a button…'; capture = { id: Number(b.dataset.k || b.dataset.p), kind: b.dataset.k ? 'k' : 'p', el: b }; if (capture.kind === 'p') pollPad(); }
  });
  overlay.addEventListener('input', e => { const t = e.target.dataset.t; if (!t) return; S.touch[t] = t === 'haptics' ? e.target.checked : Number(e.target.value); store(S); if (padEl) layoutPad(); });
  document.body.appendChild(overlay);
 }
 addEventListener('keydown', e => {
  if (!capture || capture.kind !== 'k') return;
  e.preventDefault(); e.stopPropagation();
  (S.keys[scheme] = S.keys[scheme] || {})[capture.id] = e.keyCode; capture.el.textContent = KEYNAME(e.keyCode); capture.el.classList.remove('pi-wait'); capture = null; store(S);
 }, true);
 const STD = ['BUTTON_1', 'BUTTON_2', 'BUTTON_3', 'BUTTON_4', 'LEFT_TOP_SHOULDER', 'RIGHT_TOP_SHOULDER', 'LEFT_BOTTOM_SHOULDER', 'RIGHT_BOTTOM_SHOULDER', 'SELECT', 'START', 'LEFT_STICK', 'RIGHT_STICK', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'];
 function pollPad() {
  const before = new Set(); const first = pads0()[0]; if (first) first.buttons.forEach((b, i) => b.pressed && before.add(i));
  const t0 = Date.now();
  const tick = () => {
   if (!capture || capture.kind !== 'p') return;
   const g = pads0()[0];
   if (g) {
    const i = g.buttons.findIndex((b, i) => b.pressed && !before.has(i));
    if (i >= 0 && STD[i]) { (S.pad[scheme] = S.pad[scheme] || {})[capture.id] = STD[i]; capture.el.textContent = PADNAME(STD[i]); capture.el.classList.remove('pi-wait'); capture = null; store(S); return; }
    const ax = g.axes.findIndex(v => Math.abs(v) > 0.6);
    if (ax >= 0 && ax < 4) { const name = ['LEFT_STICK_X', 'LEFT_STICK_Y', 'RIGHT_STICK_X', 'RIGHT_STICK_Y'][ax] + (g.axes[ax] > 0 ? ':+1' : ':-1'); (S.pad[scheme] = S.pad[scheme] || {})[capture.id] = name; capture.el.textContent = PADNAME(name); capture.el.classList.remove('pi-wait'); capture = null; store(S); return; }
   }
   if (Date.now() - t0 > 15000) { capture.el.textContent = g ? 'Nothing pressed' : 'No controller found'; capture.el.classList.remove('pi-wait'); capture = null; return; }
   requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
 }

 // ---------- touch pad ----------
 const SKIN = { gb: 'pi-gb', gba: 'pi-gba', nds: 'pi-nds', n64: 'pi-n64' };
 const press = (id, on) => { const g = gm(); if (!g) return; try { g.simulateInput(0, id, on ? 1 : 0); } catch {} if (on && S.touch.haptics && navigator.vibrate) navigator.vibrate(12); };
 const axis = (id, v) => { const g = gm(); if (g) try { g.simulateInput(0, id, Math.round(v * 32767)); } catch {} };
 function buildPad() {
  padEl = document.createElement('div'); padEl.className = 'pi-pad ' + SKIN[scheme];
  const b = (id, label, cls) => `<div class="pi-b ${cls || ''}" data-id="${id}">${label}</div>`;
  const dpad = `<div class="pi-dpad" data-dpad="${scheme === 'n64' ? 'n64' : 'main'}"><i class="u"></i><i class="d"></i><i class="l"></i><i class="r"></i><i class="c"></i></div>`;
  let left = dpad, right = '', mid = '', top = '';
  if (scheme === 'gb') { right = b(0, 'B', 'pi-round pi-b-b') + b(8, 'A', 'pi-round pi-b-a'); mid = b(2, 'SELECT', 'pi-pill') + b(3, 'START', 'pi-pill'); }
  if (scheme === 'gba') { right = b(0, 'B', 'pi-round pi-b-b') + b(8, 'A', 'pi-round pi-b-a'); mid = b(2, 'SELECT', 'pi-pill') + b(3, 'START', 'pi-pill'); top = b(10, 'L', 'pi-sh pi-l') + b(11, 'R', 'pi-sh pi-r'); }
  if (scheme === 'nds') { right = `<div class="pi-diamond">${b(9, 'X', 'pi-round pi-x')}${b(1, 'Y', 'pi-round pi-y')}${b(8, 'A', 'pi-round pi-a')}${b(0, 'B', 'pi-round pi-bb')}</div>`; mid = b(2, 'SELECT', 'pi-pill') + b(3, 'START', 'pi-pill'); top = b(10, 'L', 'pi-sh pi-l') + b(11, 'R', 'pi-sh pi-r'); }
  if (scheme === 'n64') {
   left = `<div class="pi-stick"><div class="pi-nub"></div></div>`;
   right = `<div class="pi-n64r">${b(1, 'B', 'pi-round pi-n64b')}${b(0, 'A', 'pi-round pi-n64a')}<div class="pi-cpad">${b(23, '▲', 'pi-round pi-c pi-cu')}${b(21, '◀', 'pi-round pi-c pi-cl')}${b(20, '▶', 'pi-round pi-c pi-cr')}${b(22, '▼', 'pi-round pi-c pi-cd')}</div></div>`;
   mid = b(12, 'Z', 'pi-pill') + b(3, 'START', 'pi-pill pi-start64');
   top = b(10, 'L', 'pi-sh pi-l') + b(11, 'R', 'pi-sh pi-r');
  }
  padEl.innerHTML = `<div class="pi-top">${top}</div><div class="pi-left">${left}</div><div class="pi-mid">${mid}</div><div class="pi-right">${right}</div><button type="button" class="pi-gear" aria-label="Change how you play">⚙</button>`;
  document.body.appendChild(padEl);
  padEl.querySelector('.pi-gear').addEventListener('click', () => chooser(true));
  wirePad();
  layoutPad();
 }
 function layoutPad() {
  if (!padEl) return;
  padEl.style.setProperty('--pi-size', S.touch.size); padEl.style.setProperty('--pi-op', S.touch.opacity);
  const portrait = innerHeight > innerWidth * 1.05;
  document.body.classList.toggle('pi-portrait', portrait); document.body.classList.toggle('pi-landscape', !portrait);
  const game = document.getElementById('game');
  // Portrait: the game picture is as big as the width allows and sits in the middle of the space above the pad, rather
  // than at the top with an empty gap over the pad (5-hour loop, round 25).
  if (game) {
   if (portrait) { const avail = innerHeight - Math.round(250 * S.touch.size), ratio = ({ gb: 10 / 9, gba: 3 / 2, nds: 2 / 3, n64: 4 / 3 })[scheme] || 0; const h = ratio ? Math.min(avail, Math.round(innerWidth / ratio)) : avail; game.style.height = h + 'px'; game.style.marginTop = Math.max(0, Math.round((avail - h) / 2)) + 'px'; }
   else { game.style.height = '100%'; game.style.marginTop = ''; }
  }
  applyPos();
  try { em() && em().handleResize && em().handleResize(); } catch {}
 }
 addEventListener('resize', () => layoutPad());
 /* Move buttons (owner 2026-11-26): each group (shoulder buttons, D-pad / stick, Start / Select, face buttons) can be
    dragged anywhere; kept per console and per portrait / landscape. */
 const GROUPS = ['top', 'left', 'mid', 'right'];
 const posKey = () => `${scheme}-${document.body.classList.contains('pi-landscape') ? 'landscape' : 'portrait'}`;
 function applyPos() {
  if (!padEl) return; const p = (S.touch.pos || {})[posKey()] || {};
  for (const g of GROUPS) { const el = padEl.querySelector('.pi-' + g); if (el) el.style.translate = p[g] ? `${p[g][0]}px ${p[g][1]}px` : ''; }
 }
 let mv = null;
 function moveStart(e) {
  const el = e.target.closest('.pi-top,.pi-left,.pi-mid,.pi-right'); if (!el) return;
  e.preventDefault(); padEl.setPointerCapture?.(e.pointerId);
  const g = GROUPS.find(x => el.classList.contains('pi-' + x)), cur = ((S.touch.pos || {})[posKey()] || {})[g] || [0, 0];
  mv = { el, g, x: e.clientX, y: e.clientY, ox: cur[0], oy: cur[1] }; el.classList.add('pi-grab');
 }
 function moveTo(e) { const nx = mv.ox + e.clientX - mv.x, ny = mv.oy + e.clientY - mv.y; mv.el.style.translate = `${nx}px ${ny}px`; mv.nx = nx; mv.ny = ny; }
 function moveEnd() {
  if (mv.nx != null) { S.touch.pos = S.touch.pos || {}; const k = posKey(); S.touch.pos[k] = Object.assign({}, S.touch.pos[k], { [mv.g]: [Math.round(mv.nx), Math.round(mv.ny)] }); store(S); }
  mv.el.classList.remove('pi-grab'); mv = null;
 }
 function moveMode(on) {
  if (!padEl) { S.method = 'touch'; showPad(true); }
  padEl.classList.toggle('pi-moving', on);
  let bar = document.getElementById('piMoveBar');
  if (!on) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'piMoveBar'; bar.className = 'pi-movebar'; bar.innerHTML = '<span>Drag the buttons where you want them</span><button type="button" data-mv="reset">Reset</button><button type="button" data-mv="done">Done</button>'; document.body.appendChild(bar);
   bar.addEventListener('click', e => { const a = e.target.dataset.mv; if (a === 'done') moveMode(false); if (a === 'reset') { if (S.touch.pos) delete S.touch.pos[posKey()]; store(S); applyPos(); } }); }
 }
 function showPad(on) {
  if (on && !padEl) buildPad();
  if (!on && padEl) { padEl.remove(); padEl = null; document.body.classList.remove('pi-portrait', 'pi-landscape'); const game = document.getElementById('game'); if (game) { game.style.height = '100%'; game.style.marginTop = ''; } try { em() && em().handleResize(); } catch {} }
 }
 function wirePad() {
  const held = new Map(); // pointerId -> ids pressed by that finger
  const DIRS = { main: [4, 5, 6, 7], n64: [4, 5, 6, 7] };
  const set = (pid, ids) => {
   const old = held.get(pid) || [];
   for (const id of old) if (!ids.includes(id) && ![...held.entries()].some(([p, v]) => p !== pid && v.includes(id))) { press(id, false); padEl.querySelector(`[data-id="${id}"]`)?.classList.remove('on'); }
   for (const id of ids) if (!old.includes(id)) { press(id, true); padEl.querySelector(`[data-id="${id}"]`)?.classList.add('on'); }
   held.set(pid, ids);
  };
  const dpadIds = (el, x, y) => {
   const r = el.getBoundingClientRect(), dx = (x - r.left) / r.width - 0.5, dy = (y - r.top) / r.height - 0.5;
   if (Math.hypot(dx, dy) < 0.12) return [];
   const a = Math.atan2(dy, dx) * 180 / Math.PI, [U, D, L, R] = DIRS[el.dataset.dpad], out = [];
   if (a > -157.5 && a < -22.5) out.push(U); if (a > 22.5 && a < 157.5) out.push(D);
   if (a > 112.5 || a < -112.5) out.push(L); if (a > -67.5 && a < 67.5) out.push(R);
   el.dataset.dir = out.join(' ');
   return out;
  };
  let stickPid = null;
  const stick = (x, y, end) => {
   const el = padEl.querySelector('.pi-stick'), nub = padEl.querySelector('.pi-nub'); if (!el) return;
   if (end) { nub.style.transform = ''; [16, 17, 18, 19].forEach(i => axis(i, 0)); return; }
   const r = el.getBoundingClientRect(); let dx = (x - r.left - r.width / 2) / (r.width / 2), dy = (y - r.top - r.height / 2) / (r.height / 2);
   const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
   nub.style.transform = `translate(${dx * 38}%, ${dy * 38}%)`;
   axis(16, Math.max(0, dx)); axis(17, Math.max(0, -dx)); axis(18, Math.max(0, dy)); axis(19, Math.max(0, -dy));
  };
  const hit = (x, y, pid) => {
   const t = document.elementFromPoint(x, y);
   if (pid === stickPid) return stick(x, y);
   const d = t && t.closest('.pi-dpad'); if (d) return set(pid, dpadIds(d, x, y));
   const b = t && t.closest('.pi-b'); set(pid, b ? [Number(b.dataset.id)] : []);
  };
  padEl.addEventListener('pointerdown', e => {
   if (e.target.closest('.pi-gear')) return;
   if (padEl.classList.contains('pi-moving')) return moveStart(e); // Move buttons mode: drag groups, don't press
   e.preventDefault(); padEl.setPointerCapture?.(e.pointerId);
   if (e.target.closest('.pi-stick')) { stickPid = e.pointerId; return stick(e.clientX, e.clientY); }
   hit(e.clientX, e.clientY, e.pointerId);
  });
  padEl.addEventListener('pointermove', e => { if (mv) return moveTo(e); if (held.has(e.pointerId) || e.pointerId === stickPid) hit(e.clientX, e.clientY, e.pointerId); });
  const up = e => { if (mv) return moveEnd(); if (e.pointerId === stickPid) { stickPid = null; return stick(0, 0, true); } set(e.pointerId, []); held.delete(e.pointerId); padEl.querySelectorAll('.pi-dpad').forEach(d => d.dataset.dir = ''); };
  padEl.addEventListener('pointerup', up); padEl.addEventListener('pointercancel', up);
  padEl.addEventListener('contextmenu', e => e.preventDefault());
 }

 /* Auto-press (turbo): mashes one button for you until turned off — skips text, hatches eggs, grinds. 20 presses a second. */
 let mashT = 0, mashId = null;
 function mash(id) {
  if (mashT) { clearInterval(mashT); mashT = 0; const g = gm(); if (g && mashId != null) try { g.simulateInput(0, mashId, 0); } catch {} }
  mashId = id == null ? null : Number(id); if (mashId == null) return null;
  let on = false; mashT = setInterval(() => { const g = gm(), e = em(); if (!g || (e && e.paused)) return; on = !on; try { g.simulateInput(0, mashId, on ? 1 : 0); } catch {} }, 25);
  return mashId;
 }
 // T toggles Auto A while playing (through the page, so its button shows it)
 addEventListener('keydown', e => { if (e.code !== 'KeyT' || e.repeat || overlay || e.ctrlKey || e.altKey || e.metaKey) return; try { parent.PlayPage && parent.PlayPage.mash(); } catch {} });
 // Hold Tab to fast-forward, like desktop emulators (unless Tab is one of the player's buttons).
 let ffHeld = false; const tabFree = () => !Object.values(keys()).some(v => Number(v) === 9);
 addEventListener('keydown', e => { if (e.key !== 'Tab' || overlay || !tabFree()) return; e.preventDefault(); if (e.repeat || ffHeld) return; ffHeld = true; try { parent.PlayExtras.hold(true); } catch {} }, true);
 addEventListener('keyup', e => { if (e.key !== 'Tab' || !ffHeld) return; e.preventDefault(); ffHeld = false; try { parent.PlayExtras.hold(false); } catch {} }, true);
 addEventListener('blur', () => { if (ffHeld) { ffHeld = false; try { parent.PlayExtras.hold(false); } catch {} } });
 window.PlayInput = Object.freeze({
  mash: id => mash(id), mashing: () => mashId,
  // core: 'gb' | 'gba' | 'desmume' | 'n64' (EmulatorJS core names used by the site)
  start(core) { live = true; scheme = core === 'gb' ? 'gb' : core === 'desmume' ? 'nds' : core === 'n64' ? 'n64' : 'gba'; chooser(false); },
  open(what) { what === 'edit' ? editor() : chooser(true); },
  method: () => S.method, _S: S, _apply: apply, _move: on => moveMode(on)
 });
})();
