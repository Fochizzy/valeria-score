import {test} from 'node:test'
import assert from 'node:assert/strict'
import {decide,reviewMatches} from '../lib/online-matches.ts'
import {combineProfile,DUKE_SLUGS,STAT_KEYS,personalStats} from '../lib/online-results.ts'
const online=Object.freeze({
  version:1,matchId:'a'.repeat(64),mode:'standard',chapter:null,
  dukeSlug:DUKE_SLUGS[2],playerCount:2,finishedAt:'2026-12-27T23:55:00.000Z',
  scoreTotal:51,isWinner:true,placement:1,inputs:Object.fromEntries(STAT_KEYS.map(k=>[k,0])),
})
const manual=Object.freeze({sessionId:'session-1',dukeSlug:online.dukeSlug,
  playerCount:2,updatedAt:'2026-12-28T00:15:00.000Z',totalScore:51,rank:1})
const original={summary:{games:1,wins:1,avgScore:51},history:Object.freeze([manual])}
const rematch={...online,matchId:'b'.repeat(64),finishedAt:'2026-12-28T00:45:00.000Z'}
const separate=decide(online,manual,'separate'), entered=decide(online,manual,'entered')
test('Cross-midnight suggestion changes nothing. Separate and Undo both count the two original records.',()=>{
 for(const decisions of [[],[separate],[]]){
  const {candidates,included}=reviewMatches([online,online],[manual],decisions)
  assert.equal(candidates.length,1)
  assert.equal(candidates[0].choice,decisions.length?'separate':null)
  assert.equal(included.length,1)
  assert.equal(combineProfile(original,included).summary.games,2)
 }
 assert.equal(original.summary.games,1)
 assert.equal(original.history[0],manual)
})
test('Counting one manual entry cannot hide a similar rematch. Both private reports use the same selection.',()=>{
 const rows=Object.freeze([online,rematch,online])
 const decisions=JSON.parse(JSON.stringify([entered,entered]))
 for(let i=0;i<5;i++){
   const {candidates,included}=reviewMatches(rows,[manual],decisions)
   assert.equal(candidates.length,2)
   assert.equal(candidates[0].choice,'entered')
   assert.equal(candidates[1].conflict,true)
   assert.deepEqual(included,[rematch])
   assert.equal(personalStats(included).byDuke[0].games,1)
   assert.deepEqual(combineProfile(original,included).summary,{games:2,wins:2,avgScore:51})
 }
 assert.equal(reviewMatches(rows,[manual],[]).included.length,2)
 assert.equal(rows.length,3)
})
test('Invalid, missing, conflicting and outdated local choices never silently suppress a result',()=>{
 for(const history of [[],[manual,manual],[{...manual,rank:2}],[{...manual,updatedAt:online.finishedAt}]]){
  assert.deepEqual(reviewMatches([online],history,[entered]).included,[online])
 }
 for(const choices of [[null,{},'x'],[{...entered,fingerprint:'old'}],[entered,separate],null]){
  assert.deepEqual(reviewMatches([online],[manual],choices).included,[online])
 }
 const result=reviewMatches([online,rematch],[manual],[entered,decide(rematch,manual,'entered')])
 assert.equal(result.included.length,2)
 assert.ok(result.candidates.every(c=>c.choice===null))
 const other={...manual,sessionId:'session-2'}
 assert.equal(reviewMatches([online],[manual,other],[entered,decide(online,other,'entered')]).included.length,1)
})
test('No guess on Duke, score, count, or far dates. A differing tie-break is visible. No Duke is explicit.',()=>{
 for(const change of [{sessionId:'play:'+online.matchId},{dukeSlug:DUKE_SLUGS[3]},{playerCount:3},
    {updatedAt:'2026-12-28T23:55:00.001Z'},{updatedAt:'invalid'},{totalScore:52}]){
  const item={...manual,...change}
  assert.equal(reviewMatches([online],[item],[]).candidates.length,0)
  assert.throws(()=>decide(online,item,'entered'))
 }
 assert.ok(reviewMatches([online],[{...manual,rank:2}],[]).candidates[0].reasons.includes('Different placements'))
 assert.equal(reviewMatches([{...online,dukeSlug:null}],[{...manual,dukeSlug:''}],[]).candidates.length,1)
})
test('A different owner or a late retry has no matching scoped IDs',()=>{
 const otherPlayer={...online,matchId:'c'.repeat(64)}
 assert.equal(reviewMatches([otherPlayer],[manual],[entered]).candidates[0].choice,null)
 assert.equal(reviewMatches([online],[{...manual,sessionId:'another'}],[entered]).included.length,1)
 assert.deepEqual(reviewMatches([],[manual],[entered]).included,[])
 assert.deepEqual(reviewMatches([online],[manual],[entered]).included,[])
})
