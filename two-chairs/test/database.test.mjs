// The database's own rules, tried directly: who can read, save, join and delete.
import test from 'node:test'; import assert from 'node:assert/strict'; import { database } from '../e2e/database.mjs';
const id = n => `${n}`.repeat(8) + '-1111-4111-8111-111111111111', P = [1, 2, 3].map(n => ({ id: id(n), name: ['Rowan', 'Ash', 'Stranger'][n - 1] })), [A, B, C] = P.map(p => ({ sub: p.id, role: 'authenticated' }));
const db = await database(P); test.after(() => db.stop()); const ok = async p => { const [s, j] = await p; assert.equal(s, 200, JSON.stringify(j)); return j; }, no = async (p, s) => assert.equal((await p)[0], s);
const make = async (seat = 0, who = A) => ok(db.rpc(who, 'two_chairs_create', { p_seat: seat, p_names: ['  Rowan ', 'Sib'] }));
test('only signed-in accounts get in, and nobody touches the table directly', async () => {
  for (const f of ['list', 'create', 'open', 'save', 'join']) assert.ok([401, 403].includes((await db.rpc(null, 'two_chairs_' + f, { list: {}, create: { p_seat: 0, p_names: ['a', 'b'] }, open: { p_id: id(1) }, save: { p_id: id(1), p_rev: 1, p_data: {} }, join: { p_code: 'ABCDEFGH' } }[f]))[0]));
  await no(db.rpc({ ...A, is_anonymous: true }, 'two_chairs_list', {}), 401); await no(db.rpc({ role: 'authenticated' }, 'two_chairs_list', {}), 401);
  for (const q of ['select id from public.two_chairs_campaigns', 'delete from public.two_chairs_campaigns', "insert into public.two_chairs_campaigns (data) values ('{}')", "update public.two_chairs_campaigns set code = 'x'", 'select private.two_chairs_me()']) for (const w of [null, A]) assert.ok([401, 403].includes((await db.as(w, q))[0]), q);
});
test('joining fills the empty seat once, with the joiner’s own name', async () => {
  for (const seat of [0, 1]) { const c = await make(seat); assert.match(c.code, /^[A-HJ-NP-Z2-9]{8}$/); assert.equal(c.data.names[0], 'Rowan'); assert.equal((await ok(db.rpc(A, 'two_chairs_join', { p_code: c.code }))).code, c.code);
    const j = await ok(db.rpc(B, 'two_chairs_join', { p_code: ` ${c.code.slice(0, 4).toLowerCase()} ${c.code.slice(4)}` })); assert.deepEqual([j.seat, j.code, j.rev, j.data.names[1 - seat]], [1 - seat, null, 2, 'Ash']); await no(db.rpc(C, 'two_chairs_join', { p_code: c.code }), 404); }
  const c = await make(); assert.deepEqual((await Promise.all([B, C].map(w => db.rpc(w, 'two_chairs_join', { p_code: c.code })))).map(r => r[0]).sort(), [200, 404]);
  await no(db.rpc(A, 'two_chairs_join', { p_code: "' or 1=1" }), 400);
});
test('a stranger can’t open, save or see a campaign', async () => { const c = await make(); await no(db.rpc(C, 'two_chairs_open', { p_id: c.id }), 404); await no(db.rpc(C, 'two_chairs_save', { p_id: c.id, p_rev: 1, p_data: c.data }), 404); assert.deepEqual((await ok(db.rpc({ ...C, sub: id(3) }, 'two_chairs_list', {}))).campaigns.filter(x => x.id === c.id), []); });
test('saves build on the latest version only', async () => {
  const c = await make(), z = { ...c.data, z: 1, a: { q: 1, b: 2 } }; assert.equal((await ok(db.rpc(A, 'two_chairs_save', { p_id: c.id, p_rev: 1, p_data: z }))).rev, 2); assert.equal(await ok(db.rpc(A, 'two_chairs_open', { p_id: c.id, p_rev: 2, p_code: c.code })), null);
  const late = await ok(db.rpc(A, 'two_chairs_save', { p_id: c.id, p_rev: 1, p_data: c.data })); assert.equal(late.newer.rev, 2); assert.equal(JSON.stringify(late.newer.data), JSON.stringify(z));
  const race = await Promise.all([1, 2, 3].map(() => ok(db.rpc(A, 'two_chairs_save', { p_id: c.id, p_rev: 2, p_data: z })))); assert.equal(race.filter(r => r.rev).length, 1);
});
test('damaged saves are refused', async () => { const c = await make(), g = c.data; for (const d of [null, 1, 'x', [], {}, { ...g, id: id(9) }, { ...g, names: 'ab' }, { ...g, names: ['a'] }, { ...g, names: [1, 2] }, { ...g, names: ['a', 'b'.repeat(15)] }, { ...g, games: {} }, { ...g, games: Array(25).fill({}) }, { ...g, x: 'y'.repeat(300001) }]) await no(db.rpc(A, 'two_chairs_save', { p_id: c.id, p_rev: 1, p_data: d }), 400); assert.equal((await ok(db.rpc(A, 'two_chairs_open', { p_id: c.id }))).rev, 1); await no(db.rpc(A, 'two_chairs_create', { p_seat: 2, p_names: ['a', 'b'] }), 400); await no(db.rpc(A, 'two_chairs_create', { p_seat: 0, p_names: ['a', 'A '] }), 400); });
test('deleting an account still works, and the other player keeps the campaign', async () => {
  const alone = await make(), both = await make(); await ok(db.rpc(B, 'two_chairs_join', { p_code: both.code })); const left = async i => (await db.pool.query('select 1 from public.two_chairs_campaigns where id = $1', [i])).rowCount;
  await db.pool.query('delete from auth.users where id = $1', [id(1)]); assert.equal(await left(alone.id), 0); assert.equal((await ok(db.rpc(B, 'two_chairs_open', { p_id: both.id }))).seat, 1); await db.pool.query('delete from auth.users where id = $1', [id(2)]); assert.equal(await left(both.id), 0);
});
