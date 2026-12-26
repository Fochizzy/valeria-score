// What goes on the table each night, dealt the way Valeria Randomizer does it.
export const SLOTS = ['1', '2', '3', '4', '5', '6', '7', '8', '9/10', '11/12'];
// What you can add to the base game. The choice is made once and holds for all 24 games.
export const EXPANSIONS = {
  flames: { name: 'Flames & Frost', regions: ['Desert', 'Glacier', 'Oasis', 'Tundra', 'Volcano'], ex: 'event', art: 'c_summoner' },
  shadowvale: { name: 'Shadowvale', regions: ['Crypt', 'Den', 'Necropolis', 'Sewer', 'Woods'], ex: 'event', art: 'c_necromancer' },
  peasants: { name: 'Peasants & Knights', regions: [], art: 'c_money_knight' },
  samurai: { name: 'Undead Samurai', regions: ['Undead Samurai'], ex: 'monster' },
  temple: { name: 'Fire Temple', regions: ['Fire Temple'] },
  kaharian: { name: 'Kaharian', regions: ['Kaharian'] },
  gnolls: { name: 'Gnolls', regions: ['Gnolls'] },
  agents: { name: 'Agents', regions: [], art: 'e_agents', about: 'Hire one as an action', setup: 'Shuffle the Agents and put the deck above the left-most monster stack. Deal four face up, above the other four stacks.' },
  relics: { name: 'Relics', regions: [], art: 'e_relics', about: 'One power each, every game', setup: 'Once you both have a duke, deal two Relics to each player. Keep one face up and put the other back in the box.' },
  tower: { name: 'The Tower', regions: [], art: 'e_tower', about: 'A domain worth fighting over', setup: 'Put the Tower out the way its rules say.' },
  margrave: { name: 'Margrave', regions: [], art: 'e_margrave', about: 'Replaces the Herald', setup: 'You each pick one Margrave card and use it in place of your Herald.' },
};
export const BASE_REGIONS = ['Barrens', 'Caverns', 'Forest', 'Hills', 'Mountains', 'Ruins', 'Swamp', 'Valley'];
export const MAP = 8;
export const known = sets => Object.keys(EXPANSIONS).filter(k => (sets || []).includes(k));
/** Every region the chosen expansions allow. */
export const regionPool = sets => [...BASE_REGIONS, ...known(sets).flatMap(k => EXPANSIONS[k].regions)];
const shuffle = (a, rnd) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Draw the campaign's eight regions, sharing them out so every expansion you chose is on the map. */
export function drawMap(sets, rnd = Math.random) {
  const piles = [...known(sets).map(k => EXPANSIONS[k].regions).filter(r => r.length), BASE_REGIONS].map(r => shuffle(r, rnd)), map = [];
  while (map.length < MAP) for (const p of piles) if (p.length && map.length < MAP) map.push(p.pop());
  return map.sort();
}
export const validMap = (map, sets) => Array.isArray(map) && map.length === MAP && new Set(map).size === MAP && map.every(r => regionPool(sets).includes(r));
// One row per number: [name, printed cost]. Costs are read off the cards.
const BASE = [[['Cleric', 3], ['Monk', 3]], [['Blacksmith', 3], ['Merchant', 2]], [['Alchemist', 3], ['Mercenary', 3]], [['Archer', 4], ['Wizard', 4]], [['Peasant', 1]], [['Knight', 2]], [['Rogue', 2], ['Thief', 2]], [['Champion', 2], ['Warlord', 2]], [['Paladin', 2], ['Priestess', 2]], [['Butcher', 1], ['Miner', 1]]];
const MORE = {
  flames: [['Summoner', 1], ['Bard', 2], ['Sorceress', 3], ['Barbarian', 4], null, null, ['Condottiere', 2], ['Bogatyr', 1], ['Templar', 3], ['Baker', 1]],
  peasants: [null, null, null, null, ['Red Shield Peasant', 3], ['Money Knight', 3], null, null, null, null],
  shadowvale: [['Exorcist', 1], ['Lumberjack', 2], ['Bandit', 3], ['Hunter', 4], ['Magic Peasant', 3], ['Magic Knight', 3], ['Necromancer', 4], ['Guardian', 1], ['Dragoon', 3], ['Inventor', 1]],
};
const ALL = SLOTS.map((_, i) => [...BASE[i].map(([name, cost]) => ({ name, cost, set: null })), ...Object.keys(MORE).filter(k => MORE[k][i]).map(k => ({ name: MORE[k][i][0], cost: MORE[k][i][1], set: k }))]);
const BY = Object.fromEntries(ALL.flat().map(c => [c.name, c]));
export const citizen = name => BY[name];
export const art = name => 'c_' + name.toLowerCase().replace(/ /g, '_');
/** Every citizen in play for one number. */
export const choices = (sets, i) => ALL[i].filter(c => !c.set || (sets || []).includes(c.set));

const CARDS = ['event', 'monster', 'plain'];
/** Event and monster exhaustion cards come with certain expansions. Without those, all four are plain. */
export const kinds = sets => CARDS.map(k => k === 'plain' || known(sets).some(x => EXPANSIONS[x].ex === k));
const cheap = names => names.filter(n => BY[n].cost <= 2);
export const recruits = t => cheap(t.citizens);

/** Deal ten citizens and four exhaustion cards. Citizens from the last game come up less often. */
export function deal(sets, last = [], rnd = Math.random) {
  const pick = i => {
    const pool = choices(sets, i).map(c => ({ c, w: (last || []).includes(c.name) ? 1 : 3 })); let x = rnd() * pool.reduce((s, p) => s + p.w, 0);
    return (pool.find(p => (x -= p.w) < 0) || pool[pool.length - 1]).c.name;
  };
  let citizens; do citizens = SLOTS.map((_, i) => pick(i)); while (cheap(citizens).length < 2); // Muster needs two to choose from
  const ex = [0, 0, 0], can = [0, 1, 2].filter(k => kinds(sets)[k]); for (let i = 0; i < 4; i++) ex[can[Math.floor(rnd() * can.length)]]++;
  return { citizens, ex };
}
export const swap = (t, i, name) => ({ ...t, citizens: t.citizens.map((c, k) => (k === i ? name : c)) });
/** Keep a deal legal when it came from somewhere else. */
export function fix(t, sets, last, rnd) {
  const d = deal(sets, last, rnd); if (!t || !Array.isArray(t.citizens)) return d;
  const own = (n, i) => choices(sets, i).some(c => c.name === n), ex = Array.isArray(t.ex) && t.ex.length === 3 && t.ex.every((x, k) => x >= 0 && (!x || kinds(sets)[k])) && t.ex[0] + t.ex[1] + t.ex[2] === 4 ? t.ex.map(Number) : d.ex;
  return { citizens: d.citizens.map((c, i) => (own(t.citizens[i], i) ? t.citizens[i] : c)), ex };
}
export const exhaustion = t => CARDS.map((k, i) => ({ k, count: t.ex[i] })).filter(x => x.count);
