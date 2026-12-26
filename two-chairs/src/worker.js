// The server side of Two Chairs: who you are comes from Valeria Score's Supabase login,
// and each campaign can only be read or changed by the two players in it.
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const no = (status, error) => reply({ error }, status);
const seen = new Map(); // tokens checked in the last minute

async function who(req, env) {
  const token = /^Bearer (\S{20,4096})$/.exec(req.headers.get('authorization') || '')?.[1]; if (!token) return null;
  const hit = seen.get(token); if (hit && hit.until > Date.now()) return hit.user;
  const r = await fetch(env.SUPABASE_URL + '/auth/v1/user', { headers: { apikey: env.SUPABASE_KEY, authorization: 'Bearer ' + token } });
  if (r.status >= 500 || r.status === 429) throw new Error('sign-in service ' + r.status);
  if (!r.ok) return null;
  const u = await r.json(); if (!u?.id || u.is_anonymous) return null;
  const user = { id: u.id, token, name: name(u.user_metadata?.display_name) };
  if (seen.size > 500) seen.clear(); seen.set(token, { user, until: Date.now() + 60000 });
  return user;
}
const name = s => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 14).trim() : '');
async function myName(u, env) {
  try {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${u.id}&select=display_name`, { headers: { apikey: env.SUPABASE_KEY, authorization: 'Bearer ' + u.token } });
    if (r.ok) return name((await r.json())[0]?.display_name) || u.name;
  } catch {}
  return u.name;
}
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => LETTERS[b % 31]).join('');
const seat = (c, u) => (c.elder === u.id ? 0 : 1);
const full = (c, u) => ({ id: c.id, seat: seat(c, u), code: c.code, rev: c.rev, data: JSON.parse(c.data) });
const ok = d => d && typeof d === 'object' && Array.isArray(d.names) && d.names.length === 2 && d.names.every(n => typeof n === 'string' && n.length <= 14) && Array.isArray(d.games) && d.games.length <= 24;
const find = (env, id, u) => env.DB.prepare('select * from campaigns where id = ?1 and (elder = ?2 or younger = ?2)').bind(id, u.id).first();
async function body(req) { const t = await req.text(); if (t.length > 300000) return null; try { const j = JSON.parse(t); return j && typeof j === 'object' ? j : null; } catch { return null; } }

async function api(req, env, url) {
  const u = await who(req, env); if (!u) return no(401, 'Sign in again to carry on.');
  const [, , what, id, extra] = url.pathname.split('/'), m = req.method; if (extra) return no(404, 'Not found.');
  if (what === 'me' && m === 'GET') return reply({ id: u.id, name: await myName(u, env) });

  if (what === 'campaigns' && !id && m === 'GET') {
    const { results } = await env.DB.prepare('select * from campaigns where elder = ?1 or younger = ?1 order by updated_at desc limit 50').bind(u.id).all();
    return reply({ campaigns: results.map(c => { const d = JSON.parse(c.data); return { id: c.id, seat: seat(c, u), names: d.names, played: d.games.length, playing: !!d.draft, waiting: !!c.code }; }) });
  }
  if (what === 'campaigns' && !id && m === 'POST') {
    const b = await body(req); if (!b || (b.seat !== 0 && b.seat !== 1)) return no(400, 'Choose who you are.');
    const n = await env.DB.prepare('select count(*) as n from campaigns where elder = ?1 or younger = ?1').bind(u.id).first('n'); if (n >= 50) return no(400, 'You already have 50 campaigns.');
    const names = [0, 1].map(p => name(b.names?.[p])); if (names[0] && names[0].toLowerCase() === names[1].toLowerCase()) return no(400, 'You need two different names.');
    const c = { id: crypto.randomUUID(), elder: b.seat === 0 ? u.id : null, younger: b.seat === 1 ? u.id : null, code: code(), rev: 1 };
    c.data = JSON.stringify({ id: c.id, names, sets: [], games: [], draft: null, prepared: false });
    await env.DB.prepare('insert into campaigns (id, elder, younger, code, data) values (?, ?, ?, ?, ?)').bind(c.id, c.elder, c.younger, c.code, c.data).run();
    return reply(full(c, u), 201);
  }
  if (what === 'campaigns' && id && m === 'GET') {
    const c = await find(env, id, u); if (!c) return no(404, 'You’re not in that campaign.');
    return url.searchParams.has('rev') && +url.searchParams.get('rev') === c.rev && url.searchParams.get('code') === (c.code || '') ? new Response(null, { status: 204 }) : reply(full(c, u));
  }
  if (what === 'campaigns' && id && m === 'PUT') {
    const b = await body(req); if (!b || !Number.isInteger(b.rev) || !ok(b.data)) return no(400, 'That save didn’t look right.');
    const r = await env.DB.prepare("update campaigns set data = ?1, rev = rev + 1, updated_at = datetime('now') where id = ?2 and rev = ?3 and (elder = ?4 or younger = ?4)").bind(JSON.stringify({ ...b.data, id }), id, b.rev, u.id).run();
    if (r.meta.changes) return reply({ rev: b.rev + 1 });
    const c = await find(env, id, u); return c ? reply(full(c, u), 409) : no(404, 'You’re not in that campaign.');
  }
  if (what === 'join' && m === 'POST') {
    const b = await body(req), k = String(b?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (k.length !== 8) return no(400, 'Invite codes have eight letters and numbers.');
    const mine = await myName(u, env);
    for (let i = 0; i < 4; i++) {
      const c = await env.DB.prepare('select * from campaigns where code = ?').bind(k).first(); if (!c) return no(404, 'That invite has been used, or the code is wrong.');
      if (c.elder === u.id || c.younger === u.id) return reply(full(c, u));
      const p = c.elder ? 1 : 0, d = JSON.parse(c.data); if (mine && mine.toLowerCase() !== d.names[1 - p].toLowerCase()) d.names[p] = mine;
      const r = await env.DB.prepare(`update campaigns set ${p ? 'younger' : 'elder'} = ?1, code = null, data = ?2, rev = rev + 1, updated_at = datetime('now') where id = ?3 and rev = ?4 and ${p ? 'younger' : 'elder'} is null`).bind(u.id, JSON.stringify(d), c.id, c.rev).run();
      if (r.meta.changes) return reply(full(await find(env, c.id, u), u));
    }
    return no(503, 'Try that again.');
  }
  return no(404, 'Not found.');
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await api(req, env, url); } catch (e) { console.error(e.message); return no(503, 'The server isn’t answering. Try again in a minute.'); }
  },
};
