// The rules of Two Chairs. Nothing here touches the screen.
// Players are 0 (the elder) and 1 (the younger). A campaign is a list of finished
// game records; everything else (crowns, courts, laws, help) is worked out from it.
import { SEASONS, DUKES, CONSPIRATOR } from './story.js';
import { BASE_REGIONS } from './table.js';

export const GAMES = SEASONS.flatMap((s, i) => s.games.map(g => ({ ...g, season: i })));
export const game = n => GAMES[n - 1];
export const RULES = Object.fromEntries(GAMES.map(g => [g.rule, g]));
export const LAST = 24, SETTLE = 6, MAX_LAWS = 3, MAX_HELP = 2;

// These come to court later, so they start outside the deck.
export const CHAMPIONS = [...SEASONS[1].games.map(g => g.duke), GAMES[22].duke];

// Never bid for, and never in a court. Joins the heir who is behind after game 12, and changes sides each time it’s played.
export const TURNCOAT = CONSPIRATOR.duke, ARRIVES = 12;

export const KEEPSAKES = {
  sword: { name: 'The wooden sword', text: 'Start each game with 2 extra strength.', start: '2 strength' },
  ring: { name: 'Your mother’s ring', text: 'Start each game with 2 extra magic.', start: '2 magic' },
  purse: { name: 'The hunting purse', text: 'Start each game with 1 extra gold and 1 extra strength.', start: '1 gold and 1 strength' },
  spyglass: { name: 'The king’s spyglass', text: 'In season 4, you can play one of your dukes a second time. Before that, look at the deck’s top card when you draw dukes, and swap it for one of the four if you like.' },
  apron: { name: 'The cook’s apron', text: 'Before each game, name a citizen. Your first copy costs 1 less gold.' },
  key: { name: 'The mason’s key', text: 'Once per game, ignore one missing role icon when you build.' },
};

const pair = v => [v, v];
/** `map` is the eight regions this campaign is fought over. */
export function startState(map = BASE_REGIONS) {
  return {
    map: [...map], n: 0, lastWinner: null, lastFirst: null, help: 0, // help > 0: extra resources for the younger; < 0: for the elder
    influence: [0, 0], season: [0, 0], crowns: [0, 0], court: [[], []], wins: [0, 0],
    marks: Object.fromEntries(map.map(r => [r, [0, 0]])), settled: {}, seen: Object.fromEntries(map.map(r => [r, 0])),
    laws: [], oldLaws: [], keep: [[], []],
    courtPlays: [[], []], // dukes played from a court this season
    again: [false, false], // spyglass used in season 4
    turncoat: null, // whose side the Conspirator is on
    over: false,
  };
}

export const seasonOf = n => Math.floor((n - 1) / 6);
export const isSeasonEnd = n => n % 6 === 0 && n < LAST;
export const gamePoints = n => (n % 6 === 0 ? 2 : 1);
export const gameCrowns = n => (n < 19 ? 0 : n === LAST ? 4 : 1);
export const extraHelp = st => [Math.max(0, -st.help), Math.max(0, st.help)];

/** Who goes first in the next game. Null for game 1: flip a coin. */
export function firstPlayer(st) {
  if (st.n === 0) return null;
  if (st.n + 1 === LAST) return 1 - st.lastWinner;
  return 1 - st.lastFirst;
}
/** Who picks first from the four dukes. */
export const firstPick = (st, first) => (st.lastWinner === null ? 1 - first : 1 - st.lastWinner);

export const endStacks = rules => (rules.includes('dead') ? 3 : 4);

export function deck(n) {
  const gone = new Set(GAMES.slice(0, n).map(g => g.duke));
  return Object.keys(DUKES).filter(d => !gone.has(d) && !CHAMPIONS.includes(d) && d !== TURNCOAT);
}

/** The dukes a player may play in the next game. Whoever `st.turncoat` names can also play the Conspirator. */
export function dukeChoices(st, p) {
  const n = st.n + 1, court = st.court[p], used = st.courtPlays[p];
  if (n < 19) {
    const own = used.length ? [] : court;
    return { deck: deck(n), court: own, borrow: false, note: own.length ? 'once' : '' };
  }
  if (!court.length) return { deck: [], court: st.court[1 - p], borrow: true, note: 'borrow' };
  const fresh = court.filter(d => !used.includes(d));
  if (!fresh.length) return { deck: [], court, borrow: false, note: 'fresh' };
  if (st.keep[p].includes('spyglass') && !st.again[p] && used.length) return { deck: [], court, borrow: false, note: 'again', used };
  return { deck: [], court: fresh, borrow: false, note: '' };
}

export const RESOURCES = ['gold', 'fight', 'magic'];
export function scoreLines(duke, inputs) {
  const s = DUKES[duke].scores;
  const lines = Object.entries(s).filter(([k]) => !RESOURCES.includes(k)).map(([k, x]) => ({ key: k, times: x, points: x * (inputs[k] || 0) }));
  const resources = [...new Set(RESOURCES.map(k => s[k]))].reduce((t, by) => t + Math.floor(RESOURCES.filter(k => s[k] === by).reduce((u, k) => u + (inputs[k] || 0), 0) / by), 0);
  return { lines, resources };
}
export function score(duke, inputs) {
  const { lines, resources } = scoreLines(duke, inputs);
  return resources + lines.reduce((t, l) => t + l.points, 0);
}

/** Winner of a game, or null while a tie still needs an answer. `fewer`: 0, 1, or 'tie'. */
export function winnerOf(scores, fewer, first) {
  if (scores[0] !== scores[1]) return scores[0] > scores[1] ? 0 : 1;
  if (fewer === 0 || fewer === 1) return fewer;
  return fewer === 'tie' ? 1 - first : null;
}

export const earned = s => Math.max(0, Math.floor(s / 10));

export function bidWinner(bids, court, winner) {
  if (bids[0] !== bids[1]) return { p: bids[0] > bids[1] ? 0 : 1, why: 'higher' };
  if (court[0].length !== court[1].length) return { p: court[0].length < court[1].length ? 0 : 1, why: 'fewer' };
  return { p: 1 - winner, why: 'loser' };
}

/** Five regions to suggest: open ones first, then the least used. */
export function suggestRegions(st, rnd = Math.random) {
  return st.map.map(r => ({ r, k: (r in st.settled ? 100 : 0) + st.seen[r] + rnd() * 0.9 })).sort((a, b) => a.k - b.k).slice(0, 5).map(x => x.r).sort();
}

/** Laws in force for a record. Before the Coronation, each heir may strike one or bring one back. */
export function applyActs(laws, oldLaws, acts = []) {
  let L = [...laws], O = [...oldLaws]; const gone = [];
  for (const a of acts) {
    if (!a || a.type === 'none') continue;
    if (a.type === 'strike' && L.includes(a.rule)) { L = L.filter(x => x !== a.rule); O.push(a.rule); }
    if (a.type === 'revive' && O.includes(a.rule)) { O = O.filter(x => x !== a.rule); L.push(a.rule); if (L.length > MAX_LAWS) { const g = L.shift(); O.push(g); gone.push(g); } }
  }
  return { laws: L, oldLaws: O, gone };
}

export const rulesFor = (st, n, acts) => [...applyActs(st.laws, st.oldLaws, acts).laws, game(n).rule];

/** The heir leading fewer roads, or the last game’s loser when they’re level. */
export function behind(st) {
  const r = roads(st), n = p => ['crown', 'court', 'realm'].filter(k => r[k] === p).length;
  return n(0) === n(1) ? 1 - st.lastWinner : n(0) < n(1) ? 0 : 1;
}

/** Play one finished record onto a state. Returns the new state and what each heir gets. */
export function apply(prev, g) {
  const st = structuredClone(prev), n = st.n + 1, w = g.winner, l = 1 - w, ev = [];
  if (n % 6 === 1) { st.courtPlays = [[], []]; }
  if (n === LAST) { const a = applyActs(st.laws, st.oldLaws, g.acts); st.laws = a.laws; st.oldLaws = a.oldLaws; }
  const rules = [...st.laws, game(n).rule];

  // dukes played from a court
  for (const p of [0, 1]) {
    const d = g.dukes[p], used = st.courtPlays[p];
    if (!st.court[p].includes(d)) continue;
    if (n >= 19 && st.court[p].every(x => used.includes(x))) st.courtPlays[p] = [d];
    else if (used.includes(d)) st.again[p] = true;
    else used.push(d);
  }

  st.wins[w]++;
  // the Crown
  if (n < 19) {
    st.season[w] += gamePoints(n); ev.push({ t: 'points', p: w, x: gamePoints(n), now: [...st.season] });
    if (isSeasonEnd(n)) {
      const s = seasonOf(n), c = st.season[0] > st.season[1] ? 0 : 1;
      st.crowns[c] += s + 1; ev.push({ t: 'season', p: c, x: s + 1, s, now: [...st.season] }); st.season = [0, 0];
    }
  } else { st.crowns[w] += gameCrowns(n); ev.push({ t: 'crowns', p: w, x: gameCrowns(n) }); }

  // the Realm
  const step = n === LAST ? 2 : 1;
  const mark = (r, p, why) => {
    if (p !== 0 && p !== 1 || r in st.settled) return;
    st.marks[r][p] = Math.min(SETTLE, st.marks[r][p] + step);
    const done = st.marks[r][p] >= SETTLE; if (done) st.settled[r] = p;
    ev.push({ t: done ? 'settled' : 'mark', p, r, x: step, now: st.marks[r][p], why });
  };
  for (const r of g.regions) { if (!(r in st.marks)) continue; st.seen[r]++; mark(r, g.most?.[r], 'most'); if (rules.includes('conquest')) mark(r, g.last?.[r], 'last'); }

  // the Court, and the law
  for (const p of [0, 1]) st.influence[p] += earned(g.scores[p]);
  if (n < LAST) {
    const b = bidWinner(g.bids, st.court, w), o = 1 - b.p;
    st.influence[b.p] -= g.bids[b.p]; st.influence[o] += 2; st.court[b.p].push(game(n).duke);
    ev.push({ t: 'duke', p: b.p, d: game(n).duke, x: g.bids[b.p] }, { t: 'consolation', p: o, x: 2 });
    if (g.law) {
      const r = game(n).rule; st.laws.push(r); const out = st.laws.length > MAX_LAWS ? st.laws.shift() : null; if (out) st.oldLaws.push(out);
      ev.push({ t: 'law', p: o, r, out });
    } else st.oldLaws.push(game(n).rule);
  }

  st.help = Math.max(-MAX_HELP, Math.min(MAX_HELP, st.help + (w === 0 ? 1 : -1)));
  if (isSeasonEnd(n)) for (const p of [0, 1]) if (g.keep?.[p]) st.keep[p].push(g.keep[p]);
  st.n = n; st.lastWinner = w; st.lastFirst = g.first; st.over = n === LAST;

  // the Conspirator
  if (n === ARRIVES) st.turncoat = behind(st);
  else if (st.turncoat !== null && g.dukes[st.turncoat] === TURNCOAT && n < LAST) { st.turncoat = 1 - st.turncoat; ev.push({ t: 'turncoat', p: st.turncoat }); }
  return { st, ev };
}

export const replay = (games, map) => games.reduce((s, g) => apply(s, g).st, startState(map));

/** Who leads each road: 0, 1, or null when level. */
export function roads(st) {
  const lead = (a, b) => (a > b ? 0 : b > a ? 1 : null);
  const set = [0, 1].map(p => Object.values(st.settled).filter(x => x === p).length);
  const total = [0, 1].map(p => st.map.reduce((t, r) => t + st.marks[r][p], 0));
  let realm = lead(...set) ?? lead(...total); if (realm === null && st.over) realm = st.lastWinner;
  return { crown: lead(...st.crowns) ?? (st.crowns[0] + st.crowns[1] ? null : lead(...st.season)), court: lead(st.court[0].length, st.court[1].length), realm, settled: set, total };
}

export function ending(st) {
  const r = roads(st), won = p => ['crown', 'court', 'realm'].filter(k => r[k] === p);
  const w = won(0).length >= 2 ? 0 : 1, k = won(w);
  return { winner: w, roads: k, lost: won(1 - w), id: k.length === 3 ? 'empty' : !k.includes('realm') ? 'heir' : k.includes('crown') ? 'conqueror' : 'quiet' };
}
