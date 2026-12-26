// Two phones can edit one campaign at once. This folds this phone's changes into what the other one saved.
// Key order doesn't count: the database may hand an object back in another order.
const flat = x => JSON.stringify(x, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const same = (a, b) => flat(a) === flat(b);
const obj = x => x && typeof x === 'object';
function fold(base, mine, theirs) {
  if (same(mine, theirs) || same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if (!obj(mine) || !obj(theirs) || Array.isArray(mine) !== Array.isArray(theirs)) return mine;
  if (Array.isArray(mine)) return mine.length === theirs.length ? mine.map((m, i) => fold(base?.[i], m, theirs[i])) : mine;
  const out = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) { const v = fold(base?.[k], mine[k], theirs[k]); if (v !== undefined) out[k] = v; }
  return out;
}
export function merge(base, mine, theirs) {
  const n = c => c?.games?.length ?? 0;
  if (n(theirs) !== n(base)) return theirs; // they finished or reopened a game: go where they are
  if (n(mine) !== n(base)) return mine;
  if ((base?.draft?.n ?? 0) !== (theirs?.draft?.n ?? 0) && theirs?.draft) return theirs;
  // the bid, the table and the regions only make sense whole
  const out = fold(base, mine, theirs), d = out.draft;
  if (d && mine.draft && theirs.draft) for (const k of ['bids', 'table', 'regions', 'acts']) d[k] = same(mine.draft[k], base?.draft?.[k]) ? theirs.draft[k] : mine.draft[k];
  if (d?.dukes?.[0] && d.dukes[0] === d.dukes[1]) { d.dukes = theirs.draft.dukes; d.inputs = theirs.draft.inputs; } // both picked the same duke
  if (!out.locked || !same(mine.map, theirs.map)) { const src = same(mine.map, base?.map) && same(mine.sets, base?.sets) ? theirs : mine; out.sets = src.sets; out.map = src.map; }
  return out;
}
