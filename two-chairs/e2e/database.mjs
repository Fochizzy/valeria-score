// A throwaway Postgres on this machine with the real migration, answering the way Supabase does.
import { execFileSync } from 'node:child_process'; import { mkdtempSync, readFileSync, readdirSync, rmSync, chownSync } from 'node:fs'; import { tmpdir } from 'node:os'; import pg from 'pg';
const bin = process.env.PG_BIN || `/usr/lib/postgresql/${readdirSync('/usr/lib/postgresql').sort((a, b) => b - a)[0]}/bin`, root = process.getuid() === 0, run = (f, a) => execFileSync(root ? 'runuser' : `${bin}/${f}`, root ? ['-u', 'postgres', '--', `${bin}/${f}`, ...a] : a, { stdio: 'ignore', cwd: '/' });
export const migration = new URL('../../supabase/migrations/' + readdirSync(new URL('../../supabase/migrations/', import.meta.url)).find(f => f.endsWith('_two_chairs_campaigns.sql')), import.meta.url);
export async function database(people) {
  const dir = mkdtempSync(tmpdir() + '/two-chairs-pg-'); if (root) { const id = +execFileSync('id', ['-u', 'postgres']); chownSync(dir, id, id); }
  run('initdb', ['-D', dir + '/d', '-U', 'postgres', '-A', 'trust', '--no-sync']); run('pg_ctl', ['-D', dir + '/d', '-w', '-l', dir + '/log', '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start']);
  const pool = new pg.Pool({ host: dir, user: 'postgres', database: 'postgres', max: 8 });
  await pool.query(`create role anon; create role authenticated; create role service_role; create schema auth; create schema private; create schema extensions; create extension pgcrypto schema extensions;
    create table auth.users (id uuid primary key); create table public.profiles (id uuid primary key references auth.users (id) on delete cascade, display_name text);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    grant usage on schema public, auth to anon, authenticated; alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  await pool.query(readFileSync(migration, 'utf8'));
  for (const p of people) { await pool.query('insert into auth.users values ($1)', [p.id]); await pool.query('insert into public.profiles values ($1, $2)', [p.id, p.name]); }
  /** One request, run as the role and account PostgREST would use. Returns [status, body]. */
  async function as(claims, sql, values = []) {
    const c = await pool.connect();
    try { await c.query('begin'); await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims || {})]); await c.query(`set local role ${claims ? 'authenticated' : 'anon'}`); const r = await c.query(sql, values); await c.query('commit'); return [200, r.rows[0] ? Object.values(r.rows[0])[0] : null]; }
    catch (e) { await c.query('rollback'); const s = /^PT(\d{3})$/.exec(e.code)?.[1]; return [s ? +s : e.code === '42501' ? (claims ? 403 : 401) : 400, { code: e.code, message: e.message }]; } finally { c.release(); }
  }
  const rpc = (claims, name, args) => { const k = Object.keys(args), T = { p_id: 'uuid', p_rev: 'integer', p_seat: 'integer', p_names: 'text[]', p_data: 'json', p_code: 'text' }; if (!/^two_chairs_[a-z]+$/.test(name) || k.some(x => !T[x])) return [404, { code: 'PGRST202' }]; return as(claims, `select public.${name}(${k.map((x, i) => `${x} => $${i + 1}::${T[x]}`).join(', ')})`, k.map(x => x === 'p_data' ? JSON.stringify(args[x]) : args[x])); };
  return { pool, as, rpc, stop: async () => { await pool.end(); run('pg_ctl', ['-D', dir + '/d', '-m', 'immediate', 'stop']); rmSync(dir, { recursive: true, force: true }); } };
}
