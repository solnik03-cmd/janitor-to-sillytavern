import {normalizeBase,providers} from './providers.js'
export {normalizeBase}
export const defaults={id:'legacy',label:'Rout.my',provider:'rout',base:providers.rout[1],model:'',temperature:0.25,context:16384,output:1200,budget:16000,requests:4,reasoning:'',mode:'economy',rates:null}
const storage=()=>chrome.storage
const keyName=id=>id==='legacy'?'secret':'secret:'+id
export async function profiles(){
  return (await storage().local.get('profiles')).profiles||[]
}
export async function setup(){
  await storage().local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
  const {settings,profiles,active}=await storage().local.get(['settings','profiles','active'])
  if(profiles?.length)return profiles.find(x=>x.id===active)||profiles[0]
  const c={...defaults,...settings,mode:settings?.economy===false?'standard':'economy'}
  if(c.base!==defaults.base){c.provider='custom';c.label='Мой API'}
  delete c.economy
  await activate(c)
  return c
}
export async function activate(c){
  const list=await profiles()
  const i=list.findIndex(x=>x.id===c.id)
  list[i<0?list.length:i]=c
  await storage().local.set({profiles:list,active:c.id})
}
export async function forgetKey(id='legacy'){
  await Promise.all(['local','session'].map(a=>storage()[a].remove(keyName(id))))
}
export async function isPersistent(id){
  const k=keyName(id)
  return !!(await storage().local.get(k))[k]
}
export async function getKey(base,id='legacy'){
  const name=keyName(id)
  const k=(await storage().session.get(name))[name]||(await storage().local.get(name))[name]
  return k?.base===normalizeBase(base)?k.key:''
}
export async function checkSecrets(data){
  const keys=(await profiles()).map(p=>keyName(p.id))
  const text=JSON.stringify(data)
  for(const area of ['session','local']){
    for(const entry of Object.values(await storage()[area].get(keys))){
      if(entry?.key&&text.includes(JSON.stringify(entry.key).slice(1,-1)))throw Error('Данные содержат сохранённый ключ. Уберите его перед продолжением.')
    }
  }
}
export async function saveSettings(config,key,persistent){
  const {id}=config,base=normalizeBase(config.base)
  const token=key.trim()||await getKey(base,id)
  if(token&&JSON.stringify(config).includes(JSON.stringify(token).slice(1,-1)))throw Error('Храните ключ только в поле ключа.')
  await checkSecrets(config)
  if(token){
    await storage()[persistent?'local':'session'].set({[keyName(id)]:{base,key:token}})
    await storage()[persistent?'session':'local'].remove(keyName(id))
  }else await forgetKey(id)
  await activate({...config,base})
}
export async function removeProfile(id){
  const list=(await profiles()).filter(p=>p.id!==id)
  if(!list.length)throw Error('Оставьте хотя бы один профиль.')
  await forgetKey(id)
  await storage().local.set({profiles:list})
  return setup()
}
let db
async function open(){
  if(!db)db=new Promise((ok,no)=>{
    const req=indexedDB.open('transfer',1)
    req.onupgradeneeded=()=>{req.result.createObjectStore('draft');req.result.createObjectStore('ai')}
    req.onerror=()=>no(req.error);req.onsuccess=()=>ok(req.result)
  })
  return db
}
async function run(store,mode,fn){
  const conn=await open()
  return new Promise((ok,no)=>{
    const tx=conn.transaction(store,mode),r=fn(tx.objectStore(store))
    tx.oncomplete=()=>ok(r.result);tx.onabort=()=>no(tx.error)
  })
}
export const read=(id,store='draft')=>run(store,'readonly',s=>s.get(id))
export const put=(id,data,store='draft')=>run(store,'readwrite',s=>s.put(data,id))
export const clearAll=()=>Promise.all(['draft','ai'].map(t=>run(t,'readwrite',s=>s.clear())))
