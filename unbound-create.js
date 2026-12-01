/* Card Import into Pokémon Unbound: UnboundCreate.createRecords(saveBytes, specs, name) -> {bytes, inserted, skipped, profile:'unbound'}.
 * specs = [{nationalId, level, moves:[National move numbers], nickname, shiny}], the same contract as the Gen I-V writers.
 *
 * Nothing here writes Unbound records by hand. Each Pokémon is made by the site's own Unbound Pokémon Creation path
 * (PokemonCreationService.createToPc, through TransactionService and PokemonRepository.writePcRaw, as the Transfer Hub
 * does), then its trainer fields are set the way the Transfer Hub sets them, and the finished file comes from
 * SaveEngine.emulatorSave. The file is then re-read with SaveEngine.parse and every new Pokémon must read back exactly;
 * on any failure an Error is thrown and nothing is returned.
 *
 * Unbound numbers its species and moves its own way:
 *  - species: National #1-386 use the site's ConverterSpeciesMap.toUnbound; #387-905 use SPECIES_HI below, matched by the
 *    SPECIES_ constants of the Unbound species list (Dynamic-Pokemon-Expansion, Unbound branch, include/species.h) and
 *    checked against the site's bundled Unbound base stats. Basculegion (two gendered entries) is left out.
 *  - moves: National #1-354 are the same numbers; later moves use MOVES_HI below, matched by name or by the MOVE_ constant
 *    of include/moves.h (Unbound shortens names to 12 letters: "Petal Storm" is Petal Blizzard). Z-Moves, Max Moves and
 *    moves Unbound doesn't have are dropped. Every move must also pass SaveGuard.isRealMove (it has PP in Unbound).
 *  - empty move slots get the species' Unbound level-up moves (most recent first). They come from the same Learnsets.c,
 *    species.h and moves.h addresses the site's Unbound level-up journey uses (UnboundLiveData.urls); prepare() downloads
 *    them once per visit. Unbound PC records don't store PP (the game fills it when the Pokémon leaves the PC); PP Ups are 0.
 */
(() => {
 'use strict';
 const MOVES_HI = '355:395,356:645,357:457,358:454,359:379,360:510,361:470,362:460,363:506,364:488,365:451,366:472,367:483,368:521,369:442,370:365,371:430,372:485,373:665,374:643,375:525,376:668,377:647,378:526,379:524,380:476,381:649,382:522,383:456,384:523,385:519,386:484,387:674,388:475,389:458,390:469,391:541,392:639,393:650,394:434,395:375,396:359,397:393,398:424,399:367,400:387,401:358,402:396,403:356,404:400,405:362,406:370,407:486,408:389,409:371,410:399,411:374,412:373,413:361,414:372,415:402,416:376,417:386,418:363,419:360,420:381,421:397,422:433,423:432,424:431,425:398,426:385,427:391,428:401,429:446,430:449,431:392,432:516,433:632,434:369,435:368,436:383,437:428,438:390,439:394,440:366,441:378,442:382,443:384,444:429,445:515,446:468,447:377,448:563,449:500,450:450,451:364,452:447,453:357,454:512,455:513,456:514,457:380,458:438,459:492,460:493,461:471,462:542,463:494,464:487,465:576,466:388,467:496,468:409,469:638,470:646,471:653,472:634,473:502,474:422,475:529,476:453,477:657,478:633,479:508,480:421,481:441,482:531,483:415,484:532,485:533,486:534,487:656,488:406,489:411,490:417,491:425,492:535,493:655,494:536,495:669,496:503,497:538,498:507,499:427,500:482,501:637,503:459,504:452,505:448,506:436,507:675,508:480,509:445,510:474,511:671,512:440,513:654,514:498,515:495,516:642,517:435,518:631,519:630,520:629,521:443,522:419,523:404,524:407,525:444,526:414,527:405,528:423,529:403,530:437,531:408,532:410,533:543,534:455,535:544,536:416,537:420,538:439,539:537,540:528,541:504,542:412,543:545,544:505,545:575,546:546,547:547,548:548,549:549,550:550,551:551,552:426,553:552,554:553,555:418,556:413,557:554,558:555,559:556,560:644,561:636,562:641,563:479,564:481,565:557,566:489,567:658,568:558,569:648,570:574,571:660,572:490,573:501,574:467,575:560,576:561,577:465,578:635,579:478,580:626,581:627,582:664,583:463,584:461,585:464,586:473,587:666,588:527,589:491,590:564,591:530,592:520,593:509,594:565,595:566,596:567,597:640,598:568,599:659,600:652,601:477,602:651,603:672,604:625,605:466,606:676,607:677,608:462,609:497,610:569,611:570,612:571,613:540,614:572,615:573,616:539,617:667,618:517,619:518,620:559,621:511,659:609,660:588,661:580,662:615,663:585,664:612,665:593,666:590,667:592,668:618,669:611,670:595,671:616,672:622,673:594,674:591,675:621,676:601,677:578,678:628,679:597,680:587,681:602,682:583,683:614,684:610,685:605,686:606,687:562,688:623,689:670,690:581,691:584,692:586,693:582,694:579,704:608,705:589,706:604,707:617,708:607,709:577,710:596,711:603,712:613,713:619,714:598,715:620,716:624,717:600,718:599,720:661,721:663,722:662,742:673,744:678,745:679,746:680,747:681,748:682,749:683,750:684,751:685,752:686,753:687,754:688,755:689,756:690,775:691,776:692,777:693,778:694,779:695,780:696,781:697,782:698,783:699,784:700,785:701,786:702,787:703,788:704,789:705,790:706,791:707,792:708,793:709,794:710,795:711,796:712,797:713,798:714,799:715,800:716,801:717,802:718,803:719,804:720,805:721,806:722,807:723,808:724,809:725,810:726,811:727,812:728,813:729,814:730,815:731,816:732,817:733,818:734,819:739,820:740,821:735,822:737,823:736,824:742,825:741,826:738,827:743,828:744,829:745,830:746,831:764,832:747,833:748,834:749,835:750,836:751,837:752,838:753,839:754,840:755,841:756,842:757,843:758,844:759,845:760,846:761,847:762,848:763,849:765,850:766';
 const SPECIES_HI = [440,441,442,443,444,445,446,447,448,449,450,451,452,453,454,455,456,457,458,459,460,461,462,463,464,465,466,467,468,469,470,471,472,473,474,475,476,477,478,479,480,481,482,483,484,485,486,487,488,489,490,491,492,493,494,495,496,497,498,499,500,501,502,503,504,505,506,507,508,509,510,511,512,513,514,515,516,517,518,519,520,521,522,523,524,525,526,527,528,529,530,531,532,533,534,535,536,537,538,539,540,541,542,543,544,545,546,547,548,549,550,551,552,553,554,555,556,557,558,559,560,561,562,563,564,565,566,567,568,569,570,571,572,573,574,575,576,577,578,579,580,581,582,583,584,585,586,587,588,589,590,591,592,593,594,595,596,597,598,599,600,601,602,603,604,605,606,607,608,609,610,611,612,613,614,615,616,617,618,619,620,621,622,623,624,625,626,627,628,629,630,631,632,633,634,635,636,637,638,639,640,641,642,643,644,645,646,647,648,649,650,651,652,653,654,655,656,657,658,659,660,661,662,663,664,665,666,667,668,669,670,671,672,673,674,675,676,677,678,679,680,681,682,683,684,685,686,687,688,689,690,691,692,693,694,695,696,697,698,699,700,701,702,758,759,760,761,762,763,764,765,766,767,768,769,770,771,772,773,774,775,776,777,778,779,780,781,782,783,784,785,786,787,788,789,790,791,792,793,794,795,796,797,798,799,800,801,802,803,804,805,806,807,808,809,810,811,812,813,814,815,816,817,818,819,820,821,822,823,824,825,826,827,828,830,939,940,941,942,943,944,945,946,947,948,949,950,951,952,953,954,955,956,957,958,959,960,961,962,963,964,965,966,967,968,969,970,971,972,973,974,975,976,977,978,979,980,981,982,983,984,985,986,987,988,989,990,991,992,993,994,995,996,997,998,999,1000,1001,1002,1003,1004,1005,1006,1007,1008,1009,1010,1011,1012,1013,1014,1015,1016,1017,1018,1019,1074,1075,1076,1077,1078,1083,1084,1102,1103,1104,1105,1106,1107,1108,1109,1110,1111,1112,1113,1114,1115,1116,1117,1118,1119,1120,1121,1122,1123,1124,1125,1126,1127,1128,1129,1130,1131,1132,1133,1134,1135,1136,1137,1138,1139,1140,1141,1142,1143,1144,1145,1146,1147,1148,1149,1150,1151,1152,1153,1154,1155,1156,1157,1158,1159,1160,1161,1162,1163,1164,1165,1166,1167,1168,1169,1170,1171,1172,1173,1174,1175,1176,1177,1178,1179,1180,1181,1182,1183,1184,1185,1186,1187,1188,1189,1190,1251,1252,1253,0,1256,1257,1258];
 const URLS = {
  learnsets: 'https://raw.githubusercontent.com/Skeli789/Dynamic-Pokemon-Expansion/Unbound/src/Learnsets.c',
  species: 'https://raw.githubusercontent.com/Skeli789/Dynamic-Pokemon-Expansion/Unbound/include/species.h',
  moves: 'https://raw.githubusercontent.com/Skeli789/Dynamic-Pokemon-Expansion/Unbound/include/moves.h'
 };
 const MAX_NAT = 905;
 const RR = () => !!(globalThis.CFRUProfile && CFRUProfile.current === 'radicalred');
 // Unbound (Complete-Fire-Red-Upgrade) numbers balls 0 Master, 1 Ultra, 2 Great, 3 Poké, 4 Safari (include/new/catching.h).
 const POKE_BALL = 3;
 const MOVE_HI = new Map(MOVES_HI.split(',').map(p => p.split(':').map(Number)));
 // The site's Unbound tools are top-level consts of index.html's inline script (global lexical scope, not globalThis).
 const site = name => { try { return (0, eval)(`typeof ${name}==='undefined'?undefined:${name}`); } catch { return undefined; } };
 const NEEDED = ['SaveEngine', 'UnboundData', 'ConverterSpeciesMap', 'PokemonFactory', 'PokemonCreationService', 'PokemonRepository', 'PokemonCodec', 'TransactionService', 'TextCodec', 'Binary', 'SaveGuard'];
 function need() {
  const g = {};
  for (const k of NEEDED) { g[k] = site(k); if (!g[k]) throw Error('The Unbound save tools of this site are not loaded. Reload the page and try again.'); }
  return g;
 }
 const random32 = () => { const c = globalThis.crypto; if (c && c.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0]; return Math.floor(Math.random() * 4294967296) >>> 0; };
 const nationalName = n => { try { return (globalThis.CardNames && CardNames.species[n]) || `Pokémon #${n}`; } catch { return `Pokémon #${n}`; } };

 /* ---------- numbering ---------- */
 function speciesFor(n) {
  const g = need(); n = Number(n);
  if (!Number.isInteger(n) || n < 1 || n > MAX_NAT) return 0;
  let id = n <= 386 ? Number(g.ConverterSpeciesMap.toUnbound(n)) || 0 : SPECIES_HI[n - 387] || 0;
  if (RR()) id = CFRUProfile.fromUnbound('species', id); // Radical Red: the same Pokémon by name
  return id && g.UnboundData.baseStats(id) ? id : 0;
 }
 function moveFor(n) {
  const g = need(); n = Number(n);
  let id = n >= 1 && n <= 354 ? n : MOVE_HI.get(n) || 0;
  if (RR()) id = CFRUProfile.fromUnbound('moves', id);
  return id && g.SaveGuard.isRealMove(id) ? id : 0;
 }

 /* ---------- Unbound level-up moves (downloaded once per visit) ---------- */
 let LEARN = null, loading = null;
 function defines(text, prefix) {
  const m = new Map(), re = new RegExp(`^\\s*#define\\s+${prefix}_([A-Z0-9_]+)\\s+(0x[0-9A-Fa-f]+|\\d+)\\b`, 'gm');
  for (const x of String(text).matchAll(re)) m.set(x[1], Number(x[2]));
  return m;
 }
 function parseLearnsets(text, species, moves) {
  const lists = new Map(), out = new Map();
  for (const x of String(text).matchAll(/static const struct LevelUpMove (s[A-Za-z0-9_]+LevelUpLearnset)\[\]\s*=\s*\{([\s\S]*?)\};/g)) {
   const ev = [];
   for (const e of x[2].matchAll(/LEVEL_UP_MOVE\(\s*(\d+)\s*,\s*MOVE_([A-Z0-9_]+)\s*\)/g)) { const id = moves.get(e[2]); if (id) ev.push([Number(e[1]), id]); }
   lists.set(x[1], ev);
  }
  // gLevelUpLearnsets: [SPECIES_X] = sXLevelUpLearnset, so every species (and form) gets the list the game uses.
  for (const x of String(text).matchAll(/\[\s*SPECIES_([A-Z0-9_]+)\s*\]\s*=\s*(s[A-Za-z0-9_]+LevelUpLearnset)/g)) {
   const sp = species.get(x[1]), ev = lists.get(x[2]);
   if (sp && ev && ev.length && !out.has(sp)) out.set(sp, ev);
  }
  return out;
 }
 async function prepare() {
  if (LEARN || RR()) return true;
  if (loading) return loading;
  loading = (async () => {
   try {
    const live = site('UnboundLiveData'), u = { ...URLS, ...((live && live.urls) || {}) };
    const get = async url => { const r = await fetch(url); if (!r.ok) throw Error(String(r.status)); return r.text(); };
    const [lt, st, mt] = await Promise.all([get(u.learnsets), get(u.species), get(u.moves)]);
    const map = parseLearnsets(lt, defines(st, 'SPECIES'), defines(mt, 'MOVE'));
    if (map.size < 800) throw Error('incomplete');
    LEARN = map; return true;
   } catch { return false; } finally { loading = null; }
  })();
  return loading;
 }
 /* Level-up moves known at `level`, oldest first; a move learned again later moves to the end. */
 function levelUpMoves(speciesId, level) {
  const g = need(), list = [];
  const rows = RR() ? ((UnboundLiveData.learnset(speciesId) || {}).events || []).map(e => [e.level, e.moveId]) : (LEARN && LEARN.get(speciesId)) || [];
  for (const [l, m] of rows) {
   if (l > level || !g.SaveGuard.isRealMove(m)) continue;
   const i = list.indexOf(m); if (i >= 0) list.splice(i, 1); list.push(m);
  }
  return list;
 }
 function chooseMoves(speciesId, level, requested) {
  const moves = [];
  for (const v of Array.isArray(requested) ? requested : []) { const m = moveFor(v); if (m && !moves.includes(m) && moves.length < 4) moves.push(m); }
  if (moves.length < 4) {
   if (!LEARN && !RR()) throw Error("Pokémon Unbound's level-up move lists aren't downloaded yet. They are needed to fill empty move slots: connect to the internet and press Add again.");
   const learned = levelUpMoves(speciesId, level);
   for (let i = learned.length - 1; i >= 0 && moves.length < 4; i--) if (!moves.includes(learned[i])) moves.push(learned[i]);
  }
  return moves;
 }

 /* ---------- trainer and met data from the save ---------- */
 function trainerOf(g, st) {
  const sec = g.SaveEngine.activeSection(st, 0), bad = 'The trainer information in this Unbound save could not be read.';
  if (!sec) throw Error(bad);
  const raw = st.raw, name = raw.slice(sec.offset, sec.offset + 7), otid = g.Binary.u32(raw, sec.offset + 0x0a) >>> 0, gender = raw[sec.offset + 8];
  if (!g.TextCodec.decode(name) || gender > 1) throw Error(bad);
  return { name, otName: g.TextCodec.decode(name), otid, gender };
 }
 /* Met place, origin game and language follow the player's own Pokémon (their most common met place). */
 function metOf(g, st, t) {
  const recs = [];
  for (let b = 1; b <= 24; b++) for (let s = 1; s <= 30; s++) { const x = g.PokemonRepository.pcSlot(st, b, s); if (x.raw && g.PokemonCodec.validBoxed(x.raw)) recs.push(x.raw); }
  for (const m of st.party || []) { try { recs.push(g.PokemonRepository.partyToBoxed(st, m)); } catch {} }
  const own = recs.filter(r => (g.Binary.u32(r, 4) >>> 0) === t.otid && !(g.Binary.u32(r, 0x36) & 0x40000000) && !(r[0x13] & 1));
  const pool = own.length ? own : recs, count = new Map();
  for (const r of pool) count.set(r[0x33], (count.get(r[0x33]) || 0) + 1);
  let loc = pool.length ? pool[0][0x33] : 0, best = -1;
  for (const [k, v] of count) if (v > best) { best = v; loc = k; }
  const sample = pool.find(r => r[0x33] === loc);
  return { location: loc, originBits: sample ? g.Binary.u16(sample, 0x34) & 0x7f80 : (4 << 7), language: sample && sample[0x12] ? sample[0x12] : 2 };
 }
 const fits = (g, text) => { const s = String(text || ''); return !!s && [...s].length <= 10 && g.TextCodec.decode(g.TextCodec.encode(s, 10)) === s; };
 const STATS = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD'];
 const key = r => (r ? Array.from(r).join(',') : '');

 /* ---------- create ---------- */
 function createRecords(saveBytes, specs, name) {
  const g = need();
  if (!Array.isArray(specs) || !specs.length) throw Error('Add at least one Pokémon to create.');
  const input = Uint8Array.from(saveBytes || []), original = input.slice(), file = String(name || 'unbound.sav');
  let st;
  try { st = g.SaveEngine.parse(input.slice(), file); } catch { throw Error('This file could not be read as a Pokémon Unbound save.'); }
  if (!st.audit || st.audit.fail || st.audit.complete === false) throw Error('This Unbound save failed its integrity check, so nothing was written. Use an undamaged copy of the save.');
  if (st.unrecognizedPc && st.unrecognizedPc.length) throw Error('This Unbound save has a PC record the site cannot read, so nothing was written.');
  try { g.PokemonFactory.template(st); } catch { throw Error('This Unbound save has no Pokémon yet. Get your first Pokémon in the game, save, and try again.'); }
  const t = trainerOf(g, st), met = metOf(g, st, t);
  const before = new Map();
  for (let b = 1; b <= 24; b++) for (let s = 1; s <= 30; s++) before.set(`${b}:${s}`, key(g.PokemonRepository.pcSlot(st, b, s).raw));
  const partyBefore = (st.party || []).map(m => key(st.raw.slice(m.rawOffset, m.rawOffset + 100))).join('|');
  const free = g.PokemonFactory.emptySlots(st), skipped = [], made = [], used = new Set();
  specs.forEach((spec, index) => {
   const n = Number(spec && spec.nationalId), level = Number(spec && spec.level);
   if (!Number.isInteger(level) || level < 1 || level > 100) return skipped.push({ index, reason: 'The level must be a whole number from 1 to 100.' });
   const id = speciesFor(n);
   if (!id) return skipped.push({ index, reason: `${nationalName(n)} isn't in Pokémon Unbound.` });
   if (!free.length) return skipped.push({ index, reason: 'The PC boxes are full.' });
   const species = String(g.UnboundData.species(id)).replace(/\s*\(#\d+\)\s*$/, ''), moves = chooseMoves(id, level, spec.moves);
   if (!moves.length) return skipped.push({ index, reason: `No moves for ${species} could be found in Pokémon Unbound.` });
   const wanted = String((spec && spec.nickname) || '').replace(/’/g, "'").trim();
   const plain = fits(g, species) ? species : species.normalize('NFKD').replace(/[̀-ͯ]/g, '');
   const nickname = wanted && wanted.toLowerCase() !== plain.toLowerCase() && fits(g, wanted) ? wanted : plain;
   if (!fits(g, nickname)) throw Error(`The name ${nickname} can't be written in Pokémon Unbound's text.`);
   const ab = g.UnboundData.abilityMeta(id), abilitySlot = ab.ability2 && ab.ability2 !== ab.ability1 ? random32() & 1 : 0;
   const ivs = Object.fromEntries(STATS.map(k => [k, random32() & 31]));
   const shiny = spec.shiny === true, natureId = random32() % 25, { box, slot } = free.shift();
   const create = { speciesId: id, level, natureId, abilitySlot, shiny, nickname, itemId: 0, ballId: POKE_BALL, happiness: 70, ivs, evs: {}, moves: [0, 1, 2, 3].map(i => moves[i] || 0) };
   try { g.PokemonCreationService.createToPc(st, create, box, slot); }
   catch (e) { throw Error(`${species} could not be created in Box ${box}, slot ${slot}: ${e.message || e}`); }
   // The save's trainer becomes the Original Trainer. Shiny is a personality value for that trainer: below 8 is shiny under
   // both the 1/8192 and 1/4096 rules, 16 or more is not shiny under either.
   let pid = 0;
   for (let tries = 0; ; tries++) {
    if (tries > 200) throw Error(`Could not find a personality value for ${species}.`);
    const p = g.PokemonCodec.findPid(t.otid, random32(), natureId, abilitySlot, shiny) >>> 0;
    const x = ((t.otid & 65535) ^ (t.otid >>> 16) ^ (p & 65535) ^ (p >>> 16)) >>> 0;
    if ((shiny ? x < 8 : x >= 16) && !used.has(p)) { pid = p; break; }
   }
   used.add(pid);
   const raw = g.PokemonRepository.pcSlot(st, box, slot).raw.slice();
   g.Binary.w32(raw, 0, pid); g.Binary.w32(raw, 4, t.otid);
   raw[0x12] = met.language; raw[0x13] = (raw[0x13] & ~0x05) | 0x02; raw.set(t.name, 0x14); raw[0x1b] = 0;
   raw[0x24] = 0; raw[0x32] = 0; raw[0x33] = met.location;
   g.Binary.w16(raw, 0x34, (level & 0x7f) | met.originBits | ((t.gender & 1) << 15));
   g.Binary.w32(raw, 0x36, (g.Binary.u32(raw, 0x36) & ~0x40000000) >>> 0);
   const want = { speciesId: id, level, nickname, shiny, pid, otid: t.otid, natureId, abilityIndex: abilitySlot, moves: create.moves, ivs };
   const same = m => !!m && !m.isEgg && m.speciesId === id && m.level === level && m.nickname === nickname && m.shiny === shiny && (m.pid >>> 0) === pid && (m.otid >>> 0) === t.otid && m.natureId === natureId && m.abilityIndex === abilitySlot && m.itemId === 0 && want.moves.every((v, i) => m.moves[i] === v) && STATS.every(k => m.ivs[k] === ivs[k] && m.evs[k] === 0);
   g.TransactionService.run(st, `Card Import ${species} → Box ${box} Slot ${slot}`, tx => g.PokemonRepository.writePcRaw(tx, st, box, slot, raw, 'card import trainer data'), c => same(g.PokemonRepository.boxMons(c, box)[slot - 1]));
   made.push({ box, slot, raw, want, nationalId: n, exp: g.UnboundData.exp(g.UnboundData.growthRate(id), level), species, same });
  });
  if (!made.length) return { bytes: original.slice(), inserted: [], skipped, profile: 'unbound' };

  const out = Uint8Array.from(g.SaveEngine.emulatorSave(st, { preserveRtc: true }));
  let back;
  try { back = g.SaveEngine.parse(out.slice(), file); } catch { throw Error('The finished Unbound save could not be read back, so it was not offered.'); }
  if (!back.audit || back.audit.fail || back.audit.complete === false) throw Error('The finished Unbound save failed its integrity check, so it was not offered.');
  const at = new Set(made.map(x => `${x.box}:${x.slot}`));
  for (const x of made) {
   const m = (back.boxes[x.box - 1] || [])[x.slot - 1], r = g.PokemonRepository.pcSlot(back, x.box, x.slot).raw;
   if (!x.same(m) || !r || g.Binary.u32(r, 0x20) !== x.exp || r[0x24] !== 0 || key(r) !== key(x.raw)) throw Error(`${x.species} did not read back correctly from the finished save, so it was not offered.`);
  }
  for (let b = 1; b <= 24; b++) for (let s = 1; s <= 30; s++) {
   if (!at.has(`${b}:${s}`) && key(g.PokemonRepository.pcSlot(back, b, s).raw) !== before.get(`${b}:${s}`)) throw Error(`Safety check: Box ${b}, slot ${s} changed although nothing was added there, so the save was not offered.`);
  }
  if ((back.party || []).map(m => key(back.raw.slice(m.rawOffset, m.rawOffset + 100))).join('|') !== partyBefore) throw Error('Safety check: the party changed, so the save was not offered.');
  if (key(original) !== key(input)) throw Error('Safety check: the original save changed in memory.');
  return {
   bytes: out,
   inserted: made.map(x => ({ box: x.box, slot: x.slot, nationalId: x.nationalId, unboundSpeciesId: x.want.speciesId, nickname: x.want.nickname, level: x.want.level, moves: x.want.moves.filter(Boolean), shiny: x.want.shiny, pid: x.want.pid })),
   skipped, profile: 'unbound'
  };
 }

 /* Radical Red saves (same CFRU engine and record layout) go through the same path with its own numbers; messages name it. */
 function createAny(saveBytes, specs, name) {
  const rrSave = (() => { try { return SaveSniff.identify(saveBytes).family === 'radicalred'; } catch { return false; } })();
  const fix = t => (rrSave ? String(t).replace(/Pokémon Unbound/g, 'Pokémon Radical Red').replace(/Unbound/g, 'Radical Red') : t);
  try {
   const r = createRecords(saveBytes, specs, name);
   if (rrSave) return { ...r, skipped: r.skipped.map(x => ({ ...x, reason: fix(x.reason) })), profile: 'radicalred' };
   return r;
  } catch (e) { throw Error(fix(e.message || e)); }
 }
 globalThis.UnboundCreate = Object.freeze({ createRecords: createAny, prepare, ready: () => !!LEARN || RR(), speciesFor, moveFor, levelUpMoves, maxNat: MAX_NAT });
})();
