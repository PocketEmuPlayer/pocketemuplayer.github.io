Generation VII save signing uses an implementation based on the MemeCrypto work in PKHeX by kwsch and contributors, distributed under GNU GPL version 3.0. The source for this implementation is ../gen7-sign.js; the upstream source is https://github.com/kwsch/PKHeX/tree/25.06.09/PKHeX.Core/Saves/Encryption/MemeCrypto. The license text is in PKHeX-GPL-3.0.txt.

Generation VI to VII Pokémon conversion in ../gen6-inspect.js references PKHeX PK6.ConvertToPK7 and game data. Upstream source: https://github.com/kwsch/PKHeX/blob/25.06.09/PKHeX.Core/PKM/PK6.cs . License text is in PKHeX-GPL-3.0.txt.

Generation I species and text mapping data in ../gen1-inspect.js were generated using PKHeX SpeciesConverter and StringConverter1. Upstream: https://github.com/kwsch/PKHeX . License text is in PKHeX-GPL-3.0.txt.

Generation II text mapping data in ../gen2-inspect.js were generated using PKHeX StringConverter2 and StringConverter2KOR. Upstream: https://github.com/kwsch/PKHeX . License text is in PKHeX-GPL-3.0.txt.

Battle Lab type data in ../battle-data.js (move types, species types, type chart) was generated from Pokémon Showdown's public data files (https://github.com/smogon/pokemon-showdown, MIT License). Unbound gym teams in ../unbound-gyms.js come from the fan wiki unboundwiki.com.

Generation III game data in ../gen3-data.js (base stats, types, abilities, gender ratios, EXP tables, move PP/power/type, items, level-up moves) was generated with ../tools/make-gen3-data.py from the pret pokeemerald and pokefirered disassemblies (https://github.com/pret). FireRed/LeafGreen and Emerald gym teams in ../gen3-editor.js are the games' own leader teams.

The legality check and real-origin creation in ../pkhex/ run PKHeX.Core itself (kwsch and contributors, GNU GPL version 3.0, NuGet package 25.6.9, https://github.com/kwsch/PKHeX) compiled to WebAssembly with the .NET 9 Blazor WebAssembly toolchain (Microsoft .NET runtime, MIT License). The source for that build (a small wrapper exposing Check, Make, Events, Gift, ReadFile, ImportPk, ExportPk, GiftFile, SaveGifts and GiftToPk) is in ../tools/pkhex-wasm/: build with `dotnet publish -c Release` and copy wwwroot (without .br/.gz files) to ../pkhex/. The license text is in PKHeX-GPL-3.0.txt.

Passport fingerprints for Generation III-V moves use level-up learnsets and pre-evolution lists exported from PKHeX.Core 25.6.9 (../learn-min.js). Generation III item pockets in ../gen3-items.js and Unbound Items-pocket membership come from each game ROM's own item table. The Unbound rules check (../unbound-rules.js) uses the pinned Dynamic-Pokemon-Expansion Unbound learnsets and evolution table the site already downloads.

Pokémon Radical Red support (radicalred-data.js)
 Game data (Pokémon, move, ability and item names, base stats, growth tables, PP) read from a Radical Red 4.1 ROM
 with tools/extract-cfru-data.py and tools/build-rr-data.js. Pokémon Radical Red is a fan game by soupercell and
 contributors, built on the Complete FireRed Upgrade engine. No ROM data other than these tables is included.

Play (../emulator/) uses EmulatorJS 4.2.3 (https://github.com/EmulatorJS/EmulatorJS, GNU GPL version 3.0), copied unchanged from its release files at https://cdn.emulatorjs.org/4.2.3/data/ : loader.js, emulator.min.js/.css, the 7-Zip and zip extractors in compression/, the English text and the touch-stick script (nipplejs, MIT). The emulator cores are the libretro builds made by EmulatorJS (https://github.com/EmulatorJS/build): Gambatte for Game Boy / Game Boy Color (GNU GPL version 2.0, https://github.com/libretro/gambatte-libretro), mGBA for Game Boy Advance (Mozilla Public License 2.0, https://github.com/libretro/mgba) and DeSmuME for Nintendo DS (GNU GPL version 2.0 or later, https://github.com/libretro/desmume). Each core bundle carries its own license.txt. The unRAR extractor is left out, so .rar game files aren't supported. No games are included: players use their own game files, which stay in their browser.

ROM patching (rom-patch.js) and cheats (play-cheats.js) are this site's own code: the IPS, UPS, BPS and VCDIFF (RFC 3284)
patch formats were implemented from their published descriptions, and the .xz / LZMA2 decoder (for xdelta3's default
secondary compression) from the LZMA specification; no third-party patcher or decompressor code is included. The memory
tools use RAM addresses taken from pret's public symbol files (facts, no code). Cheat codes are
entered by the player; no cheat database is bundled.

The PokeLoom icon (icons/pokeloom-*.png, drawn by tools/make-icon.py) puts the Generation V Giratina sprite from
Pokémon Showdown's sprite collection on the site's own woven badge. Giratina and its sprite belong to Nintendo /
Game Freak / The Pokémon Company; this is a fan site, not affiliated with them.

Nintendo 64: emulator/data/cores/mupen64plus_next-wasm.data and mupen64plus_next-legacy-wasm.data (mupen64plus-next, the
libretro build of Mupen64Plus, GPL-2.0), downloaded from EmulatorJS's own server (cdn.emulatorjs.org/4.2.3) to match
the EmulatorJS version above.
