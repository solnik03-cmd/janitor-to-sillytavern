function normalize(m,who){
  if(typeof m==='string')m={text:m}
  if(!m||typeof m!=='object')return null
  const text=m.text??m.mes??m.content??m.message??m.body??m.msg
  const author=String(m.author?.name??m.name??m.sender?.name??m.sender_name??(typeof m.author==='string'?m.author:'')??'')
  const type=m.role??m.sender_type??m.sender?.role??(typeof m.sender==='string'?m.sender:m.type)
  const user=m.is_user??m.isUser??m.from_user??(typeof m.is_bot==='boolean'?!m.is_bot:undefined)
  const role=m.is_system===true||type==='system'?'system':user===true||/^(human|user|you|me|вы|я|пользователь)$/i.test(type||author)?'user':
    user===false||/^(ai|char|character|assistant|bot|бот|персонаж)$/i.test(type||author)||author&&author.toLowerCase()===who?.toLowerCase()?'assistant':type==='system'?'system':'unknown'
  const meta=m.extra?.janitorai||{}
  const entries=x=>(Array.isArray(x)?x:[]).map(v=>typeof v==='string'?{url:v}:v).filter(v=>typeof v?.url==='string')
  const links=entries(m.links||meta.links)
  const images=entries(m.images||meta.images||m.extra?.media||(m.image||m.extra?.image?[m.image||m.extra.image]:[]))
  for(const item of entries(m.attachments||m.extra?.files)){
    const list=/^image/i.test(item.type||item.mime_type)||/\.(?:png|jpe?g|gif|webp|avif)(?:\?|$)/i.test(item.url)?images:links
    list.push(item)
  }
  if(typeof text!=='string'&&!images.length&&!links.length)return null
  for(const [full,alt,url] of String(text||'').matchAll(/!?\[([^\]]*)\]\((https?:\/\/[^)]+)\)/g)){
    const list=full.startsWith('!')?images:links
    if(!list.some(x=>x.url===url))list.push(full.startsWith('!')?{url,alt}:{url,title:alt})
  }
  for(const [url] of String(text||'').matchAll(/https?:\/\/[^\s<>()]+/g)){
    if(![...links,...images].some(x=>x?.url===url))links.push({url,title:''})
  }
  return {id:m.id??m.message_id??m.messageId??m.uuid??null,author,role,date:m.date??m.send_date??m.created_at??m.createdAt??m.timestamp??null,
    text:text||'',ooc:m.ooc??/\booc\b|вне роли/i.test(text),images,links}
}
export function parseChat(input,name='',filename=''){
  input=input.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').trim()
  let rows=[]
  if(/\.jsonl?$/i.test(filename)||/^[\[{]/.test(input)&&!filename.endsWith('.txt')){
    let obj
    try{obj=JSON.parse(input)}catch{try{obj=input.split('\n').filter(x=>x.trim()).map(x=>JSON.parse(x))}catch{throw Error('Не удалось прочитать JSON или JSONL')}}
    rows=[obj,obj?.messages,obj?.chat,obj?.chat?.messages,obj?.data?.chat?.messages,obj?.data?.messages,obj?.data,obj?.history,obj?.chats?.[0]?.messages].find(Array.isArray)||[]
    if(obj?.chats?.length>1)throw Error('В файле несколько историй. Выберите одну для импорта.')
  }else{
    for(const line of input.split('\n')){
      const m=line.match(/^(?:\[([^\]]{1,40})\]\s*)?([^:\n]{1,60}):[ \t]+(.*)$/)
      if(m)rows.push({author:m[2].trim(),date:m[1],text:m[3]})
      else if(rows.length)rows.at(-1).text+='\n'+line
      else rows.push({text:line})
    }
  }
  const result=rows.filter(Boolean).map(x=>normalize(x,name)).filter(Boolean)
  if(!result.length)throw Error('В файле не найдены реплики')
  return result
}
// Header and message structure checked against a local ST 1.19.0 chat export.
// The lossless archive remains source-chat.json. Never guess a missing speaker.
export function canNative(rows){
  return rows.length>0&&rows.every(m=>['user','assistant'].includes(m.role))
}
export function nativeChat(rows,name,displayMedia=false){
  if(!canNative(rows))throw Error('Для JSONL определите роли всех реплик.')
  const header={chat_metadata:{},user_name:'unused',character_name:'unused'}
  return [header,...rows.map(m=>{
    const d=m.date!=null?new Date(m.date):null
    const extra={},images=m.images||[],links=m.links||[]
    if(images.length||links.length)extra.janitorai={images,links}
    if(displayMedia&&images.length){
      extra.media=images.filter(x=>{
        try{const u=new URL(x.url);return u.protocol==='https:'&&!u.username&&!u.password&&!/^(localhost$|\[|[\d.]+$)|\.local$/i.test(u.hostname)}catch{return false}
      }).map(x=>({url:x.url,type:'image',title:String(x.caption||x.title||x.alt||''),source:'api'}))
    }
    return {name:m.author||(m.role==='user'?'User':name),is_user:m.role==='user',
      send_date:d&&Number.isFinite(d.getTime())?d.toISOString():'',
      mes:m.text||[...images,...links].map(x=>x.url).join('\n'),extra}
  })].map(m=>JSON.stringify(m)).join('\n')
}
const sig=m=>m.id!=null?'#'+m.id:JSON.stringify([m.role,m.author,m.date,m.text,m.images])
export function prepend(older,newer){
  if(!newer.length)return older
  // Only merge the overlapping boundary. Two identical successive replies can both be real.
  const right=newer.slice(0,older.length).map(sig), left=older.map(sig)
  let n=Math.min(left.length,right.length)
  outer:for(;n>0;n--){
    for(let i=0;i<n;i++)if(left[left.length-n+i]!==right[i])continue outer
    break
  }
  const ids=new Set(newer.filter(m=>m.id!=null).map(m=>String(m.id)))
  return older.slice(0,older.length-n).filter(m=>m.id==null||!ids.has(String(m.id))).concat(newer)
}
export async function collectChat(call,names,signal,onProgress){
  let rows=[],idle=0,ended=false,steps=0
  const start=await call('chat',{...names,move:'bottom'})
  try{
    while(steps++<300){
      await new Promise(r=>setTimeout(r,idle?1100:530))
      signal.throwIfAborted()
      const frame=await call('chat',{...names,url:start.url,move:'older'})
      const next=prepend(frame.messages,rows)
      idle=frame.atStart&&next.length===rows.length?idle+1:0
      rows=next
      onProgress(rows,steps)
      if(idle>=4){ended=true;break}
    }
    return {messages:rows,source:start.url,ended,steps}
  }finally{await call('chat',{url:start.url,restore:start.top}).catch(()=>{})}
}
