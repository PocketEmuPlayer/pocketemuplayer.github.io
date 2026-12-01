/* diag-words.js — plain words on the Diagnostics page (and the Transfer Hub figures it shares). The page is built in
 * layers by earlier code with development labels ("APPROVAL CANDIDATE", "Whole-tree V3 guards", "readable ≠ writable");
 * this rewrites the finished page in words a player can follow, names each page as the menu does, and lists the pages
 * the old status list never knew about. Loaded last, so it sees the final version of each view.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined') return;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const STAGE = { 'APPROVED': 'Ready', 'APPROVAL CANDIDATE': 'Working, still being checked', 'TEST CANDIDATE': 'New, still being tested', 'TRUNK': 'Core', 'LOCKED': 'Locked', 'COMING SOON': 'Coming soon' };
 // pages that were on the site before this update but missing from the old status list
 const OLDER = { 'Workspace': 'Ready', 'Card Import': 'Working, still being checked', 'New Save': 'Working, still being checked' };
 const PHRASES = [
  ['<small>VIEW ACTIVE</small>', ''], ['<small>VIEW MISSING</small>', '<small>Page missing</small>'],
  ['<h3>Save audit</h3>', '<h3>Save check</h3>'], ['Load a save to audit the canonical body.', 'Load a save to check it.'],
  ['<span>Decoded checksum pass</span>', '<span>Checksums that pass</span>'], ['<span>Opaque checks</span>', '<span>Checks it can’t read</span>'],
  ['<span>Bundled species labels</span>', '<span>Pokémon names built in</span>'], ['<span>Bundled move labels</span>', '<span>Move names built in</span>'],
  ['<span>Live learnsets</span>', '<span>Unbound move lists downloaded</span>'], ['<span>Live evolution species</span>', '<span>Unbound evolutions downloaded</span>'],
  ['<h3>Known boundaries</h3>', '<h3>What the site won’t do</h3>'],
  ['<h3>V2 converter self-test</h3>', '<h3>Transfer self-test</h3>'],
  ['<h3>Cross-game species identity self-test</h3>', '<h3>Pokémon numbering self-test</h3>'],
  ['Treecko Unbound 277 ↔ National 252 • Metagross Unbound 400 ↔ National 376.', 'Treecko (Unbound #277 = National #252) and Metagross (Unbound #400 = National #376) match up.'],
  ['<h3>Whole-tree V3 guards</h3>', '<h3>Safety switches</h3>'],
  ['<span>Global committed-change undo</span><b>ACTIVE</b>', '<span>Undo for every change</span><b>On</b>'],
  ['<span>Companion browser-local preferences</span><b>ACTIVE</b>', '<span>Companion settings kept in this browser</span><b>On</b>'],
  ['<span>Segmented level-evolution continuation</span>', '<span>Evolving part-way through a level-up</span>'],
  ['<b>SOURCE READY</b>', '<b>Ready</b>'], ['<b>BLOCKS/WAITS FOR SOURCE</b>', '<b>Waiting for Unbound’s data</b>'],
  ['<span>Story mutation authority</span><b>NONE</b>', '<span>Changing story progress</span><b>Never</b>'],
  ['<b>PASS</b>', '<b>Pass</b>'], ['<b>FAIL</b>', '<b>Fail</b>'],
  ['<label>Save snapshots</label>', '<label>Saves collected</label>'], ['<label>Readable</label>', '<label>Can read</label>'], ['<label>Read-only</label>', '<label>Read only</label>'],
  ['<label>Writer tests</label>', '<label>Write tests run</label>'], ['<label>Writer verified</label>', '<label>Writes checked</label>'], ['<label>Library Pokémon</label>', '<label>Pokémon in your library</label>'],
  ['<b>Adapter rule:</b> readable ≠ writable. Ambiguous or unsupported layouts can still be archived and used as source evidence without being rewritten.', '<b>Reading isn’t writing:</b> a save the site can read isn’t always one it can safely change. Unusual or unknown layouts can still be kept and used as a source, but they are never rewritten.'],
  ['<b>Identity rule:</b> species/move/item compatibility uses canonical identities; unknown mod-only content stays behind.', '<b>Matching:</b> Pokémon, moves and items are matched by what they are, not by their number in each game; things that only exist in a ROM hack stay behind.'],
  ['<b>Lineage:</b> successful writes are re-read and attached as destination representations to the original Library Pokémon.', '<b>Checked after writing:</b> every save the site writes is read back, and each copy is linked to the Pokémon it came from.'],
  ['Pokémon materialized', 'Pokémon created'],
  ['<b>No coded failure has been reported in this page session.</b>', '<b>No errors so far in this visit.</b>'],
  ['<b>Last error code:</b>', '<b>Last error:</b>']
 ];
 const BOUNDARIES = '<div class="notice warn">Story progress (badges, events) is only changed by the few controls that say so, such as unlocking the Sevii Islands in FireRed and LeafGreen. Games it doesn’t know are refused rather than guessed. The companion only gives tips: it never changes your save. Downloaded Unbound data adds detail when it’s available; it never puts anything made up into your save.</div>';
 function plain(html) {
  for (const [a, b] of PHRASES) html = html.split(a).join(b);
  html = html.replace(/(<h3>What the site won’t do<\/h3>)<div class="notice warn">[\s\S]*?<\/div>/, `$1${BOUNDARIES}`);
  html = html.replace(/Synthetic FireRed → Emerald Pikachu transfer • ([^/<]*)\/([^ <]*) sector checks\./, 'A practice Pikachu moved from a FireRed save into an Emerald save: $1 of $2 checks pass.');
  return html;
 }
 function health(html) {
  // status of each page: the menu's own names, plain status words, and the pages the old list didn't have
  let names = {}; try { for (const b of BRANCHES) { const r = globalThis.PxRoutes && PxRoutes[b.id]; if (r && r.name && r.name !== b.title) names[b.title] = r.name; } } catch {}
  html = html.replace(/<div class="ft-health (ok|warn)"><b>([^<]*)<\/b><span>([^<]*)<\/span>/g, (m, k, t, s) => `<div class="ft-health ${k}"><b>${E(names[t] || t)}</b><span>${E(STAGE[s] || s)}</span>`);
  try {
   const listed = new Set([...html.matchAll(/<div class="ft-health (?:ok|warn)"><b>([^<]*)<\/b>/g)].map(m => m[1]));
   const add = [...document.querySelectorAll('#nav [data-tab]')].map(b => b.textContent.trim()).filter(n => n && !listed.has(E(n)));
   if (add.length) html = html.replace(/(<div class="ft-health-grid">[\s\S]*?)(<\/div><div class="widegrid">)/, (m, a, b) => a + add.map(n => `<div class="ft-health ok"><b>${E(n)}</b><span>${E(OLDER[n] || 'New in this update')}</span></div>`).join('') + b);
  } catch {}
  return html;
 }
 for (const id of ['diagnostics', 'converter']) {
  const base = Views[id]; if (typeof base !== 'function') continue;
  Views[id] = function (...a) { return health(plain(base.apply(this, a))); };
 }
})();
