import {payload,completion} from './providers.js'
import {normalizeBase,getKey,checkSecrets} from './store.js'
export async function api(config,body,signal){
  const base=normalizeBase(config.base),token=await getKey(base,config.id),claude=config.provider==='anthropic'
  if(body&&!token&&!['ollama','lmstudio','custom'].includes(config.provider))throw Error('Сохраните API-ключ для выбранного Base URL.')
  const headers={'Content-Type':'application/json'}
  if(claude){headers['anthropic-version']='2023-06-01';headers['anthropic-dangerous-direct-browser-access']='true';if(token)headers['x-api-key']=token}
  else if(token)headers.Authorization='Bearer '+token
  const data=body?payload(config,body):null
  if(body)await checkSecrets(data)
  let response
  try{
    response=await fetch(base+(body?claude?'/messages':'/chat/completions':'/models'),{method:body?'POST':'GET',headers,body:body?JSON.stringify(data):undefined,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(100000)])})
  }catch{signal.throwIfAborted();throw Error('Сеть недоступна или превышено время ожидания. Повтора не будет.')}
  if(response.status===429)throw Error('HTTP 429 • исчерпана квота или превышена частота запросов. Работа остановлена.')
  if(!response.ok)throw Error('Ошибка API • HTTP '+response.status+'. Запрос не повторялся.')
  const raw=await response.text()
  if(token&&raw.includes(token))throw Error('Ответ содержит секрет и отклонён.')
  let obj
  try{obj=JSON.parse(raw)}catch{throw Error('API вернул некорректный JSON.')}
  await checkSecrets(obj)
  return body?completion(config.provider,obj):obj
}
export async function catalog(config,signal){
  const obj=await api(config,null,signal)
  if(!Array.isArray(obj.data))throw Error('Нет списка моделей. Введите ID вручную.')
  return obj.data.filter(m=>typeof m.id==='string'&&(!m.endpoints?.length||m.endpoints.some(e=>e.includes('chat/completions'))))
    .map(m=>({id:m.id,rates:config.provider==='openrouter'&&Number(m.pricing?.prompt)>=0&&Number(m.pricing?.completion)>=0?{id:m.id,input:Number(m.pricing.prompt)*1e6,output:Number(m.pricing.completion)*1e6}:null,available:m.is_available??m.available,multiplier:m.token_multiplier??m.quota_multiplier??m.multiplier}))
    .sort((a,b)=>(a.multiplier??Infinity)-(b.multiplier??Infinity)||a.id.localeCompare(b.id))
}
