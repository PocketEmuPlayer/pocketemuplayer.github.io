/* Pokémon Unbound gym leaders for Battle Lab.
 * Source: unboundwiki.com gym pages (fan wiki); Expert species cross-checked with nuzlocketracker.org.
 * Expert teams include moves; other difficulties list species and level only. On Difficult, Expert and
 * Insane the leader's levels scale with your team up to the cap, so levels here assume you are at the cap.
 * Not checked against the game files: treat as a strong guide, not gospel. */
globalThis.UNBOUND_GYMS = [
 { badge: 'Leaf Badge', gym: 'Dresco Town Gym', city: 'Dresco Town', leader: 'Mirskle', types: ['Grass', 'Fairy'], levelCap: 20,
   quirks: 'Fog: every Pokémon has 40% lower accuracy (Defog, Sandstorm or Hail clears it).',
   teams: {
    Vanilla: [{ species: 'Flabébé', level: 15 }, { species: 'Gloom', level: 16 }],
    Difficult: [{ species: 'Floette', level: 21 }, { species: 'Gloom', level: 20 }, { species: 'Weedle', level: 18 }],
    Expert: [{ species: 'Floette', level: 19, moves: ['Fairy Wind', 'Grass Knot', 'Wish', 'Grassy Terrain'] }, { species: 'Gloom', level: 21, moves: ['Acid', 'Mega Drain', 'Ingrain', 'Sleep Powder'] }, { species: 'Weedle', level: 17, moves: ['Bug Bite', 'Electroweb', 'Poison Sting', 'String Shot'] }, { species: 'Comfey', level: 18, moves: ['Magical Leaf', 'Helping Hand', 'Flower Shield', 'Floral Healing'] }],
    Insane: [{ species: 'Floette', level: 19 }, { species: 'Gloom', level: 21 }, { species: 'Weedle', level: 17 }, { species: 'Comfey', level: 18 }] } },
 { badge: 'Vision Badge', gym: 'Crater Town Gym', city: 'Crater Town', leader: 'Véga', types: ['Dark'], levelCap: 26,
   quirks: 'Dark gym: "negative emotions" deal about 6% HP each turn; Dark, Psychic and Ghost types (and Oblivious, Unaware, Magic Guard) are immune.',
   teams: {
    Vanilla: [{ species: 'Liepard', level: 22 }, { species: 'Absol', level: 23 }, { species: 'Sneasel', level: 21 }],
    Difficult: [{ species: 'Liepard', level: 26 }, { species: 'Absol', level: 27 }, { species: 'Sneasel', level: 25 }],
    Expert: [{ species: 'Liepard', level: 26, moves: ['Thief', 'Play Rough', 'Fake Out', 'Pursuit'] }, { species: 'Absol', level: 27, moves: ['Knock Off', 'Psycho Cut', 'Feint', 'Pursuit'] }, { species: 'Weavile', level: 27, moves: ['Punishment', 'Ice Shard', 'Swagger', 'Fake Out'] }, { species: 'Honchkrow', level: 26, moves: ['Punishment', 'Air Cutter', 'Night Shade', 'Swagger'] }],
    Insane: [{ species: 'Liepard', level: 26 }, { species: 'Mega Absol', level: 27 }, { species: 'Spiritomb', level: 27 }, { species: 'Honchkrow', level: 26 }, { species: 'Pawniard', level: 26 }] } },
 { badge: 'Wings Badge', gym: 'Blizzard City Gym', city: 'Blizzard City', leader: 'Alice', types: ['Flying'], levelCap: 32,
   quirks: 'Tailwind doubles the speed of Flying types. Strong winds on Expert and Insane.',
   teams: {
    Vanilla: [{ species: 'Doduo', level: 29 }, { species: 'Gliscor', level: 28 }, { species: 'Minior', level: 30 }],
    Difficult: [{ species: 'Dodrio', level: 32 }, { species: 'Gliscor', level: 31 }, { species: 'Crobat', level: 33 }, { species: 'Pinsir', level: 33 }],
    Expert: [{ species: 'Minior', level: 31, moves: ['Ancient Power', 'Acrobatics', 'Stealth Rock', 'Confuse Ray'] }, { species: 'Gliscor', level: 31, moves: ['Bulldoze', 'Acrobatics', 'Knock Off', 'Fire Fang'] }, { species: 'Dodrio', level: 32, moves: ['Aerial Ace', 'Quick Attack', 'Steel Wing', 'Knock Off'] }, { species: 'Mega Pinsir', level: 33, moves: ['X-Scissor', 'Double Hit', 'Brick Break', 'Rock Tomb'] }, { species: 'Crobat', level: 32, moves: ['Venoshock', 'Air Cutter', 'Acrobatics', 'Bite'] }],
    Insane: [{ species: 'Skarmory', level: 32 }, { species: 'Gliscor', level: 32 }, { species: 'Dodrio', level: 32 }, { species: 'Mega Pinsir', level: 33 }, { species: 'Crobat', level: 32 }] } },
 { badge: 'Fall Badge', gym: 'Fallshore City Gym', city: 'Fallshore City', leader: 'Mel', types: ['Normal'], levelCap: 36, inverse: true,
   quirks: 'Inverse battle: the type chart is reversed (super-effective becomes not very effective, immunities become super-effective). Rankings here already use the reversed chart.',
   teams: {
    Vanilla: [{ species: 'Helioptile', level: 33 }, { species: 'Miltank', level: 33 }, { species: 'Lopunny', level: 34 }],
    Difficult: [{ species: 'Bewear', level: 36 }, { species: 'Heliolisk', level: 37 }, { species: 'Miltank', level: 36 }, { species: 'Lopunny', level: 37 }],
    Expert: [{ species: 'Bewear', level: 36, moves: ['Facade', 'Hammer Arm', 'Payback', 'Ice Punch'] }, { species: 'Porygon-Z', level: 37, moves: ['Round', 'Signal Beam', 'Psybeam', 'Recover'] }, { species: 'Miltank', level: 36, moves: ['Body Slam', 'Ice Punch', 'Power-Up Punch', 'Milk Drink'] }, { species: 'Mega Lopunny', level: 37, moves: ['Facade', 'Brick Break', 'Power-Up Punch', 'Fake Out'] }, { species: 'Heliolisk', level: 35, moves: ['Swift', 'Parabolic Charge', 'Grass Knot', 'Thunder Wave'] }],
    Insane: [{ species: 'Porygon-Z', level: 36 }, { species: 'Snorlax', level: 37 }, { species: 'Swellow', level: 37 }, { species: 'Mega Kangaskhan', level: 37 }, { species: 'Type: Null', level: 36 }] } },
 { badge: 'Battery Badge', gym: 'Dehara City Gym', city: 'Dehara City', leader: 'Galavan', types: ['Electric'], levelCap: 45, levitate: true,
   quirks: 'Electric and Steel types float: Ground moves can\'t hit them. Rankings here already account for that.',
   teams: {
    Vanilla: [{ species: 'Alolan Golem', level: 44 }, { species: 'Eelektross', level: 43 }, { species: 'Mega Manectric', level: 44 }, { species: 'Magneton', level: 42 }],
    Difficult: [{ species: 'Alolan Golem', level: 46 }, { species: 'Magneton', level: 44 }, { species: 'Eelektross', level: 45 }, { species: 'Mega Manectric', level: 46 }, { species: 'Lanturn', level: 45 }],
    Expert: [{ species: 'Bronzong', level: 44, moves: ['Heavy Slam', 'Body Press', 'Trick Room', 'Protect'] }, { species: 'Alolan Golem', level: 45, moves: ['Return', 'Rock Slide', 'Fire Punch', 'Protect'] }, { species: 'Lanturn', level: 45, moves: ['Thunderbolt', 'Scald', 'Ice Beam', 'Thunder Wave'] }, { species: 'Mega Ampharos', level: 46, moves: ['Thunderbolt', 'Dragon Pulse', 'Hidden Power', 'Volt Switch'] }, { species: 'Escavalier', level: 45, moves: ['X-Scissor', 'Iron Head', 'Drill Run', 'Night Slash'] }],
    Insane: [{ species: 'Klinklang', level: 45 }, { species: 'Alolan Raichu', level: 45 }, { species: 'Mega Ampharos', level: 46 }, { species: 'Metagross', level: 44 }, { species: 'Manectric', level: 45 }, { species: 'Heatran', level: 46 }] } },
 { badge: 'Ring Badge', gym: 'Antisis City Gym', city: 'Antisis City', leader: 'Big Mo', types: ['Fighting'], levelCap: 52, disableTypes: ['Flying', 'Psychic', 'Fairy'],
   quirks: 'Your most common Flying, Psychic or Fairy move type gets disabled, so rankings here do not count on those moves. Before the leader: a 3-fight Ring Challenge with one Pokémon (Sawk, Poliwrath, Emboar, Lv 50).',
   teams: {
    Vanilla: [{ species: 'Mienshao', level: 51 }, { species: 'Pangoro', level: 51 }, { species: 'Hariyama', level: 52 }, { species: 'Mega Lucario', level: 52 }],
    Difficult: [{ species: 'Conkeldurr', level: 52 }, { species: 'Pangoro', level: 52 }, { species: 'Mienshao', level: 53 }, { species: 'Hariyama', level: 52 }, { species: 'Mega Lucario', level: 53 }],
    Expert: [{ species: 'Mudsdale', level: 52, moves: ['Earthquake', 'Smack Down', 'Heavy Slam', 'Stealth Rock'] }, { species: 'Pangoro', level: 52, moves: ['Wicked Blow', 'Drain Punch', 'Rock Slide', 'Bullet Punch'] }, { species: 'Snorlax', level: 53, moves: ['Body Slam', 'Crunch', 'High Horsepower', 'Heavy Slam'] }, { species: 'Hariyama', level: 52, moves: ['Storm Throw', 'Knock Off', 'Heavy Slam', 'Fake Out'] }, { species: 'Wailord', level: 53, moves: ['Water Spout', 'Ice Beam', 'Surf', 'Clear Smog'] }],
    Insane: [{ species: 'Mudsdale', level: 52 }, { species: 'Celesteela', level: 52 }, { species: 'Guzzlord', level: 53 }, { species: 'Buzzwole', level: 53 }, { species: 'Wailord', level: 53 }, { species: 'Terrakion', level: 52 }] } },
 { badge: 'Swamp Badge', gym: 'Polder Town Gym', city: 'Polder Town', leader: 'Tessy', types: ['Water'], levelCap: 57, moveTypes: true,
   quirks: 'Every Pokémon (yours too) takes the types of its first two moves. Rain during the battle. Rankings here use those move-based types where moves are known.',
   teams: {
    Vanilla: [{ species: 'Toxapex', level: 54 }, { species: 'Armaldo', level: 55 }, { species: 'Seismitoad', level: 56 }, { species: 'Mega Gyarados', level: 56 }],
    Difficult: [{ species: 'Toxapex', level: 56 }, { species: 'Armaldo', level: 57 }, { species: 'Kingdra', level: 58 }, { species: 'Seismitoad', level: 57 }, { species: 'Mega Gyarados', level: 58 }],
    Expert: [{ species: 'Toxapex', level: 56, moves: ['Toxic Spikes', 'Knock Off', 'Haze', 'Recover'] }, { species: 'Armaldo', level: 57, moves: ['Aqua Tail', 'X-Scissor', 'Stomping Tantrum', 'Accelerock'] }, { species: 'Kingdra', level: 58, moves: ['Snipe Shot', 'Dragon Pulse', 'Ice Beam', 'Flash Cannon'] }, { species: 'Seismitoad', level: 57, moves: ['Liquidation', 'Earthquake', 'Drain Punch', 'Ice Punch'] }, { species: 'Mega Gyarados', level: 58, moves: ['Waterfall', 'Dragon Dance', 'Earthquake', 'Ice Fang'] }, { species: 'Seaking', level: 57, moves: ['Waterfall', 'Smart Strike', 'Poison Jab', 'Drill Run'] }],
    Insane: [{ species: 'Masquerain', level: 57 }, { species: 'Hydreigon', level: 58 }, { species: 'Zeraora', level: 58 }, { species: 'Tornadus-Therian', level: 58 }, { species: 'Mega Latias', level: 58 }, { species: 'Seaking', level: 57 }] } },
 { badge: 'Time Badge', gym: 'Redwood Village Gym', city: 'Redwood Village', leader: 'Benjamin', types: ['Bug'], levelCap: 61,
   quirks: 'At 0 HP a Pokémon devolves instead of fainting (base forms faint normally), so evolved Pokémon get extra lives.',
   teams: {
    Vanilla: [{ species: 'Araquanid', level: 59 }, { species: 'Drapion', level: 61 }, { species: 'Butterfree', level: 60 }, { species: 'Mega Scizor', level: 60 }],
    Difficult: [{ species: 'Araquanid', level: 61 }, { species: 'Forretress', level: 62 }, { species: 'Drapion', level: 61 }, { species: 'Butterfree', level: 62 }, { species: 'Mega Scizor', level: 62 }],
    Expert: [{ species: 'Araquanid', level: 61, moves: ['Liquidation', 'Leech Fang', 'Mirror Coat', 'Sticky Web'] }, { species: 'Forretress', level: 61, moves: ['Gyro Ball', 'Counter', 'Reflect', 'Light Screen'] }, { species: 'Drapion', level: 61, moves: ['Cross Poison', 'Night Slash', 'Pin Missile', 'Earthquake'] }, { species: 'Volcarona', level: 62, moves: ['Bug Buzz', 'Heat Wave', 'Wild Charge', 'Quiver Dance'] }, { species: 'Mega Scizor', level: 62, moves: ['Bug Bite', 'Bullet Punch', 'Dual Wingbeat', 'Swords Dance'] }, { species: 'Flygon', level: 62, moves: ['Earthquake', 'Dragon Claw', 'Rock Slide', 'Crunch'] }],
    Insane: [{ species: 'Araquanid', level: 61 }, { species: 'Magnezone', level: 62 }, { species: 'Rhyperior', level: 62 }, { species: 'Volcarona', level: 61 }, { species: 'Mega Scizor', level: 62 }, { species: 'Flygon', level: 62 }] } }
];
