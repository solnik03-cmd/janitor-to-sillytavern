import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import net from 'node:net'
const dir=path.resolve(process.env.EXPORT_TEST_DIR||'build/export-tests')
const version=process.env.ST_VERSION||'1.19.1'
assert(['1.19.0','1.19.1'].includes(version))
const cwd=path.join(dir,'local-st/SillyTavern-'+version)
assert.equal(JSON.parse(fs.readFileSync(cwd+'/package.json')).version,version)
console.log('SillyTavern',version)
const {TavernCardValidator}=await import(pathToFileURL(cwd+'/src/validator/TavernCardValidator.js'))
const {read}=await import(pathToFileURL(cwd+'/src/character-card-parser.js'))
function extract(name){
 const data=fs.readFileSync(dir+'/'+name),files={}
 for(let i=0;data.readUInt32LE(i)===0x04034b50;){
   const end=i+30+data.readUInt16LE(i+26),start=end+data.readUInt16LE(i+28)
   const size=data.readUInt32LE(i+18)
   files[data.subarray(i+30,end).toString()]=data.subarray(start,start+size);i=start+size
 }
 return files
}
const bundles=['JanitorAI-Свет маяка.zip','JanitorAI-Остров.zip'].map(extract)
for(const f of bundles){
 const card=JSON.parse(f['character.json'])
 const validator=new TavernCardValidator(card)
 assert(validator.validateV2(),validator.lastValidationError)
 assert.deepEqual(JSON.parse(read(f['character.png'])),card)
 assert.equal(card.data.alternate_greetings.length,1)
 console.log('Official V2 validator and PNG parser OK',card.data.name,JSON.parse(f['source.json']).avatar)
}
assert(!/onclick|javascript:/i.test(JSON.parse(bundles[0]['source.json']).original.fields.bioHTML))
const srv=net.createServer()
await new Promise(r=>srv.listen(0,'127.0.0.1',r))
const port=srv.address().port
await new Promise(r=>srv.close(r))
const base='http://127.0.0.1:'+port
const config=fs.readFileSync(cwd+'/default/config.yaml','utf8').replace('port: 8000','port: '+port).replaceAll('enabled: true','enabled: false').replace('autoDownload: true','autoDownload: false').replace('enableDownloadableTokenizers: true','enableDownloadableTokenizers: false').replace('autoUpdate: true','autoUpdate: false')
assert(config.includes('listen: false')&&config.includes('disableCsrfProtection: false'))
if(!fs.existsSync(cwd+'/package.json')||!cwd.endsWith('SillyTavern-'+version))throw Error('test copy only')
const configPath=path.join(cwd,'fixture.yaml')
fs.writeFileSync(configPath,config)
const log=fs.openSync(dir+'/server-test.log','w')
const proc=spawn(process.execPath,['server.js','--configPath',configPath,'--port',String(port),'--browserLaunchEnabled','false'],{cwd,windowsHide:true,stdio:['ignore',log,log]})
try{
 let r
 for(let i=0;i<80&&proc.exitCode===null;i++){
   await new Promise(r=>setTimeout(r,500))
   try{r=await fetch(base+'/csrf-token');if(r.ok)break}catch{}
 }
 if(!r?.ok)throw Error('Server did not start. See server-test.log')
 const headers={'X-CSRF-Token':(await r.json()).token,Cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')}
 async function post(api,data){
   const response=await fetch(base+'/api/'+api,{method:'POST',headers:data instanceof FormData?headers:{...headers,'Content-Type':'application/json'},body:data instanceof FormData?data:JSON.stringify(data),signal:AbortSignal.timeout(15000)})
   if(!response.ok)throw Error(api+' '+response.status)
   const result=await response.json();assert(!result.error,api)
   return result
 }
 async function upload(api,data,name,opts={}){
   const body=new FormData()
   body.set('avatar',new Blob([data]),name)
   body.set('file_type',name.split('.').at(-1))
   for(const [k,v] of Object.entries(opts))body.set(k,v)
   return post(api+'/import',body)
 }
 for(const f of bundles){
  const c=JSON.parse(f['character.json']).data
  let avatar
  for(const name of ['character.json','character.png']){
   const res=await upload('characters',f[name],name)
   assert(res.file_name);avatar=res.file_name+'.png'
   const got=await post('characters/get',{avatar_url:avatar})
   assert.equal(got.data.name,c.name);assert.equal(got.data.first_mes,c.first_mes);assert.deepEqual(got.data.alternate_greetings,c.alternate_greetings)
   if(c.character_book)assert.deepEqual(got.data.character_book.entries,c.character_book.entries)
   console.log(name,'import and readback OK',c.name)
  }
  if(f['lorebook.json']){
   assert.equal(JSON.parse(f['source.json']).avatar,'local')
   assert(f['tavern-chat.jsonl'])
   assert.deepEqual(f['tavern-chat.jsonl'].toString().split('\n').slice(1).map(l=>JSON.parse(l).is_user),[false,true,true,false])
   assert(!f['chat.json']&&!f['chat.jsonl']&&f['IMPORT.txt'])
   const chat=JSON.parse(f['source-chat.json']).messages
   const rows=f['tavern-chat.jsonl'].toString().split('\n').slice(1).map(l=>JSON.parse(l))
   assert.deepEqual(rows.map(x=>[x.name,x.mes]),chat.map(x=>[x.author,x.text]))
   assert.equal(rows[0].mes,'Здравствуй!\nВторая строка')
   assert.equal(rows.at(-1).extra.media[0].url,'https://example.org/tower.png')
   assert.equal(c.character_book.entries.length,1)
   const wi=await upload('worldinfo',f['lorebook.json'],'lorebook.json')
   const got=await post('worldinfo/get',{name:wi.name})
   assert.deepEqual(got.entries,JSON.parse(f['lorebook.json']).entries)
   console.log('World Info OK',Object.keys(got.entries).length)
   await post('chats/get',{avatar_url:avatar})
   const input=f['tavern-chat.jsonl']||JSON.stringify({data_visible:[['','Добрый вечер'],['Привет','Где мы?']]})
   const imported=await upload('chats',input,f['tavern-chat.jsonl']?'history.jsonl':'sample.json',{avatar_url:avatar,character_name:c.name,user_name:'Тест'})
   assert(imported.res)
   const out=await post('chats/export',{avatar_url:avatar,file:imported.fileNames[0],format:'jsonl',is_group:false,exportfilename:'sample.jsonl'})
   if(f['tavern-chat.jsonl'])assert.equal(out.result,input.toString())
   else fs.writeFileSync(dir+'/sample.jsonl',out.result)
   console.log('Chat import/export OK',out.result.split('\n').length)
  }
 }
} finally{proc.kill();fs.closeSync(log)}
