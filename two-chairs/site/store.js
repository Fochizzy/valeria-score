// Saving. Every campaign belongs to the players signed in to it and lives on the server.
// This device keeps a copy, so nothing is lost when the connection drops mid-game.
import * as auth from './auth.js';
import { merge } from './merge.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
export const sync = { state: 'connecting' }; // connecting | saved | saving | offline
let onRemote = () => {}, onState = () => {}, onOut = () => {};
export const listen = (remote, state, out) => { onRemote = remote; onState = state; onOut = out; };
const set = s => { if (sync.state !== s) { sync.state = s; onState(); } };
const copy = x => JSON.parse(JSON.stringify(x));
const box = id => `two-chairs-c-${auth.user()?.id}-${id}`, LAST = () => `two-chairs-last-${auth.user()?.id}`;
const get = k => { try { return JSON.parse(auth.storage().getItem(k)); } catch { return null; } };
const put = (k, v) => { try { v === null ? auth.storage().removeItem(k) : auth.storage().setItem(k, JSON.stringify(v)); } catch {} };

export class Offline extends Error {}
/** Each call is a two_chairs_* function in the database, which checks who is asking. */
async function api(name, args = {}) {
  for (const again of [false, true]) {
    let t, r;
    try { t = await auth.token(again); } catch { throw new Offline(); }
    if (!t) { onOut(); throw new Error('Sign in again to carry on.'); }
    try { r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/two_chairs_${name}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify(args) }); } catch { throw new Offline(); }
    if (r.status === 401 && !again) continue;
    if (r.status === 401) { await auth.logout(); onOut(); throw new Error('Sign in again to carry on.'); }
    if (r.status >= 500 || r.status === 429) throw new Offline();
    const j = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error((r.status === 400 || r.status === 404) && /^PT/.test(j?.code) ? j.message : 'Something went wrong. Try again.'), { status: r.status });
    return j;
  }
}
export const valid = c => !!c && typeof c === 'object' && Array.isArray(c.names) && c.names.length === 2 && Array.isArray(c.games) && c.games.length <= 24;

export const list = () => api('list'); // { name, campaigns }
export const create = (seat, names) => api('create', { p_seat: seat, p_names: names });
export const join = code => api('join', { p_code: code });
export const last = () => get(LAST());

let cur = null, timer = 0, poll = 0, writing = false; // cur: { id, seat, code, rev, base, data, dirty }
const store = () => cur && put(box(cur.id), cur);
export const seat = () => cur?.seat ?? null;
export const code = () => cur?.code || null;

/** Show this device's copy at once, then catch up with the server. */
export async function open(id) {
  close(); put(LAST(), id); cur = get(box(id)); const mine = cur;
  if (cur && valid(cur.data)) { set('connecting'); onRemote(cur.data); } else cur = null;
  try {
    const r = await api('open', { p_id: id }); if (mine !== cur) return;
    if (!cur) { cur = { id, seat: r.seat, code: r.code, rev: r.rev, base: copy(r.data), data: r.data, dirty: false }; store(); onRemote(cur.data); set('saved'); } else take(r);
  } catch (e) { if (mine !== cur) return; if (e instanceof Offline && cur) set('offline'); else { close(); put(LAST(), null); throw e; } }
  poll = setInterval(check, 4000);
}
export function close() { clearInterval(poll); if (cur?.dirty) push(); clearTimeout(timer); cur = null; put(LAST(), null); }
function take(r) {
  cur.seat = r.seat; cur.code = r.code;
  if (r.rev !== cur.rev) { const theirs = r.data; cur.data = cur.dirty ? merge(cur.base, cur.data, theirs) : copy(theirs); cur.base = copy(theirs); cur.rev = r.rev; store(); onRemote(cur.data); }
  if (cur.dirty) push(); else { store(); set('saved'); }
}
export function save(c) { if (!cur) return; cur.data = c; cur.dirty = true; store(); if (sync.state !== 'offline') set('saving'); clearTimeout(timer); timer = setTimeout(push, 500); }
async function push() {
  clearTimeout(timer); const c = cur; if (!c?.dirty || writing) return; writing = true; const sent = copy(c.data); let next = 0;
  try {
    const r = await api('save', { p_id: c.id, p_rev: c.rev, p_data: sent });
    if (r.newer) { writing = false; if (c === cur) take(r.newer); return; }
    c.rev = r.rev; c.base = sent; c.dirty = JSON.stringify(c.data) !== JSON.stringify(sent); put(box(c.id), c);
    if (c === cur) { set(c.dirty ? 'saving' : 'saved'); if (c.dirty) next = 300; }
  } catch (e) { if (c === cur && auth.user()) { set('offline'); next = 5000; } }
  writing = false; if (next) timer = setTimeout(push, next);
}
async function check() {
  const c = cur; if (!c || writing || document.hidden) return; if (c.dirty) { if (sync.state === 'offline') push(); return; }
  try { const r = await api('open', { p_id: c.id, p_rev: c.rev, p_code: c.code || null }); if (c !== cur || c.dirty || writing) return; if (!r) set('saved'); else take(r), onState(); } catch (e) { if (c === cur && e instanceof Offline) set('offline'); }
}
addEventListener('online', () => cur?.dirty ? push() : check()); document.addEventListener('visibilitychange', () => { if (document.hidden) push(); else check(); });

/** Sign out, saving first. False means something is still unsaved. */
export async function leave(force) {
  if (!force) for (let i = 0; cur?.dirty; i++) { if (i > 12) return false; await push(); if (cur?.dirty) await new Promise(r => setTimeout(r, 250)); }
  const id = auth.user()?.id; close();
  try { for (const k of Object.keys(auth.storage())) if (k.startsWith(`two-chairs-c-${id}-`) || k === `two-chairs-last-${id}`) auth.storage().removeItem(k); } catch {}
  await auth.logout(); return true;
}
