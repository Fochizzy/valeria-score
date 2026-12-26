// Signing in with a Valeria Score account. The password goes straight to Supabase, never to this site.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
const KEY = 'two-chairs-session';
const read = b => { try { const s = JSON.parse(b.getItem(KEY)); return s?.access_token && s.user?.id ? s : null; } catch { return null; } };
// "Remember me" keeps the sign-in in localStorage. Without it, it ends when the browser closes.
let S = null, box = null; try { S = read(sessionStorage); box = S ? sessionStorage : localStorage; S ||= read(localStorage); } catch {}
/** Where this sign-in, and this device's copy of the campaigns, are kept. */
export const storage = () => box;
const keep = s => { S = s; try { if (s) box.setItem(KEY, JSON.stringify(s)); else { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } } catch {} };
export const user = () => S?.user || null;

async function call(path, body, token) {
  const r = await fetch(SUPABASE_URL + '/auth/v1/' + path, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.msg || j.error_description || j.message || 'error'), { status: r.status, code: j.error_code || j.error });
  return j;
}
const session = j => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires: Date.now() + (j.expires_in || 3600) * 1000, user: { id: j.user.id } });

export async function login(email, password, remember = true) {
  try { const s = session(await call('token?grant_type=password', { email: email.trim().toLowerCase(), password })); keep(null); try { box = remember ? localStorage : sessionStorage; } catch {} keep(s); } catch (e) {
    if (!e.status) throw new Error('Couldn’t reach Valeria Score. Check your connection and try again.');
    if (e.code === 'email_not_confirmed') throw new Error('Confirm your email first. The link is in the message Valeria Score sent you.');
    if (e.status === 429) throw new Error('Too many tries. Wait a minute, then try again.');
    if (e.status < 500) throw new Error('That email and password don’t match a Valeria Score account.');
    throw new Error('Valeria Score’s sign-in isn’t answering. Try again in a minute.');
  }
}
export async function logout() { const t = S?.access_token; keep(null); if (t) await call('logout?scope=local', {}, t).catch(() => {}); }

/** A working access token, renewed when it is about to run out. Null means sign in again. */
export async function token(force) {
  const old = S?.access_token; if (!S) return null; if (!force && S.expires - Date.now() > 60000) return old;
  const renew = async () => {
    const s = read(box); if (s && s.access_token !== old) { S = s; return s.access_token; } // another tab did it
    try { keep(session(await call('token?grant_type=refresh_token', { refresh_token: S.refresh_token }))); return S.access_token; } catch (e) {
      if (e.status && e.status < 500 && e.status !== 429) { keep(null); return null; }
      throw e;
    }
  };
  return navigator.locks ? navigator.locks.request(KEY, renew) : renew();
}
