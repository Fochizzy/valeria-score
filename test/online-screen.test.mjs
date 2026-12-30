// Headless sync tests. Score's installed TypeScript compiler transforms
// the TSX. The small host below replaces React hooks and native controls with
// deterministic in-memory stand-ins. No Expo app or real session is loaded.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import * as library from '../lib/online-results.ts'
import * as matches from '../lib/online-matches.ts'

const require=createRequire(import.meta.url)
const modules=process.env.SCORE_MODULES
const screenTest=test
const fixture={
  version:1,matchId:'f'.repeat(64),finishedAt:'2026-12-27T20:30:00.000Z',
  mode:'standard',chapter:null,dukeSlug:library.DUKE_SLUGS[2],scoreTotal:91,
  inputs:Object.fromEntries(library.STAT_KEYS.map((k,i)=>[k,i])),
  playerCount:4,placement:1,isWinner:true,
}
function harness(os='ios',enabled=true,options={}){
  const stored=options.stored??new Map()
  const storage=options.storage??{
    getItem:async key=>stored.get(key)??null,
    setItem:async(key,data)=>{stored.set(key,data)},
  }
  const ts=require(modules?resolve(modules,'typescript'):'typescript')
  const source=readFileSync(new URL('../components/OnlineResults.tsx',import.meta.url),'utf8')
  const {outputText}=ts.transpileModule(source,{compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,
  }})
  let authEvent,onState,context,calls=0,session=null
  const cleanups=[]
  const effects=[]
  const focus=[]
  const state=[]
  let pointer=0
  const hooks={
    createContext:()=>({Provider:({value})=>{context=value}}),
    useContext:()=>context,useSyncExternalStore:(_s,get)=>get(),
    useCallback:f=>f,
    useState(v){const k=pointer++;if(!(k in state))state[k]=v;return [state[k],x=>{state[k]=x}]},
    useMemo(f){return f()},
    useEffect(f){effects.push(f)},
    createElement(type,props,...children){
      if(typeof type==='function')return type({...props,children})
      return {type,props,children}
    },
  }
  const native={Platform:{OS:os},StyleSheet:{create:x=>x},
    AppState:{addEventListener:(_event,fn)=>{onState=fn;return {remove:()=>{onState=null}}}},
    Modal:'Modal',View:'View',Text:'Text',SafeAreaView:'SafeAreaView',Pressable:'Pressable',ScrollView:'ScrollView'}
  const storeSource=readFileSync(new URL('../lib/online-review.ts',import.meta.url),'utf8')
  const review={}
  Function('require','exports',ts.transpileModule(storeSource,{compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,
  }}).outputText)(id=>{
    assert.equal(id,'./online-matches')
    return matches
  },review)
  const deps={'../lib/online-review':review,
    '@react-native-async-storage/async-storage':{default:storage},react:{...hooks,default:hooks},'react-native':native,'../lib/online-results':library,
    '@react-navigation/native':{useFocusEffect:f=>focus.push(f)}}
  const exports={}
  Function('require','exports',outputText)(key=>{
    if(!Object.hasOwn(deps,key))throw Error('Unexpected dependency')
    return deps[key]
  },exports)
  const auth={
    getSession:async()=>({data:{session},error:null}),
    onAuthStateChange:fn=>{authEvent=fn;return {data:{subscription:{unsubscribe:()=>{authEvent=null}}}}},
  }
  const base=options.base??{summary:{games:0,wins:0,avgScore:0},history:[]}
  const transport=async()=>{
    calls++
    return {status:200,ok:true,url:library.PLAY_URL,redirected:false,json:async()=>({version:1,results:options.rows??[fixture]})}
  }
  function login(id='fixture',guest=false){
    session=id?{user:{id,is_anonymous:guest},access_token:'INERT-TEST-MARKER'}:null
    authEvent?.(id?'SIGNED_IN':'SIGNED_OUT',session)
  }
  function mount(){
    exports.OnlineProvider({auth,loadManual:options.loadManual??(async()=>base),transport:enabled?transport:undefined,children:null})
    for(const run of effects.splice(0))cleanups.push(run())
  }
  function unmount(){for(const cleanup of cleanups)cleanup?.()}
  function profile(user='fixture',guest=false){
    pointer=0
    return exports.useOnlineResults(user,guest,base)
  }
  function* walk(n){
    if(n==null||typeof n==='boolean')return
    if(Array.isArray(n)){for(const c of n)yield* walk(c);return}
    yield n
    if(n.children)yield* walk(n.children)
  }
  const content=node=>[...walk(node)].filter(n=>typeof n==='string'||typeof n==='number').join('')
  const press=async(label,index=0)=>{
    const items=[...walk(profile().panel)].filter(n=>n.type==='Pressable'&&content(n)===label)
    assert.ok(items[index],'Missing control '+label)
    items[index].props.onPress()
    await tick()
  }
  return {mount,unmount,profile,login,content,press,stored,calls:()=>calls,foreground:()=>onState?.('active'),
    focus:()=>focus.at(-1)(),snapshot:()=>context.getSnapshot(),
    stats:(viewer,filters)=>exports.OnlineStats({viewer,filters}),history:viewer=>exports.OnlineHistory({viewer})}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve))

screenTest('native root syncs a restored session without a profile route, then refreshes on foreground and focus',async()=>{
  const app=harness()
  app.login()
  app.mount()
  await tick()
  assert.equal(app.calls(),1)
  assert.equal(app.snapshot().status,'ready')
  app.foreground()
  await tick()
  assert.equal(app.calls(),2)
  app.profile()
  app.focus()
  await tick()
  assert.equal(app.calls(),3)
  app.unmount()
  assert.equal(app.snapshot().owner,null)
})

screenTest('new sign-in combines personal results automatically and online links open private details',async()=>{
  const app=harness('android')
  app.mount()
  app.login()
  await tick()
  assert.equal(app.calls(),1)
  const p=app.profile()
  assert.deepEqual(p.dashboard.summary,{games:1,wins:1,avgScore:91})
  assert.equal(p.openDetail('physical-session'),false)
  assert.equal(p.openDetail(p.dashboard.history[0].sessionId),true)
  assert.match(app.content(app.profile().panel),/91 points.*VP tokens/)
  assert.doesNotMatch(app.content(app.profile().panel),/Import|Preview|Include in my stats/)
  assert.equal(app.profile('fixture',true).dashboard.summary.games,0)
  assert.equal(app.profile('other').dashboard.summary.games,0)
  app.login(null)
  assert.equal(app.profile().dashboard.summary.games,0)
  app.unmount()
})

screenTest('own account sees private filtered cards in Stats and read-only history in Manage Data',async()=>{
  const app=harness()
  app.mount()
  app.login()
  await tick()
  assert.match(app.content(app.history('fixture')),/Read-only.*91 points/)
  assert.match(app.content(app.stats('fixture',{count:'4plus'})),/1 played.*1 won/)
  assert.equal(app.stats('fixture',{count:'3'}),null)
  assert.equal(app.stats('other',{}),null)
  assert.equal(app.history('other'),null)
  app.unmount()
})

screenTest('web, disabled native and anonymous sessions never access the feed',async()=>{
  for(const [os,enabled,guest] of [['web',true,false],['ios',false,false],['android',true,true]]){
    const app=harness(os,enabled)
    app.mount()
    app.login('fixture',guest)
    await tick()
    assert.equal(app.calls(),0)
    assert.equal(app.profile().panel,null)
    app.unmount()
  }
})

const manual={sessionId:'manual-A',totalScore:fixture.scoreTotal,rank:fixture.placement,
  updatedAt:'2026-12-27T20:45:00.000Z',dukeSlug:fixture.dukeSlug,playerCount:fixture.playerCount}
const base={summary:{games:1,wins:1,avgScore:fixture.scoreTotal},history:[manual]}
const rematch={...fixture,matchId:'e'.repeat(64),finishedAt:'2026-12-27T21:45:00.000Z'}
async function similar(options={}){
  const app=harness('ios',true,{base,...options})
  app.mount()
  app.login()
  await tick()
  return app
}
screenTest('possible match gives reasons, both games count initially, either decision is reversible',async()=>{
  const app=await similar()
  const initial=structuredClone(base)
  assert.equal(app.profile().dashboard.summary.games,2)
  assert.equal(app.stored.size,0)
  await app.press('Review possible matches (1)')
  const text=app.content(app.profile().panel)
  for(const label of ['91 points','4 players','Same Duke','Within 24 hours','Same place',
    'Count separately','Already entered','PLAY VALERIA · ffffffff','SCORE · manual-A'])assert.ok(text.includes(label))
  await app.press('Count separately')
  assert.equal(app.profile().dashboard.summary.games,2)
  assert.match(app.content(app.profile().panel),/COUNTED SEPARATELY/)
  await app.press('Undo decision')
  await app.press('Already entered')
  assert.deepEqual(app.profile().dashboard,base)
  assert.equal(app.profile().displayHistory.length,2)
  assert.match(app.profile().onlineLabel('play:'+fixture.matchId),/Already entered/)
  assert.equal(app.stats('fixture',{}),null)
  assert.match(app.content(app.history('fixture')),/ALREADY ENTERED.*91 points/)
  await app.press('Undo decision')
  assert.equal(app.profile().dashboard.summary.games,2)
  assert.equal(app.snapshot().included.length,1)
  assert.deepEqual(base,initial)
  app.unmount()
})

screenTest('one confirmed match cannot hide an identical rematch or remove its filtered statistics',async()=>{
  const app=await similar({rows:[fixture,rematch]})
  await app.press('Review possible matches (2)')
  await app.press('Already entered')
  const current=app.snapshot()
  assert.equal(current.candidates.filter(c=>c.conflict).length,1)
  assert.equal(current.included.length,1)
  assert.equal(app.profile().dashboard.summary.games,2)
  assert.equal(app.profile().displayHistory.length,3)
  assert.match(app.content(app.stats('fixture',{duke:fixture.dukeSlug,count:'4plus'})),/1 played/)
  assert.equal((app.content(app.history('fixture')).match(/91 points/g)||[]).length,2)
  assert.match(app.content(app.profile().panel),/ANOTHER MATCH CONFIRMED/)
  await app.press('Undo decision')
  assert.equal(app.snapshot().included.length,2)
  app.unmount()
})

screenTest('local choices survive reopening under the same ID only, and clear on account change or sign-out',async()=>{
  const app=await similar()
  await app.press('Review possible matches (1)')
  await app.press('Already entered')
  const [[key,value]]=app.stored
  assert.match(key,/fixture$/)
  assert.doesNotMatch(value,/INERT-TEST-MARKER|access_token|inputs|sharedGuestProfiles/)
  app.login(null)
  assert.equal(app.snapshot().owner,null)
  assert.deepEqual(app.snapshot().decisions,[])
  app.login('second')
  await tick()
  assert.equal(app.profile('second').dashboard.summary.games,2)
  assert.equal(app.profile('fixture').panel,null)
  app.unmount()
  const reopened=await similar({stored:app.stored})
  assert.equal(reopened.profile().dashboard.summary.games,1)
  assert.equal(reopened.profile('fixture',true).panel,null)
  reopened.unmount()
})

screenTest('a manual edit while reviewing cancels a stale choice, omission never hides an online game',async()=>{
  let loaded=base
  const app=await similar({loadManual:async()=>loaded})
  await app.press('Review possible matches (1)')
  loaded={...base,history:[{...manual,updatedAt:'2026-12-27T22:00:00.000Z'}]}
  await app.press('Already entered')
  assert.match(app.content(app.profile().panel),/history changed/)
  assert.equal(app.profile().dashboard.summary.games,2)
  assert.equal(app.stored.size,0)
  await app.press('Already entered')
  assert.equal(app.profile().dashboard.summary.games,1)
  loaded={history:[],summary:{games:0,wins:0,avgScore:0}}
  app.foreground()
  await tick()
  assert.equal(app.snapshot().included.length,1)
  assert.equal(app.snapshot().candidates.length,0)
  assert.equal(app.profile().displayHistory[0].sessionId,'play:'+fixture.matchId)
  app.unmount()
})

screenTest('unavailable history, bad local data and write failures surface warnings and preserve the original count',async()=>{
  const broken=async()=>{throw Error('Synthetic failure')}
  for(const options of [{loadManual:broken},{storage:{getItem:async()=>'{',setItem:broken}},
    {storage:{getItem:async()=>JSON.stringify({version:1,owner:'other',decisions:[]}),setItem:broken}}]){
    const app=await similar(options)
    assert.match(app.content(app.profile().panel),/Could not check saved matches/)
    assert.equal(app.profile().dashboard.summary.games,2)
    assert.equal(app.snapshot().included.length,1)
    app.unmount()
  }
  const app=await similar({storage:{getItem:async()=>null,setItem:broken}})
  await app.press('Review possible matches (1)')
  await app.press('Already entered')
  assert.match(app.content(app.profile().panel),/Could not save/)
  assert.equal(app.profile().dashboard.summary.games,2)
  app.unmount()
})

screenTest('late local reads and saves cannot apply another user’s choice',async()=>{
  let releaseRead,releaseWrite
  const storage={
    getItem:key=>key.endsWith('fixture')?new Promise(resolve=>{releaseRead=resolve}):Promise.resolve(null),
    setItem:()=>new Promise(resolve=>{releaseWrite=resolve}),
  }
  const app=await similar({storage})
  assert.equal(app.snapshot().reviewStatus,'checking')
  app.login('another')
  await tick()
  releaseRead(JSON.stringify({version:1,owner:'fixture',decisions:[matches.decide(fixture,manual,'entered')]}))
  await tick()
  assert.equal(app.snapshot().owner,'another')
  assert.equal(app.snapshot().included.length,1)
  app.unmount()
  const delayed=await similar({storage:{getItem:async()=>null,setItem:storage.setItem}})
  await delayed.press('Review possible matches (1)')
  await delayed.press('Already entered')
  assert.equal(delayed.snapshot().reviewStatus,'saving')
  delayed.login('another')
  await tick()
  releaseWrite()
  await tick()
  assert.equal(delayed.snapshot().owner,'another')
  assert.equal(delayed.snapshot().included.length,1)
  assert.equal(delayed.snapshot().candidates[0].choice,null)
  delayed.unmount()
})
