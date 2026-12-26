// The real site and API on this machine, with a pretend Valeria Score login. Nothing here touches the live one.
import http from 'node:http'; import { spawn, execFileSync } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { createRequire } from 'node:module';
import { SUPABASE_URL } from '../site/config.js';
const { chromium } = createRequire(import.meta.url)('playwright');
export const people = { 'elder@test.example': { id: '11111111-1111-4111-8111-111111111111', name: 'Rowan' }, 'younger@test.example': { id: '22222222-2222-4222-8222-222222222222', name: 'Ash' }, 'other@test.example': { id: '33333333-3333-4333-8333-333333333333', name: 'Stranger' } };
export const fake = { down: false, revoked: new Set(), ttl: 3600, renewals: 0 }; const tokens = new Map(), refresh = new Map(); let n = 0;
const give = u => { const a = `access-token-for-tests-${++n}`, r = `refresh-${n}`; tokens.set(a, u); refresh.set(r, u); return { access_token: a, refresh_token: r, expires_in: fake.ttl, user: { id: u.id } }; };
export function answer(method, url, headers, body) {
  const p = new URL(url, 'http://x'), t = (headers.authorization || '').replace('Bearer ', ''), u = fake.revoked.has(t) ? null : tokens.get(t), g = p.searchParams.get('grant_type');
  if (fake.down) return [503, {}];
  if (p.pathname === '/auth/v1/token' && g === 'password') { const b = JSON.parse(body), x = people[b.email]; return x && b.password === 'right' ? [200, give(x)] : [400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }]; }
  if (p.pathname === '/auth/v1/token') { const k = JSON.parse(body).refresh_token, x = refresh.get(k); refresh.delete(k); fake.renewals++; return x ? [200, give(x)] : [400, { error_code: 'refresh_token_not_found' }]; }
  if (p.pathname === '/auth/v1/logout') return [204, null];
  if (p.pathname === '/auth/v1/user') return u ? [200, { id: u.id, user_metadata: {} }] : [401, {}];
  if (p.pathname === '/rest/v1/profiles') return u ? [200, [{ display_name: u.name }]] : [401, {}];
  return [404, {}];
}
export async function stack(port) {
  const srv = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const [s, j] = answer(q.method, q.url, q.headers, b); r.writeHead(s, { 'content-type': 'application/json' }); r.end(j ? JSON.stringify(j) : ''); }); await new Promise(r => srv.listen(0, r));
  const dir = mkdtempSync(tmpdir() + '/two-chairs-'), env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, bin = 'node_modules/.bin/wrangler';
  for (const k of Object.keys(env)) if (/^https?_proxy$/i.test(k)) delete env[k];
  execFileSync(bin, ['d1', 'execute', 'DB', '--local', '--persist-to', dir, '--file', 'schema.sql', '-y'], { env, stdio: 'pipe' });
  const w = spawn(bin, ['dev', '--port', port, '--inspector-port', port + 1, '--persist-to', dir, '--var', `SUPABASE_URL:http://127.0.0.1:${srv.address().port}`], { env, detached: true }); let log = ''; w.stdout.on('data', d => log += d); w.stderr.on('data', d => log += d);
  const url = `http://localhost:${port}`; for (let i = 0; ; i++) { try { if ((await fetch(url)).ok) break; } catch {} if (i > 100) throw Error('did not start: ' + log.slice(-1500)); await new Promise(r => setTimeout(r, 200)); }
  const b = await chromium.launch(), errs = [];
  /** A phone of its own. The browser really calls the live address; the answer comes from here. */
  async function phone(o = {}) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, ...o }), p = await c.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errs.push(m.text()));
    await c.route(SUPABASE_URL + '/**', async r => { const q = r.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }; if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h }); const [s, j] = answer(q.method(), q.url(), q.headers(), q.postData()); return r.fulfill({ status: s, headers: h, body: j ? JSON.stringify(j) : '' }); });
    p.signin = async (email, { path = '/', remember = true, password = 'right' } = {}) => { await p.goto(url + path); await p.fill('#em', email); await p.fill('#pw', password); if (!remember) await p.click('.tickbox'); await p.click('form[data-form=login] .btn'); };
    p.saved = () => p.evaluate(() => { for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (k.startsWith('two-chairs-c-')) return JSON.parse(s[k]); return null; });
    return p;
  }
  const stop = async () => { await b.close(); srv.close(); try { process.kill(-w.pid); } catch {} };
  return { url, phone, errs, stop, log: () => log };
}
