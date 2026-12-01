/* Passports page: what the site knows about each Pokémon (passport.js). Shows the open save's Pokémon with their
 * history, or every passport in this browser when no save is open; export / import / clear. */
(() => {
 'use strict';
 const routes = globalThis.PxRoutes;
 if (!routes || typeof Views === 'undefined' || !globalThis.Passport) return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const ui = { q: '', open: '', filter: '', pk: null }; // pk: { save, busy, result } from PKHeXCheck
 routes.passports = { name: 'Passports', group: 'Your save', desc: 'The history of each Pokémon that has passed through this site.', mode: 'History', icon: 'spark', steps: [['Open a save', 'Every Pokémon gets a passport the first time the site sees it.'], ['Edit, make or transfer', 'Each change is stamped with what changed and when.'], ['Read or export', 'Check a Pokémon’s history, or export the passports to keep them.']], related: ['manager', 'converter'] };
 const TYPE = { found: 'Found', seen: 'Seen again', changed: 'Changed', 'moved-in-save': 'Moved in save', made: 'Made by the site', appeared: 'Appeared', transferred: 'Transferred', released: 'Released' };
 const val = v => (Array.isArray(v) ? v.join(', ') : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k} ${x}`).join(' ') : String(v));
 const fmtDate = s => { try { return new Date(s).toLocaleString(); } catch { return s; } };
 function timeline(p) {
  return `<ol class="pp-tl">${p.events.map(e => `<li class="pp-ev pp-e-${E(e.type)}"><b>${E(TYPE[e.type] || e.type)}</b> <small>${E(fmtDate(e.at))}</small><div>${E(e.save || '')}${e.game ? ` · ${E(e.game)}` : ''}${e.where ? ` · ${E(e.where)}` : ''}${e.to ? ` → ${E(e.to)}${e.toWhere ? ' · ' + E(e.toWhere) : ''}` : ''}${e.from ? ` (from ${E(e.from)})` : ''}</div>${e.reason ? `<div class="muted-note">${E(e.reason)}</div>` : ''}${e.note ? `<div class="muted-note">${E(e.note)}</div>` : ''}${(e.changes || []).length ? `<ul class="pp-ch">${e.changes.map(c => `<li>${E(c.field)}: ${E(val(c.from))} → ${E(val(c.to))}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol><p class="muted-note">Stamp chain: <span data-pp-verify="${E(p.id)}">checking…</span></p>`;
 }
 const pkFor = (save, where) => {
  if (!(ui.pk && ui.pk.save === save && ui.pk.result && ui.pk.result.ok)) return null;
  const m = ui.pk.result.mons.find(x => x.where === where); if (!m) return null;
  return ui.pk.kind === 'rules' ? { legal: !m.notes.length, reasons: m.notes, label: m.notes.length ? `Rules: ${m.notes.length} note${m.notes.length === 1 ? '' : 's'}` : 'Rules: ok', who: 'Unbound rules check' } : { ...m, label: `PKHeX: ${m.legal ? 'legal' : 'flagged'}`, who: 'PKHeX' };
 };
 /* "Can it go to HOME?" in plain words, from PKHeX plus what this site did to it. HOME runs its own checks, so the
    best this can say is that nothing known is wrong. */
 function homeLabel(p, pk) {
  if (!pk || pk.who !== 'PKHeX') return null;
  const v = Passport.verdict(p);
  if (!pk.legal) return { cls: 'pp-bad', label: 'HOME: don’t', why: 'PKHeX flags this Pokémon, and HOME is likely to refuse it or flag your account. Keep it in this game.' };
  if (v.cls === 'found') return { cls: 'pp-found', label: 'HOME: safe', why: 'PKHeX finds nothing wrong, and this site never changed it.' };
  return { cls: 'pp-changed', label: 'HOME: at your risk', why: `PKHeX finds nothing wrong, but it was ${v.cls === 'made' ? 'made' : v.cls === 'moved' ? 'transferred' : 'changed'} on this site. HOME runs its own checks, so a made or changed Pokémon can still be refused.` };
 }
 // a sprite on every row (5-hour loop, round 33): the same Showdown pictures as Party and PC Boxes; hidden if one is missing
 function pic(mon) { try { if (!mon || !mon.species || typeof spriteUrl !== 'function') return ''; return `<img class="pp-pic" src="${E(spriteUrl({ species: mon.species, shiny: !!mon.shiny }, true))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`; } catch { return ''; } }
 function row(title, sub, p, pk, mon) {
  const v = Passport.verdict(p), open = p && ui.open === p.id; const hl = homeLabel(p, pk);
  return `<div class="pp-row"><button type="button" class="pp-head" ${p ? `data-pp-open="${E(p.id)}"` : 'disabled'}>${pic(mon || (p && p.mon))}<span class="pp-pill pp-${v.cls}">${E(v.label)}</span><b>${E(title)}</b><small>${E(sub)}</small><span class="pp-n">${pk ? `<span class="pp-pill ${pk.legal ? 'pp-found' : 'pp-changed'}" title="${E(pk.who)}">${E(pk.label)}</span> ` : ''}${hl ? `<span class="pp-pill ${hl.cls}" title="${E(hl.why)}">${E(hl.label)}</span> ` : ''}${p ? `${p.events.length} stamp${p.events.length === 1 ? '' : 's'}` : ''}</span></button>${open ? (hl ? `<div class="pp-pk"><b>${E(hl.label)}.</b> ${E(hl.why)}</div>` : '') + (pk && !pk.legal ? `<div class="pp-pk"><b>${E(pk.who)} says:</b><ul>${pk.reasons.map(r => `<li>${E(r)}</li>`).join('')}</ul></div>` : '') + timeline(p) : ''}</div>`;
 }
 Views.passports = function () {
  let hero = ''; try { hero = pageHero('passports', 'Passports', 'What this site knows about each Pokémon: where it was first seen, what was changed, made or transferred, and when.'); } catch {}
  const cur = Passport.current(), q = ui.q.trim().toLowerCase();
  const tools = `<div class="card"><div class="row g3-inline"><input class="ft-search" placeholder="Search Pokémon, save or nickname…" value="${E(ui.q)}" oninput="PassportsPage.search(this.value)" aria-label="Search passports"><button class="btn" type="button" onclick="PassportsPage.exportFile()">Export passports</button><button class="btn" type="button" onclick="PassportsPage.importFile()">Import passports</button><button class="btn danger" type="button" onclick="PassportsPage.clear()">Clear passports</button></div>
   <p class="muted-note">Passports stay in this browser. They only know what happened here: anything before a Pokémon first reached the site shows as unknown. Each stamp is chained to the one before it, so an exported file can’t be quietly edited in the middle.</p></div>`;
  let body = '';
  if (cur) {
   const mons = cur.mons.filter(m => !q || `${m.species} ${m.nickname} ${m.where}`.toLowerCase().includes(q));
   const counts = {}; for (const m of cur.mons) { const v = Passport.verdict(m.passport).label; counts[v] = (counts[v] || 0) + 1; }
   body = `<div class="card"><h3>${E(cur.save)} · ${E(cur.game)}</h3><div class="row g3-inline">${Object.entries(counts).map(([k, n]) => `<span class="pill">${E(k)}: ${n}</span>`).join('')}</div>
    ${pkBar(cur)}${homeSummary(cur)}<div class="pp-list">${mons.slice(0, 400).map(m => row(m.nickname && m.nickname.toLowerCase() !== String(m.species).toLowerCase() ? `${m.nickname} (${m.species})` : m.species || m.nickname, `${m.where} · Lv.${m.level}`, m.passport, pkFor(cur.save, m.where), m)).join('') || '<p class="muted-note">No Pokémon match.</p>'}</div></div>`;
  } else {
   const all = Passport.all().filter(p => !q || JSON.stringify(p.mon || {}).toLowerCase().includes(q) || p.events.some(e => String(e.save || '').toLowerCase().includes(q))).sort((a, b) => String(b.events.slice(-1)[0]?.at).localeCompare(String(a.events.slice(-1)[0]?.at)));
   body = `<div class="card"><h3>Every passport in this browser (${Passport.all().length})</h3><p class="muted-note" data-ms-quick>Open a save to see its Pokémon here.</p><div class="pp-list">${all.slice(0, 300).map(p => { const last = p.events.slice(-1)[0] || {}; return row((p.mon && (p.mon.nickname || p.mon.species)) || 'Pokémon', `${last.save || ''} · ${last.where || ''}`, p); }).join('') || '<p class="muted-note">No passports yet.</p>'}</div></div>`;
  }
  setTimeout(verifyShown, 0);
  return `${hero}${tools}${body}`;
 };
 function homeSummary(cur) {
  const labels = cur.mons.map(m => homeLabel(m.passport, pkFor(cur.save, m.where))).filter(Boolean); if (!labels.length) return '';
  const n = l => labels.filter(x => x.label === l).length;
  return `<div class="notice"><b>Pokémon HOME:</b> ${n('HOME: safe')} safe · ${n('HOME: at your risk')} at your risk · ${n('HOME: don’t')} don’t. <span class="muted-note">“Safe” means PKHeX finds nothing wrong and this site never touched it. HOME has its own checks, so nobody can promise more than that.${/Red|Blue|Yellow|Gold|Silver|Crystal/.test(cur.game) ? ' Game Boy Pokémon only reach HOME from the 3DS Virtual Console games, not from cartridges or emulators.' : /Ruby|Sapphire|Emerald|FireRed|LeafGreen/.test(cur.game) ? ' Game Boy Advance Pokémon reach HOME through Pal Park (DS), Poké Transporter and Pokémon Bank.' : ''}</span></div>`;
 }
 function pkBar(cur) {
  const o = globalThis.PKHeXCheck ? PKHeXCheck.openSave() : null, r = ui.pk && ui.pk.save === cur.save ? ui.pk : null;
  const lock = o && o.unsupported ? ` data-lock="${E(o.unsupported)}" disabled` : '';
  let status = '<span class="muted-note">A second opinion from PKHeX: whether each Pokémon could have been obtained in the real game. The first check downloads PKHeX (about 5 MB) into this browser.</span>';
  if (r && r.busy) status = '<span class="muted-note">Checking with PKHeX…</span>';
  else if (r && r.result && r.result.ok) { const bad = r.result.mons.filter(m => !m.legal).length; status = `<span class="pill">${r.result.mons.length - bad} legal</span><span class="pill">${bad} flagged</span><span class="muted-note">PKHeX ${r.edits ? 'checked the save with your current changes' : 'checked the save'}. Open a flagged Pokémon to see why.</span>`; }
  else if (r && r.result) status = `<span class="notice warn">PKHeX couldn’t check this save: ${E(r.result.error || 'unknown error')}</span>`;
  if (o && o.unsupported && globalThis.UnboundRules) {
   if (r && r.kind === 'rules' && r.result && r.result.ok) { const bad = r.result.mons.filter(m => m.notes.length).length; status = `<span class="pill">${r.result.mons.length - bad} ok</span><span class="pill">${bad} with notes</span><span class="muted-note">Checked against Unbound’s own move and evolution data. Open a Pokémon with notes to see them.</span>`; }
   else if (!(r && r.busy)) status = '<span class="muted-note">PKHeX can’t read Unbound, so this save is checked against Unbound’s own data instead: level-up moves, evolution levels, IVs, EVs and abilities. TM, tutor and egg moves aren’t in that data, so they’re never flagged.</span>';
   return `<div class="row g3-inline" style="margin:8px 0"><button class="btn" type="button" onclick="PassportsPage.pkhex()"${lock}>Check with PKHeX</button><button class="btn" type="button" onclick="PassportsPage.rules()">Check with Unbound’s rules</button>${status}</div>`;
  }
  return `<div class="row g3-inline" style="margin:8px 0"><button class="btn" type="button" onclick="PassportsPage.pkhex()"${lock}>Check with PKHeX</button>${status}</div>`;
 }
 async function verifyShown() {
  for (const el of document.querySelectorAll('[data-pp-verify]')) {
   const p = Passport.all().find(x => x.id === el.getAttribute('data-pp-verify'));
   el.textContent = p && (await Passport.verify(p)) ? 'intact (every stamp checks out)' : 'BROKEN: this history was changed after it was written';
   el.removeAttribute('data-pp-verify');
  }
 }
 document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-pp-open]'); if (!b) return; const id = b.getAttribute('data-pp-open'); ui.open = ui.open === id ? '' : id; UI.render(); });
 globalThis.PassportsPage = Object.freeze({
  search(v) { ui.q = v; clearTimeout(ui.t); ui.t = setTimeout(() => { UI.render(); const i = document.querySelector('#main .ft-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); },
  async exportFile() {
   await Passport.settle();
   const blob = new Blob([JSON.stringify(Passport.exportAll(), null, 1)], { type: 'application/json' }), url = URL.createObjectURL(blob);
   const a = Object.assign(document.createElement('a'), { href: url, download: `pokemon-passports-${new Date().toISOString().slice(0, 10)}.json` });
   document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
   toast(`Exported ${Passport.all().length} passports.`);
  },
  importFile() {
   const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
   input.onchange = async () => { try { const f = input.files[0]; if (!f) return; const r = await Passport.importAll(JSON.parse(await f.text())); toast(`Imported ${r.added} passport${r.added === 1 ? '' : 's'}${r.kept ? `, kept ${r.kept} you already had` : ''}${r.broken ? `, refused ${r.broken} whose history was changed after it was written` : ''}.`, r.broken > 0); UI.render(); } catch (e) { toast(e.message || String(e), true); } };
   input.click();
  },
  async pkhex() {
   const o = PKHeXCheck.openSave(); if (!o || o.unsupported) return toast(o ? o.unsupported : 'Open a save first.', !o);
   ui.pk = { save: o.name, busy: true, kind: 'pkhex' }; UI.render();
   let result; try { result = await PKHeXCheck.check(o.bytes, o.name); } catch (e) { result = { ok: false, error: e.message || String(e) }; }
   ui.pk = { save: o.name, busy: false, result, edits: true, kind: 'pkhex' }; UI.render();
   if (result.ok) toast(`PKHeX checked ${result.mons.length} Pokémon: ${result.mons.filter(m => !m.legal).length} flagged.`);
  },
  async rules() {
   const o = PKHeXCheck.openSave(), name = (Passport.current() || {}).save || '';
   ui.pk = { save: name, busy: true, kind: 'rules' }; UI.render();
   let result; try { result = await UnboundRules.check(); } catch (e) { result = { ok: false, error: e.message || String(e) }; }
   ui.pk = { save: name, busy: false, result, kind: 'rules' }; UI.render();
   if (result.ok) toast(`Checked ${result.mons.length} Pokémon against Unbound’s rules: ${result.mons.filter(m => m.notes.length).length} with notes.`); else toast(result.error, true);
  },
  async clear() { if (!confirm('Clear every passport in this browser? Export them first if you want to keep them. Your saves are not affected.')) return; await Passport.clearAll(); UI.render(); toast('Passports cleared.'); }
 });
 const st = document.createElement('style');
 st.textContent = `.pp-list{display:grid;gap:6px;margin-top:8px}.pp-row{border:1px solid var(--th-line,rgba(255,255,255,.14));border-radius:12px;background:rgba(0,0,0,.16)}
.pp-head{display:grid;grid-template-columns:auto 1fr auto;gap:4px 10px;align-items:center;width:100%;padding:8px 10px;background:none;border:0;color:inherit;text-align:left;cursor:pointer}.pp-head:has(.pp-pic){position:relative;padding-left:66px;min-height:60px}.pp-pic{position:absolute;left:8px;top:50%;translate:0 -50%;width:50px;height:50px;object-fit:contain;image-rendering:pixelated;pointer-events:none}
.pp-head small{grid-column:2;color:var(--th-muted)}.pp-head .pp-n{grid-row:1/3;grid-column:3;font-size:12px;color:var(--th-muted)}
.pp-pill{grid-row:1/3;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;white-space:nowrap}
.pp-found{background:#1f6f43;color:#fff}.pp-bad{background:#b3261e;color:#fff}.pp-moved{background:#2a5fa8;color:#fff}.pp-changed{background:#a86a12;color:#fff}.pp-made{background:#7a3db0;color:#fff}.pp-unknown{background:#555;color:#fff}
.pp-pk{margin:4px 12px 4px 30px;font-size:13px}.pp-pk ul{margin:2px 0 0 16px;padding:0}
.pp-tl{margin:0 12px 8px 30px;padding:0;display:grid;gap:6px}.pp-tl small{color:var(--th-muted)}.pp-ch{margin:2px 0 0 16px;padding:0}`;
 document.head.appendChild(st);
})();
