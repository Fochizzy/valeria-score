// Plays whole campaigns through the real screens, checking every score and reward, with the other player's phone following.
// node e2e/campaign.mjs phone | desktop | mix
import fs from 'node:fs'; import * as E from '../site/engine.js'; import { merge } from '../site/merge.js'; import { stack } from './stack.mjs';
const kind=process.argv[2]||'phone',S0=await stack({phone:8821,desktop:8831,mix:8841}[kind]);
 async function play(w,h,tag,games,shots,seed){let s=seed;const R=()=>(s=s*48271%2147483647)/2147483647,ri=n=>Math.floor(R()*n);
  const p=await S0.phone({viewport:{width:w,height:h}}),errs=S0.errs,q=await S0.phone();const local=()=>p.saved();if(shots){await p.goto(S0.url);await p.waitForSelector('#em');await p.screenshot({path:`shots/${tag}-0signin.png`,fullPage:true})}
  await p.signin('elder@test.example');await p.waitForSelector('[data-a=fresh]');
  const shot=async n=>{if(shots){await p.waitForTimeout(80);await p.screenshot({path:`shots/${tag}-${n}.png`,fullPage:true})}const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(o>0)errs.push(`overflow ${n} ${o}`)};
  const ck=async a=>p.locator(`[data-a="${a}"]`).first().click();
  await p.waitForSelector('text=Rowan');await shot('00lobby');await ck('fresh');await p.fill('#nb','Ash');await shot('00new');await p.click('form .btn');await p.waitForSelector('[data-a=lock]');await shot('00x-base');const XS=['flames','shadowvale','samurai','temple','kaharian','gnolls','peasants','agents','relics','tower','margrave'],pick=tag==='m'?['flames','shadowvale','gnolls','relics','agents']:tag==='d'?XS:XS.filter(()=>R()<.5);for(const k of pick)await p.locator(`[data-a="set"][data-k="${k}"]`).click();if(pick.some(k=>k!=='peasants'&&XS.indexOf(k)<6)){await ck('land');await ck('redraw')}await shot('00y-chosen');await ck('lock');const lk=await local().then(c=>({map:c.data.map,sets:c.data.sets}));if(lk.sets.slice().sort()+''!==pick.slice().sort()+'')errs.push('sets '+lk.sets);await shot('01prep');await ck('prepared');await shot('02home0');{const k=(await p.textContent('.code')).replace(/\s/g,'');await q.signin('younger@test.example',{path:'/?join='+k});await q.waitForSelector('[data-a=begin]');if(shots)await q.screenshot({path:`shots/${tag}-03joined.png`,fullPage:true});await p.waitForFunction(()=>!document.querySelector('.code'))}
  let used=0,st=E.startState(lk.map);const recs=[];
  for(let n=1;n<=games;n++){const sh=shots&&[1,6,8,12,13,14,19,24].includes(n);const S=async x=>{if(sh)await shot(String(n).padStart(2,'0')+x)};
   await ck('begin');await S('a-story');await ck('next');
   if(n===1)await ck('flip');
   if(await p.locator('[data-a="set"],[data-a="sets"],[data-a="lock"]').count())errs.push('expansions can still be changed');
   await ck('deal');if(n%3===0)await ck('undeal');await p.locator('[data-a="slot"]').nth(ri(10)).click();if(sh)await p.screenshot({path:`shots/${tag}-${n}slot.png`});await p.locator('[data-a="slotpick"]').last().click();
   {const bad=await p.evaluate(()=>[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src));if(bad.length)errs.push('missing art '+bad)}
   if(n===24)for(const i of[0,1]){await p.locator(`[data-a="act"][data-i="${i}"]`).nth(1).click()}
   await S('b-setup');await ck('next');await S('c-play');await ck('next');
   const ch=[0,1].map(x=>{const q=E.dukeChoices(st,x);return[...q.court,...q.deck]});if(st.turncoat!==null&&(n===13||R()<.4)){const x=st.turncoat;ch[x]=[E.TURNCOAT];used++}let d0=ch[0][ri(ch[0].length)],pool=ch[1].filter(x=>x!==d0);if(!pool.length){pool=ch[1];d0=ch[0].find(x=>x!==pool[0])}const dk=[d0,pool[ri(pool.length)]];
   for(const x of[0,1]){await p.locator(`[data-a="pick"][data-p="${x}"]`).click();if(sh&&x)await p.screenshot({path:`shots/${tag}-${n}pick.png`});await p.locator(`[data-a="picked"][data-d="${dk[x]}"]`).click()}
   const inp=[{},{}];for(const x of[0,1])for(const i of await p.locator(`.lines input[data-p="${x}"]`).all()){const k=await i.getAttribute('data-k'),v=/Points/.test(k)?ri(14):ri(7);inp[x][k]=v;await i.fill(String(v))}
   let sc=[0,1].map(x=>E.score(dk[x],inp[x]));if(n===3){const k=await p.locator('[data-a="typed"][data-p="0"]');await k.click();await p.fill('#v0-typed',String(sc[1]));sc[0]=sc[1]}
   let few=null;if(sc[0]===sc[1]){await p.locator('[data-a="fewer"][data-v="tie"]').click();few='tie'}
   const shown=[+await p.textContent('#t0'),+await p.textContent('#t1')];if(shown+''!==sc+'')errs.push(`score g${n} ${shown} vs ${sc}`);
   await S('d-score');await ck('next');const rec={n,dukes:dk,scores:sc,fewer:few,most:{},last:{},law:false,keep:[null,null],bids:[0,0]};
   const stash=(await local()).data.draft;rec.first=stash.first;rec.regions=stash.regions;rec.acts=stash.acts;rec.winner=E.winnerOf(sc,few,rec.first);
   for(const f of['most','last'])for(const r of rec.regions){const l=p.locator(`[data-a="mark"][data-f="${f}"][data-r="${r}"]`);if(await l.count()){const v=[0,1,-1][ri(3)];rec[f][r]=v;await p.locator(`[data-a="mark"][data-f="${f}"][data-r="${r}"][data-p="${v}"]`).click()}}
   await S('e-realm');await ck('next');
   if(n<24){await S('f-bid');await ck('bidgo');for(const x of[0,1]){if(sh&&!x)await shot(n+'g-pass');await ck('bidopen');const hv=st.influence[x]+E.earned(sc[x]),v=ri(Math.min(hv,9)+1);await p.fill('#bidv',String(x?999:v));rec.bids[x]=x?Math.min(hv,v):v;if(x)await p.fill('#bidv',String(v));if(sh&&x)await shot(n+'h-enter');await ck('bidlock')}
    await p.waitForTimeout(sh?800:0);await S('i-reveal');await ck('next');rec.law=R()<.7;await S('j-law');await p.locator(`[data-a="law"][data-v="${rec.law?1:0}"]`).click();await ck('next')}
   if(n%6===0&&n<24)for(const x of[0,1]){const k=['spyglass','sword','key'][n/6-1];rec.keep[x]=k;await p.locator(`[data-a="keep"][data-p="${x}"][data-k="${k}"]`).click()}
   if(n===2)await p.fill('#note','A <b>very</b> long night & a "bad" roll');await S('k-rewards');if(n===13&&!(await p.textContent('.cols')).includes('switches to your side'))errs.push('no word of the switch');if(n<12&&/Tsoukalos|Conspirator/.test(await p.textContent('#app')))errs.push('the surprise is out');if(n===12){await ck('next');await shot('12m-visit');if(await p.locator('[data-a=finish]').count()!==1||!/Tsoukalos joins/.test(await p.textContent('#app')))errs.push('no visitor')}await ck('finish');st=E.apply(st,rec).st;
   if(n===4){await p.waitForTimeout(900);await p.reload();await p.waitForSelector('[data-a="begin"]')}
   if([1,8,12,18].includes(n)&&shots)await shot(`${n}z-home`);
   if(n===9&&games>9){await ck('menu');await ck('reopen');await ck('reopenyes');for(let i=0;i<4;i++)await ck('next');await ck('finish')}}
  {const e=await local().then(c=>({map:c.data.map,sets:c.data.sets}));if(JSON.stringify(e)!==JSON.stringify(lk))errs.push('expansions changed mid-campaign')}const saved=(await local()).data.games;const got=E.replay(saved,lk.map);if(JSON.stringify(got)!==JSON.stringify(st))errs.push('final state differs');
  if(games===24){await shot('99end');console.log(tag,E.ending(st).id,await p.textContent('h1'))}
  await p.waitForTimeout(5500);const other=(await q.saved()).data;if(merge({games:saved},{games:other.games},{games:saved}).games!==saved||other.games.length!==saved.length)errs.push('the other phone is behind');if(games===24&&await q.textContent('h1')!==await p.textContent('h1'))errs.push('the other phone shows a different ending');
  console.log(tag,'games on both phones',other.games.length,'Tsoukalos played',used);await p.context().close();await q.context().close();return tag}
 fs.mkdirSync('shots',{recursive:true});const J=kind==='phone'?[play(390,844,'m',24,true,7)]:kind==='desktop'?[play(1280,860,'d',2,true,11)]:[0,1].map(i=>play([360,320][i],760,'x'+i,24,false,100+i*17));
 const res=await Promise.allSettled(J);let bad=S0.errs.length;res.forEach(r=>{if(r.status==='rejected'){bad++;console.log('FAIL',r.reason.message.slice(0,900))}});console.log(kind,bad?S0.errs:'all good');await S0.stop();process.exit(bad?1:0);
