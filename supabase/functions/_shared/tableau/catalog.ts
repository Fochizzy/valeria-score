import type { CatalogCard, MonsterType } from './types.ts'

// Printed values of the Valeria: Card Kingdoms cards. Sources, rule quotes and
// gaps: docs/card-catalog.md. Never add a value that was not read from a card
// or a rulebook.
//
// - 'lieutenant' is this app's name for the TITAN type (what Hrothgar scores).
// - Wardens are a fifth type that no duke scores ('warden'). They still count as
//   monsters.
// - Peasant and Knight are missing on purpose: starters (no symbol) and the
//   expansion versions (one or two symbols) share the same name, so the name
//   does not give the symbols. Read those from the photo.

// Card face images and the hand-typed card table of github.com/lukesau/vckonline
// agree. One project, so not independent: not verified.
const CARD_ONLY = 'lukesau/vckonline card image + seed table'
// The same, plus the official rulebook (picture of the card).
const CARD_AND_RULEBOOK = CARD_ONLY + '; official rulebook'
// The same, plus different card images in github.com/Asmor/valeria-card-kingdoms.
const CARD_AND_RANDOMIZER = CARD_ONLY + '; Asmor/valeria-card-kingdoms card image'

function citizen(
  name: string,
  hammer: number,
  helmet: number,
  key: number,
  holy: number,
  source: string,
  verified: boolean
): CatalogCard {
  return {
    name,
    kind: 'citizen',
    symbols: { hammer, helmet, key, holy },
    points: null,
    monsterType: null,
    source,
    verified,
  }
}

function monster(
  name: string,
  points: number,
  monsterType: MonsterType | null,
  source: string,
  verified: boolean
): CatalogCard {
  return {
    name,
    kind: 'monster',
    symbols: { hammer: 0, helmet: 0, key: 0, holy: 0 },
    points,
    monsterType,
    source,
    verified,
  }
}

function domain(
  name: string,
  points: number,
  hammer: number,
  helmet: number,
  key: number,
  holy: number,
  source: string,
  verified: boolean
): CatalogCard {
  return {
    name,
    kind: 'domain',
    symbols: { hammer, helmet, key, holy },
    points,
    monsterType: null,
    source,
    verified,
  }
}

// Symbol order in the calls: hammer (Worker), helmet (Soldier), key (Shadow), holy.
export const CARD_CATALOG: CatalogCard[] = [
  // Citizens: Base game
  citizen('Cleric', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Merchant', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Mercenary', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Archer', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Rogue', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Champion', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Paladin', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Butcher', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Monk', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Blacksmith', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Alchemist', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Wizard', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Thief', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Warlord', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Priestess', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Miner', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  // Citizens: Flames & Frost
  citizen('Summoner', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Bard', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Sorceress', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Barbarian', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Condottiere', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Bogatyr', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Templar', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Baker', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  // Citizens: Shadowvale
  citizen('Exorcist', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Lumberjack', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Bandit', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Hunter', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Necromancer', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Guardian', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Dragoon', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Inventor', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  // Citizens: Crimson Seas
  citizen('Hydromancer', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Engineer', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Vitki', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Marauder', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Smuggler', 0, 0, 1, 0, CARD_AND_RANDOMIZER, true),
  citizen('Dreadnaught', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  citizen('Conjurer', 0, 0, 0, 1, CARD_AND_RANDOMIZER, true),
  citizen('Purser', 1, 0, 0, 0, CARD_AND_RANDOMIZER, true),
  // Citizens: King's Guard pack
  citizen('King\'s Guard', 0, 1, 0, 0, CARD_AND_RANDOMIZER, true),
  // Monsters: Base game
  monster('Goblin', 1, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Goblin Mage', 2, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Goblin Bomber', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Goblin King', 4, 'boss', CARD_AND_RULEBOOK, true),
  monster('Skeleton', 2, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Flaming Skeleton', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Death Knight', 1, 'warden', CARD_ONLY, false), // Warden
  monster('Skeleton King', 4, 'boss', CARD_ONLY, false),
  monster('Treant', 1, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Bane Spider', 2, 'beast', CARD_ONLY, false),
  monster('Ettercap', 2, 'warden', CARD_ONLY, false), // Warden
  monster('Spider Queen', 5, 'boss', CARD_AND_RULEBOOK, true),
  monster('Owlbear', 2, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Giant', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Satyr Mage', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Troll', 6, 'boss', CARD_ONLY, false),
  monster('Dire Bear', 3, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Orc Warrior', 3, 'minion', CARD_ONLY, false),
  monster('Orc Batrider', 5, 'warden', CARD_ONLY, false), // Warden
  monster('Orc Chieftain', 6, 'boss', CARD_ONLY, false),
  monster('Gargoyle', 1, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Wraith', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Flesh Golem', 1, 'warden', CARD_ONLY, false), // Warden
  monster('Witch Queen', 5, 'boss', CARD_ONLY, false),
  monster('Gelatinous Cube', 3, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Basilisk', 4, 'beast', CARD_ONLY, false),
  monster('Swamp Witch', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Swamp Dragon', 6, 'boss', CARD_ONLY, false),
  monster('Kobolds', 3, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Gold Golem', 4, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Dragonkin', 4, 'warden', CARD_ONLY, false), // Warden
  monster('Red Dragon', 7, 'boss', CARD_ONLY, false),
  // Monsters: Undead Samurai pack
  monster('Undead Samurai', 1, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Undead Samurai Rider', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Undead Samurai Lord', 4, 'boss', CARD_ONLY, false),
  // Monsters: Flames & Frost
  monster('Lava Hound', 3, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Salamander', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Imp Servant', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Demon', 6, 'boss', CARD_ONLY, false),
  monster('Yeti', 3, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Ice Giant', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Shard', 5, 'warden', CARD_ONLY, false), // Warden
  monster('Ice Dragon', 5, 'boss', CARD_ONLY, false),
  monster('Warg', 1, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Frost Ogre', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Trapmaster', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Snow Queen', 5, 'boss', CARD_ONLY, false),
  monster('Mummy', 2, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Giant Scorpion', 3, 'beast', CARD_ONLY, false),
  monster('Pharaoh', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Sand Wyrm', 6, 'boss', CARD_ONLY, false),
  monster('Ghoul', 3, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Cyclops', 4, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Mirage', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Efreet', 7, 'boss', CARD_ONLY, false),
  // Monsters: Gnolls pack
  monster('Gnoll Huntmaster', 3, 'beast', CARD_ONLY, false),
  monster('Gnolls', 3, 'beast', CARD_ONLY, false),
  monster('Gnoll Bonewitch', 2, 'warden', CARD_ONLY, false), // Warden
  monster('Gnoll Pack Lord', 4, 'boss', CARD_ONLY, false),
  // Monsters: Shadowvale
  monster('Dire Rat', 1, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Crocodile', 2, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Creature', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Rat King', 4, 'boss', CARD_ONLY, false),
  monster('Zombies', 2, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Hounds', 3, 'beast', CARD_ONLY, false),
  monster('Harrier', 4, 'warden', CARD_ONLY, false), // Warden
  monster('Undead Giant', 5, 'boss', CARD_ONLY, false),
  monster('Banshee', 2, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Sasquatch', 2, 'beast', CARD_ONLY, false),
  monster('Wendigo', 5, 'warden', CARD_ONLY, false), // Warden
  monster('Ghost Witch', 6, 'boss', CARD_ONLY, false),
  monster('Werewolf', 1, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Volgya', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Lycan Mage', 3, 'warden', CARD_ONLY, false), // Warden
  monster('Alpha', 7, 'boss', CARD_ONLY, false),
  monster('Vampire', 3, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Darkstalker', 3, 'lieutenant', CARD_ONLY, false), // Titan
  // Monsters: Crimson Seas
  monster('Araby Brigands', 1, 'lieutenant', CARD_AND_RANDOMIZER, true), // Titan
  monster('Amarynth Marauders', 4, 'warden', CARD_ONLY, false), // Warden
  monster('Gargan Soul Hunters', 6, 'boss', CARD_ONLY, false),
  monster('Goblin Pirates', 1, 'minion', CARD_AND_RANDOMIZER, true),
  monster('Orc Raiders', 6, 'warden', CARD_ONLY, false), // Warden
  monster('Dragonkin Ravagers', 6, 'boss', CARD_ONLY, false),
  monster('Sea Drake', 2, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Water Elemental', 4, 'warden', CARD_ONLY, false), // Warden
  monster('Storm Dragon', 7, 'boss', CARD_ONLY, false),
  monster('Harpies', 2, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Ostrakon', 4, 'warden', CARD_ONLY, false), // Warden
  monster('Wereshark', 6, 'boss', CARD_ONLY, false),
  monster('Bryne', 1, 'beast', CARD_AND_RANDOMIZER, true),
  monster('Sea Witch', 5, 'warden', CARD_ONLY, false), // Warden
  monster('Kraken', 6, 'boss', CARD_ONLY, false),
  // Monsters: Kaharian pack
  monster('Kaharian Hatchlings', 2, 'minion', CARD_ONLY, false),
  monster('Kaharian Brute', 2, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Kaharian Hunt Mage', 0, 'warden', CARD_ONLY, false), // Warden
  monster('Kaharian Kill Master', 5, 'boss', CARD_ONLY, false),
  // Monsters: Fire Temple pack
  monster('Hell Wasp', 3, 'beast', CARD_ONLY, false),
  monster('Gagambah', 4, 'beast', CARD_ONLY, false),
  monster('Sigbin', 5, 'warden', CARD_ONLY, false), // Warden
  monster('Lava Elemental', 6, 'boss', CARD_ONLY, false),
  // Monsters: Base game (Monster Event cards)
  monster('Corrupted Cleric', 2, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Giant Leech', 4, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Bat Swarm', 2, 'minion', CARD_ONLY, false),
  monster('Sorcerer', 1, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Mimic', 2, 'minion', CARD_ONLY, false),
  monster('Kobold Thieves', 1, 'minion', CARD_ONLY, false),
  // Monsters: Crimson Seas (Monster Event cards)
  monster('Flaming Devourer', 5, 'boss', CARD_ONLY, false),
  monster('Ghost Ship', 5, 'boss', CARD_ONLY, false),
  monster('Giants of Ostendaar', 3, 'lieutenant', CARD_ONLY, false), // Titan
  monster('Leviathan', 6, 'boss', CARD_ONLY, false),
  monster('Pirate Blockade', 4, 'minion', CARD_ONLY, false),
  monster('Skeleton Army', 4, 'minion', CARD_AND_RULEBOOK, true),
  // Domains: Base game
  domain('Foxgrove Palisade', 3, 0, 1, 1, 0, CARD_AND_RULEBOOK, true),
  domain('The Desert Orchid', 3, 0, 0, 1, 1, CARD_ONLY, false),
  domain('Emerald Stronghold', 5, 1, 1, 0, 1, CARD_ONLY, false),
  domain('Pratchett\'s Plateau', 3, 1, 0, 0, 1, CARD_AND_RULEBOOK, true),
  domain('Cathedral of St Aquila', 3, 0, 0, 0, 2, CARD_AND_RULEBOOK, true),
  domain('Darktide Harbour', 2, 1, 1, 1, 0, CARD_ONLY, false),
  domain('Cloudrider\'s Camp', 2, 0, 1, 0, 1, CARD_ONLY, false),
  domain('The Orb of Urdr', 1, 0, 0, 1, 1, CARD_ONLY, false),
  domain('Rogue\'s Landing', 3, 1, 0, 1, 0, CARD_ONLY, false),
  domain('Blood Crow Army', 2, 0, 3, 0, 0, CARD_ONLY, false),
  domain('Eye of Asteraten', 1, 0, 1, 0, 1, CARD_AND_RULEBOOK, true),
  domain('Cutthroat\'s Truce', 1, 0, 0, 1, 1, CARD_ONLY, false),
  domain('Halfpenny Hill', 2, 3, 0, 0, 0, CARD_ONLY, false),
  domain('Shattered Hand', 3, 1, 0, 0, 1, CARD_ONLY, false),
  domain('Forgotten Sorrows', 3, 1, 0, 1, 0, CARD_ONLY, false),
  domain('Watcher on the Water', 3, 0, 2, 0, 0, CARD_ONLY, false),
  domain('Gargan\'s Embrace', 2, 0, 2, 0, 0, CARD_ONLY, false),
  domain('Nest of the Weaver Witch', 3, 2, 0, 0, 0, CARD_ONLY, false),
  domain('Palace of the Dawn', 4, 1, 2, 0, 0, CARD_AND_RULEBOOK, true),
  domain('Grimmwater Keep', 4, 2, 0, 1, 0, CARD_ONLY, false),
  domain('The Violet Thorn', 3, 0, 1, 0, 1, CARD_ONLY, false),
  domain('Purloiner\'s Perch', 2, 0, 0, 2, 0, CARD_ONLY, false),
  domain('Golden Obelisk of Nae', 3, 1, 0, 0, 1, CARD_ONLY, false),
  domain('Monolith of Ostendaar', 3, 1, 1, 0, 0, CARD_AND_RULEBOOK, true),
  // Domains: Flames & Frost
  domain('Ararmartin Ridge', 2, 2, 0, 0, 0, CARD_ONLY, false),
  domain('Castle of the Seven Suns', 2, 1, 1, 1, 1, CARD_ONLY, false),
  domain('Defiant Ridge', 2, 1, 1, 0, 1, CARD_ONLY, false),
  domain('Den of the Ice Witch', 3, 0, 0, 2, 0, CARD_ONLY, false),
  domain('Flame Tongue Fountain', 3, 0, 2, 0, 1, CARD_ONLY, false),
  domain('Fort Skyler', 3, 0, 3, 0, 1, CARD_ONLY, false),
  domain('Hoarfrost Stockade', 4, 0, 1, 0, 1, CARD_ONLY, false),
  domain('Mines of Croft', 5, 1, 1, 0, 0, CARD_ONLY, false),
  domain('New Shilina Tower', 2, 0, 0, 1, 1, CARD_ONLY, false),
  domain('Port of Araby', 3, 1, 0, 1, 0, CARD_ONLY, false),
  domain('Red Hollow', 2, 1, 1, 1, 0, CARD_ONLY, false),
  domain('Rime Temple', 4, 2, 0, 0, 1, CARD_ONLY, false),
  domain('Sunder Bay', 1, 3, 0, 1, 0, CARD_ONLY, false),
  domain('Switch Wind Fortress', 3, 0, 4, 0, 0, CARD_ONLY, false),
  domain('The Northern Wall', 2, 0, 2, 0, 0, CARD_ONLY, false),
  domain('Tujjar Haven', 2, 3, 0, 0, 0, CARD_ONLY, false),
  domain('Twilight Palace', 3, 1, 1, 0, 2, CARD_ONLY, false),
  domain('Wandering Flame', 2, 0, 1, 2, 0, CARD_ONLY, false),
  domain('Winter Spire', 3, 0, 0, 1, 1, CARD_ONLY, false),
  domain('Zafar\'s Oasis', 2, 2, 0, 1, 0, CARD_ONLY, false),
  // Domains: Shadowvale
  domain('Ancient Tomb', 3, 1, 1, 0, 1, CARD_ONLY, false),
  domain('Blasko Woods', 2, 1, 0, 0, 1, CARD_ONLY, false),
  domain('Blood Moon Palace', 5, 1, 0, 2, 0, CARD_ONLY, false),
  domain('Crystal Lake Encampment', 2, 0, 2, 0, 0, CARD_ONLY, false),
  domain('Cursed Cavern', 2, 1, 0, 1, 1, CARD_ONLY, false),
  domain('Gray Harbor', 1, 0, 0, 2, 0, CARD_ONLY, false),
  domain('Hobb\'s End', 1, 0, 1, 2, 0, CARD_ONLY, false),
  domain('Karloff Castle', 3, 1, 2, 0, 0, CARD_ONLY, false),
  domain('King Tower', 3, 2, 0, 0, 1, CARD_ONLY, false),
  domain('Laborium', 2, 0, 0, 2, 0, CARD_ONLY, false),
  domain('Legendre\'s Keep', 2, 0, 2, 0, 0, CARD_ONLY, false),
  domain('Lost Gardens', 3, 0, 1, 1, 0, CARD_ONLY, false),
  domain('Maleva\'s Temple', 3, 1, 1, 0, 1, CARD_ONLY, false),
  domain('Martin Road', 3, 2, 0, 1, 0, CARD_ONLY, false),
  domain('Opera House', 3, 1, 1, 0, 2, CARD_ONLY, false),
  domain('Pretorius Conclave', 2, 1, 1, 1, 1, CARD_ONLY, false),
  domain('Raven\'s Outpost', 3, 1, 2, 0, 0, CARD_ONLY, false),
  domain('Shelley Commons', 4, 1, 1, 0, 1, CARD_ONLY, false),
  domain('Stoker\'s Pass', 3, 0, 2, 0, 0, CARD_ONLY, false),
  domain('Tepes Ridge Fortress', 3, 1, 1, 0, 1, CARD_ONLY, false),
  domain('Vin\'pryce Barrens', 3, 0, 0, 0, 2, CARD_ONLY, false),
  domain('Wisborg', 3, 1, 0, 0, 1, CARD_ONLY, false),
  // Domains: Crimson Seas
  domain('Avery Hollow', 1, 0, 3, 0, 1, CARD_AND_RULEBOOK, true),
  domain('Barbarossa Castle', 2, 0, 3, 1, 0, CARD_AND_RULEBOOK, true),
  domain('Brigand\'s Bay', 1, 1, 0, 1, 0, CARD_ONLY, false),
  domain('Browncoat\'s Sanctum', 2, 2, 1, 0, 1, CARD_AND_RULEBOOK, true),
  domain('Daak Harbor', 1, 0, 2, 0, 2, CARD_ONLY, false),
  domain('Dampiar\'s Workshop', 3, 1, 1, 1, 0, CARD_ONLY, false),
  domain('Murat Reis', 2, 2, 0, 0, 2, CARD_ONLY, false),
  domain('Port of Drake', 3, 2, 0, 1, 0, CARD_ONLY, false),
  domain('Solo\'s Haven', 3, 1, 1, 1, 1, CARD_AND_RULEBOOK, true),
  domain('Tabula Tower', 3, 1, 0, 2, 0, CARD_AND_RULEBOOK, true),
  // Domains: Promo
  domain('Coliseum', 5, 0, 2, 1, 0, CARD_ONLY, false),
  domain('Jousting Field', 3, 1, 1, 1, 0, CARD_ONLY, false),
  domain('The Tower', 2, 1, 1, 1, 1, CARD_ONLY, false),
  domain('Ullamalizatli Court', 3, 2, 0, 0, 1, CARD_ONLY, false),
]

/** Every sourced name, including the cards left out of CARD_CATALOG. */
export const KNOWN_CARD_NAMES: {
  name: string
  kind: 'citizen' | 'monster' | 'domain'
}[] = [
  { name: 'Cleric', kind: 'citizen' },
  { name: 'Merchant', kind: 'citizen' },
  { name: 'Mercenary', kind: 'citizen' },
  { name: 'Archer', kind: 'citizen' },
  { name: 'Peasant', kind: 'citizen' },
  { name: 'Knight', kind: 'citizen' },
  { name: 'Rogue', kind: 'citizen' },
  { name: 'Champion', kind: 'citizen' },
  { name: 'Paladin', kind: 'citizen' },
  { name: 'Butcher', kind: 'citizen' },
  { name: 'Monk', kind: 'citizen' },
  { name: 'Blacksmith', kind: 'citizen' },
  { name: 'Alchemist', kind: 'citizen' },
  { name: 'Wizard', kind: 'citizen' },
  { name: 'Thief', kind: 'citizen' },
  { name: 'Warlord', kind: 'citizen' },
  { name: 'Priestess', kind: 'citizen' },
  { name: 'Miner', kind: 'citizen' },
  { name: 'Summoner', kind: 'citizen' },
  { name: 'Bard', kind: 'citizen' },
  { name: 'Sorceress', kind: 'citizen' },
  { name: 'Barbarian', kind: 'citizen' },
  { name: 'Condottiere', kind: 'citizen' },
  { name: 'Bogatyr', kind: 'citizen' },
  { name: 'Templar', kind: 'citizen' },
  { name: 'Baker', kind: 'citizen' },
  { name: 'Exorcist', kind: 'citizen' },
  { name: 'Lumberjack', kind: 'citizen' },
  { name: 'Bandit', kind: 'citizen' },
  { name: 'Hunter', kind: 'citizen' },
  { name: 'Necromancer', kind: 'citizen' },
  { name: 'Guardian', kind: 'citizen' },
  { name: 'Dragoon', kind: 'citizen' },
  { name: 'Inventor', kind: 'citizen' },
  { name: 'Hydromancer', kind: 'citizen' },
  { name: 'Engineer', kind: 'citizen' },
  { name: 'Vitki', kind: 'citizen' },
  { name: 'Marauder', kind: 'citizen' },
  { name: 'Smuggler', kind: 'citizen' },
  { name: 'Dreadnaught', kind: 'citizen' },
  { name: 'Conjurer', kind: 'citizen' },
  { name: 'Purser', kind: 'citizen' },
  { name: 'King\'s Guard', kind: 'citizen' },
  { name: 'Goblin', kind: 'monster' },
  { name: 'Goblin Mage', kind: 'monster' },
  { name: 'Goblin Bomber', kind: 'monster' },
  { name: 'Goblin King', kind: 'monster' },
  { name: 'Skeleton', kind: 'monster' },
  { name: 'Flaming Skeleton', kind: 'monster' },
  { name: 'Death Knight', kind: 'monster' },
  { name: 'Skeleton King', kind: 'monster' },
  { name: 'Treant', kind: 'monster' },
  { name: 'Bane Spider', kind: 'monster' },
  { name: 'Ettercap', kind: 'monster' },
  { name: 'Spider Queen', kind: 'monster' },
  { name: 'Owlbear', kind: 'monster' },
  { name: 'Giant', kind: 'monster' },
  { name: 'Satyr Mage', kind: 'monster' },
  { name: 'Troll', kind: 'monster' },
  { name: 'Dire Bear', kind: 'monster' },
  { name: 'Orc Warrior', kind: 'monster' },
  { name: 'Orc Batrider', kind: 'monster' },
  { name: 'Orc Chieftain', kind: 'monster' },
  { name: 'Gargoyle', kind: 'monster' },
  { name: 'Wraith', kind: 'monster' },
  { name: 'Flesh Golem', kind: 'monster' },
  { name: 'Witch Queen', kind: 'monster' },
  { name: 'Gelatinous Cube', kind: 'monster' },
  { name: 'Basilisk', kind: 'monster' },
  { name: 'Swamp Witch', kind: 'monster' },
  { name: 'Swamp Dragon', kind: 'monster' },
  { name: 'Kobolds', kind: 'monster' },
  { name: 'Gold Golem', kind: 'monster' },
  { name: 'Dragonkin', kind: 'monster' },
  { name: 'Red Dragon', kind: 'monster' },
  { name: 'Undead Samurai', kind: 'monster' },
  { name: 'Undead Samurai Rider', kind: 'monster' },
  { name: 'Undead Samurai Lord', kind: 'monster' },
  { name: 'Lava Hound', kind: 'monster' },
  { name: 'Salamander', kind: 'monster' },
  { name: 'Imp Servant', kind: 'monster' },
  { name: 'Demon', kind: 'monster' },
  { name: 'Yeti', kind: 'monster' },
  { name: 'Ice Giant', kind: 'monster' },
  { name: 'Shard', kind: 'monster' },
  { name: 'Ice Dragon', kind: 'monster' },
  { name: 'Warg', kind: 'monster' },
  { name: 'Frost Ogre', kind: 'monster' },
  { name: 'Trapmaster', kind: 'monster' },
  { name: 'Snow Queen', kind: 'monster' },
  { name: 'Mummy', kind: 'monster' },
  { name: 'Giant Scorpion', kind: 'monster' },
  { name: 'Pharaoh', kind: 'monster' },
  { name: 'Sand Wyrm', kind: 'monster' },
  { name: 'Ghoul', kind: 'monster' },
  { name: 'Cyclops', kind: 'monster' },
  { name: 'Mirage', kind: 'monster' },
  { name: 'Efreet', kind: 'monster' },
  { name: 'Gnoll Huntmaster', kind: 'monster' },
  { name: 'Gnolls', kind: 'monster' },
  { name: 'Gnoll Bonewitch', kind: 'monster' },
  { name: 'Gnoll Pack Lord', kind: 'monster' },
  { name: 'Dire Rat', kind: 'monster' },
  { name: 'Crocodile', kind: 'monster' },
  { name: 'Creature', kind: 'monster' },
  { name: 'Rat King', kind: 'monster' },
  { name: 'Zombies', kind: 'monster' },
  { name: 'Hounds', kind: 'monster' },
  { name: 'Harrier', kind: 'monster' },
  { name: 'Undead Giant', kind: 'monster' },
  { name: 'Banshee', kind: 'monster' },
  { name: 'Sasquatch', kind: 'monster' },
  { name: 'Wendigo', kind: 'monster' },
  { name: 'Ghost Witch', kind: 'monster' },
  { name: 'Werewolf', kind: 'monster' },
  { name: 'Volgya', kind: 'monster' },
  { name: 'Lycan Mage', kind: 'monster' },
  { name: 'Alpha', kind: 'monster' },
  { name: 'Vampire', kind: 'monster' },
  { name: 'Darkstalker', kind: 'monster' },
  { name: 'Nosferatu', kind: 'monster' },
  { name: 'Vampire King', kind: 'monster' },
  { name: 'Araby Brigands', kind: 'monster' },
  { name: 'Amarynth Marauders', kind: 'monster' },
  { name: 'Gargan Soul Hunters', kind: 'monster' },
  { name: 'Goblin Pirates', kind: 'monster' },
  { name: 'Orc Raiders', kind: 'monster' },
  { name: 'Dragonkin Ravagers', kind: 'monster' },
  { name: 'Sea Drake', kind: 'monster' },
  { name: 'Water Elemental', kind: 'monster' },
  { name: 'Storm Dragon', kind: 'monster' },
  { name: 'Harpies', kind: 'monster' },
  { name: 'Ostrakon', kind: 'monster' },
  { name: 'Wereshark', kind: 'monster' },
  { name: 'Bryne', kind: 'monster' },
  { name: 'Sea Witch', kind: 'monster' },
  { name: 'Kraken', kind: 'monster' },
  { name: 'Kaharian Hatchlings', kind: 'monster' },
  { name: 'Kaharian Brute', kind: 'monster' },
  { name: 'Kaharian Hunt Mage', kind: 'monster' },
  { name: 'Kaharian Kill Master', kind: 'monster' },
  { name: 'Hell Wasp', kind: 'monster' },
  { name: 'Gagambah', kind: 'monster' },
  { name: 'Sigbin', kind: 'monster' },
  { name: 'Lava Elemental', kind: 'monster' },
  { name: 'Corrupted Cleric', kind: 'monster' },
  { name: 'Giant Leech', kind: 'monster' },
  { name: 'Bat Swarm', kind: 'monster' },
  { name: 'Sorcerer', kind: 'monster' },
  { name: 'Mimic', kind: 'monster' },
  { name: 'Kobold Thieves', kind: 'monster' },
  { name: 'Flaming Devourer', kind: 'monster' },
  { name: 'Ghost Ship', kind: 'monster' },
  { name: 'Giants of Ostendaar', kind: 'monster' },
  { name: 'Leviathan', kind: 'monster' },
  { name: 'Pirate Blockade', kind: 'monster' },
  { name: 'Skeleton Army', kind: 'monster' },
  { name: 'Foxgrove Palisade', kind: 'domain' },
  { name: 'The Desert Orchid', kind: 'domain' },
  { name: 'Emerald Stronghold', kind: 'domain' },
  { name: 'Pratchett\'s Plateau', kind: 'domain' },
  { name: 'Cathedral of St Aquila', kind: 'domain' },
  { name: 'Darktide Harbour', kind: 'domain' },
  { name: 'Cloudrider\'s Camp', kind: 'domain' },
  { name: 'The Orb of Urdr', kind: 'domain' },
  { name: 'Rogue\'s Landing', kind: 'domain' },
  { name: 'Blood Crow Army', kind: 'domain' },
  { name: 'Eye of Asteraten', kind: 'domain' },
  { name: 'Cutthroat\'s Truce', kind: 'domain' },
  { name: 'Halfpenny Hill', kind: 'domain' },
  { name: 'Shattered Hand', kind: 'domain' },
  { name: 'Forgotten Sorrows', kind: 'domain' },
  { name: 'Watcher on the Water', kind: 'domain' },
  { name: 'Gargan\'s Embrace', kind: 'domain' },
  { name: 'Nest of the Weaver Witch', kind: 'domain' },
  { name: 'Palace of the Dawn', kind: 'domain' },
  { name: 'Grimmwater Keep', kind: 'domain' },
  { name: 'The Violet Thorn', kind: 'domain' },
  { name: 'Purloiner\'s Perch', kind: 'domain' },
  { name: 'Golden Obelisk of Nae', kind: 'domain' },
  { name: 'Monolith of Ostendaar', kind: 'domain' },
  { name: 'Ararmartin Ridge', kind: 'domain' },
  { name: 'Castle of the Seven Suns', kind: 'domain' },
  { name: 'Defiant Ridge', kind: 'domain' },
  { name: 'Den of the Ice Witch', kind: 'domain' },
  { name: 'Flame Tongue Fountain', kind: 'domain' },
  { name: 'Fort Skyler', kind: 'domain' },
  { name: 'Hoarfrost Stockade', kind: 'domain' },
  { name: 'Mines of Croft', kind: 'domain' },
  { name: 'New Shilina Tower', kind: 'domain' },
  { name: 'Port of Araby', kind: 'domain' },
  { name: 'Red Hollow', kind: 'domain' },
  { name: 'Rime Temple', kind: 'domain' },
  { name: 'Sunder Bay', kind: 'domain' },
  { name: 'Switch Wind Fortress', kind: 'domain' },
  { name: 'The Northern Wall', kind: 'domain' },
  { name: 'Tujjar Haven', kind: 'domain' },
  { name: 'Twilight Palace', kind: 'domain' },
  { name: 'Wandering Flame', kind: 'domain' },
  { name: 'Winter Spire', kind: 'domain' },
  { name: 'Zafar\'s Oasis', kind: 'domain' },
  { name: 'Ancient Tomb', kind: 'domain' },
  { name: 'Blasko Woods', kind: 'domain' },
  { name: 'Blood Moon Palace', kind: 'domain' },
  { name: 'Crystal Lake Encampment', kind: 'domain' },
  { name: 'Cursed Cavern', kind: 'domain' },
  { name: 'Gray Harbor', kind: 'domain' },
  { name: 'Hobb\'s End', kind: 'domain' },
  { name: 'Karloff Castle', kind: 'domain' },
  { name: 'King Tower', kind: 'domain' },
  { name: 'Laborium', kind: 'domain' },
  { name: 'Legendre\'s Keep', kind: 'domain' },
  { name: 'Lost Gardens', kind: 'domain' },
  { name: 'Maleva\'s Temple', kind: 'domain' },
  { name: 'Martin Road', kind: 'domain' },
  { name: 'Opera House', kind: 'domain' },
  { name: 'Pretorius Conclave', kind: 'domain' },
  { name: 'Raven\'s Outpost', kind: 'domain' },
  { name: 'Shelley Commons', kind: 'domain' },
  { name: 'Stoker\'s Pass', kind: 'domain' },
  { name: 'Tepes Ridge Fortress', kind: 'domain' },
  { name: 'Vin\'pryce Barrens', kind: 'domain' },
  { name: 'Wisborg', kind: 'domain' },
  { name: 'Avery Hollow', kind: 'domain' },
  { name: 'Barbarossa Castle', kind: 'domain' },
  { name: 'Brigand\'s Bay', kind: 'domain' },
  { name: 'Browncoat\'s Sanctum', kind: 'domain' },
  { name: 'Daak Harbor', kind: 'domain' },
  { name: 'Dampiar\'s Workshop', kind: 'domain' },
  { name: 'Murat Reis', kind: 'domain' },
  { name: 'Port of Drake', kind: 'domain' },
  { name: 'Solo\'s Haven', kind: 'domain' },
  { name: 'Tabula Tower', kind: 'domain' },
  { name: 'Coliseum', kind: 'domain' },
  { name: 'Jousting Field', kind: 'domain' },
  { name: 'The Tower', kind: 'domain' },
  { name: 'Ullamalizatli Court', kind: 'domain' },
]
