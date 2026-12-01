# PocketEmuPlayer

A Pokémon save library, editor and player that runs in the browser (formerly "Pokémon Save Library").

A browser-only tool for reading, editing, archiving and transferring Pokémon save files.
Saves never leave your browser: everything runs locally in the page.

- Open `index.html`, or serve this folder over localhost.
- See `START-HERE.txt` for what is tested and what is not. Always keep backups of your original saves.

## Status

- **Edited and checked in the real games:** Red/Blue/Yellow, Gold/Silver/Crystal, Ruby/Sapphire/Emerald,
  FireRed/LeafGreen, Diamond/Pearl/Platinum, HeartGold/SoulSilver, Black/White, Black 2/White 2, Pokémon Unbound.
- **Pokémon Radical Red:** party, PC boxes, editing Pokémon, Creation, Card Import, the bag (every pocket), level-up
  moves, evolutions and Story Progress, using data read from the game itself (checked in the game). Battle Lab and the
  Transfer Hub stay locked for it: its later gym teams change as you progress, and it renumbers some moves.
- **Mystery Gift & Pokémon files (PKHeX in the browser):** reads Pokémon files (.pk1–.pk9, .ck3, .xk3, .bk4, .pb7,
  .pb8, .pa8) and gift files (.pgt, .pcd, .pgf, .wc4, .wc6–.wc9, .wc6full, .wc7full); puts Pokémon files and gifts into
  Red–White 2 saves (forward only); saves events, the save's own gift cards and any Pokémon as files. Checked in Pearl.
- **Play:** your own game file (Game Boy to DS, ROM hacks too) runs in the browser (EmulatorJS); "Edit my save" opens the
  game's save in the editor and "Back to game" puts the edits in. Checked with Radical Red (bag edits seen in the game),
  Crystal and Pearl saves. Games stay on the player's device; the site provides none. Two different files with the same
  header and size (Radical Red and Unbound are both 32 MB FireRed hacks) are kept apart: the second's id adds its
  checksum, so it neither replaces the first nor shares its in-game save (games already kept keep their ids).
- **Game Pokédex:** reads a Pokédex from the player's own Game Boy Advance game file (Ruby to LeafGreen and hacks built
  on them, e.g. Radical Red, Unbound): Pokémon with sprites, stats, abilities, evolutions and level-up moves, moves,
  abilities, items, trainers with their teams, and wild Pokémon by area (named for FireRed/LeafGreen/Emerald-based games;
  Ruby/Sapphire and regions of their own, like Unbound's, show map numbers). Checked against seven games' known data.
  Game Boy Color games (Gold/Silver/Crystal and their hacks): Pokémon, stats, types, evolutions, level-up moves, moves,
  items and the type chart (sprites, trainers and wild areas not yet).
  Team builder (weaknesses, coverage, Showdown export), damage calculator (the game's own stats, moves and type chart;
  trainers' Pokémon as opponents) and compare, all on the open game's data. Next fight: with the save open, the bosses you
  have beaten (trainer flags, badges, game cleared), the next one in the game's own gym order, its level cap, and your party
  against its team.
- **Your saves (my-saves.js):** every save loaded in the editors is kept on this device (IndexedDB `pssl-my-saves`) as a card with its game, trainer, play time, badges and team. Every edited download (from any editor) becomes a new version of that save, and edits not downloaded when the page closes are kept as a version too; the original file is always kept plus the last 20 versions, and any version can be opened or downloaded. Delete goes to a 30-day Trash; Export everything makes one .zip. Shown on the home page (with Pick up where you left off, search, sort and Gen I–V / Hacks filters), on Save Files, the six most recent on Save Manager, and a one-click Open on every page waiting for a save. Downloads made in Play stay in Play's slots.
- **Story Progress (story-progress.js)** lists badges and Hall of Fame status for every save in Your saves, each with Open; with saves listed it no longer also asks for one.
- **Living Dex across all your saves (collection-tools.js, my-saves.js):** while a save is open, its party and PC species are noted on its card in Your saves; Living Dex adds an "All your saves" card (owned / missing / shiny, Gen I–V filters, search, which saves hold each species, National Pokédex #1–649), and works with no save open. Saves not opened since are listed with Open so they can be counted.
- Nuzlocke Tracker and Passports with no save open offer one-click Open for your saves.
- **Your game folder (play-folder.js):** on Play and the home page, link a folder of games and saves once (Chrome/Edge, read-only). Pokémon games go into Your games as links to the files (not copied; zipped ones are unpacked and kept), Pokémon saves go into Your saves, and a save named like a game starts that game's first slot. Other games and savestates are counted and left alone. With "Allow on every visit" the folder is read again by itself on each visit (only new or changed files); otherwise one click on Connect.
- **Play library shelves (play-console.js):** cover flow (owner's sketch): Pokémon games on the top shelf, fan games and ROM hacks on a smaller shelf below; the chosen game sits in the middle with the others stacked to each side. Arrows / D-pad / mouse wheel move, up/down switch shelves, click a side game to bring it to the middle, click the middle one to open it.
- **No blocking questions in normal flows:** Edit my save before the game has saved shows "Save in the game first…" once and opens the editor on Party by itself as soon as the game saves; a slot whose save fits another game moves there by itself (toast); loading another save keeps your edits in Your saves instead of asking; lowering a level just happens (Undo takes it back). Confirmations stay only for deleting things.
- **Your save stays open / PEP working copy (owner 2026-11-26):** the save you had open opens again by itself when you come back, on the page you were on, with edits you hadn't downloaded (they're kept every few seconds and when the page closes). Your file stays as it is; downloads are the working copy named <name>PEP.sav (casual.sav -> casualPEP.sav), the same name each time.
- **Play:** Load ROM starts the game right away (it waits for your first in-game save; nothing to choose). While playing, the left column lists every in-game save (time, time played, badges, party size); "Go back here" restores one in a click, and the save it replaces stays in the list.
- **Home art:** Charizard sits on the Supported games panel's corner with a shadow under it; Pikachu peeks over the Site features card.
- **Pokémon info box everywhere (mon-info.js):** click any Pokémon (PC box cells, party row and lists, Training list, Living Dex cards, Your saves teams) and a small floating card shows its Pokédex number, types, base stats and abilities (Showdown's public Pokédex data), plus, for a Pokémon in the open save, its own nickname, level, nature, ability, item, moves, IVs/EVs (DVs on Gen I/II) and where it is. Each editor gives its details through MonInfo.use(ed, where => …). Esc, ✕ or a click elsewhere closes it.
- **Name, icon and backgrounds (2026-11-26):** the site is PocketEmuPlayer (visible name only; storage keys unchanged). New icon from the owner's reference: neon-green Poké Ball with code rain (tools/make-icon-neon.py → icons/pokeloom-*.png, pocketemuplayer-1024.png, pocketemuplayer-lines.png); the logo on the page animates its code rain (logo-anim.js, still for reduced motion). Page backgrounds are the owner's paintings, per game (backgrounds/painted); the top banner always shows backgrounds/banner.jpg (the Poké Ball), whatever save or game is open. A save collected in Transfer Hub no longer themes the site; the look follows the open save only.
- **Home (home-showcase.js):** the landing page from the owner's sketch: logo and bold name, "Supported games" (box art turning round and round) with Charizard, Site features (with Pikachu), How and why it works, How to use it, What it can't do and why. Load a save / Play / New save buttons. Your saves and the game folder live on Saves and Play.
- **Unbound / Radical Red Pokédex, badges and money (ub-dex.js, cfru-dex-data.js, ub-bag.js):** found by matching real saves, then checked in BizHawk. Pokédex = save section 1, one bit per National number: Unbound seen 0x310 / caught 0x38D (125 bytes), Radical Red seen 0x310 / caught 0x3B4 (164 bytes); species→National from each ROM's table (Unbound 0x1A41FEC, Radical Red 0x18218F0). Badges = flags 0x820–0x827 through StoryService's flag math. Money = section 1 + 0x290 XOR the section 0 + 0xF20 key (0 in both). In-game: Unbound Pokédex 168→809 and 8 badges on the trainer card, wallet ₽123,456; Radical Red Continue screen 8 badges, trainer card ₽123,456 + 8 badges. The shared Living Dex page now edits their Pokédex; Story Progress has badge switches; Inventory sets money.
- **One Training page for every game (train-page.js):** pick any party or PC Pokémon; set level / level 100, nature, perfect IVs (DVs on Gen I/II), EV spreads (maxed stat experience on Gen I/II), max friendship, heal the party (Gen III). Locked with the reason where a game can't (Gen IV nature; Unbound/Radical Red levels go through their own Rare Candy trainer, one click away).
- **One Inventory page for every game (bag-page.js, ub-bag.js):** money, pockets as tabs, search, − / + / Max / Remove, Add an item from the pocket's own list. Gen I–V through each editor's bag writer; Unbound (Items pocket) and Radical Red (all five pockets) through FullInventoryService. Unbound/Radical Red money stays locked (not checked in the game yet). A full pocket says so plainly.
- **One Pokémon edit form for every game (mon-form.js, ub-monform.js):** the same fields and layout in every editor (nickname, level, nature, ability, item, ball, friendship, shiny, moves, IVs/EVs or DVs/stat experience); a field the game lacks is left out, one it can't change is locked with the reason (Gen IV nature, Unbound level via Training). Unbound/Radical Red can now edit and release PC Pokémon too; Gen I/II shiny switches the DVs.
- **Fewer menu entries (nav-groups.js):** 26 entries became 12. Related pages share one entry and show as tabs at the top of the page: Pokémon (Party, PC Boxes, Training), Progress (Story, Living Dex, Nuzlocke), Saves (Save Manager, Save Files, Save Rescue), Create & import (Creation, New Save, Card Import, Mystery Gift), Battle & rankings, Game data (Game Pokédex, Unbound Database), Tools & settings (Hex, Diagnostics, Companion, Report). The entry returns to the page last opened in it; Find a tool still finds every page.
- **One PC box for every game (pc-box.js, ub-pcbox.js):** Gen I, II, III, IV, V, Unbound and Radical Red all draw PC Boxes with the same component: wallpaper (from the save where the game has the art; the plain one otherwise), box name with ◀ ▶, the Party row, and drag and drop (box to box, swap, hold over ◀ ▶ to turn, box to party and back). Each editor only gives its data and one move function (PcBox.use); Unbound's moves go through its own checked pipeline. Drag and drop is always on.
- **Loading screen (loader.js):** first visit fetches the emulator, its GB/GBA/DS engines and page backgrounds behind a loading screen (shown only if it takes over 0.4 s; Skip carries on in the background), then warms PKHeX unseen. Loading.task(text, promise) shows it whenever something loads: a game starting in Play, PKHeX the first time.
- **Explanations as pop-ups (explain.js):** long help text on every page folds into a "?" button that opens it in a pop-up (short notes, notes with controls and warnings stay); each page's "how it works" steps too. "Where's my save file?" is a pop-up from the "?" beside Load Save (no menu entry). The Leaderboards tour only starts from its button.
- **Box art everywhere (play-covers.js):** Your saves cards and banners show their game's box art; Radical Red and Unbound use their covers from TheGamesDB; a hack with no cover shows its name.
- **Radical Red early saves (save-sniff.js):** an early Radical Red save looks exactly like a FireRed save; the game it plays in decides (Play remembers it per trainer), so it opens in the Radical Red editor. A slot whose save doesn't fit its game offers to move to the game it fits.
- **Playing screen (play-sides.js):** while a game runs, its save files (slots) sit in a column on the left (the playing one marked; choosing another keeps the running save first and switches), the game in the middle, and the team from the slot's last in-game save on the right. Columns go under the game on narrow screens.
- **Box art in Play (play-covers.js, play-covers-data.js):** each game in Your games shows its box art from libretro-thumbnails (GitHub), matched by a No-Intro file name or by the recognised game and region; fetched once, shrunk and kept with the game. Only the picture's name is requested. ROM hacks keep their in-game picture unless the collection has the hack's own art. List rebuilt with tools/make-cover-list.py.
- **Save slots in Play (play-slots.js, play-backups.js):** every game has named slots (Slot 1, Slot 2 … up to 10; Add slot),
  each showing trainer name, play time, badges, team and when it last saved, with Continue, Rename, Duplicate, Export,
  History (its last 15 saves, put one back or download it) and Delete (to Trash for 30 days, with its history; Restore
  there). New game always makes a new slot, and each slot has its own save file inside the emulator, so a new game can't
  load or overwrite another slot's save; with 10 slots it asks which to replace, and that one goes to Trash first. A copy
  is kept before anything replaces the running save: switching slots or games, putting edits in, putting an earlier
  save back, leaving or closing the page. Slots belong to the game file's checksum, so renaming or re-adding a ROM keeps
  them. A save loaded into a slot is checked first: a save from another generation, another game or another hack
  (Unbound, Radical Red) is pointed out before it goes in. Export everything gives one .zip of every slot's save named
  Game - Slot - Trainer - date.sav. Saves from before slots became each game's Slot 1, with their history. A ROM hack
  whose file name doesn't say which it is gets its name from its saves (Unbound, Radical Red), and any game can be renamed.
- **Paste a team (Showdown format):** each set is made from a real encounter of the open game, given its moves, nature,
  IVs/EVs, item and ability, checked by PKHeX and added to the PC (checked in Emerald and Pearl).
- **Live view in Play:** for FireRed/LeafGreen/Emerald and hacks built on them (Unbound's own save signature 0x01121999 included), the party and the last opponent are read
  from the game's memory every second, with how hard your moves hit. Checked reading the party in FireRed and Radical Red.
  While it is on, a party Pokémon fainting or a new one joining is logged with the place it was met (the run log); the
  Nuzlocke tracker shows that log for the save from Edit my save and counts those faints as fallen, even if healed before saving.
- **Play is for Pokémon games only:** Red/Blue/Yellow to Black 2/White 2 and ROM hacks of them, recognised by header
  (rom-patch.js); other games are refused. Each game shows what the site can do with it (save editing, save history,
  cheats, Live view, Game Pokédex, Transfers), its revision, and whether it is a clean copy (known CRC32).
- **Play a ROM hack (play-mods.js + rom-patch.js):** the player's own IPS, UPS, BPS or xdelta patch (or a .zip of one) and
  their own clean game are put together in the browser. UPS/BPS/xdelta check the base game and the result; a wrong base
  is refused, naming the revision the patch needs. A new version can start with an earlier version's newest save.
  The patcher is the site's own code, written from the formats' descriptions; xdelta patches made with secondary
  xdelta3's default LZMA secondary compression is read too (its own xz/LZMA2 decoder; djw/fgk are refused with a
  message). Tested with real hacks: three Emerald BPS patches from their GitHub releases, and xdelta patches made by the
  official xdelta3 3.0.11 and 3.1.0 with every setting (Emerald → hack, and a 64 MB Pearl). A save handed to a starting
  game is kept in its Earlier saves first: hacks with their own save layout erase other saves as "damaged" (seen with
  a decomp-based Emerald hack).
- **Memory tools in Play (play-ram.js):** for Ruby/Sapphire (added from pret's pokeruby symbols; not yet run here: no Ruby/Sapphire game file to test with), FireRed/LeafGreen/Emerald and hacks of them: the RNG seed live with the
  next Method 1 spreads (PID, nature, IVs, shiny for the save's own ID), a RAM search (equal/changed/unchanged/bigger/
  smaller over work and internal RAM), and a watch list with set and freeze. Addresses from pret's symbol files
  (gRngValue FR/LG 0x03005000, Emerald 0x03005D80); internal RAM sits 0x40000 after work RAM in the emulator (checked).
- **Play starts cleanly:** browsers keep sound off until the player touches the game, and the emulator keeps time by its sound, so a game started without a save sat frozen on a white screen. Play now shows "Click or tap to start" and unlocks sound on the first click, tap or key.
- **Input in Play (emulator/play-input.js/.css):** when a game starts, "Click here to choose how you play": Keyboard, Controller or Touch (the same click lets the browser play sound). The choice is remembered (localStorage pssl-input); next time one click starts with it, and if it isn't available (no controller found, no touch screen) the full chooser shows again. Touch draws a pad shaped like the console, Pizza Boy style: Game Boy (grey, magenta A/B), GBA (indigo, L/R), DS (silver, X/Y/A/B), N64 (stick, C buttons, Z): several fingers, sliding between buttons, 8-way D-pad, a short buzz; game on top in portrait, see-through on the sides in landscape. Edit buttons: any key or controller button per console, pad size, see-through, buzz. The Input button on the Play page reopens it. A controller's left stick moves as well as its D-pad on Game Boy, GBA and DS (pushed past halfway; N64 uses the stick as a stick), checked walking in FireRed, Crystal and Pearl with a simulated controller. Checked: keyboard, editor, touch presses, the remembered start, and a simulated controller; not yet on a real phone or with a real controller.
- **Game speed in Play:** ½×, 1×, 2×, 4×, 8× (measured by the game's own frame counter: 30, 60, 119, 241 and ~380 frames a second on the test machine; 8× is limited by the computer). Normal speed and slow motion are paced by the clock at the game's own rate (59.73 frames a second), not one frame per screen refresh: on a 144 or 165 Hz screen the old way delivered frames unevenly (gaps up to 49 ms, doubled frames, sound drifting); now every frame comes 16.7 ms apart. A ~60 Hz screen keeps one frame per refresh. Screens at a whole multiple of 60 (120/180/240 Hz) show each game frame for exactly 2/3/4 refreshes. Other rates (144, 165 Hz) can't show 60 frames evenly (on 165 Hz a frame stays 3, 3, then 2 refreshes), which makes walking look jerky; **Smooth motion** (next to Look, on unless unticked; no effect on 60/120 Hz screens) blends the last two game frames by how far time has moved between them on every refresh, so motion advances evenly (checked: same picture brightness as the game's own frames, game still at 60 frames a second). A browser hiccup of up to a quarter second is caught up (missed frames run a few per refresh) instead of skipped. 1x is the real hardware rate (measured 59.78 game frames a second for a Game Boy Advance game, sound 1.000 seconds per second); EmulatorJS's own saved speed settings (fast forward, slow motion, rewind, VSync, frame skip) are cleared before each game starts and its menu can't switch them on, so only Play's speed buttons set the speed.
- **Game Pokédex for Gold, Silver and Crystal:** sprites (the games' own picture compression and colours; Crystal's banks +0x36, Gold/Silver's bank table), trainers by class, and wild Pokémon by morning/day/night with place names, from pret's symbol tables. Checked: all 251 sprites in each game, Crystal 605 trainers / Gold and Silver 563, 114 wild areas each. Next fight lists every boss by level (Game Boy Color saves' progress isn't read yet).
- **Checked this round:** Live view in Unbound (party read from the running game), Live view's opponent panel (an opponent placed in the game's own battle memory shows with damage numbers), memory search in Unbound (its random numbers live elsewhere, which the page says), and a controller's first press after it becomes player 1.
- **Spin-offs and Nintendo 64 in Play:** besides the main games and their hacks, Play takes Pokémon spin-offs on Game Boy to DS (recognised by a header title naming Pokémon) and N64 games (.z64/.n64/.v64, all three byte orders) on EmulatorJS's mupen64plus-next core. Spin-off saves get save history, copies, speed and cheats, not the save editors. Checked with made-up files (accepted, routed, N64 core loads and starts); not yet with real spin-off or N64 copies.
- **One input on Play (play-catalog.js):** drop or choose anything (game, hack, patch, save, zip) and it works out what it is. The researched list of main games, spin-offs and 32 well-known hacks (play-catalog-data.js) is used behind the scenes to name a hack from its patch, say which clean game it needs, and link its official page. (A browsable grid of every game was tried and dropped as overwhelming.) Hack details were researched 2026-11-25 and each says how sure it is (tools/make-play-catalog.py rebuilds the data).
- **Screenshot and Look in Play (play-extras.js):** a PNG of the game screen, and EmulatorJS's own display filters (sharp pixels, smooth upscaling, old-TV), remembered in this browser. Checked in FireRed and Emerald.
- **Cheats in Play (play-cheats.js):** codes per game (typed, pasted or from a .cht file), checked for the formats each
  emulator reads (GBA: GameShark/Action Replay 8+8 and CodeBreaker 8+4; GB: Game Genie and GameShark; DS: Action Replay).
  All off at start; the first one on keeps a copy of the save; "Cheats on" is shown and saving with cheats on warns;
  Check for Bad Eggs reads the game's Gen III save. A CodeBreaker code was seen changing FireRed's memory.
- **Built, untested:** the later generations in Transfer Hub. Use "Report or request" on the site to send problems.

- **Game library (play-console.js):** Play opens on a grid of your games: each card has the game's own title screen, its name (never the file's tags: clean games by their name, ROM hacks by the hack's name with their base game above, "FireRed ›"), console badge, when you last played and how many slots it has, and a Continue button (the game's most recent slot). At the top, "Continue last game" resumes the last slot in one click; then search, sort (Last played, Name, Platform: hacks sit right after their base game) and filters (GB, GBC, GBA, DS, Hacks). Adding is a slim bar under the grid, or drop files anywhere on the page (the page shows a full-page drop target). The footer shows the storage used, whether the browser agreed to keep it (and a button to ask), Export everything and Trash. The selected game's own music plays, nothing announced: its opening runs unseen from your own game file (emulator/play.html in preview mode: separate storage, never saves, no input). Each card's picture is taken from your own game file: every game without one has its opening run unseen and muted, one at a time at 4x; Game Boy/GBA keep the most detailed picture, DS the top screen's most detailed still picture. Arrows, WASD or a controller's D-pad move, Enter/A opens a game, / searches, M turns the music off (remembered). When the browser redraws only ~30 times a second (Chrome's Energy saver), Play says why the game looks choppy.
- **The player screen:** the game's name, the slot playing and "Saved 10s ago"; in sight: Pause, Save to slot (keeps the game's own latest save in the slot now), Edit my save, input, speed and Stop (Stop goes back to the game's slots); in the ⋯ menu: Live view, Screenshot, Look, Smooth motion and Download save. EmulatorJS's own toolbar under the game stays hidden until the pointer is over the game (and on touch screens).
- **Edit my save checks the save is current:** if the game hasn't saved since it started, Edit my save would open the older save (for example, the run before a new game was started) and Back to game would replace your progress, so it says so and suggests saving in the game first.
- **Creation goes to the party first:** a new Pokémon (with or without a real origin) joins the party when there's room, like a catch in the game, in every editor (Gen I–V); otherwise the PC.

### 2026-11-26 — 5-hour research and build loop (details in WORKLOG-2026-11-26.md)
- **Play:**
  - Rewind 5 s, Auto A (T), hold Tab to fast-forward.
  - Level cap beside the team; badge times compared with other slots.
  - Save-safety card when the browser may clear saves.
  - Exports named …PEP.sav.
  - Drop a game or save anywhere on Home.
- **Live view:**
  - Team with HP on GB/GBC/GBA/DS, and on phones as a sheet (📊).
  - GBA only: opponent types, weaknesses and Caught/New; wild Pokémon on the current map with chances; shiny counter; hidden stats and catch chance behind a switch.
  - Stream overlay for OBS on every console.
- **Editors:**
  - Story Progress has a tickable badge case and the trainer card for every game. Badge writers for Gen I/II/IV/V go through each generation's checksum sealing and are read back.
  - Battle Lab for every game.
  - Gen IV/V box wallpapers.
  - Passports with sprites.
  - Badge names in every generation.
- **Site:**
  - Aa display settings: text size, colour filters, calm motion, high contrast.
  - Phone fixes: centred portrait game, Touch first, header shows the game playing.
  - Readable page titles; What's new kept current.
- **Not done:** Unbound's Party page still uses its own layout (a design choice for the owner).

## Licence

GNU GPL v3.0 (see `LICENSE`). Parts are derived from [PKHeX](https://github.com/kwsch/PKHeX);
details are in `third-party/`.

Fan-made project, not affiliated with Nintendo, Game Freak, Creatures or The Pokémon Company.
Region backgrounds in `backgrounds/painted/` are AI-generated fan art featuring Pokémon characters, which belong to Nintendo, Game Freak, Creatures and The Pokémon Company.
