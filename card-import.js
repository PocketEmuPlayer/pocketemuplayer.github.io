/* Card Import: photograph Pokémon cards, read which Pokémon each card shows, review the result,
 * then add those Pokémon to the PC boxes of a copy of a save from any Functional game.
 *
 * Reading happens in the browser (Tesseract.js, loaded only when a photo is read). Nothing is uploaded.
 * The reader looks for the Pokédex number printed on the card ("NO. 025", "#133"), the Pokémon's name
 * (English, or Japanese when asked), the printed level ("LV. 12"), HP and attack names. Every value
 * can be changed before anything is written, and the writers re-check everything themselves.
 */
(() => {
 'use strict';
 const N = globalThis.CardNames;
 const routes = globalThis.PxRoutes;
 if (!N || !routes || typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch { alert(m); } };
 const MAX_NAT = 1025;
 const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

 const S = { photos: [], cards: [], busy: false, progress: '', layout: '3x3', japanese: false, dest: null, result: null, legal: true };
 globalThis.CardImport = S;

 /* ---------- names ---------- */
 const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
 const SPECIES = [];
 for (let i = 1; i <= MAX_NAT && i < N.species.length; i++) SPECIES.push({ id: i, name: N.species[i], key: norm(N.species[i]), ja: (N.speciesJa[i] || '').replace(/\s/g, '') });
 const BY_KEY = new Map(SPECIES.map(s => [s.key, s]));
 const MOVES = [];
 for (let i = 1; i < N.moves.length; i++) if (N.moves[i] && N.moves[i] !== '—') MOVES.push({ id: i, name: N.moves[i], key: norm(N.moves[i]), words: N.moves[i].split(/\s+/).length });
 const MOVE_KEY = new Map(MOVES.map(m => [m.key, m]));
 const speciesName = id => N.species[id] || '';
 const moveName = id => N.moves[id] || '';

 function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
   const cur = [i]; let best = i;
   for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
   if (best > max) return max + 1;
   prev = cur;
  }
  return prev[b.length];
 }

 /* ---------- reading one card ---------- */
 const SKIP_WORDS = /\b(TRAINER|SUPPORTER|STADIUM|POKEMON TOOL|ITEM)\b/;
 const isSkipWord = w => { const k = norm(w).toUpperCase(); return k.length >= 5 && ['TRAINER', 'SUPPORTER', 'STADIUM'].some(t => lev(k, t, 2) <= 2); };
 // Words that can stand before a Pokémon's name on a card and are not an owner.
 const NOT_OWNER = ['BASIC', 'STAGE', 'EVOLVES', 'POKEMON', 'RESTORED', 'LEVEL', 'BABY', 'PUT'];
 const PREFIXES = ['Dark', 'Light', 'Shadow', 'Galarian', 'Alolan', 'Hisuian', 'Paldean'];
 // Card kinds that are still the ordinary Pokémon in the games (never nicknames).
 const VARIANTS = [['VMAX', 'VMAX'], ['VSTAR', 'VSTAR'], ['V-UNION', 'V-UNION'], ['GX', 'GX'], ['EX', 'EX'], ['ex', 'ex'], ['V', 'V'], ['LV\\.?\\s*X', 'LV.X'], ['Prime', 'Prime'], ['BREAK', 'BREAK'], ['LEGEND', 'LEGEND'], ['Tag Team', 'TAG TEAM'], ['δ', 'δ Delta Species'], ['Delta Species', 'δ Delta Species']];
 function readCard(words, text, jaText) {
  text = String(text).replace(/[\u2018\u2019`]/g, "'");
  words = words.map(w => ({ ...w, text: String(w.text).replace(/[\u2018\u2019`]/g, "'") }));
  const out = { candidates: [], nationalId: 0, owner: '', level: 0, hp: 0, moves: [], kind: 'pokemon', how: '', shiny: false, shinyWhy: '', variant: '' };
  const H = Math.max(1, ...words.map(w => w.y1));
  const top = words.filter(w => w.y0 < H * 0.3);
  const upperTop = top.map(w => w.text).join(' ').toUpperCase();
  // Card number printed on the card: "NO. 648" (newer English), "#133" (older English), "No.055" (Japanese).
  const nums = [...text.matchAll(/(?:\bN[O0o]\s*[.,:]?\s*|#\s*)(\d{2,4})\b/g)].map(m => +m[1]).filter(n => n >= 1 && n <= MAX_NAT);
  // Name: the words in the name strip, exact first, then close spellings and word endings ("wott").
  const scored = new Map();
  const add = (sp, score, why) => { const o = scored.get(sp.id); if (!o || o.score < score) scored.set(sp.id, { sp, score, why }); };
  const tokens = words.map((w, i) => ({ ...w, k: norm(w.text), i }));
  for (let i = 0; i < tokens.length; i++) {
   for (let n = 1; n <= 3 && i + n <= tokens.length; n++) {
    const seg = tokens.slice(i, i + n), k = seg.map(t => t.k).join('');
    if (k.length < 3) continue;
    const inTop = seg[0].y0 < H * 0.3, w = inTop ? 1 : 0.35;
    const exact = BY_KEY.get(k);
    if (exact) { add(exact, (60 + k.length) * w, 'name'); continue; }
    if (n === 1 && k.length >= 6 && inTop) for (const sp of SPECIES) if (sp.key.length >= 5 && k !== sp.key && k.includes(sp.key)) add(sp, 50 + sp.key.length, 'name');
    if (n === 1 && k.length >= 4 && inTop) {
     for (const sp of SPECIES) {
      if (sp.key.length < 3) continue;
      const d = lev(k, sp.key, sp.key.length >= 8 ? 2 : 1);
      if (d <= (sp.key.length >= 8 ? 2 : 1)) add(sp, 40 - d * 8, 'close spelling');
      else if (k.length >= 4 && sp.key.endsWith(k) && k.length >= sp.key.length / 2) add(sp, 20 + k.length, 'end of name');
     }
    }
   }
  }
  if (jaText) {
   const j = jaText.replace(/\s/g, '');
   for (const sp of SPECIES) if (sp.ja.length >= 2 && j.includes(sp.ja)) add(sp, 55 + sp.ja.length, 'Japanese name');
  }
  for (const n of nums) { const sp = SPECIES[n - 1]; if (sp) add(sp, (scored.get(n)?.score || 0) + 45, 'card number'); }
  out.candidates = [...scored.values()].sort((a, b) => b.score - a.score).slice(0, 6);
  const best = out.candidates[0];
  if (best) { out.nationalId = best.sp.id; out.how = best.why; }
  if (!best) {
   if (top.some(w => isSkipWord(w.text)) || SKIP_WORDS.test(text.toUpperCase())) out.kind = 'trainer';
   else if (/\bENERGY\b/.test(text.toUpperCase())) out.kind = 'energy';
  }
  // Owner or prefix in front of the name ("Lt. Surge's Pikachu", "Dark Gyarados").
  if (best) {
   const nm = best.sp.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
   const own = text.match(new RegExp(`((?:\\b[A-Z][a-z]{0,3}\\.\\s*)?\\b[A-Z][a-z]+'s)\\s+${nm}\\b`, 'i'));
   const pre = text.match(new RegExp(`\\b(${PREFIXES.join('|')})\\s+${nm}\\b`, 'i'));
   if (own) out.owner = own[1].replace(/\s+/g, ' ');
   else if (pre) out.owner = PREFIXES.find(x => x.toLowerCase() === pre[1].toLowerCase());
   // Shiny cards: "Shining X" (Neo), "Radiant X", Gold Star "X ★", Shiny Vault (SV12/SV94), SH numbers.
   const shine = text.match(new RegExp(`\\b(Shining|Radiant)\\s+${nm}\\b`, 'i'));
   if (shine) { out.shiny = true; out.shinyWhy = `"${shine[1][0].toUpperCase()}${shine[1].slice(1).toLowerCase()}" card`; }
   else if (new RegExp(`${nm}\\s*[★☆✩✪]`, 'i').test(text)) { out.shiny = true; out.shinyWhy = 'Gold Star ★ card'; }
   else if (/\bSV\s?\d{1,3}\s*\/\s*SV\s?\d{1,3}\b/i.test(text)) { out.shiny = true; out.shinyWhy = 'Shiny Vault number (SV)'; }
   else if (/\bSH\s?\d{1,2}\b/.test(text)) { out.shiny = true; out.shinyWhy = 'SH number (shiny card)'; }
   // ex / EX / GX / V / VMAX / LV.X / Prime / BREAK ... right after the name: the same Pokémon in the games.
   for (const [re, label] of VARIANTS) {
    const caseless = !/^(ex|EX|V|GX)$/.test(label);
    if (new RegExp(`${nm}[\\s-]*(?:${re})(?![A-Za-z])`, caseless ? 'i' : '').test(text)) { out.variant = label; break; }
   }
  }
  if (best && top.some(w => isSkipWord(w.text) || /^ENERGY$/i.test(norm(w.text)))) out.kind = top.some(w => /^ENERGY$/i.test(norm(w.text))) ? 'energy' : 'trainer';
  const lv = text.match(/\bL\s*[VY]\s*[.,:]?\s*(\d{1,3})\b/i);
  if (lv && +lv[1] >= 1 && +lv[1] <= 100) out.level = +lv[1];
  const hp = text.match(/\bHP\s*(\d{2,3})\b/i) || text.match(/\b(\d{2,3})\s*HP\b/i) || text.split('\n').slice(0, 4).join(' ').match(/(?:\b[wWnN]|[»%])\s?(\d{2,3})\b/);
  if (hp) out.hp = +hp[1];
  // Attacks: a game move name at the start of a line (after energy symbols).
  const lines = text.split('\n');
  for (const raw of lines) {
   const ws = raw.replace(/[^A-Za-z' -]/g, ' ').trim().split(/\s+/).filter(Boolean);
   let found = null;
   for (let s0 = 0; s0 <= 2 && !found; s0++) if (s0 === 0 || (ws[s0 - 1] || '').length <= 3) for (let n = 3; n >= 1 && !found; n--) {
    if (ws.length < s0 + n) continue;
    const k = norm(ws.slice(s0, s0 + n).join(' '));
    if (k.length < (n === 1 ? 4 : 6)) continue;
    let m = MOVE_KEY.get(k);
    if (!m && k.length >= 7) m = MOVES.find(x => x.words === n && lev(k, x.key, 1) <= 1);
    if (m) found = m;
   }
   if (found && !out.moves.includes(found.id)) out.moves.push(found.id);
  }
  out.moves = out.moves.slice(0, 4);
  return out;
 }

 /* Nickname from the card's owner: the whole card name when it fits, otherwise a short form. */
 function nicknameFor(owner, nationalId, limit = 10) {
  const sp = speciesName(nationalId);
  if (!owner || !sp) return '';
  const full = `${owner} ${sp}`.replace(/\s+/g, ' ').trim();
  const core = owner.replace(/^(Lt|Dr|Mr|Ms|Mrs|Team|Prof|Professor|Captain)\.?\s+/i, '').trim();
  const possessive = /'s$/i.test(core);
  const cands = [full, full.replace(/\s/g, '')];
  if (possessive) cands.push(core.replace(/\s/g, ''), core.replace(/'s$/i, '').replace(/\s/g, ''));
  else cands.push(`${core[0].toUpperCase()}.${sp}`);
  return cands.find(c => c.length <= limit && c.length > 0) || '';
 }

 /* ---------- finding the cards in a photo ----------
  * Each photo has one or more "areas": four corners the user drags onto a binder page (or a single
  * card) plus rows x columns. Every cell is straightened (perspective warp) to an upright card. */
 const CARD_W = 630, CARD_H = 880;
 function defaultAreas(img, preset) {
  const W = img.width, H = img.height, i = 0.03;
  const quad = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  if (preset === 'spread') return [{ q: quad(W * i, H * i, W * 0.49, H * (1 - i)), rows: 3, cols: 3 }, { q: quad(W * 0.51, H * i, W * (1 - i), H * (1 - i)), rows: 3, cols: 3 }];
  const [rows, cols] = preset === '2x2' ? [2, 2] : preset === 'one' ? [1, 1] : preset === '3x4' ? [3, 4] : [3, 3];
  return [{ q: quad(W * i, H * i, W * (1 - i), H * (1 - i)), rows, cols }];
 }
 const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
 /* Point at (u, v) in 0..1 across a quad (tl, tr, br, bl), perspective-correct. */
 function quadPoint(q, u, v) { const Hm = homography([[0, 0], [1, 0], [1, 1], [0, 1]], q); return apply(Hm, u, v); }
 function cellQuad(area, r, c) {
  const p = (u, v) => quadPoint(area.q, u, v);
  return [p(c / area.cols, r / area.rows), p((c + 1) / area.cols, r / area.rows), p((c + 1) / area.cols, (r + 1) / area.rows), p(c / area.cols, (r + 1) / area.rows)];
 }
 /* Homography taking the 4 points `from` onto `to`. */
 function homography(from, to) {
  const A = [], B = [];
  for (let i = 0; i < 4; i++) {
   const [x, y] = from[i], [u, v] = to[i];
   A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
   A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
  }
  for (let col = 0; col < 8; col++) {
   let piv = col; for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
   [A[col], A[piv]] = [A[piv], A[col]]; [B[col], B[piv]] = [B[piv], B[col]];
   const d = A[col][col] || 1e-12;
   for (let r = 0; r < 8; r++) if (r !== col) { const f = A[r][col] / d; if (f) { for (let k = col; k < 8; k++) A[r][k] -= f * A[col][k]; B[r] -= f * B[col]; } }
  }
  return B.map((b, i) => b / A[i][i]);
 }
 const apply = (h, x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
 function pixels(ph) {
  if (!ph.px) { const c = document.createElement('canvas'); c.width = ph.img.width; c.height = ph.img.height; c.getContext('2d').drawImage(ph.img, 0, 0); ph.px = c.getContext('2d').getImageData(0, 0, c.width, c.height); }
  return ph.px;
 }
 /* Straighten one cell into an upright card image (a little margin around it). */
 function warp(ph, q, outW = CARD_W, outH = CARD_H) {
  const src = pixels(ph), SW = src.width, SH = src.height, sp = src.data;
  const m = 0.025, Hm = homography([[-m, -m], [1 + m, -m], [1 + m, 1 + m], [-m, 1 + m]], q);
  const c = document.createElement('canvas'); c.width = outW; c.height = outH;
  const g = c.getContext('2d'), out = g.createImageData(outW, outH), d = out.data;
  for (let y = 0; y < outH; y++) for (let x = 0; x < outW; x++) {
   const [sx, sy] = apply(Hm, x / outW * (1 + 2 * m) - m, y / outH * (1 + 2 * m) - m);
   const ix = sx | 0, iy = sy | 0, o = (y * outW + x) * 4;
   if (ix < 0 || iy < 0 || ix >= SW - 1 || iy >= SH - 1) { d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = 255; continue; }
   const fx = sx - ix, fy = sy - iy, i0 = (iy * SW + ix) * 4, i1 = i0 + SW * 4;
   for (let k = 0; k < 3; k++) d[o + k] = (sp[i0 + k] * (1 - fx) + sp[i0 + 4 + k] * fx) * (1 - fy) + (sp[i1 + k] * (1 - fx) + sp[i1 + 4 + k] * fx) * fy;
   d[o + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return c;
 }
 function small(c, h) { const k = h / c.height, o = document.createElement('canvas'); o.width = Math.round(c.width * k); o.height = h; o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o; }
 function grey(c) {
  const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const v = Math.min(255, Math.max(0, (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2] - 128) * 1.5 + 128)); p[i] = p[i + 1] = p[i + 2] = v; }
  g.putImageData(d, 0, 0); return c;
 }

 /* ---------- OCR ---------- */
 let worker = null, workerLangs = '';
 function loadScript(src) { return new Promise((ok, bad) => { if (globalThis.Tesseract) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('The card reader could not be downloaded. Check the internet connection and try again.')); document.head.appendChild(s); }); }
 async function getWorker(japanese) {
  const langs = japanese ? 'eng+jpn' : 'eng';
  if (worker && workerLangs === langs) return worker;
  await loadScript(TESS);
  if (worker) { try { await worker.terminate(); } catch {} }
  worker = await Tesseract.createWorker(japanese ? ['eng', 'jpn'] : 'eng');
  workerLangs = langs;
  return worker;
 }
 async function ocr(canvas, psm) {
  await worker.setParameters({ tessedit_pageseg_mode: String(psm), classify_enable_learning: '0' });
  const r = await worker.recognize(canvas);
  const words = (r.data.words || []).filter(w => w.confidence > 5).map(w => ({ text: w.text, y0: w.bbox.y0, y1: w.bbox.y1, x0: w.bbox.x0 }));
  return { text: r.data.text || '', words };
 }

 async function readPhotos() {
  if (!S.photos.length) return toast('Add a photo of your cards first.', true);
  if (S.busy) return;
  S.busy = true; S.cards = []; S.result = null; set('Loading the card reader…');
  try {
   await getWorker(S.japanese);
   const total = S.photos.reduce((t, ph) => t + ph.areas.reduce((u, a) => u + a.rows * a.cols, 0), 0);
   let n = 0;
   for (const ph of S.photos) for (const area of ph.areas) for (let r = 0; r < area.rows; r++) for (let c = 0; c < area.cols; c++) {
    n++; set(`Reading card ${n} of ${total}…`);
    const q = cellQuad(area, r, c), card = warp(ph, q);
    const a = await ocr(grey(warp(ph, q)), 11);
    const strip = document.createElement('canvas'); strip.width = card.width; strip.height = Math.round(card.height * 0.17); strip.getContext('2d').drawImage(card, 0, 0);
    const stripWords = t => t.split(/\s+/).filter(Boolean).map(x => ({ text: x, y0: 0, y1: 1 }));
    const nm = await ocr(strip, 6);
    a.words = stripWords(nm.text).concat(a.words); a.text = nm.text + '\n' + a.text;
    let rd0 = readCard(a.words, a.text, '');
    if (!rd0.nationalId && rd0.kind === 'pokemon') {
     // Second try on the name strip: bigger, black and white, one line.
     const big = document.createElement('canvas'); big.width = card.width * 2; big.height = Math.round(card.height * 0.2) * 2; big.getContext('2d').drawImage(card, 0, 0, card.width, card.height * 0.2, 0, 0, big.width, big.height);
     const t2 = (await ocr(grey(big), 6)).text + '\n' + (await ocr(big, 7)).text;
     a.words = stripWords(t2).concat(a.words); a.text = t2 + '\n' + a.text;
    }
    let ja = '';
    if (S.japanese) { const top = document.createElement('canvas'); top.width = card.width; top.height = Math.round(card.height * 0.2); top.getContext('2d').drawImage(card, 0, 0); ja = (await ocr(top, 6)).text; }
    const rd = readCard(a.words, a.text, ja);
    S.cards.push({ thumb: small(card, 240).toDataURL('image/jpeg', 0.8), read: rd, include: !!rd.nationalId && rd.kind === 'pokemon', nationalId: rd.nationalId, shiny: rd.shiny, nickname: nicknameFor(rd.owner, rd.nationalId), level: 5, levelSet: false, moves: rd.moves.slice(), levelFrom: '', text: a.text.replace(/\s+/g, ' ').trim().slice(0, 220) });
   }
   const found = S.cards.filter(c => c.nationalId).length;
   applyLevels();
   set(`Read ${S.cards.length} card${S.cards.length === 1 ? '' : 's'}: ${found} Pokémon found. Check each one below.`);
  } catch (e) { set(''); toast(e.message || String(e), true); }
  finally { S.busy = false; UI.render(); }
 }
 function set(msg) { S.progress = msg; const el = document.getElementById('ci-progress'); if (el) el.textContent = msg; }

 /* ---------- destination saves ---------- */
 function identifyDest(bytes, name) {
  try {
   const info = globalThis.SaveSniff && SaveSniff.identify(bytes);
   // A damaged or cut-off Gen III save used to be accepted here and only refused, with sector numbers, at "Add" (what-if A7/A8).
   if (info && info.family === 'vanilla-gen3' && globalThis.Gen3Editor && Gen3Editor.supports(info) && SaveSniff.gen3Check && !SaveSniff.gen3Check(bytes).ok) return { kind: 'damaged', error: SaveSniff.gen3Check(bytes).error };
   if (info && info.family === 'vanilla-gen3' && globalThis.Gen3Editor && Gen3Editor.supports(info)) return { kind: 'gen3', label: { rs: 'Ruby or Sapphire', frlg: 'FireRed or LeafGreen', emerald: 'Emerald' }[info.gen3] || 'Gen III', info, limit: 10, maxNat: 386 };
   // Pokémon Unbound (unbound-create.js): its own species and move numbers; a damaged save is refused when chosen.
   // Pokémon Radical Red goes the same way (same engine), with its own numbers (cfru-profile.js).
   if (info && (info.family === 'unbound' || info.family === 'radicalred') && globalThis.UnboundCreate) {
    const g = info.family === 'radicalred' ? 'Radical Red' : 'Unbound';
    try { const st = SaveEngine.parse(bytes.slice(), name || 'unbound.sav'); if (!st.audit || st.audit.fail || st.audit.complete === false) return { kind: 'damaged', error: `this ${g} save failed its integrity check. Use an undamaged copy.` }; }
    catch { return { kind: 'damaged', error: `it couldn't be read as a Pokémon ${g} save.` }; }
    return { kind: 'unbound', label: g, info: { ...info, game: info.family }, limit: 10, maxNat: UnboundCreate.maxNat, writer: UnboundCreate };
   }
  } catch {}
  try { const p = globalThis.Gen1Inspect && Gen1Inspect.profile(bytes); if (p) return { kind: 'gen1', label: 'Red, Blue or Yellow', profile: p, limit: 10, maxNat: 151, writer: Gen1Inspect }; } catch {}
  try { const p = globalThis.Gen2Inspect && Gen2Inspect.profile(bytes); if (p) return { kind: 'gen2', label: /-c-/.test(p.id || '') ? 'Crystal' : 'Gold or Silver', profile: p, limit: 10, maxNat: 251, writer: Gen2Inspect }; } catch {}
  for (const [R, kind, maxNat] of [[globalThis.Gen4Inspect, 'gen4', 493], [globalThis.Gen5Inspect, 'gen5', 649]]) {
   try { const p = R && R.parse(bytes, name); if (p && p.profile) return { kind, label: { dp: 'Diamond or Pearl', pt: 'Platinum', hgss: 'HeartGold or SoulSilver', bw: 'Black or White', b2w2: 'Black 2 or White 2' }[p.profile] || p.profile, profile: p.profile, limit: 10, maxNat, writer: R }; } catch {}
  }
  return null;
 }
 /* Game progress: the highest level in the player's party (the PC if the party is empty); 5 for a new game. */
 // Unbound uses the modern evolution levels, so its lowest levels come from the Gen V table (#650 and later: no floor).
 const GEN = { gen1: 1, gen2: 2, gen3: 3, gen4: 4, gen5: 5, unbound: 5 };
 /* The Gen III editor holds one save at a time: never replace unsaved edits to a different save without asking. */
 function okToOpenGen3(name) {
  try {
   const e = Gen3Editor._test.S;
   // Card Import starts again from the chosen file, so edits since the last download are dropped even when the name is the same (what-if A2/D1).
   const n = e && e.active ? e.changes.length - (e.dlChanges || 0) : 0;
   if (n > 0 && globalThis.Gen3Shelf) return Gen3Shelf.keepBeforeLeaving(name); // kept on Save Files instead of dropped
   if (n > 0) return confirm(`You have ${n} change${n === 1 ? '' : 's'} to ${e.name} that you haven't downloaded. Opening ${name} for Card Import will drop ${n === 1 ? 'it' : 'them'}. Continue?`);
  } catch {}
  return true;
 }
 /* Read headlessly by SaveProgress (save-progress.js): choosing a save never opens it in the Gen III editor. */
 const FROM = { party: 'your party', pc: 'your PC boxes', new: 'a new game', chosen: 'the start level you chose' };
 function progressOf(d) {
  let p = null;
  try { p = globalThis.SaveProgress && SaveProgress.of(d.bytes.slice(), d.name, d.info && d.info.game); } catch {}
  if (!p) return { level: 5, from: 'a new game', unknown: true };
  return { level: p.level, from: FROM[p.from] || 'a new game' };
 }
 const minLevel = (gen, id) => ((N.minLevel && N.minLevel[gen]) || [])[id] || 1;
 /* Card levels follow the save: its progress level, but never below the lowest level the species can
    have in that game (Electrode starts at 30, because Voltorb evolves at 30). Levels typed by hand stay. */
 function applyLevels() {
  const d = S.dest;
  for (const c of S.cards) {
   if (c.levelSet || !c.nationalId) continue;
   if (!d) { c.level = 5; c.levelFrom = 'set from your save once you choose it'; continue; }
   const floor = minLevel(GEN[d.kind], c.nationalId), base = d.progress.level;
   c.level = Math.min(100, Math.max(base, floor));
   c.levelFrom = floor > base ? `the lowest level ${speciesName(c.nationalId)} can have in this game` : d.progress.from === 'a new game' ? 'a new game: Lv.5' : d.progress.from === 'the start level you chose' ? 'the start level you chose for this save' : `the highest level in ${d.progress.from}`;
  }
 }
 async function pickDest(input) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  const bytes = new Uint8Array(await f.arrayBuffer());
  const d = identifyDest(bytes, f.name);
  S.result = null;
  if (!d) {
   S.dest = null; UI.render();
   const kb = Math.round(bytes.length / 1024), head = bytes.slice(0, 4), blank = (() => { try { return globalThis.SaveSniff && SaveSniff.identify(bytes).blank; } catch { return false; } })();
   if (!bytes.length) return toast(`${f.name} is empty (0 bytes). Export the save from your emulator or device again.`, true);
   if ((head[0] === 0xff && head[1] === 0xd8) || (head[0] === 0x89 && head[1] === 0x50) || /\.(jpe?g|png|heic|webp|gif)$/i.test(f.name)) return toast(`${f.name} is a picture. Photos go in step 2; step 1 needs your game's save file (.sav).`, true);
   if (blank || bytes.every(v => v === bytes[0])) return toast(`${f.name} is a blank save: the game has never saved to it. Save in the game first, or make a new save on this site.`, true);
   if (![32, 64, 128, 512].some(n => Math.abs(kb - n) <= 1)) return toast(`${f.name} is ${kb} KB, which isn't a complete save for these games (Game Boy 32 KB, Game Boy Advance 128 KB, DS 512 KB). Export the save again.`, true);
   return toast(`${f.name} isn't a save from a Functional game. Card Import adds Pokémon to Red, Blue, Yellow, Gold, Silver, Crystal, Ruby, Sapphire, Emerald, FireRed, LeafGreen, Diamond, Pearl, Platinum, HeartGold, SoulSilver, Black, White, Black 2, White 2, Pokémon Unbound and Pokémon Radical Red saves.`, true); }
  if (d.kind === 'damaged') { S.dest = null; UI.render(); return toast(`${f.name} can't be used: ${d.error}`, true); }
  if (d.kind !== 'gen3' && typeof d.writer.createRecords !== 'function') { S.dest = null; UI.render(); return toast(`Adding new Pokémon to ${d.label} saves isn't available yet.`, true); }
  S.dest = { ...d, name: f.name, bytes };
  S.dest.progress = progressOf(S.dest);
  applyLevels();
  UI.render();
  if (d.kind === 'gen3') { const note = SaveSniff.gen3Check ? SaveSniff.gen3Check(bytes).note : ''; if (note) toast(`${f.name}: ${note}`, true); }
 }
 function specs() {
  const lim = S.dest ? S.dest.limit : 10;
  return S.cards.map((c, card) => ({ c, card })).filter(({ c }) => c.include && c.nationalId).map(({ c, card }) => ({ card, nationalId: c.nationalId, level: Math.max(1, Math.min(100, Number(c.level) || 5)), moves: c.moves.filter(Boolean).slice(0, 4), shiny: !!c.shiny, nickname: (c.nickname || '').slice(0, lim).replace(/'/g, S.dest && (S.dest.kind === 'gen1' || S.dest.kind === 'gen2') ? '’' : "'") }));
 }
 const fixSkips = (sk, list) => (sk || []).map(x => ({ ...x, index: list[x.index] ? list[x.index].card : x.index }));
 /* Download names never repeat within this tab's session: FireRed-cards.sav, then FireRed-cards-2.sav, ... (what-if C4). */
 function uniqueName(name) {
  let used = []; try { used = JSON.parse(sessionStorage.getItem('pssl-card-names') || '[]'); } catch {}
  const m = String(name).match(/^(.*?)(\.[^.]*)?$/); let out = name;
  for (let i = 2; used.includes(out.toLowerCase()); i++) out = `${m[1]}-${i}${m[2] || ''}`;
  used.push(out.toLowerCase()); try { sessionStorage.setItem('pssl-card-names', JSON.stringify(used)); } catch {}
  return out;
 }
 function outName(name) { const m = String(name).match(/^(.*?)(\.[^.]*)?$/); return `${m[1]}-cards${m[2] || '.sav'}`; }
 /* Real origin: PKHeX builds each Pokémon from an encounter the game really has, with the save's trainer, and checks
    it. Card levels are replaced by the encounter's level; a Pokémon the game has no encounter for is skipped with why. */
 async function writeLegal(d, list) {
  const skipped = [], inserted = [];
  if (d.kind === 'gen3') {
   let same = false;
   try { const e = Gen3Editor._test.S; same = !!(e.active && e.input && e.input.length === d.bytes.length && e.input.every((v, i) => v === d.bytes[i])); } catch {}
   if (!same && !okToOpenGen3(d.name)) return;
   if (!same) Gen3Editor.open(d.bytes.slice(), d.name, d.info);
   for (let i = 0; i < list.length; i++) { set(`Asking PKHeX for a real #${list[i].nationalId} (${i + 1} of ${list.length})…`); try { const r = await Gen3Editor.addLegal(list[i].nationalId, list[i].shiny, list[i].level); inserted.push({ box: r.box, slot: r.slot, nationalId: list[i].nationalId, encounter: r.encounter, level: r.level, note: PKHeXCheck.describe(r, '#' + list[i].nationalId) }); } catch (e) { skipped.push({ index: i, reason: e.message || String(e) }); } }
   set(''); S.result = { inserted, skipped: fixSkips(skipped, list), gen3: true, legal: true };
   toast(`${inserted.length} Pokémon with a real origin added to ${d.name} in the editor${skipped.length ? `, ${skipped.length} skipped` : ''}. Download the edited save from Save Manager.`, !!skipped.length && !inserted.length);
   UI.render(); return;
  }
  let bytes = d.bytes.slice();
  for (let i = 0; i < list.length; i++) {
   set(`Asking PKHeX for a real #${list[i].nationalId} (${i + 1} of ${list.length})…`);
   try { const r = await PKHeXCheck.make(bytes, d.name, list[i].nationalId, list[i].shiny, list[i].level); if (!r.ok) throw new Error(r.error); bytes = r.bytes; inserted.push({ box: r.box, slot: r.slot, nationalId: list[i].nationalId, encounter: r.encounter, level: r.level, note: PKHeXCheck.describe(r, '#' + list[i].nationalId) }); }
   catch (e) { skipped.push({ index: i, reason: e.message || String(e) }); }
  }
  set('');
  S.result = { bytes: inserted.length ? bytes : null, inserted, skipped: fixSkips(skipped, list), file: uniqueName(outName(d.name)), legal: true };
  try { if (inserted.length && globalThis.Passport) Passport.madeIn(bytes, S.result.file, (d.profile && d.profile.id) || d.profile, inserted, 'Card Import (real origin)'); } catch {}
  UI.render();
 }
 async function write() {
  const d = S.dest; if (!d) return toast('Choose the save to add the Pokémon to.', true);
  const list = specs(); if (!list.length) return toast('Tick at least one card with a Pokémon.', true);
  try {
   if (S.legal && d.kind !== 'unbound' && globalThis.PKHeXCheck) return writeLegal(d, list);
   if (d.kind === 'gen3') {
    // The same save already open in the editor: add to its working copy, so a second batch of cards joins the first
    // (owner's choice). Only a different save with edits not downloaded asks before it is replaced.
    let same = false;
    try { const e = Gen3Editor._test.S; same = !!(e.active && e.input && e.input.length === d.bytes.length && e.input.every((v, i) => v === d.bytes[i])); } catch {}
    if (!same && !okToOpenGen3(d.name)) return;
    if (!same) Gen3Editor.open(d.bytes.slice(), d.name, d.info);
    const r = Gen3Editor.addCreated(list);
    S.result = { ...r, skipped: fixSkips(r.skipped, list), gen3: true };
    toast(`${r.inserted.length} Pokémon added to ${d.name} in the editor. Download the edited save from Save Manager.`);
    UI.render();
    return;
   }
   if (d.kind === 'unbound') {
    // Unbound's level-up move lists are downloaded once per visit (unbound-create.js); without them only full card movesets can be written.
    if (!UnboundCreate.ready()) { set(`Downloading Pokémon ${d.label} move lists…`); await UnboundCreate.prepare(); set(''); }
    const r = UnboundCreate.createRecords(d.bytes.slice(), list, d.name);
    S.result = { ...r, skipped: fixSkips(r.skipped, list), file: uniqueName(outName(d.name)) };
    try { globalThis.Passport && Passport.madeIn(r.bytes, S.result.file, r.profile || 'unbound', r.inserted, 'Card Import'); } catch {}
    UI.render();
    return;
   }
   const r = d.writer.createRecords(d.bytes.slice(), list, new Date());
   S.result = { ...r, skipped: fixSkips(r.skipped, list), file: uniqueName(outName(d.name)) };
   try { globalThis.Passport && Passport.madeIn(r.bytes, S.result.file, (d.profile && d.profile.id) || d.profile, r.inserted, 'Card Import'); } catch {}
   UI.render();
  } catch (e) { toast(`Nothing was written: ${e.message || e}`, true); }
 }
 function download() {
  const r = S.result; if (!r || !r.bytes) return;
  const url = URL.createObjectURL(new Blob([r.bytes], { type: 'application/octet-stream' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: r.file });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast(`Saved ${r.file}. Your original save is unchanged.`);
 }

 /* ---------- page ---------- */
 routes.cards = { name: 'Card Import', group: 'Advanced', desc: 'Photograph your Pokémon cards and add those Pokémon to a copy of your save.', mode: 'Import', icon: 'spark', steps: [['Take a photo', 'A binder page, a few cards on a table, or one card. Good light, little glare.'], ['Check what was read', 'Each card shows which Pokémon, nickname, level and moves the reader found. Fix anything that is wrong.'], ['Choose your save', 'Pick a save from a Functional game. The Pokémon go into its first free PC slots in a new copy.']], related: ['converter', 'creation'] };

 function photoInput(inp) {
  const files = [...(inp.files || [])]; inp.value = '';
  let left = files.length;
  for (const f of files) {
   const url = URL.createObjectURL(f), img = new Image();
   const done = () => { if (--left === 0) UI.render(); };
   img.onload = () => {
    // Big phone photos (12-200 MP) are shrunk so reading stays fast and fits in a phone's memory.
    let src = img; const big = Math.max(img.width, img.height);
    if (big > 3200) { const k = 3200 / big, c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); src = c; }
    S.photos.push({ name: f.name, img: src, url, preset: S.layout, areas: defaultAreas(src, S.layout) }); done();
   };
   img.onerror = () => { toast(/\.hei[cf]$/i.test(f.name) ? `${f.name} is an iPhone HEIC photo, which this browser can't open. On the iPhone choose "Most Compatible" in Settings > Camera > Formats, or share the photo as JPEG.` : `${f.name} isn't a photo this browser can open.`, true); done(); };
   img.src = url;
  }
 }
 const PRESETS = [['3x3', 'Binder page (3 × 3)'], ['spread', 'Two binder pages'], ['3x4', '3 × 4'], ['2x2', '2 × 2'], ['one', 'One card']];
 /* Photo editor: drag the corner handles onto the outer corners of the cards. */
 function drawEditor(i) {
  const ph = S.photos[i], cv = document.getElementById('ci-ed-' + i); if (!ph || !cv) return;
  const W = Math.min(cv.parentElement.clientWidth || 600, 640), k = W / ph.img.width;
  cv.width = W; cv.height = Math.round(ph.img.height * k); cv._k = k;
  const g = cv.getContext('2d'); g.drawImage(ph.img, 0, 0, cv.width, cv.height);
  ph.areas.forEach((a, ai) => {
   g.strokeStyle = ai % 2 ? '#ff9f43' : '#3fd0ff'; g.lineWidth = 1.5;
   for (let r = 0; r < a.rows; r++) for (let c = 0; c < a.cols; c++) { const q = cellQuad(a, r, c); g.beginPath(); q.forEach(([x, y], j) => j ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)); g.closePath(); g.stroke(); }
   g.lineWidth = 3; g.beginPath(); a.q.forEach(([x, y], j) => j ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)); g.closePath(); g.stroke();
   a.q.forEach(([x, y]) => { g.beginPath(); g.arc(x * k, y * k, 9, 0, 7); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill(); g.stroke(); });
  });
  if (cv._wired) return; cv._wired = true;
  let drag = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
  cv.addEventListener('pointerdown', e => {
   const [x, y] = pos(e), k2 = cv._k; let best = null, bd = 28 * 28;
   ph.areas.forEach((a, ai) => a.q.forEach(([qx, qy], j) => { const d = (qx * k2 - x) ** 2 + (qy * k2 - y) ** 2; if (d < bd) { bd = d; best = [ai, j]; } }));
   if (best) { drag = best; cv.setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  cv.addEventListener('pointermove', e => { if (!drag) return; const [x, y] = pos(e), k2 = cv._k; ph.areas[drag[0]].q[drag[1]] = [Math.max(0, Math.min(ph.img.width, x / k2)), Math.max(0, Math.min(ph.img.height, y / k2))]; drawEditor(i); });
  const end = () => { drag = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
 }
 function drawSoon() { setTimeout(() => S.photos.forEach((_, i) => drawEditor(i)), 0); }
 function photoEditors() {
  return S.photos.map((p, i) => `<div class="card ci-ed"><div class="ci-ed-head"><b>${E(p.name)}</b>
   <label>Layout <select onchange="CardImportUI.preset(${i},this.value)">${PRESETS.map(([v, t]) => `<option value="${v}"${p.preset === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
   <button class="btn" type="button" onclick="CardImportUI.removePhoto(${i})">Remove photo</button></div>
   <canvas id="ci-ed-${i}" class="ci-canvas" aria-label="Drag the round handles onto the outer corners of the cards"></canvas>
   <div class="ci-ed-areas">${p.areas.map((a, ai) => `<span>${p.areas.length > 1 ? `Page ${ai + 1}: ` : ''}<label>rows <input type="number" min="1" max="6" value="${a.rows}" onchange="CardImportUI.grid(${i},${ai},'rows',this.value)"></label> <label>columns <input type="number" min="1" max="6" value="${a.cols}" onchange="CardImportUI.grid(${i},${ai},'cols',this.value)"></label></span>`).join('')}</div></div>`).join('');
 }
 const speciesOptions = () => `<datalist id="ci-species">${SPECIES.map(s => `<option value="${String(s.id).padStart(3, '0')} ${E(s.name)}">`).join('')}</datalist><datalist id="ci-moves">${MOVES.map(m => `<option value="${E(m.name)}">`).join('')}</datalist>`;
 function cardTile(c, i) {
  const r = c.read, lim = S.dest ? S.dest.limit : 10;
  const kind = c.nationalId && r.kind !== 'pokemon' && !c.include ? `Looks like ${r.kind === 'energy' ? 'an Energy' : 'a Trainer'} card (a ${E(speciesName(c.nationalId))} card may be behind it). Tick to add it anyway.` : !c.nationalId ? (r.kind === 'trainer' ? 'Trainer card: skipped' : r.kind === 'energy' ? 'Energy card: skipped' : 'No Pokémon found: pick one or leave it out') : `Found by ${r.how}${r.candidates.length > 1 ? `; also possible: ${r.candidates.slice(1, 4).map(x => E(x.sp.name)).join(', ')}` : ''}`;
  const dest = S.dest && c.nationalId > S.dest.maxNat ? `<div class="notice warn">${E(speciesName(c.nationalId))} isn't in ${E(S.dest.label)}; it will be left out.</div>` : '';
  return `<div class="card ci-card${c.include ? '' : ' off'}">
   <img class="ci-thumb" src="${c.thumb}" alt="Card ${i + 1}">
   <div class="ci-fields">
    <label class="ci-inc"><input type="checkbox" ${c.include ? 'checked' : ''} onchange="CardImportUI.set(${i},'include',this.checked)"> Add this Pokémon</label>
    <label>Pokémon <input list="ci-species" value="${c.nationalId ? `${String(c.nationalId).padStart(3, '0')} ${E(speciesName(c.nationalId))}` : ''}" placeholder="Type a name or number" onchange="CardImportUI.species(${i},this.value)"></label>
    <small class="muted-note">${kind}</small>
    <label class="ci-inc"><input type="checkbox" ${c.shiny ? 'checked' : ''} onchange="CardImportUI.set(${i},'shiny',this.checked)"> Shiny <small class="muted-note">${r.shiny ? `from the card: ${E(r.shinyWhy)}` : 'no shiny mark on the card'}</small></label>
    ${r.variant ? `<small class="muted-note">${E(r.variant)} card: added as an ordinary ${E(speciesName(c.nationalId))}, which is what the games have.</small>` : ''}
    <label>Nickname <input maxlength="${lim}" value="${E(c.nickname)}" placeholder="${c.nationalId ? E(speciesName(c.nationalId)) : ''}" oninput="CardImportUI.set(${i},'nickname',this.value)"></label>
    <label>Level <input type="number" min="1" max="100" value="${c.level}" oninput="CardImportUI.set(${i},'level',this.value)"> <small class="muted-note">${E(c.levelFrom)}</small></label>
    <div class="ci-moves">${[0, 1, 2, 3].map(m => `<input list="ci-moves" value="${E(moveName(c.moves[m]))}" placeholder="Move ${m + 1}" onchange="CardImportUI.move(${i},${m},this.value)">`).join('')}</div>
    <small class="muted-note">Moves the game doesn't have are swapped for the Pokémon's level-up moves.</small>
    ${dest}
    <details><summary>What the reader saw</summary><small>${E(c.text) || '(no text)'}</small></details>
   </div></div>`;
 }
 function resultView() {
  const r = S.result; if (!r) return '';
  const rows = r.inserted.map(x => `<li>${E(x.nickname || speciesName(x.nationalId))} (${x.shiny ? 'shiny ' : ''}${E(speciesName(x.nationalId))}, Lv.${x.level}): Box ${x.box}, slot ${x.slot}${x.note ? `<br><small class="muted-note">${E(x.note.replace(/^#\d+: /, ''))}</small>` : ''}</li>`).join('');
  const skipped = (r.skipped || []).map(x => `<li>Card ${x.index + 1}: ${E(x.reason)}</li>`).join('');
  return `<div class="card"><h3>Added ${r.inserted.length} Pokémon</h3>${rows ? `<ol>${rows}</ol>` : ''}${skipped ? `<p><b>Left out</b></p><ul>${skipped}</ul>` : ''}
   ${r.gen3 ? `<div class="row"><button class="btn primary" type="button" onclick="UI.go('boxes')">See them in PC Boxes</button><button class="btn" type="button" onclick="UI.go('manager')">Download from Save Manager</button></div>` : r.inserted.length ? `<div class="row"><button class="btn primary" type="button" onclick="CardImportUI.download()">Download ${E(r.file)}</button></div><p class="muted-note">This is a new file. Your original save is unchanged.</p>` : ''}</div>`;
 }
 Views.cards = function () {
  drawSoon();
  const chosen = S.cards.filter(c => c.include && c.nationalId).length;
  return `${pageHero('cards', 'Card Import', '')}${speciesOptions()}
  <div class="card"><h3>1. Your save</h3>
   <div class="row"><label class="btn${S.dest ? '' : ' primary'}">Choose save<input type="file" hidden onchange="CardImportUI.dest(this)"></label>${S.dest ? `<span><b>${E(S.dest.name)}</b> · Pokémon ${E(S.dest.label)} <span class="pill">FUNCTIONAL</span></span>` : '<span class="muted-note">Any Functional game: Red to White 2, or Pokémon Unbound.</span>'}</div>
   ${S.dest ? `<p class="muted-note">Your progress: Lv.${S.dest.progress.level} (${S.dest.progress.from === 'a new game' || S.dest.progress.from === 'the start level you chose' ? E(S.dest.progress.from) : `the highest level in ${E(S.dest.progress.from)}`}). New Pokémon arrive at that level, or at the lowest level they can have in this game if that is higher.</p>` : '<p class="muted-note">New Pokémon arrive at a level that matches how far you are in this save.</p>'}
  </div>
  <div class="card"><h3>2. Photos of your cards</h3>
   <p class="muted-note">Photos are read on this device and never uploaded. Lay cards flat, avoid glare, and fill the picture with the cards.</p>
   <div class="row"><label class="btn primary">Add photos<input type="file" accept="image/*" multiple hidden onchange="CardImportUI.photos(this)"></label>
   <label>Layout for new photos <select onchange="CardImportUI.opt('layout',this.value)">${PRESETS.map(([v, t]) => `<option value="${v}"${S.layout === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
   <label><input type="checkbox" ${S.japanese ? 'checked' : ''} onchange="CardImportUI.opt('japanese',this.checked)"> Japanese cards too</label></div>
   ${S.photos.length ? '<p class="muted-note">Drag the round handles onto the outer corners of the cards so each card sits in its own box. Use "Two binder pages" for an open binder.</p>' : ''}
  </div>${photoEditors()}<div class="card">
   <div class="row"><button class="btn primary" type="button" onclick="CardImportUI.read()" ${S.photos.length && !S.busy ? '' : 'disabled'}>Read the cards</button><span id="ci-progress" class="muted-note">${E(S.progress)}</span></div>
  </div>
  ${S.cards.length ? `<div class="card"><h3>3. Check what was read</h3><p class="muted-note">The reader goes by the Pokédex number on the card where it can, then the name. A card's owner ("Lt. Surge's Pikachu") becomes the nickname when it fits. Levels follow your save's progress; type a level to change it.</p></div><div class="ci-grid">${S.cards.map(cardTile).join('')}</div>` : ''}
  ${S.cards.length ? `<div class="card">${S.dest && S.dest.kind !== 'unbound' ? `<label class="ce-legal"><input type="checkbox" ${S.legal ? 'checked' : ''} onchange="CardImportUI.opt('legal',this.checked)"> <b>Give them a real origin</b> <span class="muted-note">PKHeX builds each Pokémon from an encounter this game really has, with you as its trainer, raises it to the card\u2019s level (your save\u2019s progress unless you change it), gives it the moves it would know by then, and checks it. A Pokémon this game never offers is skipped. The first time, PKHeX downloads into this browser (about 5 MB).</span></label>${globalThis.PKHeXCheck ? PKHeXCheck.choiceHTML() : ''}` : S.dest ? `<label class="ce-legal" data-lock="PKHeX can\u2019t read Pokémon Unbound saves, so real origins aren\u2019t available for Unbound."><input type="checkbox" disabled> <b>Give them a real origin</b></label>` : ''}<div class="row"><button class="btn primary" type="button" onclick="CardImportUI.write()" ${S.dest && chosen ? '' : 'disabled'}>Add ${chosen} Pokémon to the PC boxes</button>${S.dest ? '' : '<span class="muted-note">Choose your save first (step 1).</span>'}</div>
   <p class="muted-note">The Pokémon go into the first free PC slots. Your trainer becomes their Original Trainer. Each one is checked by the game's own rules before the file is offered.</p></div>` : ''}
  ${resultView()}`;
 };

 globalThis.CardImportUI = {
  photos: photoInput,
  removePhoto(i) { S.photos.splice(i, 1); UI.render(); },
  preset(i, v) { const p = S.photos[i]; if (!p) return; p.preset = v; p.areas = defaultAreas(p.img, v); UI.render(); },
  grid(i, ai, k, v) { const a = S.photos[i] && S.photos[i].areas[ai]; if (!a) return; a[k] = Math.max(1, Math.min(6, Number(v) || 1)); drawEditor(i); },
  opt(k, v) { S[k] = v; },
  read: readPhotos,
  set(i, k, v) { const c = S.cards[i]; if (!c) return; c[k] = v; if (k === 'level') { c.levelSet = true; c.levelFrom = 'set by you'; } if (k === 'include') { UI.render(); } },
  species(i, v) {
   const c = S.cards[i]; if (!c) return;
   const m = String(v).match(/^\s*(\d{1,4})/), id = m ? +m[1] : (BY_KEY.get(norm(v)) || {}).id || 0;
   c.nationalId = id >= 1 && id <= MAX_NAT ? id : 0; c.include = !!c.nationalId;
   c.nickname = nicknameFor(c.read.owner, c.nationalId);
   applyLevels();
   UI.render();
  },
  move(i, m, v) { const c = S.cards[i]; if (!c) return; const mv = MOVE_KEY.get(norm(v)); c.moves[m] = mv ? mv.id : 0; c.moves = c.moves.filter(Boolean); if (v && !mv) toast(`"${v}" isn't a move name.`, true); },
  dest: pickDest, write, download,
  _test: { readCard, nicknameFor, warp, cellQuad, defaultAreas, identifyDest }
 };
})();
(() => {
 const css = `.ci-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;margin:12px 0}
.ci-card{display:grid;grid-template-columns:96px 1fr;gap:10px;align-items:start}.ci-card.off{opacity:.55}
.ci-thumb{width:96px;border-radius:6px;display:block}.ci-fields{display:grid;gap:6px;min-width:0}.ci-fields label{display:grid;gap:2px}
.ci-fields input:not([type=checkbox]){width:100%;box-sizing:border-box}.ci-inc{display:flex!important;gap:6px;align-items:center;font-weight:600}
.ci-moves{display:grid;grid-template-columns:1fr 1fr;gap:4px}.ci-photos{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
.ci-canvas{width:100%;max-width:640px;touch-action:none;border-radius:6px;display:block;margin:8px 0}.ci-ed-head{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.ci-ed-areas{display:flex;flex-wrap:wrap;gap:14px}.ci-ed-areas input{width:3.5em}.ci-photo{position:relative}.ci-photo img{height:90px;border-radius:6px;display:block}.ci-photo .btn{position:absolute;top:2px;right:2px;padding:0 6px;min-height:0}
@media (max-width:480px){.ci-card{grid-template-columns:72px 1fr}.ci-thumb{width:72px}}`;
 const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
})();
