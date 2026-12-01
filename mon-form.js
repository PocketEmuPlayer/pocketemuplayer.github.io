/* mon-form.js — ONE Pokémon edit form for every editor (owner 2026-11-26: the editor works for every game).
 * Same layout and fields everywhere; a field the game doesn't have is left out, one the game can't change here is shown
 * locked with the reason. Each editor gives a spec built from its own Pokémon and gets back normalized changes:
 *   MonForm.html({ ed, kind, nickname:{value,max}, level:{value,min,max}|{value,locked}, nature, ability, item, ball:
 *     {value, options:[[id,name]], locked?:'why'}, friendship:{value,max}, shiny:{value, locked?}, moves:{values:[4],
 *     options}, stats:{keys, labels, ivMax, evMax, evTotal, ivs, evs, ivName, evName, calc:{k:n}, derived:{HP:'why'}},
 *     note, save:'JS' })
 *   MonForm.read() -> { nickname, level, natureId, abilityIndex, itemId, ballId, friendship, shiny, moves:[4], ivs, evs }
 *     (only the fields the form showed unlocked); throws with a plain message when a value is out of range.
 */
(() => {
 'use strict';
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 let cur = null; // the spec on screen
 const sel = (id, f, label) => `<select id="${id}" aria-label="${E(label)}"${f.locked ? ' disabled' : ''}>${f.optionsHtml != null ? (typeof f.optionsHtml === 'function' ? f.optionsHtml(f.value) : f.optionsHtml) : (f.options || []).map(([v, t]) => `<option value="${E(v)}"${String(v) === String(f.value) ? ' selected' : ''}>${E(t)}</option>`).join('')}</select>`;
 // an editor may give its own <option>s (optionsHtml) and a parse(value) for them
 const lockNote = f => f && f.locked && typeof f.locked === 'string' ? `<small class="mf-lock" title="${E(f.locked)}">🔒 Can’t change in this game <button type="button" class="mf-why" onclick="Explain&&Explain.show('Why it’s locked', this.parentElement.title)" aria-label="Why">?</button></small>` : ''; // the reason is one click away, not a wall of text
 const num = (id, v, min, max, label, locked) => `<input id="${id}" type="number" min="${min}" max="${max}" value="${E(v)}" aria-label="${E(label)}"${locked ? ' disabled' : ''}>`;

 function html(s) {
  cur = s;
  const st = s.stats, keys = st.keys;
  const field = (label, inner, f) => `<label class="mf-f">${label}${inner}${lockNote(f)}</label>`;
  return `<div class="mf" data-mf-ed="${E(s.ed)}">
   <div class="mf-grid">
    ${s.nickname ? field('Nickname', `<input id="mf-nick" maxlength="${s.nickname.max || 10}" value="${E(s.nickname.value)}"${s.nickname.locked ? ' disabled' : ''}>`, s.nickname) : ''}
    ${s.level ? field('Level', num('mf-level', s.level.value, s.level.min || 1, s.level.max || 100, 'Level', s.level.locked), s.level) : ''}
    ${s.nature ? field('Nature', sel('mf-nature', s.nature, 'Nature'), s.nature) : ''}
    ${s.ability ? field('Ability', sel('mf-ability', s.ability, 'Ability'), s.ability) : ''}
    ${s.item ? field('Held item', sel('mf-item', s.item, 'Held item'), s.item) : ''}
    ${s.ball ? field('Poké Ball', sel('mf-ball', s.ball, 'Poké Ball'), s.ball) : ''}
    ${s.friendship ? field('Friendship', num('mf-friend', s.friendship.value, 0, s.friendship.max || 255, 'Friendship', s.friendship.locked), s.friendship) : ''}
    ${s.shiny ? `<label class="mf-f mf-check"><span><input id="mf-shiny" type="checkbox"${s.shiny.value ? ' checked' : ''}${s.shiny.locked ? ' disabled' : ''}> Shiny</span>${lockNote(s.shiny)}</label>` : ''}
   </div>
   <h4>Moves</h4><div class="mf-moves">${[0, 1, 2, 3].map(i => (s.moves.selectHtml ? s.moves.selectHtml(`mf-move${i}`, s.moves.values[i] || 0) : sel(`mf-move${i}`, { value: s.moves.values[i] || 0, options: s.moves.options, locked: s.moves.locked }, `Move ${i + 1}`))).join('')}</div>
   <div class="mf-stats"><div class="mf-srow mf-shead"><span></span><b>${E(st.ivName || 'IV')} (0–${st.ivMax})</b><b>${E(st.evName || 'EV')} (0–${st.evMax})</b>${st.calc ? '<b>Stat</b>' : ''}</div>
    ${keys.map(k => `<div class="mf-srow"><span>${E(st.labels[k] || k)}</span>${st.derived && st.derived[k] ? `<input type="number" value="${E(st.ivs[k])}" disabled title="${E(st.derived[k])}" aria-label="${E((st.labels[k] || k) + ' ' + (st.ivName || 'IV'))}">` : num('mf-iv-' + k, st.ivs[k], 0, st.ivMax, (st.labels[k] || k) + ' ' + (st.ivName || 'IV'))}${num('mf-ev-' + k, st.evs[k], 0, st.evMax, (st.labels[k] || k) + ' ' + (st.evName || 'EV'))}${st.calc ? `<b>${E(st.calc[k] ?? '')}</b>` : ''}</div>`).join('')}
    <small class="muted-note">${st.evTotal ? `${E(st.evName || 'EVs')} can add up to ${st.evTotal} in total. ` : ''}${st.derived && Object.keys(st.derived).length ? E(Object.values(st.derived)[0]) + ' ' : ''}${st.calc ? 'Stats update after you save.' : ''}</small></div>
   ${s.note ? `<p class="muted-note">${s.note}</p>` : ''}
   <div class="mf-actions"><button class="btn primary" type="button" onclick="${E(s.save)}">Save changes</button></div></div>`;
 }
 function read() {
  const s = cur; if (!s) throw new Error('Choose a Pokémon first.');
  const v = id => document.getElementById(id), n = id => Number(v(id) && v(id).value), on = f => f && !f.locked && f.options !== null;
  const out = {};
  if (s.nickname && !s.nickname.locked) { const t = String(v('mf-nick').value || '').trim(); if (!t) throw new Error('A nickname can’t be empty.'); if (t.length > (s.nickname.max || 10)) throw new Error(`Nicknames can be at most ${s.nickname.max || 10} letters.`); out.nickname = t; }
  if (s.level && !s.level.locked) { const l = n('mf-level'); if (!(l >= (s.level.min || 1) && l <= (s.level.max || 100))) throw new Error(`Level must be between ${s.level.min || 1} and ${s.level.max || 100}.`); out.level = l; }
  const pv = (f, id) => f.parse ? f.parse(v(id).value) : n(id);
  if (on(s.nature)) out.natureId = pv(s.nature, 'mf-nature');
  if (on(s.ability)) out.abilityIndex = pv(s.ability, 'mf-ability');
  if (on(s.item)) out.itemId = pv(s.item, 'mf-item');
  if (on(s.ball)) out.ballId = n('mf-ball');
  if (s.friendship && !s.friendship.locked) { const f = n('mf-friend'); if (!(f >= 0 && f <= (s.friendship.max || 255))) throw new Error(`Friendship must be between 0 and ${s.friendship.max || 255}.`); out.friendship = f; }
  if (s.shiny && !s.shiny.locked) out.shiny = !!v('mf-shiny').checked;
  if (!s.moves.locked) out.moves = [0, 1, 2, 3].map(i => s.moves.parse ? s.moves.parse(v(`mf-move${i}`).value) : n(`mf-move${i}`) || 0);
  const st = s.stats; out.ivs = {}; out.evs = {};
  for (const k of st.keys) {
   const iv = st.derived && st.derived[k] ? st.ivs[k] : n('mf-iv-' + k), ev = n('mf-ev-' + k), L = st.labels[k] || k;
   if (!(iv >= 0 && iv <= st.ivMax)) throw new Error(`${L} ${st.ivName || 'IV'} must be between 0 and ${st.ivMax}.`);
   if (!(ev >= 0 && ev <= st.evMax)) throw new Error(`${L} ${st.evName || 'EV'} must be between 0 and ${st.evMax}.`);
   out.ivs[k] = iv; out.evs[k] = ev;
  }
  if (st.evTotal) { const t = st.keys.reduce((a, k) => a + out.evs[k], 0); if (t > st.evTotal) throw new Error(`That’s ${t} ${st.evName || 'EVs'}; the most a Pokémon can have is ${st.evTotal}.`); }
  return out;
 }
 const css = document.createElement('style');
 css.textContent = `
.mf{display:grid;gap:12px}
.mf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px 12px}
.mf-grid{align-items:start}.mf-f{display:grid;gap:4px;font-size:13px;min-width:0;align-content:start}html body .mf .mf-f input:not([type=checkbox]),html body .mf .mf-f select{width:100%;min-width:0;height:auto!important;min-height:38px;align-self:start}
.mf-check{align-content:end}.mf-check span{display:flex;gap:8px;align-items:center}
.mf-lock{font-size:11px;opacity:.75;line-height:1.3;display:flex;gap:6px;align-items:center}.mf-why{width:18px;height:18px;border-radius:50%;border:0;background:#ffcb05;color:#1a1300;font:900 11px system-ui;cursor:pointer;padding:0}
.mf-moves{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
.mf-stats{display:grid;gap:6px}.mf-srow{display:grid;grid-template-columns:90px minmax(0,1fr) minmax(0,1fr) 50px;gap:8px;align-items:center}
.mf-shead b{font-size:11px;opacity:.75}.mf-srow input{width:100%;min-width:0}
.mf-actions{display:flex;gap:8px;flex-wrap:wrap}
.mf h4{margin:4px 0 0}`;
 document.head.appendChild(css);
 globalThis.MonForm = Object.freeze({ html, read });
})();
