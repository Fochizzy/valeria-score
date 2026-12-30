import { decide, reviewMatches, type Decision } from './online-matches'
import type { createOnlineSync, ProfileBase, SessionAuth, Snapshot } from './online-results'

type Storage = {
  getItem(key:string):Promise<string|null>
  setItem(key:string,value:string):Promise<void>
}
type Sync=ReturnType<typeof createOnlineSync>
type Matches=ReturnType<typeof reviewMatches>
type Pair=Matches['candidates'][number]
type ReviewState=Snapshot & Matches & {
  manual:ProfileBase|null
  decisions:Decision[]
  reviewStatus:'idle'|'checking'|'ready'|'saving'|'failed'
  notice:string
}
export type ManualLoader=()=>Promise<ProfileBase>
const key=(owner:string)=>'@valeria-score/play-review/v1/'+encodeURIComponent(owner)

function fresh(feed:Snapshot):ReviewState {
  return {...feed,manual:null,decisions:[],included:feed.rows,candidates:[],reviewStatus:'idle',notice:''}
}
function unpack(value:string|null,owner:string):Decision[] {
  if(value===null)return []
  const envelope=JSON.parse(value)
  if(envelope?.version!==1 || envelope.owner!==owner || !Array.isArray(envelope.decisions) ||
      !envelope.decisions.every((d:Decision)=>d && typeof d.sessionId==='string' &&
        typeof d.matchId==='string' && (d.choice==='entered'||d.choice==='separate'))) {
    throw Error('Unreadable decisions')
  }
  return envelope.decisions
}

// This store keeps one authenticated account in memory. It never writes a
// manual game, an online game, an auth token, a name or any guest record.
export function createOnlineReview(sync:Sync,auth:SessionAuth,storage:Storage,loadManual:ManualLoader) {
  let state=fresh(sync.getSnapshot())
  const listeners=new Set<()=>void>()
  let writing:Promise<void>|null=null

  function publish(value:ReviewState) {
    state=value
    for(const fn of listeners)fn()
  }
  function subscribe(fn:()=>void) {
    listeners.add(fn)
    return ()=>{listeners.delete(fn)}
  }
  async function signedIn(owner:string) {
    const {data,error}=await auth.getSession()
    if(error || !data.session || data.session.user.id!==owner || data.session.user.is_anonymous)
      throw Error('Session changed')
  }
  async function manualFor(owner:string) {
    await signedIn(owner)
    const {summary,history}=await loadManual()
    await signedIn(owner)
    if(!summary || !Array.isArray(history) || summary.games!==history.length ||
      history.some(r=>!r.sessionId || r.sessionId.startsWith('play:')))throw Error('Incomplete history')
    return {summary,history}
  }
  function combine(value:ReviewState,manual:ProfileBase,decisions:Decision[]):ReviewState {
    return {...value,...reviewMatches(value.rows,manual.history,decisions),manual,decisions,
      reviewStatus:'ready',notice:''}
  }
  async function read(feed:Snapshot) {
    const owner=feed.owner
    if (!owner || !feed.rows.length || feed.status==='unavailable') {
      publish(fresh(feed))
      return
    }
    if (feed.status!=='ready') {
      // The sync engine retains the exact prior rows on transient failures.
      publish(state.owner===owner && state.rows===feed.rows && state.manual
        ? {...state,...feed,reviewStatus:'idle'} : fresh(feed))
      return
    }
    const current:ReviewState={...fresh(feed),reviewStatus:'checking'}
    publish(current)
    try {
      // A quick account switch may race a native write already in progress.
      if(writing)await writing.catch(()=>{})
      if(current!==state)return
      const [manual,value]=await Promise.all([manualFor(owner),storage.getItem(key(owner))])
      if(current!==state)return
      const decisions=unpack(value,owner)
      publish(combine(current,manual,decisions))
    } catch {
      if(current===state)publish({...current,reviewStatus:'failed',
        notice:'Could not check saved matches. All games count until the next successful check.'})
    }
  }
  function start() {
    const update=()=>{void read(sync.getSnapshot())}
    const unsubscribe=sync.subscribe(update)
    update()
    return ()=>{
      unsubscribe()
      publish(fresh({owner:null,status:'idle',rows:[]}))
    }
  }

  async function save(pair:Pair,choice:Decision['choice']|null) {
    const previous=state
    const owner=previous.owner
    if(!owner || previous.reviewStatus!=='ready' || !previous.candidates.includes(pair) ||
      (choice==='entered' && pair.conflict))return
    const current:ReviewState={...previous,reviewStatus:'saving',notice:''}
    publish(current)
    try {
      // Confirm the manual entry still exists and has the same meaning.
      // A deletion or edit since opening the modal must never hide a game.
      const manual=await manualFor(owner)
      if(current!==state)return
      const latest=combine(current,manual,previous.decisions)
      const target=latest.candidates.find(c=>c.online.matchId===pair.online.matchId &&
        c.manual.sessionId===pair.manual.sessionId)
      if(!target || target.choice!==pair.choice || (target.conflict && choice==='entered') ||
        JSON.stringify(decide(target.online,target.manual,'separate'))!==
        JSON.stringify(decide(pair.online,pair.manual,'separate'))) {
        publish({...latest,notice:'Score history changed. Review the updated games before choosing.'})
        return
      }
      const decisions=previous.decisions.filter(d=>
        d.matchId!==pair.online.matchId || d.sessionId!==pair.manual.sessionId)
      if(choice)decisions.push(decide(target.online,target.manual,choice))
      const next=combine(current,manual,decisions)
      const payload=JSON.stringify({version:1,owner,decisions})
      const job=storage.setItem(key(owner),payload)
      writing=job
      try {await job} finally {if(writing===job)writing=null}
      if(current===state)publish(next)
    } catch {
      if(current===state)publish({...previous,notice:'Could not save this choice. Your previous decision still applies.'})
    }
  }
  return {start,save,getSnapshot:()=>state,subscribe,refresh:sync.refresh}
}

export type OnlineReview=ReturnType<typeof createOnlineReview>
