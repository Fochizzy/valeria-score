// The screens. Rules live in engine.js, text in story.js, saving in store.js.
import { SEASONS, DUKES, CONSPIRATOR } from './story.js';
import * as E from './engine.js';
import * as T from './table.js';
import * as store from './store.js';
import * as auth from './auth.js';

const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const img = (n, alt = '') => `<img src="img/${n}.webp" alt="${esc(alt)}">`;
const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`;

/** Older saves: a campaign with games keeps the base map it was played on; one without still gets to choose. */
function tidy(c) {
  const had = c.sets; c.sets = T.known(c.sets);
  c.names = c.names.map(String); if (!T.validMap(c.map, c.sets)) { delete c.map; c.locked = false; if (c.games.length) { c.map = [...T.BASE_REGIONS]; c.locked = true; } }
  if (Array.isArray(had) && had.length !== c.sets.length && c.draft) c.draft.table = null;
  return c;
}
let C = null;              // the open campaign
let view = 'home';
let my = '';               // this player's name in Valeria Score
let list = null;           // their campaigns; null until the server answers
let trouble = '', busy = false;
let form = { email: '', remember: true, seat: 0, me: null, other: '', code: '' };
let invite = (new URLSearchParams(location.search).get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
let undeal = null;         // the deal before this one, for one step of undo
let bid = null;            // secret bids stay in memory until both are in
let st = E.startState();
const recalc = () => { st = C ? E.replay(C.games, C.map) : E.startState(); };
recalc();

// ---------- words ----------
const nm = p => (C?.names[p] || ['the elder', 'the younger'][p]);
const Nm = p => { const s = nm(p); return s[0].toUpperCase() + s.slice(1); };
const N = p => `<b class="${p ? 'y' : 'e'}">${esc(nm(p))}</b>`, NN = p => `<b class="${p ? 'y' : 'e'}">${esc(Nm(p))}</b>`;
/** Story text with the players' names in place of "the elder" and "the younger". */
const tell = t => esc(t).replace(/([Tt])he (elder|younger)\b/g, (m, t0, who) => { const p = who === 'elder' ? 0 : 1; return C?.names[p] ? esc(C.names[p]) : m; });
const LABEL = {
  gold: 'Gold', magic: 'Magic', fight: 'Strength', vp: 'Victory point tokens', hammer: 'Worker icons', helmet: 'Soldier icons', key: 'Shadow icons', holy: 'Holy icons',
  citizenCount: 'Citizens', monstersCount: 'Monsters', domainCount: 'Domains', monsterPoints: 'Points on monsters', domainPoints: 'Points on domains',
  bossCount: 'Boss icons', lieutenantCount: 'Titan icons', beastCount: 'Beast icons', minionCount: 'Minion icons',
};
const ICON = { gold: 'gold', magic: 'mana', fight: 'fight', vp: 'vp1', hammer: 'hammer', helmet: 'helmet', key: 'key', holy: 'holy', citizenCount: 'citizen', monstersCount: 'monsters', domainCount: 'domain', monsterPoints: 'monsters_points', domainPoints: 'domain_points', bossCount: 'boss', lieutenantCount: 'second', beastCount: 'claw', minionCount: 'minion' };
const ORDER = ['gold', 'fight', 'magic', 'vp', 'hammer', 'helmet', 'key', 'holy', 'citizenCount', 'monstersCount', 'domainCount', 'monsterPoints', 'domainPoints', 'bossCount', 'lieutenantCount', 'beastCount', 'minionCount'];
const duke = d => DUKES[d].name;

// ---------- the game in progress ----------
const D = () => C.draft;
const steps = n => ['story', 'setup', 'play', 'score', 'realm', ...(n < E.LAST ? ['bid', 'law'] : []), 'rewards', ...(n === E.ARRIVES ? ['visit'] : [])];
const lastTable = () => C.games[C.games.length - 1]?.table?.citizens || [];
const save = () => store.save(C);
function begin() {
  const n = st.n + 1;
  C.draft = { n, step: 'story', first: E.firstPlayer(st), regions: E.suggestRegions(st), dukes: [null, null], inputs: [{}, {}], typed: [null, null], fewer: null, most: {}, last: {}, bids: null, law: null, keep: [null, null], acts: [], note: '', fun: null, table: T.deal(C.sets, lastTable()) };
  undeal = null; save(); go('game');
}
const rules = () => E.rulesFor(st, D().n, D().acts);
const total = p => { const d = D(); return d.typed[p] !== null ? d.typed[p] : d.dukes[p] ? E.score(d.dukes[p], d.inputs[p]) : 0; };
const scores = () => [total(0), total(1)];
const winner = () => E.winnerOf(scores(), D().fewer, D().first);
function record() {
  const d = D();
  return { n: d.n, first: d.first, regions: d.regions, dukes: d.dukes, inputs: d.inputs, typed: d.typed, scores: scores(), fewer: d.fewer, winner: winner(), most: d.most, last: d.last, bids: d.bids || [0, 0], law: !!d.law, keep: d.keep, acts: d.acts, note: d.note.trim(), fun: d.fun, table: d.table || null, at: Date.now() };
}
function move(by) {
  const S = steps(D().n), i = S.indexOf(D().step) + by;
  if (i < 0) return go('home');
  D().step = S[i]; bid = null; save(); render(true);
}
function go(v) { view = v; render(true); }

// ---------- screens ----------
const hero = text => `<div class="hero"><img class="logo" src="img/wordmark.webp" alt="Valeria"><div><h1 tabindex="-1">Two Chairs</h1><p>${text}</p></div></div>`;
const oops = () => trouble ? `<p class="warn" role="alert">${esc(trouble)}</p>` : '';
function signin() {
  return `${hero(invite ? 'You’ve been invited to a campaign. Sign in to take your seat.' : 'You’re siblings, and your father has one throne. Play 24 games of Valeria against each other to see who gets it.')}
  <div class="wrap stack"><form class="stack" data-form="login">${oops()}<label for="em">Email<input type="email" id="em" name="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required value="${esc(form.email)}"></label>
  <label for="pw">Password<input type="password" id="pw" name="password" autocomplete="current-password" required></label>
  <label class="tickbox" for="rm"><input type="checkbox" id="rm" ${form.remember ? 'checked' : ''}><span>Remember me</span></label>
  <button class="btn" ${busy ? 'disabled' : ''}>${busy ? 'Signing in…' : 'Sign in'}</button></form>
  <p class="soft">Use your Valeria Score email and password. If you don’t have an account or forgot your password, sort it out in the Valeria Score app, then come back here.</p></div>`;
}
const place = c => c.played >= E.LAST ? 'Finished' : c.playing ? `In the middle of game ${c.played + 1} of 24` : c.played ? `Game ${c.played + 1} of 24 is next` : 'Not started yet';
function lobby() {
  const other = c => c.names[1 - c.seat] || (c.seat ? 'the elder' : 'the younger');
  return `${hero(my ? `Welcome back, ${esc(my)}.` : 'Welcome back.')}<div class="wrap stack">${oops()}
  ${list === null ? (trouble ? '<button class="btn" data-a="reload">Try again</button>' : '<p class="soft">Finding your campaigns…</p>') : `${list.map(c => `<button class="panel camp" data-a="open" data-id="${esc(c.id)}"><h2>You and ${esc(other(c))}</h2><span>${place(c)}</span><small>You’re ${c.seat ? 'the younger' : 'the elder'}${c.waiting ? `. ${esc(other(c)[0].toUpperCase() + other(c).slice(1))} hasn’t joined yet` : ''}</small></button>`).join('')}
  <button class="btn ${list.length ? 'alt' : ''}" data-a="fresh">Start a campaign</button>
  <form class="panel stack" data-form="join"><h2>Join a campaign</h2><label for="jc">Invite code<input type="text" id="jc" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(form.code)}"></label><button class="btn alt" ${busy ? 'disabled' : ''}>Take your seat</button></form>`}
  <button class="link" data-a="logout">Sign out</button></div>`;
}
function fresh() {
  const me = form.me ?? my;
  return `<div class="wrap step stack"><div><h1 tabindex="-1">Start a campaign</h1><p class="soft">One of you starts it, and the other joins with a link.</p></div>${oops()}
  <form class="panel stack" data-form="start"><div><b>Who are you?</b><div class="seg" role="group" aria-label="Who are you?" style="margin-top:8px"><button type="button" class="p0" data-a="seat" data-v="0" aria-pressed="${form.seat === 0}">The elder</button><button type="button" class="p1" data-a="seat" data-v="1" aria-pressed="${form.seat === 1}">The younger</button></div><p class="small" style="margin-top:8px">It only matters to the story.</p></div>
  <label for="na">Your name<input type="text" id="na" maxlength="14" autocomplete="off" value="${esc(me)}"></label><label for="nb">The other player’s name<input type="text" id="nb" maxlength="14" autocomplete="off" value="${esc(form.other)}"></label>
  <button class="btn" ${busy ? 'disabled' : ''}>Begin the campaign</button></form><button class="link" data-a="campaigns">Back</button></div>`;
}
const link = () => `${location.origin}/?join=${store.code()}`;
const seatOpen = () => { const o = 1 - store.seat(); return store.code() ? `<div class="panel stack"><div><h2>Invite ${esc(nm(o))}</h2><p class="soft" style="margin-top:4px">${NN(o)} signs in with their own Valeria Score account, and this campaign opens on their phone too.</p></div><button class="btn alt" data-a="invite">${navigator.share ? 'Send the link' : 'Copy the link'}</button><p class="small">Or they can enter the code <b class="code">${store.code().slice(0, 4)} ${store.code().slice(4)}</b></p></div>` : ''; };

function prepare() {
  return `<div class="wrap step stack"><div><h1 tabindex="-1">Before your first game</h1><p class="soft">You only do this once.</p></div>
  <div class="panel"><ol class="tick"><li><div><b>Put these seven dukes away</b><p class="soft">Take them out of the duke deck. They come to court later, and I’ll tell you when.</p><div class="faces">${E.CHAMPIONS.map(d => `<figure>${img(d)}${esc(duke(d).split(/ the | of |, /)[0])}</figure>`).join('')}</div></div></li>
  <li><div><b>Check the deck</b><p class="soft">You should have 17 dukes left. If you have any others, leave them in the box.</p></div></li>
  <li><div><b>Get out your eight regions</b><p class="soft">These are the only monster stacks you’ll need until the campaign is over.</p><div class="chips lands">${C.map.map(r => `<span class="chip">${sym(r)}${r}</span>`).join('')}</div></div></li>
  <li><div><b>Make room for two courts</b><p class="soft">You’ll each keep a pile of the dukes you win. Those piles stay with you all campaign.</p></div></li></ol></div>
  <div class="panel"><h2>How you win the throne</h2><p class="soft" style="margin-top:8px">After game 24, whoever leads two of these three rules Valeria.</p><ul class="dots stack" style="gap:8px;margin-top:12px"><li><b>The Crown:</b> win games.</li><li><b>The Court:</b> win dukes. You bid for one in secret after every game.</li><li><b>The Realm:</b> slay the most monsters in a region to mark it. Six marks settle it for good.</li></ul></div>
  <div class="act"><button class="btn" data-a="prepared">Ready for game 1</button></div></div>`;
}

// ---------- expansions: chosen once, before game 1 ----------
const about = x => x.about || [x.regions.length ? plural(x.regions.length, 'region') : '', { flames: '8 citizens', shadowvale: '10 citizens', peasants: '2 citizens' }[Object.keys(T.EXPANSIONS).find(k => T.EXPANSIONS[k] === x)] || ''].filter(Boolean).join(', ');
const thumb = x => x.art ? `<img class="art" src="img/${x.art}.webp" alt="">` : `<span class="art land">${sym(x.regions[0])}</span>`;
function choose() {
  if (!C.map) C.map = T.drawMap(C.sets);
  const X = T.EXPANSIONS, box = (title, ks) => `<h2>${title}</h2><div class="xps">${ks.map(k => `<button class="xp" data-a="set" data-k="${k}" aria-pressed="${C.sets.includes(k)}">${thumb(X[k])}<span><b>${esc(X[k].name)}</b><small>${esc(about(X[k]))}</small></span><i aria-hidden="true"></i></button>`).join('')}</div>`;
  const spare = T.regionPool(C.sets).length > T.MAP;
  return `<div class="wrap step stack"><div><h1 tabindex="-1">Choose your expansions</h1><p class="soft">Whatever you pick is in all 24 games. You can’t change it once the campaign starts.</p></div>
  <div class="panel stack">${box('Lands and people', ['flames', 'shadowvale', 'peasants'])}${box('Monster packs', ['samurai', 'temple', 'kaharian', 'gnolls'])}${box('Extra pieces', ['agents', 'relics', 'tower', 'margrave'])}</div>
  <div class="panel"><h2>Your map</h2><p class="soft" style="margin-top:4px">${spare ? 'You’ll fight over these eight regions all campaign. Tap one to swap it.' : 'You’ll fight over the base game’s eight regions all campaign.'}</p><div class="chips lands">${C.map.map(r => spare ? `<button class="chip" data-a="land" data-r="${r}" aria-label="Swap ${r}">${sym(r)}${r}</button>` : `<span class="chip">${sym(r)}${r}</span>`).join('')}</div>${spare ? '<button class="link" data-a="redraw" style="margin-top:8px">Draw a different map</button>' : ''}</div>
  <div class="act"><button class="btn" data-a="lock">${C.sets.length ? `Start with ${plural(C.sets.length, 'expansion')}` : 'Start with the base game'}</button></div></div>`;
}
const chosen = () => `<details class="panel"><summary>Your expansions</summary><p class="soft" style="margin-top:10px">${C.sets.length ? 'These are in every game of this campaign.' : 'This campaign uses the base game only.'}</p>${C.sets.length ? `<div class="xps">${C.sets.map(k => `<div class="xp">${thumb(T.EXPANSIONS[k])}<span><b>${esc(T.EXPANSIONS[k].name)}</b><small>${esc(about(T.EXPANSIONS[k]))}</small></span></div>`).join('')}</div>` : ''}</details>`;

const sym = r => `<img class="sym" src="img/r_${r.toLowerCase().replace(/ /g, '_')}.webp" alt="">`;
const bar = (a, b, of) => `<div class="bar"><i class="a" style="width:${a / of * 100}%"></i><i class="b" style="width:${b / of * 100}%"></i></div>`;
function home() {
  const n = st.n + 1, R = E.roads(st), g = E.game(n), d = C.draft;
  const lead = (p, need) => p === null ? 'All square' : `${NN(p)} leads`;
  const road = (icon, name, a, b, of, sub) => `<div class="road">${img(icon)}<div><div class="top"><b class="e">${a}</b><h3>${name}</h3><b class="y">${b}</b></div>${bar(a, b, of)}<p class="small">${sub}</p></div></div>`;
  const s = E.seasonOf(Math.min(n, 24));
  const crownSub = `${lead(R.crown)}. ${n < 19 ? `This season: ${st.season[0]} to ${st.season[1]} in points, for ${plural(s + 1, 'crown')}.` : 'Every win is a crown now, and the last is worth four.'}`;
  const tm = R.total;
  return `<div class="hero short"><button class="menu" data-a="menu">Menu</button><div><h1 tabindex="-1">Two Chairs</h1><p>${st.n ? `${plural(st.n, 'game')} played. ${NN(st.lastWinner)} won the last one.` : 'Nobody has a claim yet.'}</p></div></div>
  <div class="wrap stack">
  <div class="panel next">${img(g.duke, duke(g.duke))}<div><h2>Game ${n}</h2><p class="soft" style="margin-top:4px">${d ? `You’re in the middle of this one.` : `${esc(duke(g.duke))} is coming to court.`}</p></div><button class="btn" data-a="${d ? 'resume' : 'begin'}">${d ? 'Keep going' : `Play game ${n}`}</button></div>
  ${seatOpen()}
  <div class="panel"><div class="vs"><span class="e">${esc(Nm(0))}${store.seat() === 0 ? ' <small>you</small>' : ''}</span><span class="y">${store.seat() === 1 ? '<small>you</small> ' : ''}${esc(Nm(1))}</span></div>
  <div style="margin-top:12px">${road('road-crown', 'The Crown', ...st.crowns, 15, crownSub)}${road('nav-profile', 'The Court', st.court[0].length, st.court[1].length, 23, `${lead(R.court)}. 12 dukes win it.`)}${road('nav-home', 'The Realm', ...R.settled, st.map.length, `${lead(R.realm)}. It’s ${tm[0]} to ${tm[1]} in marks.`)}</div>
  <p class="small">Lead two of these after game 24 to take the throne.</p></div>
  <div class="panel pips">${SEASONS.map((x, i) => `<div style="display:block" class="${i > s ? 'lock' : ''}"><h3>${i > s ? `Season ${i + 1}` : esc(x.name)}</h3><div>${x.games.map(q => { const h = C.games[q.n - 1]; return `<i class="${h ? 'p' + h.winner : q.n === n ? 'now' : ''}" title="Game ${q.n}"></i>`; }).join('')}</div></div>`).join('')}</div>
  <div class="two"><div class="panel"><p class="small">Influence</p><p style="font:400 34px/1.1 var(--serif);margin-top:2px"><span class="e">${st.influence[0]}</span> <span class="small" style="font-size:18px">to</span> <span class="y">${st.influence[1]}</span></p></div><div class="panel"><p class="small">Extra resources next game</p><p style="margin-top:4px">${st.help ? `${NN(st.help > 0 ? 1 : 0)} gets <b>${Math.abs(st.help)}</b>` : 'Nobody'}</p></div></div>
  ${st.laws.length ? `<div class="panel"><h2>Laws</h2><div style="margin-top:6px">${st.laws.map(lawText).join('')}</div></div>` : ''}
  ${st.court[0].length + st.court[1].length ? `<details class="panel"><summary>Your courts</summary>${[0, 1].map(p => `<h3 class="${p ? 'y' : 'e'}" style="margin-top:14px">${esc(Nm(p))}</h3>${st.court[p].length ? `<div class="faces">${st.court[p].map(x => `<figure>${img(x)}${esc(duke(x).replace(/^(Sir|High Priestess) /, '').split(/ the | of |, /)[0])}</figure>`).join('')}</div>` : '<p class="soft">No dukes yet.</p>'}`).join('')}</details>` : ''}
  ${st.turncoat === null ? '' : `<div class="panel won">${img(E.TURNCOAT, duke(E.TURNCOAT))}<div><h2>The Conspirator</h2><p class="soft" style="margin-top:8px">Tsoukalos is on ${N(st.turncoat)}’s side. ${NN(st.turncoat)} can play this duke in any game, and then Tsoukalos joins ${N(1 - st.turncoat)}.</p></div></div>`}
  <details class="panel"><summary>The map</summary>${regions()}</details>
  ${chosen()}
  ${st.keep[0].length ? `<details class="panel"><summary>Keepsakes</summary>${[0, 1].map(p => st.keep[p].map(k => `<div class="law"><b>${N(p)}: ${esc(E.KEEPSAKES[k].name)}</b><span class="soft">${esc(E.KEEPSAKES[k].text)}</span></div>`).join('')).join('')}</details>` : ''}
  ${C.games.length ? `<details class="panel"><summary>Games so far</summary><ol class="hist">${[...C.games].reverse().map(h => `<li><b>${h.n}</b><span>${esc(E.game(h.n).name)}${h.note ? `<br><span class="soft">${esc(h.note)}</span>` : ''}</span><span class="sc"><span class="e">${h.scores[0]}</span> – <span class="y">${h.scores[1]}</span></span></li>`).join('')}</ol></details>` : ''}
  <p class="small" id="sync">${syncText()}</p></div>`;
}
const syncText = () => ({ connecting: 'Checking for changes…', saving: 'Saving…', saved: store.code() ? 'Saved to your account.' : 'Saved to both your accounts.', offline: 'You’re offline. This phone is keeping everything, and will save it when you’re back.' })[store.sync.state];
const lawText = r => { const g = E.RULES[r]; return `<div class="law"><b>${esc(g.name)}</b><span class="soft">${esc(st.n >= 18 && g.late ? g.late : g.text)}</span></div>`; };
const regions = () => `<div class="regs" style="margin-top:10px">${st.map.map(r => { const o = st.settled[r], dots = p => Array.from({ length: E.SETTLE }, (_, i) => `<i class="${i < st.marks[r][p] ? 'on' : ''}"></i>`).join(''); return `<div class="reg"><div class="t"><span>${sym(r)}${r}</span>${o !== undefined ? `<span class="${o ? 'y' : 'e'}">${esc(Nm(o))}</span>` : ''}</div><div class="d"><span class="a" aria-label="${esc(Nm(0))} ${st.marks[r][0]} of 6">${dots(0)}</span><span class="b" aria-label="${esc(Nm(1))} ${st.marks[r][1]} of 6">${dots(1)}</span></div></div>`; }).join('')}</div>`;

const TITLES = { story: 'The story', setup: 'Set up', play: 'Play', score: 'Score', realm: 'Regions', bid: 'The bid', law: 'The law', rewards: 'What you get', visit: 'A visitor' };
function game() {
  const d = D(), S = steps(d.n), i = S.indexOf(d.step);
  return `<div class="bar-top"><div><div class="row"><button data-a="back">Back</button><b>Game ${d.n}: ${TITLES[d.step]}</b><button data-a="home">Home</button></div><div class="prog">${S.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div></div></div>${SCREENS[d.step](d, E.game(d.n))}`;
}
const next = (label, ok = true, why = '') => `<div class="act"><button class="btn" data-a="next" ${ok ? '' : 'disabled'}>${ok ? label : why}</button></div>`;

const SCREENS = {
  story(d, g) {
    const line = st.lastWinner === null ? null : st.lastWinner === 0 ? g.elder : g.younger, opens = d.n % 6 === 1, s = SEASONS[g.season];
    return `<div class="scene"><img class="bg" src="img/${g.duke}.webp" alt=""><img class="fg" src="img/${g.duke}.webp" alt="${esc(duke(g.duke))}"></div><div class="wrap"><h1 tabindex="-1" style="font-size:22px;margin-bottom:16px" class="soft">Read this aloud</h1>
    ${opens ? `<div class="season-in" style="margin-bottom:22px"><p class="small" style="margin:0;color:var(--soft)">Season ${g.season + 1}</p><h2 style="font-size:30px">${esc(s.name)}</h2><p>${tell(s.intro)}</p></div>` : ''}
    <p class="read">${tell(g.scene)}</p>${line ? `<p class="read turn">${tell(line)}</p>` : ''}${next('Set up the game')}</div>`;
  },
  setup(d, g) {
    d.table = T.fix(d.table, C.sets, lastTable());
    const n = d.n, help = E.extraHelp(st), R = rules(), L = [];
    const flip = n === 1;
    L.push(flip ? `<b>Who goes first?</b>${d.first === null ? '<p class="soft">Toss for it.</p><button class="btn alt" data-a="flip" style="margin-top:10px">Flip a coin</button>' : `<p>${NN(d.first)} goes first.</p><button class="link" data-a="flip">Flip again</button>`}` : `<b>${esc(Nm(d.first))} goes first</b><p class="soft">${n === E.LAST ? 'Whoever lost the last game starts this one.' : 'You take turns going first.'}</p>`);
    if (n === E.LAST) L.push(`<b>Change the laws</b><p class="soft">You can each strike down one law or bring one back. ${NN(d.first)} chooses first. Only three can stand, so a fourth pushes out the oldest.</p>${[d.first, 1 - d.first].map((p, i) => acts(d, p, i)).join('')}`);
    L.push(`<b>Lay out five regions</b><p class="soft">${Object.keys(st.settled).length > 3 ? 'Some of these are settled already, so they won’t earn marks.' : 'I’ve picked ones that still need settling.'} Tap to change them.</p><div class="chips">${st.map.map(r => `<button class="chip" data-a="region" data-r="${r}" aria-pressed="${d.regions.includes(r)}">${sym(r)}<span>${r}<small>${r in st.settled ? `Settled by ${esc(nm(st.settled[r]))}` : `${st.marks[r][0]} to ${st.marks[r][1]}`}</small></span></button>`).join('')}</div>`);
    L.push(dealt(d));
    for (const k of ['agents', 'tower', 'margrave']) if (C.sets.includes(k)) L.push(extra(k));
    if (n < E.LAST) L.push(`<b>Set ${esc(duke(g.duke))} aside</b><p class="soft">${E.CHAMPIONS.includes(g.duke) ? 'This is one of the dukes you put away.' : 'Take this duke out of the deck.'} Nobody can play this duke tonight. You’ll bid for it after the game.</p>`);
    const pick = d.first === null ? null : E.firstPick(st, d.first);
    if (n < 19) {
      const own = [0, 1].filter(p => E.dukeChoices(st, p).court.length);
      L.push(`<b>Choose your dukes</b><p class="soft">Shuffle the deck and draw four. ${pick === null ? 'After the coin flip, whoever goes second' : NN(pick)} secretly keeps one and passes three. ${pick === null ? 'The other player' : NN(1 - pick)} keeps one. Put the last two back.</p>${own.length ? `<p class="soft">${own.map(NN).join(' and ')} can play a duke from ${own.length > 1 ? 'their own court' : 'their court'} instead, once this season. Say so before anyone draws.</p>` : ''}${R.includes('faces') ? '<p>With Two Faces, keep passing until you each have two.</p>' : ''}`);
    } else {
      L.push(`<b>Choose your dukes</b><p class="soft">Each of you secretly picks a duke from your own court. Use each one once this season before you use any again.</p>${[0, 1].map(p => { const c = E.dukeChoices(st, p); return c.note === 'borrow' ? `<p>${NN(p)} has no court, and borrows a duke that ${N(1 - p)} isn’t playing.</p>` : `<p class="small">${NN(p)}: ${c.court.map(x => esc(duke(x))).join(', ')}.${c.note === 'again' ? ' The spyglass lets you repeat one this season.' : ''}</p>`; }).join('')}${R.includes('faces') ? '<p>With Two Faces, take two each. You’ll discard one when the first stack runs out.</p>' : ''}`);
    }
    if (st.turncoat !== null) {
      const p = st.turncoat, open = R.includes('open');
      L.push(`<b>${esc(Nm(p))} has the Conspirator</b><p class="soft">${NN(p)} can play Tsoukalos tonight instead of their other duke. ${open ? 'With Open Court, say so out loud.' : `${R.includes('faces') ? 'After discarding a duke for Two Faces, secretly' : 'Secretly'} write down which one you’re playing, and fold the paper. Do this every game, so nobody can tell.`}</p><p class="soft">Tsoukalos scores ${CONSPIRATOR.pays}.</p>`);
    }
    if (C.sets.includes('relics')) L.push(extra('relics'));
    L.push(`<b>Take your starting resources</b><p class="soft">2 gold and 1 magic each, plus:</p><div class="two" style="margin-top:8px">${[0, 1].map(p => { const x = [...(help[p] ? [`${help[p]} of your choice`] : []), ...st.keep[p].map(k => E.KEEPSAKES[k].start).filter(Boolean)]; return `<div><b class="${p ? 'y' : 'e'}">${esc(Nm(p))}</b>${x.length ? x.map(y => `<br>${y}`).join('') : '<br><span class="small">Nothing extra</span>'}</div>`; }).join('')}</div>`);
    const ap = [0, 1].filter(p => st.keep[p].includes('apron')); if (ap.length) L.push(`<b>Name a citizen</b><p class="soft">The cook’s apron: ${ap.map(NN).join(' and ')} each pick a citizen to buy for 1 less gold, once.</p>`);
    if (R.includes('muster') && d.first !== null) L.push(`<b>Recruit for free</b><p class="soft">Muster: ${NN(1 - d.first)} picks first, then ${N(d.first)}. ${T.recruits(d.table).length ? `Tonight you can take ${T.recruits(d.table).map(esc).join(', ').replace(/, ([^,]*)$/, ' or $1')}.` : 'Nobody on the table costs 2 or less, so swap one in above.'}</p>`);
    if (R.includes('wanted')) L.push('<b>Place the bounties</b><p class="soft">Wanted: put 2 victory points on each of the two top monsters that cost the most.</p>');
    if (R.includes('duel')) L.push('<b>Write your secret pick</b><p class="soft">The Duel: each write down citizens, monsters, or domains. Keep it hidden until the end.</p>');
    if (R.includes('open')) L.push('<b>Turn your dukes face up</b><p class="soft">Open Court: both dukes are played in the open.</p>');
    const ok = d.first !== null && d.regions.length === 5;
    return `<div class="wrap step"><h1 tabindex="-1">Set the table</h1><p>Set up a normal two-player game, with these changes.</p><div class="panel" style="margin-top:18px"><ol class="tick">${L.map(x => `<li><div>${x}</div></li>`).join('')}</ol></div>${next('Start playing', ok, d.first === null ? 'Flip the coin first' : `Pick five regions (${d.regions.length} so far)`)}</div>`;
  },
  play(d, g) {
    const R = rules(), laws = R.slice(0, -1), late = d.n >= 19;
    return `<div class="wrap step stack"><h1 tabindex="-1">Tonight’s rules</h1><div class="rule" style="margin:0"><h2>${esc(g.name)}</h2><p>${esc(g.text)}</p><ul>${g.how.map(h => `<li>${esc(h)}</li>`).join('')}</ul>${g.double ? '<span class="dbl">This game is worth 2 season points</span>' : d.n === E.LAST ? '<span class="dbl">This game is worth 4 crowns, and region marks count double</span>' : ''}</div>
    ${laws.length ? `<div class="panel"><h2>Laws in force</h2>${laws.map(r => { const x = E.RULES[r]; return `<div class="law"><b>${esc(x.name)}</b><span class="soft">${esc(late && x.late ? x.late : x.text)}</span></div>`; }).join('')}</div>` : ''}
    <div class="panel"><ul class="dots stack" style="gap:9px"><li>${NN(d.first)} goes first.</li><li>The game ends when all the monsters are slain, all the domains are built, or <b>${E.endStacks(R) === 3 ? 'three' : 'four'} stacks</b> are exhausted. Then finish the round.</li><li>Keep your slain monsters sorted by region. You’ll compare them afterward.</li>${[0, 1].filter(p => st.keep[p].includes('key')).map(p => `<li>${NN(p)} can use the mason’s key once, to ignore one missing role icon when building.</li>`).join('')}</ul></div>${next('The game’s over. Score it')}</div>`;
  },
  score(d) {
    const s = scores(), both = d.dukes[0] && d.dukes[1], tie = both && s[0] === s[1], zero = both && s[0] + s[1] === 0;
    return `<div class="wrap step"><h1 tabindex="-1">Score the game</h1><p>Tap the duke you each played, then count what that duke scores.</p>${rules().includes('duel') ? '<p>Reveal your Duel picks first, and take any points as tokens.</p>' : ''}${st.turncoat !== null && !rules().includes('open') ? `<p>Unfold ${N(st.turncoat)}’s paper to see if it was Tsoukalos.</p>` : ''}<div class="cols stack" style="margin-top:18px">${[0, 1].map(p => side(d, p)).join('')}</div><div id="tie">${tieBox(d, tie && !zero)}</div>${next(...scoreNext())}</div>`;
  },
  realm(d) {
    const last = rules().includes('conquest'), open = d.regions.filter(r => !(r in st.settled)), shut = d.regions.filter(r => r in st.settled);
    const seg = (r, f) => `<div class="seg">${[0, -1, 1].map(p => `<button class="${p < 0 ? '' : 'p' + p}" data-a="mark" data-f="${f}" data-r="${r}" data-p="${p}" aria-pressed="${d[f][r] === p}">${p < 0 ? (f === 'most' ? 'Tied or none' : 'Not cleared') : esc(Nm(p))}</button>`).join('')}</div>`;
    const left = open.filter(r => d.most[r] === undefined || (last && d.last[r] === undefined)).length;
    return `<div class="wrap step"><h1 tabindex="-1">Who held each region?</h1><p>Pick whoever slew more monsters there. ${d.n === E.LAST ? 'Tonight, each mark counts double.' : `Six marks settle a region for good.`}</p><div class="stack" style="margin-top:18px">${open.map(r => `<div class="panel"><div style="display:flex;justify-content:space-between;gap:12px"><h3 class="rt">${sym(r)}${r}</h3><span class="small"><span class="e">${st.marks[r][0]}</span> to <span class="y">${st.marks[r][1]}</span></span></div>${seg(r, 'most')}${last ? `<p class="small" style="margin-top:12px">Conquest: who slew the last monster?</p>${seg(r, 'last')}` : ''}</div>`).join('')}${shut.length ? `<p class="small">Already settled: ${shut.map(r => `${r} (${esc(nm(st.settled[r]))})`).join(', ')}.</p>` : ''}</div>${next(d.n < E.LAST ? 'Bid for the duke' : 'See what you get', !left, `${plural(left, 'region')} to go`)}</div>`;
  },
  bid(d, g) {
    const w = winner(), sc = scores(), have = [0, 1].map(p => st.influence[p] + E.earned(sc[p]));
    if (d.bids) {
      const b = E.bidWinner(d.bids, st.court, w), why = { higher: '', fewer: ' You tied, so the duke goes to the smaller court.', loser: ' You tied, and your courts are the same size, so the duke goes to tonight’s loser.' }[b.why];
      return `<div class="wrap step stack"><h1 tabindex="-1">The bids</h1><div class="reveal">${[0, 1].map(p => `<div class="p${p} ${b.p === p ? 'win' : ''}"><p>${esc(Nm(p))}</p><b>${d.bids[p]}</b></div>`).join('')}</div><div class="panel won">${img(g.duke, duke(g.duke))}<div><h2>${esc(duke(g.duke))} joins ${esc(nm(b.p))}</h2><p class="soft" style="margin-top:8px">Put the card in ${esc(nm(b.p))}’s court.${why}</p></div></div><button class="link" data-a="rebid">We made a mistake. Bid again</button>${next(`${esc(Nm(1 - b.p))} chooses the law`)}</div>`;
    }
    bid ??= { phase: 'intro', v: [0, 0] };
    if (bid.phase === 'intro') return `<div class="wrap step stack"><h1 tabindex="-1">Bid for ${esc(duke(g.duke))}</h1><div class="cols stack">${[0, 1].map(p => `<div class="side p${p}"><header><div><h3>${esc(Nm(p))}</h3><p class="small">${st.influence[p]} saved, plus ${E.earned(sc[p])} for scoring ${sc[p]}</p></div><output>${have[p]}</output></header></div>`).join('')}</div>
      <div class="panel won">${img(g.duke, duke(g.duke))}<ul class="dots stack" style="gap:8px"><li>The higher bid pays and wins the duke.</li><li>The other keeps their influence, gains 2 more, and decides if tonight’s rule becomes a law.</li></ul></div><p class="soft">Your bids stay hidden until you’ve both locked in.</p><div class="act"><button class="btn" data-a="bidgo">Start bidding</button></div></div>`;
    const p = bid.phase.endsWith('0') ? 0 : 1;
    if (bid.phase.startsWith('pass')) return `<div class="wrap"><div class="cover"><h1 tabindex="-1">Hand the phone to ${N(p)}</h1><p class="soft">${Nm(1 - p) === nm(1 - p) ? esc(nm(1 - p)) : esc(Nm(1 - p))}, look away.</p><button class="btn p${p}" data-a="bidopen">I’m ${esc(nm(p))}</button></div></div>`;
    return `<div class="wrap"><div class="cover"><h1 tabindex="-1">Your bid, ${N(p)}</h1><p class="soft">You have ${have[p]} influence.</p><div class="num big"><button data-a="bidstep" data-by="-1" aria-label="Less">−</button><input id="bidv" inputmode="numeric" aria-label="Your bid" value="${bid.v[p]}"><button data-a="bidstep" data-by="1" aria-label="More">+</button></div><button class="btn p${p}" data-a="bidlock">Lock it in</button></div></div>`;
  },
  law(d, g) {
    const o = 1 - E.bidWinner(d.bids, st.court, winner()).p, full = st.laws.length >= E.MAX_LAWS;
    return `<div class="wrap step stack"><h1 tabindex="-1">${N(o)}, is this a law?</h1><p class="soft">You didn’t get the duke, so you shape the kingdom. Should tonight’s rule stay for every game from now on?</p><div class="rule" style="margin:0"><h2>${esc(g.name)}</h2><p>${esc(g.text)}</p></div>${full ? `<p class="warn">Three laws already stand. This would replace the oldest, <b>${esc(E.RULES[st.laws[0]].name)}</b>.</p>` : ''}<div class="keep" style="--c:var(--violet-l)"><button data-a="law" data-v="1" aria-pressed="${d.law === true}"><b>Make it a law</b><small>It’s in play every game, until a newer law replaces it.</small></button><button data-a="law" data-v="0" aria-pressed="${d.law === false}"><b>Let it go</b><small>It was only for tonight.</small></button></div>${st.laws.length ? `<div class="panel"><h3>Laws now</h3>${st.laws.map(lawText).join('')}</div>` : ''}${next('See what you get', d.law !== null, 'Choose one')}</div>`;
  },
  rewards(d) {
    const { st: s2, ev } = E.apply(st, record()), w = winner(), end = E.isSeasonEnd(d.n), sc = scores();
    const rows = [[], []], add = (p, v, t) => rows[p].push(`<li><span class="v">${v}</span><span>${t}</span></li>`);
    for (const p of [0, 1]) if (d.n < E.LAST) { const e = E.earned(sc[p]); add(p, '+' + e, `influence for scoring ${sc[p]}`); }
    for (const x of ev) {
      if (x.t === 'points') add(x.p, '+' + x.x, `season ${x.x === 1 ? 'point' : 'points'} for winning. It’s ${x.now[0]} to ${x.now[1]}.`);
      if (x.t === 'season') add(x.p, '+' + x.x, `<b>${x.x === 1 ? 'crown' : 'crowns'} for winning the season</b>`);
      if (x.t === 'crowns') add(x.p, '+' + x.x, x.x === 1 ? 'crown for winning' : 'crowns for winning the last game');
      if (x.t === 'mark') add(x.p, '+' + x.x, `${x.x === 1 ? 'mark' : 'marks'} in ${x.r}${x.why === 'last' ? ', for Conquest' : ''}. That’s ${x.now} of 6.`);
      if (x.t === 'settled') add(x.p, img('nav-home'), `<b>${x.r} is settled.</b> It’s yours for good.`);
      if (x.t === 'duke') { add(x.p, img(x.d), `<b>${esc(duke(x.d))}</b> joins your court`); if (x.x) add(x.p, '−' + x.x, 'influence for your bid'); }
      if (x.t === 'consolation') add(x.p, '+' + x.x, 'influence for losing the bid');
      if (x.t === 'turncoat') add(x.p, img(E.TURNCOAT), '<b>Tsoukalos the Conspirator</b> switches to your side');
      if (x.t === 'law') add(x.p, 'Law', `<b>${esc(E.RULES[x.r].name)}</b> is in play from now on${x.out ? `, and ${esc(E.RULES[x.out].name)} is gone` : ''}`);
    }
    const need = end ? [0, 1].filter(p => !d.keep[p]) : [];
    return `<div class="wrap step stack"><h1 tabindex="-1">${esc(Nm(w))} wins ${d.n === E.LAST ? 'the last game' : `game ${d.n}`}</h1><p style="font:700 40px/1 var(--serif)"><span class="e">${sc[0]}</span> <span class="small" style="font-size:20px">to</span> <span class="y">${sc[1]}</span></p>${sc[0] === sc[1] ? `<p class="soft">${NN(w)} wins the tiebreaker.</p>` : ''}
    <div class="cols stack">${[0, 1].map(p => `<div class="side p${p}"><h2>${esc(Nm(p))}</h2><ul class="gets">${rows[p].join('') || '<li><span></span><span class="soft">Nothing tonight.</span></li>'}</ul>${d.n < E.LAST ? `<p class="small">${s2.influence[p]} influence in total</p>` : ''}</div>`).join('')}</div>
    ${end ? `<div class="season-in"><h2>Something from the castle</h2><p>The season’s over. You each take one keepsake, and it helps you in every game from now on.</p></div><div class="cols stack">${[0, 1].map(p => `<div class="side p${p}"><h3>${esc(Nm(p))}’s keepsake</h3><div class="keep">${Object.entries(E.KEEPSAKES).filter(([k]) => !st.keep[p].includes(k)).map(([k, v]) => `<button data-a="keep" data-p="${p}" data-k="${k}" aria-pressed="${d.keep[p] === k}"><b>${esc(v.name)}</b><small>${esc(v.text)}</small></button>`).join('')}</div></div>`).join('')}</div>` : ''}
    ${d.n < E.LAST ? `<div class="panel"><h3>Next game</h3><p class="soft" style="margin-top:6px">${s2.help ? `${NN(s2.help > 0 ? 1 : 0)} starts with <b>${plural(Math.abs(s2.help), 'extra resource')}</b> to help catch up.` : 'You’re level, so nobody gets extra resources.'} ${NN(E.firstPlayer(s2))} goes first.</p></div>` : ''}
    <div class="panel"><h3>How was tonight?</h3><div class="stars" role="group" aria-label="Fun from 1 to 5">${[1, 2, 3, 4, 5].map(i => `<button data-a="fun" data-v="${i}" aria-pressed="${d.fun === i}">${i}</button>`).join('')}</div><p class="small" style="margin:6px 0 12px;display:flex;justify-content:space-between"><span>Dull</span><span>Loved it</span></p><label for="note">Something worth remembering<textarea id="note" maxlength="300" placeholder="Optional">${esc(d.note)}</textarea></label></div>
    <div class="act"><button class="btn" data-a="${d.n === E.ARRIVES ? 'next' : 'finish'}" ${need.length ? 'disabled' : ''}>${need.length ? `${esc(need.map(Nm).join(' and '))}: choose a keepsake` : d.n === E.LAST ? 'See who takes the throne' : d.n === E.ARRIVES ? 'Put out the candles' : 'Finish the night'}</button></div></div>`;
  },
  visit() {
    const s2 = E.apply(st, record()).st, p = s2.turncoat, o = 1 - p, r = E.roads(s2), count = q => ['crown', 'court', 'realm'].filter(k => r[k] === q).length, cap = t => t.replace(/^./, c => c.toUpperCase());
    return `<div class="scene"><img class="bg" src="img/${E.TURNCOAT}.webp" alt=""><img class="fg" src="img/${E.TURNCOAT}.webp" alt="${esc(duke(E.TURNCOAT))}"></div><div class="wrap stack"><h1 tabindex="-1" style="font-size:22px" class="soft">Read this aloud</h1>
    <div>${CONSPIRATOR.scene(nm(p), nm(o)).map(t => `<p class="read">${esc(cap(t))}</p>`).join('')}</div>
    <div class="rule" style="margin:0"><h2>The Conspirator</h2><p>Tsoukalos joins ${N(p)}, who ${count(0) === count(1) ? 'lost tonight' : 'is behind'}.</p><ul><li>From the next game on, ${N(p)} can play Tsoukalos instead of their other duke. Use the offer whenever you like.</li><li>After that game, Tsoukalos switches to ${N(o)}’s side, with the same offer. Every time this duke is played, it changes sides.</li><li>You never bid for Tsoukalos, and this duke doesn’t count toward the Court.</li></ul></div>
    <p class="soft">You don’t need the card. Tsoukalos scores ${CONSPIRATOR.pays}.</p><div class="act"><button class="btn" data-a="finish">Finish the night</button></div></div>`;
  },
};

const extra = k => `<div class="exq">${thumb(T.EXPANSIONS[k])}<div><b>${esc(T.EXPANSIONS[k].name)}</b><p class="soft">${esc(T.EXPANSIONS[k].setup)}</p></div></div>`;
function dealt(d) {
  const t = d.table, names = { event: 'event', monster: 'monster', plain: 'plain' };
  return `<b>Put out these citizens</b><p class="soft">Tap one to read it or swap it.</p><div class="deal">${t.citizens.map((c, i) => `<button data-a="slot" data-i="${i}" aria-label="${T.SLOTS[i]}: ${esc(c)}. Read or swap"><img src="img/${T.art(c)}.webp" alt=""><span>${esc(c)}</span></button>`).join('')}<div class="again"><button class="btn alt" data-a="deal">Deal again</button>${undeal ? '<button class="link" data-a="undeal">Undo</button>' : ''}</div></div></div></li><li><div><b>Make the exhaustion deck</b><p class="soft">Shuffle together ${T.exhaustion(t).map(x => `${x.count} ${names[x.k]} ${x.count > 1 ? 'cards' : 'card'}`).join(', ').replace(/, ([^,]*)$/, ' and $1')}. ${T.exhaustion(t).length > 1 || !t.ex[2] ? 'Draw each kind at random.' : ''}</p><div class="ex">${T.exhaustion(t).map(x => `<figure><img src="img/x_${x.k}.webp" alt=""><b>×${x.count}</b></figure>`).join('')}</div>`;
}
function pickCitizen(i) {
  const now = D().table.citizens[i], L = T.choices(C.sets, i);
  show(`<button class="x" data-a="close">Close</button><h2>Number ${T.SLOTS[i].replace('/', ' and ')} citizens</h2><p class="soft">${L.length > 1 ? 'Tap the one you want.' : 'This is the only one in your campaign.'}</p><div class="grid">${L.map(c => `<button class="card tall" data-a="slotpick" data-i="${i}" data-c="${esc(c.name)}" aria-pressed="${c.name === now}"><img src="img/${T.art(c.name)}.webp" alt=""><span>${esc(c.name)}<small>${c.set ? esc(T.EXPANSIONS[c.set].name) : 'Base game'}</small></span></button>`).join('')}</div>`);
}
function acts(d, p, i) {
  const before = E.applyActs(st.laws, st.oldLaws, d.acts.slice(0, i)), a = d.acts[i] || null, ready2 = i === 0 || d.acts[0];
  if (!ready2) return '';
  const b = (type, rule, label) => `<button data-a="act" data-i="${i}" data-t="${type}" data-k="${rule}" aria-pressed="${!!a && a.type === type && (a.rule || '') === rule}"><b>${label}</b></button>`;
  return `<details ${a ? '' : 'open'} style="margin-top:8px"><summary style="font-size:18px">${esc(Nm(p))}${a ? `: ${a.type === 'none' ? 'no change' : (a.type === 'strike' ? 'strikes ' : 'revives ') + esc(E.RULES[a.rule].name)}` : ' chooses'}</summary><div class="keep" style="--c:var(--p${p})">${b('none', '', 'Leave the laws alone')}${before.laws.map(r => b('strike', r, `Strike down ${esc(E.RULES[r].name)}`)).join('')}${before.oldLaws.map(r => b('revive', r, `Bring back ${esc(E.RULES[r].name)}`)).join('')}</div></details>`;
}

const numRow = (p, k, v, sub) => `<li>${img('i_' + ICON[k])}<span class="n">${LABEL[k]}<small>${sub}</small></span><span class="num"><button data-a="bump" data-p="${p}" data-k="${k}" data-by="-1" aria-label="Fewer ${LABEL[k]}">−</button><input inputmode="numeric" id="v${p}-${k}" data-p="${p}" data-k="${k}" aria-label="${esc(Nm(p))}: ${LABEL[k]}" value="${v || 0}"><button data-a="bump" data-p="${p}" data-k="${k}" data-by="1" aria-label="More ${LABEL[k]}">+</button></span></li>`;
function resourceHint(s, k) {
  const same = E.RESOURCES.filter(x => s[x] === s[k]);
  return same.length === 3 ? `All resources ÷ ${s[k]}` : same.length === 1 && s[k] === 1 ? '1 point each' : `${same.map(x => LABEL[x]).join(' and ').replace(/ and (.)/, (m, c) => ' and ' + c.toLowerCase())} ÷ ${s[k]}`;
}
function side(d, p) {
  const k = d.dukes[p]; let body = '';
  if (k) {
    const s = DUKES[k].scores;
    body = d.typed[p] !== null
      ? `<ul class="lines"><li>${img('i_vp1')}<span class="n">Final score</span><span class="num"><button data-a="bump" data-p="${p}" data-k="typed" data-by="-1" aria-label="Lower">−</button><input inputmode="numeric" id="v${p}-typed" data-p="${p}" data-k="typed" aria-label="${esc(Nm(p))}: final score" value="${d.typed[p]}"><button data-a="bump" data-p="${p}" data-k="typed" data-by="1" aria-label="Higher">+</button></span></li></ul><button class="link" data-a="typed" data-p="${p}">Count it up instead</button>`
      : `<ul class="lines">${ORDER.filter(x => s[x]).map(x => numRow(p, x, d.inputs[p][x], E.RESOURCES.includes(x) ? resourceHint(s, x) : x === 'vp' || x.endsWith('Points') ? 'Add them up' : `${s[x]} ${s[x] === 1 ? 'point' : 'points'} each`)).join('')}</ul><button class="link" data-a="typed" data-p="${p}">Just enter the final score</button>`;
  }
  return `<section class="side p${p}"><header><h2>${esc(Nm(p))}</h2><output id="t${p}">${total(p)}</output></header><button class="pick ${k ? '' : 'none'}" data-a="pick" data-p="${p}">${k ? img(k) + `<span>${esc(duke(k))}<small>Change duke</small></span>` : 'Which duke did you play?'}</button>${body}</section>`;
}
const tieBox = (d, tie) => !tie ? '' : `<div class="panel" style="margin-top:16px"><h3>It’s a tie. Who has fewer cards in front of them?</h3><div class="seg">${[0, 'tie', 1].map(v => `<button class="${v === 'tie' ? '' : 'p' + v}" data-a="fewer" data-v="${v}" aria-pressed="${d.fewer === v}">${v === 'tie' ? 'The same' : esc(Nm(v))}</button>`).join('')}</div>${d.fewer === 'tie' ? `<p class="soft" style="margin-top:10px">Then whoever went second wins: ${NN(1 - d.first)}.</p>` : ''}</div>`;
function scoreNext() {
  const d = D(), s = scores();
  if (!d.dukes[0] || !d.dukes[1]) return ['', false, 'Choose both dukes'];
  if (s[0] + s[1] === 0) return ['', false, 'Enter your scores'];
  if (s[0] === s[1] && d.fewer === null) return ['', false, 'Settle the tie'];
  return [`${esc(Nm(winner()))} wins. Mark the regions`, true];
}
function refreshScore() { // numbers changed: update in place, never rebuild a field being typed in
  const s = scores(), d = D(); for (const p of [0, 1]) $('#t' + p).textContent = s[p];
  if (s[0] !== s[1]) d.fewer = null;
  $('#tie').innerHTML = tieBox(d, d.dukes[0] && d.dukes[1] && s[0] === s[1] && s[0] > 0); $('.act').outerHTML = next(...scoreNext());
}

const ENDINGS = {
  heir: ['The Rightful Heir', w => l => `The bells start before dawn. The dukes kneel, the crowd shouts one name, and for once nobody argues. ${w} walks past two small chairs, stops, and moves one of them closer to the throne.`, w => l => `${l} doesn’t stay for the feast. The wild country needs someone who knows every road in it. A letter comes with the first snow, and every winter after that. It always starts with a complaint about the weather and ends with half a joke, so ${w} has to write back for the rest.`, 'Keep your favorite law in every game of Valeria you play from now on.'],
  conqueror: ['The Conqueror', w => l => `${w} wins it the hard way: every village, every road, every beast. When the crown goes on, there’s still mud on the boots under the robe. The people love that part.`, w => l => `The dukes have already sworn themselves to ${l}, which should have been a problem. Instead, ${l} speaks for them, and becomes the only person in Valeria who can tell ${w} no. It happens about twice a week. The kingdom is better for it.`, 'In later games, the campaign winner picks the five regions.'],
  quiet: ['The Quiet Victory', w => l => `The crowds still cheer louder for ${l}. They always did. But the dukes are standing behind ${w}, and so is the land, and one evening everyone simply notices that it’s been decided.`, w => l => `${l} takes the bow anyway, twice, and ${w} lets them have it. Later, when the hall is empty, they fit two halves of a wooden crown together on the table. It still doesn’t close properly. Neither of them says whose fault that was.`, 'In later games, the campaign winner looks at one extra duke.'],
  empty: ['The Empty Chair', w => l => `There was never any doubt. The people, the dukes, and the land all choose ${w}, and the crowning takes less time than breakfast.`, w => l => `That night, ${w} sits in the great hall with one chair full and one chair empty, and finds that winning everything is very quiet. In the morning, a rider leaves for ${l} with no orders, just half a wooden crown wrapped in cloth, and three words: Come home. Please.`, 'In later games, the campaign loser always chooses who goes first.'],
};
function end() {
  const e = E.ending(st), [name, a, b, rule] = ENDINGS[e.id], w = Nm(e.winner), l = Nm(1 - e.winner), R = E.roads(st), wn = nm(e.winner), ln = nm(1 - e.winner);
  const fix = f => { const s = f(wn)(ln); return esc(s).replace(/(^|[.!?]\s+)([a-z])/g, (m, x, y) => x + y.toUpperCase()); };
  return `<div class="hero"><button class="menu" data-a="menu">Menu</button><div><h1 tabindex="-1">${esc(w)} takes the throne</h1><p style="font-size:20px">${name}</p></div></div><div class="wrap stack end"><div><p class="read">${fix(a)}</p><p class="read">${fix(b)}</p></div>
  <div class="panel"><h2>The final count</h2><div class="vs" style="margin-top:14px"><span class="e">${esc(Nm(0))}</span><span class="y">${esc(Nm(1))}</span></div>${[['road-crown', 'The Crown', st.crowns, 15, 'crown'], ['nav-profile', 'The Court', st.court.map(c => c.length), 23, 'court'], ['nav-home', 'The Realm', R.settled, 8, 'realm']].map(([i, t, v, of, k]) => `<div class="road">${img(i)}<div><div class="top"><b class="e">${v[0]}</b><h3>${t}</h3><b class="y">${v[1]}</b></div>${bar(v[0], v[1], of)}<p class="small" style="font-size:14px">${NN(R[k])} took it${k === 'realm' && v[0] === v[1] ? (R.total[0] === R.total[1] ? ', as the winner of the last game' : `, ${R.total[0]} to ${R.total[1]} in marks`) : ''}.</p></div></div>`).join('')}<p class="small" style="font-size:14px;margin-top:10px">Games won: ${st.wins[0]} to ${st.wins[1]}.</p></div>
  <div class="rule" style="margin:0"><h2>From now on</h2><p>${rule}</p></div>
  <details class="panel"><summary>All 24 games</summary><ol class="hist">${C.games.map(h => `<li><b>${h.n}</b><span>${esc(E.game(h.n).name)}${h.note ? `<br><span class="soft">${esc(h.note)}</span>` : ''}</span><span class="sc"><span class="e">${h.scores[0]}</span> – <span class="y">${h.scores[1]}</span></span></li>`).join('')}</ol></details></div>`;
}

function render(top = false) {
  let h;
  if (!auth.user()) h = signin(); else if (!C) h = view === 'fresh' ? fresh() : lobby(); else if (!C.locked) h = choose(); else if (!C.prepared) h = prepare(); else if (st.over) h = end(); else if (view === 'game' && C.draft) h = game(); else { view = 'home'; h = home(); }
  const open = top ? [] : [...app.querySelectorAll('details')].map(x => x.open), y = scrollY;
  app.innerHTML = h;
  if (top) { $('#toast').classList.remove('on'); scrollTo(0, 0); app.querySelector('h1[tabindex]')?.focus({ preventScroll: true }); }
  else { const D2 = [...app.querySelectorAll('details')]; if (D2.length === open.length && view === 'home') D2.forEach((x, i) => { x.open = open[i]; }); scrollTo(0, y); }
}

// ---------- dialogs ----------
function show(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2600); }
function pickDuke(p) {
  const c = E.dukeChoices(st, p), d = D(), other = d.dukes[1 - p];
  const cards = list => `<div class="grid">${list.filter(x => x !== other).sort((a, b) => duke(a).localeCompare(duke(b))).map(x => `<button class="card" data-a="picked" data-p="${p}" data-d="${x}" aria-pressed="${d.dukes[p] === x}">${img(x)}<span>${esc(duke(x))}</span></button>`).join('')}</div>`;
  show(`<button class="x" data-a="close">Close</button><h2>${esc(Nm(p))}’s duke</h2>${c.court.length ? `<p class="soft">${c.borrow ? 'Borrowed for tonight' : d.n < 19 ? 'From your court, once this season' : 'From your court'}</p>${cards(c.court)}` : ''}${c.deck.length ? `${c.court.length ? '<p class="soft" style="margin-top:18px">From the deck</p>' : ''}${cards(c.deck)}` : ''}${st.turncoat === p ? `<p class="soft" style="margin-top:18px">The Conspirator, who then joins ${N(1 - p)}</p>${cards([E.TURNCOAT])}` : ''}`);
}
const code = () => btoa(unescape(encodeURIComponent(JSON.stringify(C))));
function menu() {
  show(`<button class="x" data-a="close">Close</button><h2>Menu</h2><form data-form="names" class="stack" style="margin-top:12px;clear:both"><div class="two"><label for="ma"><span class="e">The elder</span><input type="text" id="ma" maxlength="14" autocomplete="off" value="${esc(C.names[0])}"></label><label for="mb"><span class="y">The younger</span><input type="text" id="mb" maxlength="14" autocomplete="off" value="${esc(C.names[1])}"></label></div><button class="btn alt">Save names</button></form>
  <div class="stack" style="gap:2px;margin-top:14px">${C.games.length ? `<button class="link" data-a="reopen">Fix something in game ${st.n}</button>` : ''}<button class="link" data-a="backup">Copy a backup</button><button class="link" data-a="restore">Restore from a backup</button><button class="link" data-a="campaigns">All your campaigns</button><button class="link" data-a="logout">Sign out</button></div>`);
}
const ask = (title, text, yes, act) => show(`<h2>${title}</h2><p class="soft">${text}</p><div class="two" style="margin-top:18px"><button class="btn alt" data-a="close">Cancel</button><button class="btn" data-a="${act}">${yes}</button></div>`);

// ---------- actions ----------
const clean = v => Math.max(0, Math.min(999, parseInt(String(v).replace(/\D/g, ''), 10) || 0));
const have = p => st.influence[p] + E.earned(total(p));
function setNum(p, k, v) { const d = D(); if (k === 'typed') d.typed[p] = v; else d.inputs[p][k] = v; refreshScore(); save(); }
const A = {
  prepared() { C.prepared = true; save(); go('home'); }, begin, resume() { go('game'); }, home() { go('home'); }, menu,
  back() { if (D().step === 'bid' && bid && bid.phase !== 'intro') { bid = null; return render(true); } move(-1); }, next() { move(1); },
  flip() { D().first = Math.random() < .5 ? 0 : 1; save(); render(); },
  region(b) { const d = D(), r = b.dataset.r; if (d.regions.includes(r)) d.regions = d.regions.filter(x => x !== r); else if (d.regions.length < 5) d.regions = [...d.regions, r].sort(); else return toast('Take one out first. You need five.'); delete d.most[r]; delete d.last[r]; save(); render(); },
  slot(b) { pickCitizen(+b.dataset.i); },
  slotpick(b) { const d = D(); if (d.table.citizens[+b.dataset.i] !== b.dataset.c) { undeal = d.table; d.table = T.swap(d.table, +b.dataset.i, b.dataset.c); save(); } dlg.close(); render(); },
  deal() { undeal = D().table; D().table = T.deal(C.sets, undeal.citizens); save(); render(); },
  undeal() { D().table = undeal; undeal = null; save(); render(); },
  set(b) { const k = b.dataset.k; C.sets = T.known(C.sets.includes(k) ? C.sets.filter(x => x !== k) : [...C.sets, k]); if (T.EXPANSIONS[k].regions.length) C.map = T.drawMap(C.sets); save(); render(); app.querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true }); },
  land(b) { const free = T.regionPool(C.sets).filter(r => !C.map.includes(r)), n = free[Math.floor(Math.random() * free.length)]; C.map = C.map.map(r => (r === b.dataset.r ? n : r)).sort(); save(); render(); app.querySelector(`[data-r="${n}"]`)?.focus({ preventScroll: true }); },
  redraw() { C.map = T.drawMap(C.sets); save(); render(); },
  lock() { C.locked = true; undeal = null; recalc(); if (D()) { D().regions = E.suggestRegions(st); D().table = null; } save(); go('home'); },
  act(b) { const d = D(), i = +b.dataset.i, a = { type: b.dataset.t }; if (b.dataset.k) a.rule = b.dataset.k; d.acts = i === 0 ? [a] : [d.acts[0], a]; save(); render(); },
  pick(b) { pickDuke(+b.dataset.p); },
  picked(b) { const d = D(), p = +b.dataset.p; d.dukes[p] = b.dataset.d; save(); dlg.close(); render(); },
  bump(b) { const p = +b.dataset.p, k = b.dataset.k, i = $(`#v${p}-${k}`), v = clean(+i.value + +b.dataset.by < 0 ? 0 : +i.value + +b.dataset.by); i.value = v; setNum(p, k, v); },
  typed(b) { const d = D(), p = +b.dataset.p; d.typed[p] = d.typed[p] === null ? total(p) : null; save(); render(); },
  fewer(b) { D().fewer = b.dataset.v === 'tie' ? 'tie' : +b.dataset.v; save(); refreshScore(); },
  mark(b) { D()[b.dataset.f][b.dataset.r] = +b.dataset.p; save(); render(); },
  bidgo() { bid = { phase: 'pass0', v: [0, 0] }; render(true); }, bidopen() { bid.phase = 'enter' + bid.phase.slice(-1); render(true); },
  bidstep(b) { const p = +bid.phase.slice(-1), i = $('#bidv'), v = Math.max(0, Math.min(have(p), clean(i.value) + +b.dataset.by)); i.value = v; bid.v[p] = v; },
  bidlock() { const p = +bid.phase.slice(-1); bid.v[p] = Math.min(have(p), clean($('#bidv').value)); if (p === 0) bid.phase = 'pass1'; else { D().bids = bid.v; D().law = null; bid = null; save(); } render(true); },
  rebid() { D().bids = null; D().law = null; bid = null; save(); render(true); },
  law(b) { D().law = b.dataset.v === '1'; save(); render(); },
  keep(b) { D().keep[+b.dataset.p] = b.dataset.k; save(); render(); },
  fun(b) { D().fun = +b.dataset.v; save(); render(); },
  finish() { C.games.push(record()); C.draft = null; recalc(); save(); go('home'); if (!st.over) toast(`Game ${st.n} is saved.`); },
  reopen() { ask(`Reopen game ${st.n}?`, C.draft ? `This throws away what you’ve entered for game ${st.n + 1}, and takes you back to the scores for game ${st.n}.` : `You’ll go back to its scores, and can change anything after that.`, 'Reopen it', 'reopenyes'); },
  reopenyes() { const g = C.games.pop(); recalc(); C.draft = { ...g, step: 'score', law: g.n < E.LAST ? g.law : null, note: g.note || '' }; if (g.n === E.LAST) C.draft.bids = null; delete C.draft.scores; delete C.draft.winner; delete C.draft.at; save(); dlg.close(); go('game'); },
  async backup() { try { await navigator.clipboard.writeText(code()); dlg.close(); toast('Backup copied. Paste it somewhere safe.'); } catch { show(`<button class="x" data-a="close">Close</button><h2>Copy this backup</h2><textarea id="bk" readonly style="margin-top:12px;min-height:180px">${code()}</textarea>`); $('#bk').select(); } },
  restore() { show(`<button class="x" data-a="close">Close</button><h2>Restore a backup</h2><form data-form="restore" class="stack" style="margin-top:12px"><label for="rs">Paste your backup<textarea id="rs" style="min-height:140px"></textarea></label><button class="btn">Restore it</button></form>`); },
  async campaigns() { if (dlg.open) dlg.close(); store.close(); C = null; bid = null; trouble = ''; view = 'lobby'; recalc(); render(true); await reload(); },
  reload() { trouble = ''; render(); return reload(); },
  fresh() { trouble = ''; view = 'fresh'; render(true); }, seat(b) { form.seat = +b.dataset.v; render(); },
  open(b) { return enter(b.dataset.id); },
  async invite() { const text = `Join our Two Chairs campaign: ${link()}`; if (navigator.share) try { await navigator.share({ title: 'Two Chairs', text }); return; } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(link()); toast('Link copied. Send it to them.'); } catch { show(`<button class="x" data-a="close">Close</button><h2>Copy this link</h2><input type="text" readonly style="margin-top:12px" value="${esc(link())}">`); } },
  async logout() { if (await store.leave()) return out(); ask('Sign out now?', 'Some of this game hasn’t been saved yet, because you’re offline. Signing out loses it.', 'Sign out', 'logoutyes'); },
  async logoutyes() { dlg.close(); await store.leave(true); out(); },
  close() { dlg.close(); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b); else if (e.target === dlg) dlg.close(); });
document.addEventListener('focusin', e => { if (e.target.matches('.num input')) e.target.select(); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.k) { const v = clean(t.value); if (t.value !== '' && t.value !== String(v)) t.value = v; setNum(+t.dataset.p, t.dataset.k, v); }
  else if (t.id === 'note') { D().note = t.value; save(); }
  else if (t.id === 'na') form.me = t.value; else if (t.id === 'nb') form.other = t.value; else if (t.id === 'em') form.email = t.value; else if (t.id === 'jc') form.code = t.value; else if (t.id === 'rm') form.remember = t.checked;
  else if (t.id === 'bidv') { const p = +bid.phase.slice(-1); if (t.value !== '') { const v = Math.min(have(p), clean(t.value)); t.value = v; bid.v[p] = v; } }
});
document.addEventListener('focusout', e => { if (e.target.matches('.num input') && e.target.value === '') e.target.value = 0; });
document.addEventListener('submit', e => {
  e.preventDefault(); const k = e.target.dataset.form, names = (a, b) => { const n = [$(a).value.trim(), $(b).value.trim()]; if (n[0] && n[0].toLowerCase() === n[1].toLowerCase()) { toast('You need two different names.'); return null; } return n; };
  if (busy) return;
  if (k === 'login') { const pw = $('#pw').value; form.email = $('#em').value; form.remember = $('#rm').checked; work(async () => { await auth.login(form.email, pw, form.remember); view = 'lobby'; await arrive(); }); }
  if (k === 'join') work(() => take(form.code));
  if (k === 'start') { const n = names('#na', '#nb'); if (!n) return; work(async () => { const c = await store.create(form.seat, form.seat ? [n[1], n[0]] : n); form.other = ''; form.me = null; await enter(c.id); }); }
  if (k === 'names') { const n = names('#ma', '#mb'); if (!n) return; C.names = n; save(); dlg.close(); render(); }
  if (k === 'restore') { try { const c = JSON.parse(decodeURIComponent(escape(atob($('#rs').value.trim())))); if (!store.valid(c)) throw 0; tidy(c); E.replay(c.games, c.map); c.id = C.id; C = c; recalc(); save(); dlg.close(); go('home'); toast('Your campaign is back.'); } catch { toast('That doesn’t look like a backup from this app.'); } }
});

// ---------- who's playing, and where they are ----------
/** Run something that talks to the server, showing its trouble on the page. */
async function work(f) { busy = true; trouble = ''; render(); try { await f(); } catch (e) { trouble = e instanceof store.Offline ? 'You’re offline, or the server isn’t answering. Try again in a moment.' : e.message; } busy = false; render(!!trouble && !C); }
async function enter(id) { view = 'home'; try { await store.open(id); } catch (e) { C = null; view = 'lobby'; trouble = e instanceof store.Offline ? 'You’re offline, and this phone doesn’t have that campaign yet.' : e.message; recalc(); render(true); await reload(true); } }
async function reload(quiet) { try { const r = await store.list(); list = r.campaigns; my = r.name || ''; } catch (e) { if (!quiet && auth.user()) trouble = 'You’re offline, or the server isn’t answering.'; } if (!C) render(); }
async function take(code) { const c = await store.join(code); form.code = ''; await enter(c.id); toast('You’re in.'); }
/** Signed in: take an invite if there is one, else go back to where they were. */
async function arrive() {
  if (invite) { const code = invite; invite = ''; history.replaceState(null, '', '/'); try { return await take(code); } catch (e) { trouble = e instanceof store.Offline ? 'You’re offline. Open the invite again when you’re back.' : e.message; } render(true); return reload(true); }
  const id = store.last(); if (id) return enter(id);
  await reload(); if (!C && !trouble && list?.length === 1) await enter(list[0].id);
}
function out() { C = null; list = null; my = ''; bid = null; view = 'lobby'; recalc(); if (dlg.open) dlg.close(); render(true); }
store.listen(remote => {
  const first = !C, was = C?.draft?.step + '/' + C?.games.length, a = document.activeElement, at = a?.id && app.contains(a) ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  C = tidy(remote); recalc(); if (view === 'lobby' || view === 'fresh') view = 'home'; if (C.draft?.step !== 'bid') bid = null; undeal = null;
  if (dlg.open && !first && was !== C.draft?.step + '/' + C.games.length) dlg.close(); render(first || was !== C.draft?.step + '/' + C.games.length);
  if (at) { const e = document.getElementById(at.id); if (e) { e.focus({ preventScroll: true }); try { if (at.s !== null) e.setSelectionRange(at.s, at.e); } catch {} } }
}, () => { const s = $('#sync'); if (s) s.textContent = syncText(); }, () => { trouble = 'Sign in again to carry on. Your campaign is saved.'; out(); });
render(true); if (auth.user()) arrive();
