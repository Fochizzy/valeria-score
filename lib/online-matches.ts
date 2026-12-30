import type { OnlineResult, ProfileBase } from './online-results'

type Manual = ProfileBase['history'][number]
type Choice = 'separate' | 'entered'
export type Decision = {
  matchId:string
  sessionId:string
  choice:Choice
  fingerprint:string
}
export type Candidate = {
  online:OnlineResult
  manual:Manual
  reasons:string[]
  choice:Choice|null
  conflict:boolean
}
const day = 24*60*60*1000
// The authenticated caller must scope both histories and local decisions to
// one owner. A time window is for suggestions only. Never infer identity.
function possible(row:OnlineResult, manual:Manual) {
  return !!manual.sessionId && !manual.sessionId.startsWith('play:')
    && row.scoreTotal===manual.totalScore && row.playerCount===manual.playerCount
    && (row.dukeSlug??'')===(manual.dukeSlug??'')
    && Math.abs(Date.parse(row.finishedAt)-Date.parse(manual.updatedAt))<=day
}
function signature(row:OnlineResult, manual:Manual) {
  // A later edit must invalidate the decision, even if it still looks similar.
  return JSON.stringify([1,row.matchId,manual.sessionId,row.finishedAt,manual.updatedAt,
    manual.dukeSlug,manual.totalScore,manual.playerCount,manual.rank,row.placement,row.mode,row.chapter])
}
export function decide(row:OnlineResult,manual:Manual,choice:Choice):Decision {
  if(!possible(row,manual)||(choice!=='entered'&&choice!=='separate'))
    throw Error('Review the current versions of both games first.')
  return {matchId:row.matchId,sessionId:manual.sessionId,choice,fingerprint:signature(row,manual)}
}

export function reviewMatches(rows:readonly OnlineResult[],manual:ProfileBase['history'],
  decisions:readonly Decision[]) {
  const candidates:Candidate[]=[]
  const unique=new Map(rows.map(row=>[row.matchId,row]))
  const byScore=new Map<number,Manual[]>()
  const sessionCounts=new Map<string,number>()
  for(const game of manual){
    sessionCounts.set(game.sessionId,(sessionCounts.get(game.sessionId)??0)+1)
    const group=byScore.get(game.totalScore)??[]
    group.push(game)
    byScore.set(game.totalScore,group)
  }
  const votes=new Map<string, Set<Choice>>()
  for(const d of Array.isArray(decisions)?decisions:[]){
    if(!d || typeof d.fingerprint!=='string'||(d.choice!=='entered'&&d.choice!=='separate'))continue
    const key=JSON.stringify([d.matchId,d.sessionId,d.fingerprint])
    const choices=votes.get(key)??new Set<Choice>()
    choices.add(d.choice)
    votes.set(key,choices)
  }
  const manualLinks=new Map<string,number>(), onlineLinks=new Map<string,number>()
  for(const online of unique.values())for(const game of byScore.get(online.scoreTotal)??[]){
    if(!possible(online,game)||sessionCounts.get(game.sessionId)!==1)continue
    const votesForPair=votes.get(JSON.stringify([online.matchId,game.sessionId,signature(online,game)]))
    const choice=votesForPair?.size===1?[...votesForPair][0]:null
    const reasons=[online.scoreTotal+' points',online.playerCount+' players',
      online.dukeSlug?'Same Duke':'No Duke','Within 24 hours',
      game.rank===online.placement?'Same place':'Different placements']
    candidates.push({online,manual:game,reasons,choice,conflict:false})
    if(choice==='entered'){
      manualLinks.set(game.sessionId,(manualLinks.get(game.sessionId)??0)+1)
      onlineLinks.set(online.matchId,(onlineLinks.get(online.matchId)??0)+1)
    }
  }
  // Do not let one manually scored game absorb several identical rematches.
  // Inconsistent saved decisions require fresh review. Fail open for counts.
  const excluded=new Set<string>(), used=new Set<string>()
  for(const c of candidates)if(c.choice==='entered'){
    if(manualLinks.get(c.manual.sessionId)!==1||onlineLinks.get(c.online.matchId)!==1){
      c.choice=null
      continue
    }
    excluded.add(c.online.matchId)
    used.add(c.manual.sessionId)
  }
  for(const c of candidates)c.conflict=c.choice!=='entered'&&
    (excluded.has(c.online.matchId)||used.has(c.manual.sessionId))
  return {included:[...unique.values()].filter(r=>!excluded.has(r.matchId)),candidates}
}
