// The built site and the real database functions on this machine, with a pretend Valeria Score login.
// Nothing here touches the live one. Run `npm run build` first.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
import { SUPABASE_URL } from '../site/config.js'; import { database } from './database.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
export const people = { 'elder@test.example': { id: '11111111-1111-4111-8111-111111111111', name: 'Rowan' }, 'younger@test.example': { id: '22222222-2222-4222-8222-222222222222', name: 'Ash' }, 'other@test.example': { id: '33333333-3333-4333-8333-333333333333', name: 'Stranger' } };
export const fake = { down: false, revoked: new Set(), ttl: 3600, renewals: 0 }; const tokens = new Map(), refresh = new Map(); let n = 0;
const give = u => { const a = `access-token-for-tests-${++n}`, r = `refresh-${n}`; tokens.set(a, u); refresh.set(r, u); return { access_token: a, refresh_token: r, expires_in: fake.ttl, user: { id: u.id } }; };
export function answer(method, url, headers, body) {
  const p = new URL(url, 'http://x'), g = p.searchParams.get('grant_type');
  if (fake.down) return [503, {}];
  if (p.pathname === '/auth/v1/token' && g === 'password') { const b = JSON.parse(body), x = people[b.email]; return x && b.password === 'right' ? [200, give(x)] : [400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }]; }
  if (p.pathname === '/auth/v1/token') { const k = JSON.parse(body).refresh_token, x = refresh.get(k); refresh.delete(k); fake.renewals++; return x ? [200, give(x)] : [400, { error_code: 'refresh_token_not_found' }]; }
  if (p.pathname === '/auth/v1/logout') return [204, null];
  return [404, {}];
}
export async function stack(port) {
  const db = await database(Object.values(people)), dist = fileURLToPath(new URL('../dist', import.meta.url)), type = { html: 'text/html', css: 'text/css', js: 'text/javascript', webp: 'image/webp', woff2: 'font/woff2' };
  const handle = async (method, url, headers, body) => {
    const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(new URL(url, 'http://x').pathname)?.[1]; if (!fn || fake.down) return answer(method, url, headers, body);
    const t = (headers.authorization || '').replace('Bearer ', ''), u = fake.revoked.has(t) ? null : tokens.get(t); if (t && !u) return [401, { code: 'PGRST301', message: 'JWT expired' }];
    return db.rpc(u ? { sub: u.id, role: 'authenticated' } : null, fn, JSON.parse(body));
  };
  const srv = http.createServer((q, r) => { const f = path.join(dist, path.normalize(new URL(q.url, 'http://x').pathname)); fs.readFile(f.endsWith('/') ? f + 'index.html' : f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': type[f.split('.').pop()] || 'text/html' }); r.end(b || ''); }); }); await new Promise(r => srv.listen(port, r)); const url = `http://localhost:${port}`;
  const b = await chromium.launch(), errs = [];
  /** A phone of its own. The browser really calls the live address; the answer comes from here. */
  async function phone(o = {}) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, ...o }), p = await c.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errs.push(m.text()));
    await c.route(SUPABASE_URL + '/**', async r => { if (p.offline) return r.abort('internetdisconnected'); const q = r.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }; if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h }); const [s, j] = await handle(q.method(), q.url(), q.headers(), q.postData()); return r.fulfill({ status: s, headers: h, body: s === 204 ? '' : JSON.stringify(j) }); });
    p.signin = async (email, { path = '/', remember = true, password = 'right' } = {}) => { await p.goto(url + path); await p.fill('#em', email); await p.fill('#pw', password); if (!remember) await p.click('.tickbox'); await p.click('form[data-form=login] .btn'); };
    p.saved = () => p.evaluate(() => { for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (k.startsWith('two-chairs-last-')) { const c = Object.keys(s).find(x => x.startsWith('two-chairs-c-') && x.endsWith(JSON.parse(s[k]))); if (c) return JSON.parse(s[c]); } return null; });
    return p;
  }
  /** A request made without the site, as someone poking at it would. */
  const raw = (token, fn, args) => handle('POST', '/rest/v1/rpc/two_chairs_' + fn, token ? { authorization: 'Bearer ' + token } : {}, JSON.stringify(args));
  const stop = async () => { await b.close(); srv.close(); await db.stop(); };
  return { url, phone, errs, stop, raw };
}
