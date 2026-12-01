/* play-rewind.js — rewind made by the site (5-hour loop, round 7, 2026-11-26).
 * EmulatorJS's own rewind has to be switched on before the game boots and snapshots every frame (jerky play), so the
 * site keeps its own: one snapshot of the game each second while it runs, the last ~30 s (less for big DS snapshots,
 * at most ~96 MB in all). PlayRewind.back(5) jumps 5 s back; pressing again goes further. Works on every console.
 */
(() => {
 'use strict';
 const gm = () => (window.EJS_emulator && window.EJS_emulator.gameManager) || null;
 const ring = []; let bytes = 0; const MAX_N = 30, MAX_B = 96 * 1024 * 1024;
 function snap() {
  const e = window.EJS_emulator, g = gm();
  if (!g || !e || e.paused || document.hidden || !e.started) return;
  try { if (g.supportsStates && !g.supportsStates()) return; const s = g.getState(); if (!s || !s.length) return;
   ring.push({ at: Date.now(), s }); bytes += s.length;
   while (ring.length > MAX_N || (bytes > MAX_B && ring.length > 1)) bytes -= ring.shift().s.length; } catch {}
 }
 setInterval(snap, 1000);
 function back(sec = 5) {
  const g = gm(); if (!g || !ring.length) return 0;
  const want = Date.now() - sec * 1000; let i = ring.length - 1;
  while (i > 0 && ring[i].at > want) i--;
  const pick = ring[i]; try { g.loadState(pick.s); } catch { return 0; }
  // everything after the point we went back to is gone (like the games' own timeline); the point itself stays so pressing again goes further
  while (ring.length > i + 1) bytes -= ring.pop().s.length;
  pick.at = Date.now() - 1; // the next press counts from here
  try { window.EJS_emulator.play(); } catch {}
  return Math.round(ring.length);
 }
 function clear() { ring.length = 0; bytes = 0; }
 window.PlayRewind = Object.freeze({ back, clear, held: () => ring.length, seconds: () => ring.length ? Math.round((Date.now() - ring[0].at) / 1000) : 0 });
})();
