// The feed is read-only. Only its exact versioned fields enter the profile.
export const PLAY_URL = 'https://play.valeria-ck.org/api/score-results'
export const DUKE_SLUGS = [
  'aguilar_the_gilded_knight',
  'cornelius_the_dreamer',
  'daniela_the_huntress',
  'drakkenstrike',
  'elsyn_saint_of_shadows',
  'elysium_the_allsmith',
  'gurika_the_guardian',
  'high_priestess_marianna',
  'hrothgar_the_conqueror',
  'isabella_the_righteous',
  'jeskala_the_joyous_knight',
  'karsten_the_wolf',
  'lekzandr_the_protector',
  'mico_the_monster_slayer',
  'mulholland_the_brave',
  'node_master_of_swords',
  'pascal_the_gray_hunter',
  'reese_the_firebrand',
  'shem_the_north_sea_guardian',
  'sir_roberts_of_stoneblood',
  'simon_the_unclean',
  'sir_gustavo_the_wrathborn',
  'tsoukalos_the_conspirator',
  'waryn_lord_of_rogues',
  'waybright_the_wise',
] as const
export const STAT_KEYS = [
  'gold', 'magic', 'fight', 'vp', 'hammer', 'helmet', 'key', 'holy', 'citizenCount',
  'monstersCount', 'monsterPoints', 'bossCount', 'lieutenantCount', 'beastCount',
  'minionCount', 'domainCount', 'domainPoints',
] as const

export type OnlineResult = {
  version: 1
  matchId: string
  finishedAt: string
  mode: 'standard' | 'two-chairs'
  chapter: number | null
  dukeSlug: (typeof DUKE_SLUGS)[number] | null
  inputs: Record<(typeof STAT_KEYS)[number], number>
  scoreTotal: number
  placement: number
  isWinner: boolean
  playerCount: number
}

type JsonObject = Record<string,unknown>
const fail = (): never => { throw Error('Unrecognized online result. No changes were made.') }
function exact(data: unknown, keys: readonly string[]): JsonObject {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).length !== keys.length ||
      keys.some(k => !Object.prototype.hasOwnProperty.call(data,k))) return fail()
  return data as JsonObject
}
function integer(n: unknown, min=0, max=999999) {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n<min || n>max) return fail()
  return n
}

function parseResult(value: unknown): OnlineResult {
  const fields = ['version','matchId','finishedAt','mode','chapter','dukeSlug','inputs','scoreTotal','placement','isWinner','playerCount']
  const r=exact(value,fields)
  if (r.version!==1 || typeof r.matchId!=='string' || !/^[0-9a-f]{64}$/.test(r.matchId)) return fail()
  if (typeof r.finishedAt!=='string' || !Number.isFinite(Date.parse(r.finishedAt)) ||
      new Date(r.finishedAt).toISOString()!==r.finishedAt) return fail()
  if (r.mode!=='two-chairs' && r.mode!=='standard') return fail()
  if (r.dukeSlug!==null && !(DUKE_SLUGS as readonly unknown[]).includes(r.dukeSlug)) return fail()
  const playerCount=integer(r.playerCount,2,5)
  const placement=integer(r.placement,1,playerCount)
  if (r.isWinner!==(placement===1)) return fail()
  if (r.mode==='two-chairs' && (playerCount!==2 || r.dukeSlug===null)) return fail()
  if (r.mode==='standard' && r.chapter!==null) return fail()
  const inputs=exact(r.inputs,STAT_KEYS)
  return {
    version:1,matchId:r.matchId,finishedAt:r.finishedAt,mode:r.mode,
    chapter:r.mode==='two-chairs' ? integer(r.chapter,1,24) : null,
    dukeSlug:r.dukeSlug as OnlineResult['dukeSlug'],
    inputs:Object.fromEntries(STAT_KEYS.map(k=>[k,integer(inputs[k])])) as OnlineResult['inputs'],
    scoreTotal:integer(r.scoreTotal),placement,isWinner:placement===1,playerCount,
  }
}

export function parseFeed(payload: unknown): OnlineResult[] {
  const feed=exact(payload,['version','results'])
  if (feed.version!==1 || !Array.isArray(feed.results)) return fail()
  const rows=new Map<string,OnlineResult>()
  for (const value of feed.results) {
    const row=parseResult(value)
    const previous=rows.get(row.matchId)
    if (previous && JSON.stringify(previous)!==JSON.stringify(row)) return fail()
    rows.set(row.matchId,row)
  }
  return [...rows.values()].sort((a,b)=>b.finishedAt.localeCompare(a.finishedAt)||a.matchId.localeCompare(b.matchId))
}

type ProfileRow = { sessionId:string; dukeSlug:string; totalScore:number; rank:number; playerCount:number; updatedAt:string }
export type ProfileBase = { summary:{games:number;wins:number;avgScore:number}; history:ProfileRow[] }
export const onlineId = (id:string) => 'play:'+id

// Always recompute from the original RPC history to avoid accumulating
// duplicate records or averaging a previously rounded average.
export function combineProfile<T extends ProfileBase>(source:T, results:readonly OnlineResult[]):T {
  if (!results.length && !source.history.some(r=>r.sessionId.startsWith('play:'))) return source
  if (source.summary.games!==source.history.length) {
    throw Error('Complete Score history is required before including online games.')
  }
  const physical=source.history.filter(r=>!r.sessionId.startsWith('play:'))
  const additions=parseFeed({version:1,results}).map(r=>({
    sessionId:onlineId(r.matchId),dukeSlug:r.dukeSlug ?? '',totalScore:r.scoreTotal,
    rank:r.placement,playerCount:r.playerCount,updatedAt:r.finishedAt,
  }))
  const history=[...physical,...additions].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))
  const total=history.reduce((sum,r)=>sum+r.totalScore,0)
  return {...source,history,summary:{
    games:history.length,wins:history.filter(r=>r.rank===1).length,
    avgScore:history.length ? Math.round(total*100/history.length)/100 : 0,
  }}
}

export function personalStats(rows:readonly OnlineResult[],since=0) {
  const scoped=rows.filter(r=>Date.parse(r.finishedAt)>=since)
  const wins=scoped.filter(r=>r.isWinner).length
  const games=scoped.length
  const avgScore=games ? scoped.reduce((sum,r)=>sum+r.scoreTotal,0)/games : 0
  const byDuke=DUKE_SLUGS.flatMap(slug=>{
    const matching=scoped.filter(r=>r.dukeSlug===slug)
    if(!matching.length)return []
    return [{slug,games:matching.length,wins:matching.filter(r=>r.isWinner).length,
      best:Math.max(...matching.map(r=>r.scoreTotal))}]
  }).sort((a,b)=>b.games-a.games || b.wins-a.wins || a.slug.localeCompare(b.slug))
  return {wins,games,avgScore,byDuke}
}

export type SessionAuth = {
  getSession: () => Promise<{data:{session:{access_token:string;user:{id:string;is_anonymous?:boolean}}|null}; error:unknown}>
}
export type Transport=(url: string,options:RequestInit)=>Promise<Pick<Response,'ok'|'status'|'redirected'|'url'|'json'>>
class TransientFailure extends Error {}

// The existing Score session stays in the auth client. There is no separate
// token store, destination override or account identifier in the request.
export async function readOnlineResults(auth:SessionAuth, owner:string, enabled:boolean,
  transport:Transport|undefined, signal:AbortSignal):Promise<OnlineResult[]> {
  const stopped=()=>{throw Error('Online results unavailable for this account.') }
  let transient=false
  if (!enabled || !owner || !transport || signal.aborted) return stopped()
  async function session() {
    const {data,error}=await auth.getSession()
    if (error || signal.aborted || !data.session?.access_token ||
        data.session.user.is_anonymous || data.session.user.id!==owner) return stopped()
    return data.session
  }
  try {
    const current=await session()
    if(signal.aborted)return stopped()
    transient=true
    const response=await transport(PLAY_URL,{
      method:'GET',headers:{Authorization:'Bearer '+current.access_token,Accept:'application/json'},
      credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal,
    })
    transient=false
    if (response.redirected || response.url!==PLAY_URL) return stopped()
    transient=[408,425,429].includes(response.status)||response.status>=500
    if (!response.ok || response.status!==200) return stopped()
    let payload:unknown
    try {payload=await response.json()}
    catch(error){transient=error instanceof TypeError;return stopped()}
    const results=parseFeed(payload)
    await session()
    if(signal.aborted)return stopped()
    return results
  } catch {
    // A native or browser transport exception may include request details.
    if(transient && !signal.aborted)throw new TransientFailure('Online results unavailable. Retrying.')
    return stopped()
  }
}

export type Snapshot = {
  owner:string|null
  rows:OnlineResult[]
  status:'idle'|'loading'|'ready'|'retry'|'unavailable'
}
type SyncOptions = {retryMs?:number;maxRetryMs?:number;timeoutMs?:number}

// One subscription per Score app root. No network or auth work at module load.
// A late promise, even from a transport ignoring abort, cannot switch accounts.
export function createOnlineSync(auth:SessionAuth,transport?:Transport,
  {retryMs=2000,maxRetryMs=60000,timeoutMs=15000}:SyncOptions={}) {
  const listeners=new Set<()=>void>()
  let state:Snapshot={owner:null,rows:[],status:'idle'}
  let pending:Promise<void>|null=null
  let active:AbortController|null=null
  let timer:ReturnType<typeof setTimeout>|undefined
  let delay=retryMs
  let disposed=false

  function publish(snapshot:Snapshot) {
    state=snapshot
    for(const notify of listeners)notify()
  }
  function stop() {
    clearTimeout(timer)
    active?.abort()
    active=null
    pending=null
    delay=retryMs
  }
  function refresh():Promise<void> {
    const owner=state.owner
    if(disposed || !owner || !transport)return Promise.resolve()
    if(pending)return pending
    clearTimeout(timer)
    const handle=new AbortController()
    active=handle
    // Supabase auth listeners must return before calling another auth method.
    const request=Promise.resolve().then(async()=>{
      if(handle!==active)return
      let timeout:ReturnType<typeof setTimeout>|undefined
      let expired=false
      const cancel=new Promise<never>((_,reject)=>{
        handle.signal.addEventListener('abort',()=>reject(Error('Canceled')),{once:true})
        timeout=setTimeout(()=>{expired=true;handle.abort()},timeoutMs)
      })
      let snapshot:Snapshot
      try {
        const rows=await Promise.race([
          readOnlineResults(auth,owner,true,transport,handle.signal),cancel,
        ])
        if(handle!==active)return
        delay=retryMs
        snapshot={owner,rows,status:'ready'}
      } catch(error) {
        if(handle!==active)return
        if(error instanceof TransientFailure || expired){
          timer=setTimeout(()=>{void refresh()},delay)
          delay=Math.min(maxRetryMs,Math.max(1,delay*2))
          snapshot={owner,rows:state.rows,status:'retry'}
        }else{
          // Never retain another account's history after an auth error.
          snapshot={owner,rows:[],status:'unavailable'}
        }
      } finally { clearTimeout(timeout) }
      if(handle!==active)return
      pending=null
      active=null
      publish(snapshot)
    })
    pending=request
    publish({...state,status:'loading'})
    return request
  }
  function setAccount(owner:string|null):Promise<void> {
    if(disposed)return Promise.resolve()
    if(!owner || owner!==state.owner){
      stop()
      publish({owner:owner || null,rows:[],status:'idle'})
    }
    return refresh()
  }
  function subscribe(notify:()=>void) {
    listeners.add(notify)
    return ()=>{listeners.delete(notify)}
  }
  function dispose(){
    disposed=true
    stop()
    publish({owner:null,rows:[],status:'idle'})
    listeners.clear()
  }
  return {setAccount,refresh,getSnapshot:()=>state,subscribe,dispose}
}

export type OnlineFilters = {
  count?:'all'|'2'|'3'|'4plus'
  time?:'all'|'30d'
  duke?:string|null
}
export function ownRows(snapshot:Snapshot,viewer:string|null|undefined,
    filters:OnlineFilters={},now=Date.now()) {
  if (!viewer || viewer!==snapshot.owner)return []
  const {count='all',time='all',duke}=filters
  return snapshot.rows.filter(r=>
    (!duke || duke==='all' || r.dukeSlug===duke) &&
    (time==='all' || Date.parse(r.finishedAt)>=now-30*86400000) &&
    (count==='all' || (count==='4plus'?r.playerCount>=4:r.playerCount===Number(count))))
}
