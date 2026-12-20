import test from 'node:test'
import assert from 'node:assert/strict'
import {providers,normalizeBase,efforts} from '../extension/providers.js'
import {api,catalog} from '../extension/api.js'
import {setup,profiles,getKey,saveSettings,removeProfile,checkSecrets} from '../extension/store.js'
import {generate,fromPage,books} from '../extension/cards.js'
import {greetingOptions,fromFields,selected,categories,addUnique} from '../extension/memory.js'
import {normalizeAI} from '../extension/analysis.js'
import {nativeChat,parseChat,canNative} from '../extension/history.js'
import fs from 'node:fs'

function storage(seed={}){
 const data=structuredClone(seed)
 return {setAccessLevel(){},get(keys){
   const list=Array.isArray(keys)?keys:[keys]
   return structuredClone(Object.fromEntries(list.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]])))
 },set(obj){Object.assign(data,structuredClone(obj))},remove(k){delete data[k]}}
}
const local=storage({settings:{model:'old-id',economy:false}})
globalThis.chrome={storage:{local,session:storage()}}
const messages=[{role:'system',content:'policy'},{role:'user',content:'fixture'}]
const providerModels={rout:'mock',openai:'gpt-5',anthropic:'claude-sonnet-4-6',openrouter:'demo/model',gemini:'gemini-3-flash',deepseek:'deepseek-v4-pro',xai:'grok-3-mini',ollama:'gpt-oss',lmstudio:'local',custom:'manual'}
test('Permissions are optional outside JanitorAI. No plain HTTP remote access',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../extension/manifest.json',import.meta.url)))
 assert(manifest.host_permissions.every(x=>x.endsWith('janitorai.com/*')))
 assert(manifest.optional_host_permissions.includes('http://localhost/*'))
 for(const url of ['http://localhost.example.net','http://192.168.1.1','https://user@localhost','https://example.org/#x','file:///c:/','https://example.org/v1/models'])assert.throws(()=>normalizeBase(url))
 assert.equal(normalizeBase('http://127.0.0.1:1234/v1/'),'http://127.0.0.1:1234/v1')
})
test('Legacy settings migration and credentials isolated on profile, base, removal',async()=>{
 const token=crypto.randomUUID()
 const c=await setup()
 assert.equal(c.model,'old-id');assert.equal(c.mode,'standard')
 await saveSettings(c,token,true)
 await saveSettings({...c,id:'second'},'',false)
 assert.equal(await getKey(c.base,'second'),'')
 assert.equal(await getKey(c.base),token)
 assert.equal(await getKey('https://example.org'),'')
 assert(!JSON.stringify(await profiles()).includes(token))
 await assert.rejects(checkSecrets({content:token}))
 await saveSettings({...c,base:'https://example.org'},'',false)
 assert.equal(await getKey(c.base),'')
 await removeProfile('second')
 assert.equal((await profiles()).length,1)
})
for(const [provider,[label,base]] of Object.entries(providers))test(label+' · models, auth, limits and request mapping',async t=>{
 const key=['ollama','lmstudio','custom'].includes(provider)?'':crypto.randomUUID()
 const c={provider,id:provider,label,base:base||'https://example.org/v1',model:providerModels[provider],output:2048,reasoning:'high',temperature:.2}
 await saveSettings(c,key,false)
 const signal=new AbortController().signal
 let count=0
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
   ++count
   const native=provider==='anthropic'
   assert.equal(opt.redirect,'error')
   assert.equal(opt.credentials,'omit')
   assert(!key||!JSON.stringify([url,opt.body]).includes(key))
   if(native){assert(opt.headers['x-api-key']===key);assert(!opt.headers.Authorization);assert(opt.headers['anthropic-version'])}
   else assert(opt.headers.Authorization===(key?'Bearer '+key:undefined))
   if(count===1){
     assert.equal(url,c.base+'/models')
     return Response.json({data:[{id:c.model,pricing:{prompt:'0.000002',completion:'0.000005'}}]})
   }
   const data=JSON.parse(opt.body)
   assert.equal(url,c.base+(native?'/messages':'/chat/completions'))
   assert.equal(data.model,c.model)
   assert.equal(provider==='openai'?data.max_completion_tokens:data.max_tokens,c.output)
   if(['deepseek','gemini','openai','xai','anthropic'].includes(provider))assert(!('temperature' in data))
   if(provider==='openrouter')assert.equal(data.reasoning.effort,'high')
   else if(!native)assert.equal(data.reasoning_effort,'high')
   if(native){
     assert.equal(data.output_config.effort,'high')
     assert.equal(data.system,'policy')
     assert.deepEqual(data.messages,[messages[1]])
     return Response.json({content:[{type:'thinking',thinking:'ignored'},{type:'text',text:'ok'}],usage:{input_tokens:50,output_tokens:22}})
   }
   return Response.json({choices:[{message:{content:'ok'}}],usage:{prompt_tokens:50,completion_tokens:22}})
 })
 const list=await catalog(c,signal)
 assert.equal(list[0].id,c.model)
 if(provider==='openrouter')assert.equal(list[0].rates.input,2)
 const res=await api(c,{messages},signal)
 assert.equal(res.choices[0].message.content,'ok')
 assert.equal(res.usage.prompt_tokens+res.usage.completion_tokens,72)
 assert.equal(count,2)
})
test('No secret reflection, no retries on HTTP or malformed content',async t=>{
 const c=(await profiles()).find(x=>x.id==='openai')
 const token=await getKey(c.base,c.id)
 const responses=[Response.json({echo:token}),new Response(token,{status:429}),new Response(token,{status:500}),new Response('invalid')]
 let count=0
 t.mock.method(globalThis,'fetch',async()=>responses[count++])
 for(const pattern of [/секрет/,/429/,/500/,/JSON/]){
   await assert.rejects(api(c,{messages},new AbortController().signal),e=>!e.message.includes(token)&&pattern.test(e.message))
 }
 assert.equal(count,4)
 assert.deepEqual(efforts('xai','other'),[])
})
test('Full greetings, attribution, chat fallback, AI details never include explicit guesses',()=>{
 const long='Вступление\n'.repeat(5000)
 const d=fromPage({fields:{title:'Ива',greetings:[long,'Другой путь']}})
 d.chat=[{role:'user',text:'Первая'},{role:'assistant',text:long}]
 d.analysis=normalizeAI(JSON.stringify({summary:'Завязка',inferences:['Может быть'],character:{внешность:'Плащ',речь:'Спокойная'},card:{greetings:['ИИ']}}))
 assert.equal(greetingOptions(d).chat[0],long)
 assert.equal(greetingOptions(d).ai[0],'ИИ')
 d.changes.description='ai'
 Object.assign(d.fields,d.analysis.card,{greetings:greetingOptions(d).original})
 const {card}=generate(d)
 assert.equal(card.data.first_mes,long)
 assert.match(card.data.description,/Плащ/);assert.match(card.data.personality,/Спокойная/)
 assert(!JSON.stringify(card).includes('Может быть'))
 assert.match(card.data.creator_notes,/адаптация/)
 assert(d.analysis.missing.includes('мотивация'))
})
test('All eight categories, exclusions, activations and normalized deduplication',()=>{
 const list=[]
 addUnique(list,Object.keys(categories).map(category=>({category,content:category,keys:[category]})))
 addUnique(list,[{content:'  PEOPLE.  ',keys:['one']}])
 assert.equal(list.length,8)
 list[1].include=false
 const {book,world}=books(list,'История')
 assert.equal(book.entries.length,7);assert.equal(Object.keys(world.entries).length,7)
 assert(!JSON.stringify(world).includes('groups'))
 assert.equal(selected(fromFields({personality:'Черта',scenario:'Начало'})).length,0)
})
test('Media metadata survives JSONL. External loading requires opt-in',()=>{
 const chat=parseChat(JSON.stringify([{is_user:false,name:'Ива',mes:'А\nБ',attachments:[{url:'https://example.org/image.png',caption:'Море'},{url:'https://example.org/note.pdf'}]}]))
 const native=nativeChat(chat,'Ива')
 assert(!JSON.parse(native.split('\n')[1]).extra.media)
 assert.deepEqual(parseChat(native,'Ива','test.jsonl')[0].images,chat[0].images)
 assert.equal(JSON.parse(nativeChat(chat,'Ива',true).split('\n')[1]).extra.media[0].title,'Море')
 assert(!canNative(parseChat('[{"role":"system","mes":"test","is_user":false}]')))
})
