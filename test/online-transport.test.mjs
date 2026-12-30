import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import * as feed from '../lib/online-results.ts'
import {onlineTransport as web} from '../lib/online-transport.ts'

// Exercise the actual transport module without loading an app, credentials
// or a native networking stack. Only this in-memory request recorder runs.
const require=createRequire(import.meta.url)
const ts=require(process.env.SCORE_MODULES?resolve(process.env.SCORE_MODULES,'typescript'):'typescript')
const path=new URL('../lib/online-transport.native.ts',import.meta.url)
const code=ts.transpileModule(readFileSync(path,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText
const project='https://zyoqrknojxoqwqftsrab.supabase.co'
const url='https://play.valeria-ck.org/api/score-results'
const bearer='local-session.fixture.example'
const auth={getSession:async()=>({data:{session:{user:{id:'fixture'},access_token:bearer}},error:null})}

function adapter(os,issuer=project,response={}){
  const exports={},calls=[]
  const modules={
    './online-results':feed,
    'react-native':{Platform:{OS:os}},
    'expo/fetch':{fetch:async (destination,request)=>{
      calls.push({destination,request})
      return {status:200,ok:true,redirected:false,url,json:async()=>({version:1,results:[]}),...response}
    }},
  }
  Function('require','exports','process',code)(name=>{
    assert.ok(Object.hasOwn(modules,name))
    return modules[name]
  },exports,{env:{EXPO_PUBLIC_SUPABASE_URL:issuer}})
  return {send:exports.onlineTransport,calls}
}

test('Score selects the native adapter at the root, with no transport for web or another project',()=>{
  const root=readFileSync(new URL('../app/_layout.tsx',import.meta.url),'utf8')
  assert.match(root,/<OnlineProvider\b[^>]*transport=\{onlineTransport\}/)
  assert.equal(web,undefined)
  for(const [os,issuer] of [['web',project],['android',''],['ios',project+'.invalid'],['ios','http://localhost']]){
    const {send,calls}=adapter(os,issuer)
    assert.equal(send,undefined)
    assert.equal(calls.length,0)
  }
})

for(const os of ['android','ios']){
  test(os+' sends a cookie-free, non-redirecting GET only to the fixed Play address',async()=>{
    const {send,calls}=adapter(os,project+'/')
    const {signal}=new AbortController()
    const result=await feed.readOnlineResults(auth,'fixture',true,send,signal)
    assert.deepEqual(result,[])
    assert.deepEqual(calls,[{destination:url,request:{
      method:'GET',credentials:'omit',redirect:'error',signal,
      headers:{Accept:'application/json',Authorization:'Bearer '+bearer,'Cache-Control':'no-store'},
    }}])
    const request=calls[0].request
    await send(url,{...request,headers:{...request.headers,Cookie:'ignored','X-Seat':'ignored'}})
    assert.deepEqual(calls[1],calls[0])
    for(const target of [url+'?user=x',url+'/',url.replace('https:','http:'),url.replace('.org/','.org.invalid/')])
      await assert.rejects(send(target,request))
    for(const invalid of [{body:'x'},{method:'POST'},{redirect:'follow'},{credentials:'include'},
      {signal:AbortSignal.abort()},{headers:{}},{headers:{Authorization:'Bearer bad token'}}])
      await assert.rejects(send(url,{...request,...invalid}))
    assert.equal(calls.length,2)
  })
}

test('A redirected native response cannot supply profile data',async()=>{
  let reads=0
  const {send}=adapter('android',project,{redirected:true,json:async()=>{reads++}})
  await assert.rejects(feed.readOnlineResults(auth,'fixture',true,send,new AbortController().signal))
  assert.equal(reads,0)
})
