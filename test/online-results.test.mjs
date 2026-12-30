import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {
  PLAY_URL, DUKE_SLUGS, STAT_KEYS, createOnlineSync, ownRows,
  combineProfile, parseFeed, personalStats, readOnlineResults,
} from '../lib/online-results.ts'

const owner='test-seat'
const marker='TEST-ONLY-NOT-A-CREDENTIAL'
const login=(user={id:owner})=>({getSession:async()=>({
  data:{session:user ? {user,access_token:marker} : null},error:null,
})})
const row=(overrides={})=>({
  version:1,matchId:'a'.repeat(64),finishedAt:'2026-12-27T20:30:00.000Z',
  mode:'standard',chapter:null,dukeSlug:DUKE_SLUGS[2],scoreTotal:91,
  inputs:Object.fromEntries(STAT_KEYS.map((k,i)=>[k,i])),
  playerCount:4,placement:1,isWinner:true,...overrides,
})
const chapter=row({mode:'two-chairs',chapter:24,matchId:'b'.repeat(64),scoreTotal:73,
  playerCount:2,placement:2,isWinner:false,dukeSlug:DUKE_SLUGS[6],finishedAt:'2026-10-01T01:13:17.000Z'})
const feed=(...results)=>({version:1,results})
const response=(extra={})=>({status:200,ok:true,url:PLAY_URL,redirected:false,json:async()=>feed(row()),...extra})
const get=(transport,auth=login(),enabled=true,signal=new AbortController().signal)=>
  readOnlineResults(auth,owner,enabled,transport,signal)
const reject=/Online results unavailable/
const base={
  displayName:'Fixture',summary:{games:1,wins:0,avgScore:55},
  history:[{sessionId:'score-record',dukeSlug:DUKE_SLUGS[4],totalScore:55,rank:2,
    playerCount:3,updatedAt:'2026-12-10T14:00:00.000Z'}],
  sharedGuestProfiles:[{id:'guest-fixture'}],
}

test('fixture request uses only the signed-in bearer at the fixed Play URL',async()=>{
  const control=new AbortController()
  let calls=0
  const rows=await get(async(url,options)=>{
    calls++
    assert.equal(url,'https://play.valeria-ck.org/api/score-results')
    assert.deepEqual(options,{method:'GET',headers:{Authorization:'Bearer '+marker,Accept:'application/json'},
      cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:control.signal})
    return response()
  },login(),true,control.signal)
  assert.equal(calls,1)
  assert.deepEqual(rows,[row()])
  assert.ok(!JSON.stringify(rows).includes(marker))
})

test('live transport disabled and inactive feature avoid even reading the session',async()=>{
  let calls=0
  const auth={getSession:()=>{calls++}}
  await assert.rejects(get(undefined,auth),reject)
  await assert.rejects(get(()=>{calls++},auth,false),reject)
  await assert.rejects(get(()=>{calls++},auth,true,AbortSignal.abort()),reject)
  assert.equal(calls,0)
})

test('missing, guest, changed and errored sessions make no requests',async()=>{
  let calls=0
  for(const auth of [login(null),login({id:'other'}),login({id:owner,is_anonymous:true}),
    {getSession:async()=>({error:true,data:{}})}]){
    await assert.rejects(get(()=>{calls++},auth),reject)
  }
  assert.equal(calls,0)
})

test('discard late results after account change or cancellation',async()=>{
  const auth=login()
  await assert.rejects(get(async()=>{auth.getSession=login({id:'other'}).getSession;return response()},auth),reject)
  const control=new AbortController()
  await assert.rejects(get(async()=>{control.abort();return response()},login(),true,control.signal),reject)
})

test('403 never reads the response body',async()=>{
  let reads=0
  await assert.rejects(get(async()=>response({status:403,ok:false,json:()=>{reads++}})),
    reject)
  assert.equal(reads,0)
})

test('foreign redirects, network diagnostics and invalid envelopes are rejected without surfacing request details',async()=>{
  for (const extra of [{status:401,ok:false},{status:302},{redirected:true},
    {url:''},{url:'https://elsewhere.invalid/'},{url:PLAY_URL+'?id=other'},
    {json:async()=>{throw Error(marker)}},{json:async()=>({version:2,results:[]})}]){
    await assert.rejects(get(async()=>response(extra)),e=>reject.test(e.message)&&!e.message.includes(marker))
  }
  await assert.rejects(get(async()=>{throw Error(marker)}),e=>!e.message.includes(marker))
})

test('all 25 Duke slugs and 17 category inputs use Score keys',()=>{
  assert.equal(new Set(DUKE_SLUGS).size,25)
  assert.equal(new Set(STAT_KEYS).size,17)
  for(const dukeSlug of DUKE_SLUGS)assert.equal(parseFeed(feed(row({dukeSlug})))[0].dukeSlug,dukeSlug)
  assert.equal(parseFeed(feed(chapter))[0].chapter,24)
  assert.equal(parseFeed(feed(row({dukeSlug:null})))[0].dukeSlug,null)
})

test('only exact seat records enter the profile, never names, malformed or partial rows',()=>{
  const malformed=[
    {owner:'other'},{opponents:[]},{version:2},{matchId:'123'},{matchId:'Z'.repeat(64)},
    {finishedAt:'not a date'},{finishedAt:'2026-02-30T00:00:00.000Z'},
    {scoreTotal:'1'},{scoreTotal:-5},{mode:'solo'},{chapter:1},{dukeSlug:'unknown'},
    {playerCount:1},{playerCount:6},{placement:0},{placement:5},{isWinner:false},
    {inputs:{}},{inputs:{...row().inputs,extra:1}},{inputs:{...row().inputs,gold:2.5}},
    {inputs:{...row().inputs,fight:1000000}},
  ]
  for(const bad of malformed)assert.throws(()=>parseFeed(feed(chapter,row(bad))))
  for(const bad of [{chapter:null},{chapter:0},{chapter:25},{dukeSlug:null},{playerCount:3}])
    assert.throws(()=>parseFeed(feed({...chapter,...bad})))
  for(const bad of [null,[],{version:1},{...feed(),account:'other'},feed(null)])
    assert.throws(()=>parseFeed(bad))
})

test('identical retries collapse, conflicting duplicates refuse the entire update',()=>{
  const reordered=row({inputs:Object.fromEntries(Object.entries(row().inputs).reverse())})
  assert.deepEqual(parseFeed(feed(chapter,row(),row(),reordered)),[row(),chapter])
  assert.throws(()=>parseFeed(feed(row(),row({scoreTotal:92}))))
})

test('profile recomputes totals from full history without touching guest profiles or original rows',()=>{
  const before=structuredClone(base)
  const merged=combineProfile(base,[chapter,row(),chapter])
  assert.deepEqual(merged.summary,{games:3,wins:1,avgScore:73})
  assert.deepEqual(merged.history.map(r=>r.totalScore),[91,55,73])
  assert.equal(merged.history[0].sessionId,'play:'+row().matchId)
  assert.equal(merged.history[2].rank,2)
  assert.equal(merged.history[2].playerCount,2)
  assert.equal(merged.sharedGuestProfiles,base.sharedGuestProfiles)
  assert.deepEqual(base,before)
  assert.deepEqual(combineProfile(merged,[row(),chapter]),merged)
  assert.deepEqual(combineProfile(merged,[]),base)
  assert.throws(()=>combineProfile({...base,summary:{...base.summary,games:5}},[row()]))
})

test('private online rollups include shared wins and No Duke variants without assigning a Duke',()=>{
  const noDuke=row({dukeSlug:null,matchId:'d'.repeat(64),scoreTotal:85})
  const rows=parseFeed(feed(chapter,row(),noDuke))
  const stats=personalStats(rows)
  assert.equal(stats.games,3)
  assert.equal(stats.wins,2)
  assert.equal(stats.avgScore,83)
  assert.equal(stats.byDuke.length,2)
  const recent=personalStats(rows,Date.parse('2026-12-01T00:00:00Z'))
  assert.equal(recent.games,2)
  assert.equal(recent.wins,2)
  assert.equal(recent.byDuke[0].best,91)
  assert.equal(combineProfile(base,rows).summary.avgScore,76)
})

const waitUntil=async predicate=>{
  for(let i=0;i<120;i++){
    if(predicate())return
    await new Promise(resolve=>setTimeout(resolve,5))
  }
  assert.fail('Test sync stalled')
}

test('automatic retries recover after offline login, service failure and a stalled response',async()=>{
  let calls=0
  const transport=async()=>{
    calls++
    if(calls===1)throw TypeError('offline')
    if(calls===2)return response({status:503,ok:false})
    if(calls===3)return new Promise(()=>{})
    return response()
  }
  const sync=createOnlineSync(login(),transport,{retryMs:2,maxRetryMs:4,timeoutMs:8})
  const reports=[]
  const unsubscribe=sync.subscribe(()=>reports.push(sync.getSnapshot().status))
  try {
    await sync.setAccount(owner)
    assert.equal(sync.getSnapshot().status,'retry')
    await waitUntil(()=>sync.getSnapshot().status==='ready')
    assert.equal(calls,4)
    assert.equal(reports.filter(s=>s==='retry').length,3)
    assert.deepEqual(sync.getSnapshot().rows,[row()])
  } finally {unsubscribe();sync.dispose()}
})

test('failed refresh retains same-user rows only for transient errors, and clears them on authorization failure',async()=>{
  let status=200
  const sync=createOnlineSync(login(),async()=>response({status,ok:status===200}))
  try {
    await sync.setAccount(owner)
    status=429
    await sync.refresh()
    assert.equal(sync.getSnapshot().status,'retry')
    assert.deepEqual(sync.getSnapshot().rows,[row()])
    status=403
    await sync.refresh()
    assert.deepEqual(sync.getSnapshot(),{owner,rows:[],status:'unavailable'})
  }finally{sync.dispose()}
})

test('rapid foreground calls share a request, late prior account response cannot win after switch',async()=>{
  let current=owner
  const auth={getSession:()=>login({id:current}).getSession()}
  let release,calls=0
  const sync=createOnlineSync(auth,async()=>{
    if(++calls===1)return new Promise(resolve=>{release=resolve})
    return response({json:async()=>feed(chapter)})
  })
  try {
    const first=sync.setAccount(owner)
    assert.equal(sync.refresh(),first)
    await waitUntil(()=>release)
    current='next-user'
    const second=sync.setAccount(current)
    assert.equal(sync.getSnapshot().rows.length,0)
    await second
    release(response())
    await first
    assert.equal(calls,2)
    assert.deepEqual(sync.getSnapshot(),{owner:current,status:'ready',rows:[chapter]})
    await sync.setAccount(null)
    assert.deepEqual(sync.getSnapshot(),{owner:null,status:'idle',rows:[]})
  }finally{sync.dispose()}
})

test('retry timers stop at sign-out and disabled review performs no session lookup',async()=>{
  let calls=0
  const sync=createOnlineSync(login(),async()=>{calls++;throw Error('offline')},{retryMs:2})
  await sync.setAccount(owner)
  await sync.setAccount(null)
  await new Promise(resolve=>setTimeout(resolve,12))
  assert.equal(calls,1)
  sync.dispose()
  const disabled=createOnlineSync({getSession:()=>{calls++;throw Error('disabled')}})
  await disabled.setAccount(owner)
  await disabled.refresh()
  disabled.dispose()
  assert.equal(calls,1)
})

test('personal filters obey exact viewer, table size, Duke and rolling period',()=>{
  const snapshot={owner,rows:[row(),chapter],status:'ready'}
  for(const other of [null,undefined,'other',owner.toUpperCase()])assert.deepEqual(ownRows(snapshot,other),[])
  assert.deepEqual(ownRows(snapshot,owner,{count:'4plus'}),[row()])
  assert.deepEqual(ownRows(snapshot,owner,{count:'3'}),[])
  assert.deepEqual(ownRows(snapshot,owner,{count:'2',duke:chapter.dukeSlug}),[chapter])
  assert.deepEqual(ownRows(snapshot,owner,{time:'30d'},Date.parse('2026-12-31T00:00:00Z')),[row()])
})

// This check additionally exercises the neighboring Play review if present.
// It imports only the pure game engine and score projector.
const play=process.env.PLAY_REVIEW_ROOT
  ? new URL('./',pathToFileURL(resolve(process.env.PLAY_REVIEW_ROOT,'score-result.js')))
  : new URL('../../valeria-legacy-review/',import.meta.url)
test('Play board and Score agree on every Duke, each table size, No Duke and a finished chapter',
  {skip:!existsSync(new URL('score-result.js',play))},async()=>{
    const {start,act,view}=await import(new URL('engine.js',play))
    const {afterMove,toStory}=await import(new URL('campaign.js',play))
    const {onlineResults}=await import(new URL('score-result.js',play))
    assert.deepEqual(Object.values(toStory).sort(),[...DUKE_SLUGS].sort())
    const scenarios=Object.keys(toStory).map((duke,i)=>({duke,n:2+i%4,settings:{}}))
    scenarios.push({settings:{noDuke:true},n:3},{n:2,settings:{legacy:{n:17,first:0,rules:[],
      dukes:['waryn','mico'],regions:['Hills','Ruins','Forest','Valley','Mountains']}}})
    for(const {n,duke,settings} of scenarios){
      const seats=Array.from({length:n},(_,i)=>({id:'seat-'+i,name:'Test '+i}))
      const game=start(seats,settings)
      const table={seats,game,...(game.legacy?{campaign:{n:17,phase:'play',draft:{},waiting:[]}}:{})}
      game.first=game.players[0].id
      for(const [i,p] of game.players.entries()){
        if(duke)p.duke=i===0?duke:Object.keys(toStory).filter(k=>k!==duke)[i]
        Object.assign(p,{offered:[],vp:i,gold:0,magic:0,strength:0})
      }
      for(const s of game.stacks.slice(0,5))s.deck=[]
      game.active=game.players.at(-1).id
      game.resting=n===5?game.players.at(-2).id:null
      game.phase='action'
      game.actions=1
      const end=view(game,game.active).moves.find(m=>m.type==='gain'&&m.resource==='strength')
      act(game,game.active,end.id)
      afterMove(table)
      const projected=onlineResults(table,Date.UTC(2026,11,28))
      for (const exported of projected){
        const serverRow={...exported,matchId:'e'.repeat(64)}
        assert.deepEqual(parseFeed(feed(serverRow)),[serverRow])
        assert.deepEqual(Object.keys(exported.inputs),[...STAT_KEYS])
      }
    }
  })
