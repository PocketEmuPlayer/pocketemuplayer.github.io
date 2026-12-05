/* play-extras.js — two small things on the Play page (emulation-page.js), both from EmulatorJS 4.2.3 itself:
 * - Input: shows how you play (keyboard, controller or touch) and opens the chooser in the game to switch or edit buttons.
 * - Screenshot: a PNG of the game screen, downloaded with the game's name and the time.
 * - Speed: 0.5x (slow motion), 1x, 2x, 4x, 8x (fast forward, as fast as the device allows). Remembered in this browser
 *   and put back when a game starts; a click on the current speed's button goes back to 1x.
 * - Look: the display filter. Sharp pixels (none), Smooth (EmulatorJS's 2xScaleHQ / 4xScaleHQ upscalers) or an old
 *   TV (its CRT shaders). The choice is remembered in this browser and put back each time a game starts.
 */
(() => {
 'use strict';
 if (!globalThis.PlayPage || typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const P = PlayPage._state, KEY = 'pssl-play-look';
 const blendOn = () => { try { return localStorage.getItem('pssl-play-blend') !== 'off'; } catch { return true; } };
 /* Battery saver ('pssl-perf'), in the ⋯ menu. Switches for what costs power or memory while a game runs:
  *  quiet  (on unless turned off)  pause the logo animation and refresh the side columns every 15 s instead of 3 s
  *  rewind (on unless turned off)  a snapshot of the game every second for Rewind (play-rewind.js)
  *  legacy (off unless turned on)  Compatibility mode: the cores for older graphics (WebGL 1); used from the next game start
  *  sound  (off unless turned on)  Steadier sound: the browser's "playback" sound buffer (less crackling on phones, less
  *                                 power, sound a little later); used from the next game start (play.js)
  * Smooth motion ('pssl-play-blend') sits with them. "Use every saver" turns quiet on and rewind and smooth motion off. */
 const PKEY = 'pssl-perf', PDEF = { quiet: true, rewind: true, legacy: false, sound: false };
 const perf = () => { try { return { ...PDEF, ...JSON.parse(localStorage.getItem(PKEY) || '{}') }; } catch { return { ...PDEF }; } };
 const setPerf = (k, v) => { const p = perf(); p[k] = !!v; try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch {} return p; };
 const LOOKS = [['disabled', 'Sharp pixels'], ['2xScaleHQ.glslp', 'Smooth'], ['4xScaleHQ.glslp', 'Extra smooth'], ['crt-easymode.glslp', 'Old TV'], ['crt-aperture.glslp', 'Old TV, bright'], ['crt-geom.glslp', 'Old TV, curved']];
 const SPEEDS = [0.5, 1, 2, 4, 8], SKEY = 'pssl-play-speed';
 const speed = () => { try { const v = Number(localStorage.getItem(SKEY)); return SPEEDS.includes(v) ? v : 1; } catch { return 1; } };
 // How the player plays (chosen in the game frame, play-input.js; kept in localStorage 'pssl-input')
 const INPUT_LABEL = { keyboard: '⌨ Keyboard', controller: '🎮 Controller', touch: '👆 Touch' };
 const inputMethod = () => { try { return (JSON.parse(localStorage.getItem('pssl-input') || '{}').method) || ''; } catch { return ''; } };
 addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.play === 'input' && e.data.method) { const b = document.getElementById('plInputBtn'); if (b) b.textContent = INPUT_LABEL[e.data.method] || '🎮 Input'; } });
 const look = () => { try { const v = localStorage.getItem(KEY); return LOOKS.some(l => l[0] === v) ? v : 'disabled'; } catch { return 'disabled'; } };
 const ask = (playCmd, data) => new Promise(ok => { if (!P.frame) return ok({ ok: false, error: 'No game is running.' }); const id = 'x' + Math.random(); const on = e => { if (e.data && e.data.play === 'reply' && e.data.id === id) { removeEventListener('message', on); ok(e.data); } }; addEventListener('message', on); P.frame.contentWindow.postMessage({ playCmd, id, ...(data || {}) }, location.origin); setTimeout(() => { removeEventListener('message', on); ok({ ok: false, error: 'The game didn’t answer.' }); }, 15000); });

 const base = Views.emulation;
 Views.emulation = function (...a) {
  let h = base.apply(this, a);
  if (!P.game) return h;
  const cur = look();
  const sp = speed();
  const speedBar = `<span class="pl-speed" role="group" aria-label="Game speed">${SPEEDS.map(x => `<button type="button" class="${x === sp ? 'on' : ''}" aria-pressed="${x === sp}" onclick="PlayExtras.speed(${x})">${x === 0.5 ? '½' : x}×</button>`).join('')}</span>`;
  const im = inputMethod();
  const inputBtn = `<button class="btn" type="button" id="plInputBtn" onclick="PlayExtras.input()" title="Keyboard, controller or touch; change buttons">${E(im ? INPUT_LABEL[im] : '🎮 Input')}</button>`;
  // in sight: input and speed (next to Stop); in the ⋯ menu: screenshot, look and smooth motion
  h = h.replace('<button class="btn" type="button" onclick="PlayPage.stop()">Stop</button>', m => inputBtn + speedBar + m);
  const more = `<button class="btn" type="button" onclick="PlayExtras.shot()">Screenshot</button><label class="pl-look">Look <select onchange="PlayExtras.look(this.value)" aria-label="How the game looks">${LOOKS.map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${E(t)}</option>`).join('')}</select></label><label class="pl-look" title="For 144 or 165 Hz screens, where 60 game frames can't be shown evenly: blends game frames in time with the screen. Off shows the game's own frames, unchanged. No effect on 60/120 Hz screens."><input type="checkbox" ${blendOn() ? 'checked' : ''} onchange="PlayExtras.blend(this.checked)"> Smooth motion</label>`
   + saverHtml();
  return h.replace('<!--pl-more-->', m => more + m);
 };
 function saverHtml() {
  const p = perf(), box = (k, on, label, tip) => `<label class="pl-look pl-saver-row" title="${E(tip)}"><input type="checkbox" data-perf="${k}" ${on ? 'checked' : ''} onchange="PlayExtras.perf('${k}', this.checked)"> ${E(label)}</label>`;
  return `<div class="pl-saver" role="group" aria-label="Battery saver"><b>Battery saver</b>`
   + box('quiet', p.quiet, 'Quiet page while playing', 'Pauses the logo animation and checks your saves list less often while the game runs.')
   + box('rewind', p.rewind, 'Rewind', 'Keeps a snapshot of the game every second so you can go back. Off saves the most power and memory, but Rewind won’t work.')
   + box('legacy', p.legacy, 'Compatibility mode', 'Older graphics. Try it if the game screen stays black, flickers or won’t start. Used from the next game start.')
   + box('sound', p.sound, 'Steadier sound', 'For crackling or choppy sound on phones. Uses a bigger sound buffer, which also saves power; sound comes a little later. Used from the next game start.')
   + `<button class="btn" type="button" onclick="PlayExtras.saveAll()">Use every saver</button></div>`;
 }
 const syncBoxes = () => { const p = perf(), b = blendOn(); for (const el of document.querySelectorAll('[data-perf]')) el.checked = !!p[el.dataset.perf]; for (const el of document.querySelectorAll('input[onchange^="PlayExtras.blend"]')) el.checked = b; };
 // Put the chosen look back whenever a game starts.
 addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || e.data.play !== 'started' || !P.frame || e.source !== P.frame.contentWindow) return;
  const v = look(); if (v !== 'disabled') setTimeout(() => ask('shader', { name: v }), 600);
  const x = speed(); if (x !== 1) setTimeout(() => ask('speed', { x }), 800);
 });

 globalThis.PlayExtras = Object.freeze({
  async shot() {
   const r = await ask('screenshot'); if (!r.ok || !r.png || !r.png.length) return toast(r.error || 'No picture came back from the game.', true);
   const when = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
   const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.png], { type: 'image/png' })), download: `${String(P.game.title || 'game').replace(/[\\/:*?"<>|]/g, '_')} ${when}.png` });
   document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
   toast('Screenshot saved to your downloads.');
  },
  // open the chooser in the game (keyboard / controller / touch, and Edit buttons)
  async input() { const r = await ask('input', { what: 'choose' }); if (!r.ok) toast(r.error || 'Start a game first.', true); else try { P.frame.focus(); } catch {} },
  async speed(x) {
   x = Number(x); if (!SPEEDS.includes(x)) return;
   if (x === speed() && x !== 1) x = 1; // clicking the current speed again goes back to normal
   try { localStorage.setItem(SKEY, String(x)); } catch {}
   const r = await ask('speed', { x });
   for (const b of document.querySelectorAll('.pl-speed button')) { const on = b.textContent === `${x === 0.5 ? '½' : x}×`; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
   if (!r.ok) toast(r.error || 'The game didn’t change speed.', true);
  },
  // Hold to fast-forward (5-hour loop, round 27): 4× while held, back to the chosen speed on release; nothing is saved.
  hold(on) { ask('speed', { x: on ? 4 : speed() }); },
  async blend(on) {
   try { localStorage.setItem('pssl-play-blend', on ? 'on' : 'off'); } catch {}
   const r = await ask('blend', { v: on ? 'on' : 'off' }); if (!r.ok) toast(r.error || 'Start a game first.', true);
  },
  async perf(k, on) {
   if (!(k in PDEF)) return;
   setPerf(k, on); syncBoxes();
   if (k === 'rewind') ask('perf', { rewind: !!on });
   if (k === 'legacy') toast(on ? 'Compatibility mode is on: it’s used the next time you start a game.' : 'Compatibility mode is off from the next game start.');
   if (k === 'sound') toast(on ? 'Steadier sound is on from the next game start.' : 'Steadier sound is off from the next game start.');
  },
  async saveAll() {
   setPerf('quiet', true); setPerf('rewind', false);
   try { localStorage.setItem('pssl-play-blend', 'off'); } catch {}
   ask('perf', { rewind: false }); ask('blend', { v: 'off' }); syncBoxes();
   toast('Battery saver: quiet page on, rewind and smooth motion off.');
  },
  _perf: () => perf(),
  async look(v) {
   if (!LOOKS.some(l => l[0] === v)) return;
   try { localStorage.setItem(KEY, v); } catch {}
   const r = await ask('shader', { name: v }); if (!r.ok) toast(r.error || 'The game didn’t take the new look.', true);
  },
  _LOOKS: LOOKS, _speed: () => speed()
 });
 const st = document.createElement('style');
 st.textContent = '.pl-speed{display:inline-flex;border:1px solid rgba(255,255,255,.2);border-radius:999px;overflow:hidden}.pl-speed button{background:transparent;color:inherit;border:0;padding:7px 10px;font:600 13px system-ui;cursor:pointer}.pl-speed button+button{border-left:1px solid rgba(255,255,255,.12)}.pl-speed button.on{background:#ffcb05;color:#1a1300}.pl-look{display:inline-flex;align-items:center;gap:6px;font-size:13px}.pl-look select{border-radius:8px;padding:6px 8px;background:rgba(0,0,0,.3);color:inherit;border:1px solid rgba(255,255,255,.2)}.pl-saver{display:grid;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.12)}.pl-saver>b{font-size:12px;letter-spacing:.04em;text-transform:uppercase;opacity:.75}.pl-saver-row{min-height:32px}.pl-saver-row input{width:18px;height:18px}';
 document.head.appendChild(st);
})();
