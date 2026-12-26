// Who is playing, where they are, and what happens when two phones or a bad connection get in the way.
import { merge } from '../site/merge.js'; import { stack, fake } from './stack.mjs';
const s = await stack(8811), wait = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const ok = (n, x) => { if (!x) bad++; console.log(x ? 'ok  ' : 'FAIL', n); };
const go = (p, a) => p.locator(`[data-a="${a}"]`).first().click(), synced = p => p.waitForFunction(() => { for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (k.startsWith('two-chairs-c-')) return !JSON.parse(s[k]).dirty; }, null, { timeout: 8000 });
const tok = p => p.evaluate(() => JSON.parse(localStorage['two-chairs-session'] || sessionStorage['two-chairs-session']).access_token);
try {
  const A = await s.phone(); await A.signin('elder@test.example', { password: 'wrong' }); await A.waitForSelector('.warn'); ok('a wrong password says so', /don’t match/.test(await A.textContent('.warn')) && await A.inputValue('#em') === 'elder@test.example');
  await A.fill('#pw', 'right'); await A.click('form .btn'); await A.waitForSelector('[data-a=fresh]'); await A.waitForSelector('text=Rowan'); ok('signing in greets them by their Valeria Score name', true);
  ok('the password is never stored', !(await A.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes('right'));
  await go(A, 'fresh'); ok('their name is filled in', await A.inputValue('#na') === 'Rowan'); await A.fill('#nb', 'Sib'); await A.click('form .btn');
  await go(A, 'set'); await go(A, 'lock'); await go(A, 'prepared'); await synced(A); const link = await A.evaluate(() => document.querySelector('.code').textContent.replace(/\s/g, '')); ok('an invite code is shown', /^[A-Z0-9]{8}$/.test(link));
  const B = await s.phone(); await B.signin('younger@test.example', { path: '/?join=' + link }); await B.waitForSelector('.vs'); ok('the invite link opens the campaign, with their real name', /Rowan/.test(await B.textContent('.vs')) && /Ash/.test(await B.textContent('.vs')) && B.url() === s.url + '/');
  await A.waitForSelector('text=Ash', { timeout: 9000 }); ok('the invite disappears once both are in', await A.locator('.code').count() === 0);
  const C = await s.phone(); await C.signin('other@test.example', { path: '/?join=' + link }); await C.waitForSelector('.warn'); ok('a used invite lets nobody else in', /used/.test(await C.textContent('.warn')));
  const cid = (await A.saved()).id, ct = await tok(C), at = await tok(A);
  const st = async (...a) => (await s.raw(...a))[0], now = (await A.saved()).data;
  ok('a stranger can’t read, change or list it', await st(ct, 'open', { p_id: cid }) === 404 && await st(ct, 'save', { p_id: cid, p_rev: 5, p_data: now }) === 404 && (await s.raw(ct, 'list', {}))[1].campaigns.length === 0);
  ok('no sign-in, or a made-up one, gets nothing', await st(null, 'list', {}) === 401 && await st('made-up-token', 'open', { p_id: cid }) === 401);
  await go(A, 'begin'); await go(A, 'next'); await go(A, 'flip'); await synced(A); await B.waitForSelector('[data-a=resume]', { timeout: 9000 }); await go(B, 'resume'); ok('the other phone follows along', /Set up/.test(await B.textContent('.bar-top')));
  await go(A, 'deal'); await go(A, 'next'); await go(A, 'next'); await synced(A); await B.waitForSelector('[data-a=pick]', { timeout: 9000 });
  // both type at once
  const both = Object.entries({ 0: A, 1: B }); for (const [x, p] of both) { await p.locator(`[data-a=pick][data-p="${x}"]`).click(); await p.locator('[data-a=picked]').nth(+x * 2 + 1).click(); }
  for (const [x, p] of both) { const f = p.locator(`.lines input[data-p="${x}"]`).first(); await f.fill('4'); } await wait(6500); await synced(A); await synced(B); const a = await A.saved(), b = await B.saved();
  ok('two phones scoring at once keep both sets of numbers', merge(b.data, a.data, b.data) === b.data && a.data.draft.dukes.every(Boolean) && a.data.draft.inputs.every(i => Object.values(i).includes(4)));
  // offline
  A.offline = true; await A.locator('.lines input[data-p="0"]').nth(1).fill('3'); await wait(1200); await go(A, 'home'); ok('offline says so', /offline/i.test(await A.textContent('#sync'))); A.offline = false; await synced(A); await wait(4500); ok('and catches up when it’s back', (await B.saved()).data.draft.inputs[0] && Object.values((await B.saved()).data.draft.inputs[0]).includes(3));
  fake.down = true; await go(A, 'resume'); await A.locator('.lines input[data-p="0"]').nth(1).fill('2'); await wait(1200); await go(A, 'home'); ok('Valeria Score being down reads as offline, and keeps them signed in', /offline/i.test(await A.textContent('#sync'))); fake.down = false; await synced(A); ok('and saves afterward', true);
  fake.revoked.add(await tok(A)); await wait(5000); ok('a refused token is swapped for a new one without asking', fake.renewals === 1 && await A.locator('#em').count() === 0);
  await A.evaluate(() => { const k = 'two-chairs-session', x = JSON.parse(localStorage[k]); x.expires = 0; localStorage[k] = JSON.stringify(x); }); await A.reload(); await A.waitForSelector('[data-a=resume]'); await wait(800); ok('an old sign-in renews itself', fake.renewals > 1 && await A.locator('#sync').textContent().then(t => /Saved/.test(t)));
  ok('remember me: closing and reopening stays signed in, in the same place', await (async () => { const q = await A.context().newPage(); await q.goto(s.url); await q.waitForSelector('[data-a=resume]'); await q.close(); return true; })());
  const D = await s.phone(); await D.signin('elder@test.example', { remember: false }); await D.waitForSelector('[data-a=resume]'); ok('another device goes straight to where they are', true);
  await D.reload(); await D.waitForSelector('[data-a=resume]'); const q = await D.context().newPage(); await q.goto(s.url); await q.waitForSelector('#em'); ok('without remember me, a new window asks them to sign in, and nothing is left behind', await q.evaluate(() => localStorage.length === 0));
  await go(D, 'menu'); await D.locator('dialog [data-a=logout]').click(); await D.waitForSelector('#em'); ok('signing out clears the device', await D.evaluate(() => localStorage.length + sessionStorage.length === 0));
  // a second campaign, then the list
  await go(A, 'menu'); await A.locator('dialog [data-a=campaigns]').click(); await A.waitForSelector('.camp'); ok('the list says where they are', /middle of game 1 of 24/.test(await A.textContent('.camp')) && /You and Ash/.test(await A.textContent('.camp')));
  await go(A, 'fresh'); await A.locator('[data-a=seat][data-v="1"]').click(); await A.fill('#nb', 'Kit'); await A.click('form .btn'); await A.waitForSelector('[data-a=lock]'); await go(A, 'lock'); await synced(A); const two = await A.saved(); ok('the younger can start one too', two.seat === 1 && two.data.names + '' === 'Kit,Rowan'); 
  await go(A, 'prepared'); await go(A, 'menu'); await A.locator('dialog [data-a=campaigns]').click(); await A.waitForSelector('.camp >> nth=1'); ok('both campaigns are listed', await A.locator('.camp').count() === 2);
  await A.fill('#jc', 'zzzz 2222'); await A.click('form[data-form=join] .btn'); await A.waitForSelector('.warn'); ok('a wrong code says so', /wrong/.test(await A.textContent('.warn')));
  const race = await Promise.all([0, 1].map(async i => { return st(await tok([B, C][i]), 'join', { p_code: two.code }); })); ok('two people using one invite: only one gets in', race.sort() + '' === '200,404');
} catch (e) { bad++; console.log('STOPPED', e.message.slice(0, 700)); }
if (s.errs.length) { bad++; console.log('page errors', s.errs); } console.log(bad ? `${bad} failed` : 'all good'); await s.stop(); process.exit(bad ? 1 : 0);
