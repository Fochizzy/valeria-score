import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { AppState, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createOnlineReview, type ManualLoader, type OnlineReview } from '../lib/online-review'
import { useFocusEffect } from '@react-navigation/native'
import {
  combineProfile, createOnlineSync, onlineId, ownRows, personalStats, STAT_KEYS,
  type OnlineFilters, type OnlineResult, type ProfileBase, type SessionAuth, type Transport,
} from '../lib/online-results'

type Auth = SessionAuth & {
  onAuthStateChange: (
    fn:(event:string, session:{user:{id:string;is_anonymous?:boolean}}|null)=>void
  )=>{data:{subscription:{unsubscribe:()=>void}}}
}

const duke = (slug:string|null) => slug
  ? slug.split('_').map(word=>word[0].toUpperCase()+word.slice(1)).join(' ')
  : 'No Duke'
const kind = (row:OnlineResult) => row.mode==='standard' ? 'Standard' : 'Two Chairs · Chapter '+row.chapter
const labels:Record<(typeof STAT_KEYS)[number],string>={
  gold:'Gold',magic:'Magic',fight:'Strength',vp:'VP tokens',hammer:'Workers',
  helmet:'Soldiers',key:'Shadows',holy:'Holy',citizenCount:'Citizens',monstersCount:'Monsters',
  monsterPoints:'Monster points',bossCount:'Bosses',lieutenantCount:'Titans',
  beastCount:'Beasts',minionCount:'Minions',domainCount:'Domains',domainPoints:'Domain points',
}

function Action({label,onPress,quiet=false}:{label:string;onPress:()=>void;quiet?:boolean}) {
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({pressed})=>[s.action,quiet&&s.quiet,pressed&&s.pressed]}>
    <Text style={[s.label,quiet&&s.light]}>{label}</Text>
  </Pressable>
}


const OnlineContext=createContext<OnlineReview|null>(null)

// Keep the browser disconnected even if a caller supplies a transport.
export function OnlineProvider({auth,transport,children,loadManual}:{
  auth:Auth;transport?:Transport;children:React.ReactNode;loadManual:ManualLoader
}) {
  const native=Platform.OS==='web' ? undefined : transport
  const sync=useMemo(()=>createOnlineSync(auth,native),[auth,native])
  const review=useMemo(()=>createOnlineReview(sync,auth,AsyncStorage,loadManual),[sync,auth,loadManual])
  useEffect(()=>{
    if(!native)return
    const stop=review.start()
    let generation=0
    let mounted=true
    function bootstrap(){
      const expected=++generation
      void auth.getSession().then(({data,error})=>{
        if(!mounted || expected!==generation)return
        const user=error?null:data.session?.user
        void sync.setAccount(user && !user.is_anonymous?user.id:null)
      }).catch(()=>{
        if(mounted && expected===generation)void sync.setAccount(null)
      })
    }
    const {data:{subscription}}=auth.onAuthStateChange((event,session)=>{
      generation++
      const user=session?.user
      void sync.setAccount(event==='SIGNED_OUT'||!user||user.is_anonymous?null:user.id)
    })
    bootstrap()
    const lifecycle=AppState.addEventListener('change',event=>{
      if(event==='active')bootstrap()
    })
    return ()=>{
      mounted=false
      subscription.unsubscribe()
      lifecycle.remove()
      stop()
      void sync.setAccount(null)
    }
  },[auth,native,sync,review])
  return <OnlineContext.Provider value={review}>{children}</OnlineContext.Provider>
}

export function useOnlineFeed() {
  const sync=useContext(OnlineContext)
  if(!sync)throw Error('OnlineProvider missing from app root')
  const snapshot=useSyncExternalStore(sync.subscribe,sync.getSnapshot,sync.getSnapshot)
  useFocusEffect(useCallback(()=>{void sync.refresh()},[sync]))
  return {snapshot,review:sync,refreshOnline:sync.refresh}
}

type Feed=ReturnType<OnlineReview['getSnapshot']>
type ReviewProps={snapshot:Feed;review:OnlineReview}
const shortId=(id:string)=>id.slice(0,8)
function ReviewGames({snapshot,review}:ReviewProps) {
  const [visible,setVisible]=useState(false)
  const [limit,setLimit]=useState(10)
  const {candidates,reviewStatus,notice}=snapshot
  const pending=candidates.filter(c=>!c.choice&&!c.conflict).length
  const busy=reviewStatus==='saving'||reviewStatus==='checking'
  const editable=reviewStatus==='ready'
  const status=reviewStatus==='checking' ? 'Checking your Score history…'
    : reviewStatus==='saving' ? 'Saving your choice…'
    : reviewStatus==='idle' ? 'Waiting for a current copy of your games.' : ''
  const close=()=>setVisible(false)
  const updates=<>
    {status?<Text accessibilityLiveRegion="polite" style={s.note}>{status}</Text>:null}
    {notice?<Text accessibilityLiveRegion="polite" style={s.value}>{notice}</Text>:null}
  </>
  return <>
    {updates}
    <Action quiet label={pending?'Review possible matches ('+pending+')':'Review game matches'}
      onPress={()=>setVisible(true)}/>
    {visible?<Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={s.page}>
        <View style={s.bar}>
          <Text style={s.heading}>Review matches</Text>
          <Action quiet label="Close" onPress={close}/>
        </View>
        <ScrollView contentContainerStyle={s.body}>
          <Text style={s.text}>Both games count until you confirm a match. Choose Already entered to count only the Score entry. Both records stay in your history.</Text>
          <Text style={s.note}>Choose Count separately for a rematch. Choices apply to this account on this device. Undo any choice here.</Text>
          {updates}
          {!busy && (!editable || notice)?<Action quiet label="Check again" onPress={()=>{void review.refresh()}}/>:null}
          {editable && !candidates.length?<Text style={s.value}>No possible matches found.</Text>:null}
          {candidates.slice(0,limit).map(pair=>{
            const {online,manual,choice,reasons,conflict}=pair
            return <View key={online.matchId+':'+manual.sessionId} style={s.card}>
              <Text style={s.kicker}>{choice==='entered'?'ALREADY ENTERED':choice==='separate'
                ?'COUNTED SEPARATELY':conflict?'ANOTHER MATCH CONFIRMED':'POSSIBLE MATCH'}</Text>
              <Text style={s.value}>{reasons.join(' · ')}</Text>
              <View style={s.entry}>
                <Text style={s.kicker}>PLAY VALERIA · {shortId(online.matchId)}</Text>
                <Text style={s.text}>{kind(online)} · {new Date(online.finishedAt).toLocaleString()}</Text>
                <Text style={s.text}>{duke(online.dukeSlug)} · {online.scoreTotal} points</Text>
                <Text style={s.note}>Rank {online.placement} of {online.playerCount}</Text>
              </View>
              <View style={s.entry}>
                <Text style={s.kicker}>SCORE · {shortId(manual.sessionId)}</Text>
                <Text style={s.text}>Updated {new Date(manual.updatedAt).toLocaleString()}</Text>
                <Text style={s.text}>{duke(manual.dukeSlug)} · {manual.totalScore} points</Text>
                <Text style={s.note}>Rank {manual.rank} of {manual.playerCount}</Text>
              </View>
              {conflict?<Text style={s.note}>One game already has a confirmed match. Undo that match before confirming another.</Text>:null}
              {editable ? choice ? <Action quiet label="Undo decision" onPress={()=>{void review.save(pair,null)}}/> :
                !conflict ? <>
                  <Action label="Count separately" onPress={()=>{void review.save(pair,'separate')}}/>
                  <Action quiet label="Already entered" onPress={()=>{void review.save(pair,'entered')}}/>
                </> : null : null}
            </View>
          })}
          {candidates.length>limit?<Action quiet label="Show more matches" onPress={()=>setLimit(limit+10)}/>:null}
        </ScrollView>
      </SafeAreaView>
    </Modal>:null}
  </>
}

function onlineTag(snapshot:Feed,sessionId:string) {
  if(!sessionId.startsWith('play:'))return ''
  return snapshot.included.some(r=>onlineId(r.matchId)===sessionId)
    ? 'Play Valeria · ' : 'Play Valeria · Already entered · '
}

type Owner=string|undefined|null
function useDetails(rows:OnlineResult[]) {
  const [detail,setDetail]=useState<string|null>(null)
  const selected=rows.find(r=>onlineId(r.matchId)===detail)
  function openDetail(sessionId:string) {
    if(!sessionId.startsWith('play:'))return false
    setDetail(sessionId)
    return true
  }
  const close=()=>setDetail(null)
  const modal=selected ? <Modal animationType="slide" visible onRequestClose={close} presentationStyle="pageSheet">
    <SafeAreaView style={s.page}>
      <View style={s.bar}>
        <Text style={s.heading}>Play Valeria</Text>
        <Action quiet label="Close" onPress={close} />
      </View>
      <ScrollView contentContainerStyle={s.body}>
        <Text style={s.kicker}>{kind(selected)}</Text>
        <Text style={s.heading}>{duke(selected.dukeSlug)}</Text>
        <Text style={s.text}>{new Date(selected.finishedAt).toLocaleDateString()} · {selected.scoreTotal} points · Rank {selected.placement} of {selected.playerCount}</Text>
        {STAT_KEYS.map(k=><View key={k} style={s.line}>
          <Text style={s.text}>{labels[k]}</Text><Text style={s.value}>{selected.inputs[k]}</Text>
        </View>)}
        <Text style={s.note}>The final score comes from the game, including any chapter effects.</Text>
      </ScrollView>
    </SafeAreaView>
  </Modal> : null
  return {modal,openDetail}
}

export function useOnlineResults<T extends ProfileBase>(user:Owner,guest:boolean,base:T) {
  const {snapshot,refreshOnline,review}=useOnlineFeed()
  const owner=guest ? null : user
  const rows=useMemo(()=>ownRows(snapshot,owner),[snapshot,owner])
  const complete=base.summary.games===base.history.length
  const source=useMemo(()=>complete && rows.length && snapshot.manual
    ? {...base,...snapshot.manual} : base,[complete,base,rows,snapshot.manual])
  const dashboard=useMemo(()=>complete && rows.length
    ? combineProfile(source,snapshot.included) : source,[complete,source,rows,snapshot.included])
  const displayHistory=useMemo(()=>guest?[]:complete && rows.length
    ? combineProfile(source,rows).history : source.history,[guest,complete,source,rows])
  const onlineLabel=(id:string)=>onlineTag(snapshot,id)
  const {modal,openDetail}=useDetails(rows)
  const message=rows.length
    ? (complete ? snapshot.included.length+' of '+rows.length+' online '+(rows.length===1?'game':'games')+' included in your totals.'
      : 'Waiting for complete Score history before combining your totals.')
    : ''
  const notice=snapshot.status==='retry' ? 'Connection interrupted. Retrying automatically.'
    : snapshot.status==='unavailable' ? 'Online games could not be loaded.' : ''
  const panel=owner && owner===snapshot.owner && (message || notice)
    ? <View style={s.card}>
        <Text style={s.kicker}>PLAY VALERIA</Text>
        {message?<Text style={s.text}>{message}</Text>:null}
        {notice?<Text style={s.note}>{notice}</Text>:null}
        {rows.length?<ReviewGames key={owner} snapshot={snapshot} review={review}/>:null}
        {modal}
      </View> : null
  return {dashboard,panel,openDetail,refreshOnline,displayHistory,onlineLabel}
}

export function OnlineStats({viewer,filters}:{viewer:Owner;filters:OnlineFilters}) {
  const {snapshot}=useOnlineFeed()
  const rows=ownRows({...snapshot,rows:snapshot.included},viewer,filters)
  const stats=personalStats(rows)
  if(!stats.games)return null
  return <View style={s.card}>
    <Text style={s.kicker}>YOUR PLAY VALERIA STATS</Text>
    <Text style={s.heading}>{stats.games} played · {stats.wins} won</Text>
    <Text style={s.text}>{Math.round(100*stats.wins/stats.games)}% wins · {stats.avgScore.toFixed(2)} average points</Text>
    {stats.byDuke.map(d=><View key={d.slug} style={s.line}>
      <Text style={[s.text,s.flex]}>{duke(d.slug)}</Text>
      <Text style={s.note}>{d.wins}/{d.games} wins · Best {d.best}</Text>
    </View>)}
    <Text style={s.note}>Personal online results stay separate from public rankings.</Text>
  </View>
}

export function OnlineHistory({viewer}:{viewer:Owner}) {
  const {snapshot,review}=useOnlineFeed()
  const rows=ownRows(snapshot,viewer)
  const {modal,openDetail}=useDetails(rows)
  const [visible,setVisible]=useState(10)
  useEffect(()=>setVisible(10),[viewer])
  if(!rows.length)return null
  return <View style={s.card}>
    <Text style={s.kicker}>PLAY VALERIA · {rows.length} FINISHED</Text>
    <Text style={s.note}>Read-only results from Play Valeria. Score exports and history controls apply to games saved in Score.</Text>
    <ReviewGames key={viewer} snapshot={snapshot} review={review}/>
    {rows.slice(0,visible).map(r=><Pressable accessibilityRole="button" key={r.matchId}
      style={({pressed})=>[s.record,pressed&&s.pressed]} onPress={()=>openDetail(onlineId(r.matchId))}>
      {!snapshot.included.some(item=>item.matchId===r.matchId)?<Text style={s.kicker}>ALREADY ENTERED</Text>:null}
      <Text style={s.note}>{new Date(r.finishedAt).toLocaleDateString()} · {kind(r)}</Text>
      <Text style={s.value}>{duke(r.dukeSlug)} · {r.scoreTotal} points</Text>
      <Text style={s.text}>Rank {r.placement} of {r.playerCount} ›</Text>
    </Pressable>)}
    {rows.length>visible?<Action quiet label="Show more online games" onPress={()=>setVisible(visible+10)}/>:null}
    {modal}
  </View>
}

const s=StyleSheet.create({
  page:{flex:1,backgroundColor:'#151326'}, flex:{flex:1},
  bar:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:16,gap:10},
  body:{paddingHorizontal:20,paddingBottom:40,gap:16},
  card:{backgroundColor:'#26223d',padding:16,borderRadius:18,gap:10,marginBottom:14},
  line:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:14},
  entry:{padding:12,borderRadius:10,gap:6,backgroundColor:'#19172c'},
  record:{backgroundColor:'#28233f',padding:14,borderRadius:12,gap:6},
  heading:{color:'#fff8ea',fontSize:22,fontWeight:'800',flexShrink:1},
  kicker:{color:'#f0c984',fontSize:12,fontWeight:'800',letterSpacing:1.5},
  text:{color:'#fcf6ea',fontSize:16,lineHeight:22},
  note:{color:'#d0cade',fontSize:14,lineHeight:20,flexShrink:1},
  value:{color:'#f3d18f',fontSize:16,fontWeight:'700'},
  action:{paddingVertical:12,paddingHorizontal:16,minHeight:46,borderRadius:12,backgroundColor:'#f4ce8b',justifyContent:'center'},
  label:{textAlign:'center',fontSize:16,fontWeight:'700',color:'#241f35'},
  quiet:{backgroundColor:'#37314f'}, light:{color:'#fff4dc'}, pressed:{opacity:0.75},
})
