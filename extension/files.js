import {canNative,nativeChat} from './history.js'
import {generate,getLinks} from './cards.js'
import {json,makePNG} from './binary.js'

function web(value){
  const u=new URL(value)
  if(u.protocol!=='https:'||u.username||u.password||/^(localhost$|\[|[\d.]+$)|\.local$/i.test(u.hostname))throw Error('Разрешены только публичные HTTPS-адреса')
  return u
}
export async function permission(urls){
  const set=new Set()
  for(const url of urls)try{
    const domain=web(url).hostname
    if(!/(^|\.)janitorai\.com$/i.test(domain))set.add('https://'+domain+'/*')
  }catch{}
  const origins=[...set]
  return !origins.length||await chrome.permissions.request({origins})
}
const max=18*1024*1024
export async function imageBlob(value,signal){
  const u=web(value)
  if(!await chrome.permissions.contains({origins:['https://'+u.hostname+'/*']}))throw Error('Нет доступа к домену картинки')
  const res=await fetch(u,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(18000)])})
  if(!res.ok)throw Error('Изображение • HTTP '+res.status)
  const mime=(res.headers.get('content-type')||'').split(';')[0]
  if(!/^image\/(png|jpeg|webp|gif|avif)$/i.test(mime))throw Error('Недопустимый формат изображения')
  const reader=res.body.getReader(),blocks=[]
  let total=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if((total+=value.length)>max){await reader.cancel();throw Error('Изображение больше 18 МБ')}
    blocks.push(value)
  }
  return new Blob(blocks,{type:mime})
}
export async function buildFiles(d,{assets=false,avatar=true,local=null,signal,log=()=>{},only=''}={}){
  const {card,world,book,provenance}=generate(d)
  const files={'character.json':json(card)}
  if(only==='character.json')return files
  if(world){files['lorebook.json']=json(world);files['character-book.json']=json(book)}
  if(d.chat.length)files['source-chat.json']=json({format:'janitor-visible-history/1',source:d.sourceChat,character:card.data.name,collection:d.collection,messages:d.chat})
  if(canNative(d.chat))files['tavern-chat.jsonl']=nativeChat(d.chat,card.data.name,d.displayMedia)
  else if(d.chat.length&&(!only||only==='zip'))log('JSONL пропущен. Укажите автора каждой реплики в разделе «Переписка».')
  if(d.analysis){files['analysis.json']=json(d.analysis);files['summary.md']=d.analysis.summary||'Сводка отсутствует'}
  const links=getLinks(d),manifest=[],cache=new Map()
  files['links.json']=json(links)
  const all=!only||only==='zip'
  let avatarBlob=avatar?local:null,total=0
  if(all)files['IMPORT.txt']=[
    '1. Импортируйте character.png в списке персонажей SillyTavern. character.json — тот же персонаж без изображения.',
    card.data.character_book?'2. Лорбук уже встроен. Не подключайте его второй раз.':world?'2. Загрузите lorebook.json в World Info и подключите к персонажу.':'',
    files['tavern-chat.jsonl']?'3. Откройте персонажа, затем управление чатами и импортируйте только tavern-chat.jsonl.':'Истории для импорта нет. При необходимости проверьте роли в расширении.',
    'source-chat.json и остальные файлы — архив для просмотра. Импорт source-chat.json как чата приведёт к пустым сообщениям.',
    'Вложения сохраняются по ссылкам. Скачанные иллюстрации из assets не устанавливаются автоматически.'
  ].filter(Boolean).join('\n')
  if(all||only==='character.png'){
    for(const entry of links.images){
      signal?.throwIfAborted()
      const url=entry.url
      if(cache.has(url))continue
      const record={url,source:entry.source,alt:entry.alt||'',caption:entry.caption||'',status:'skipped'}
      cache.set(url,true);manifest.push(record)
      const want=entry.source==='avatar'&&avatar&&!local
      if(!want&&(!all||!assets||url===d.fields.avatar&&!avatar))continue
      if(cache.size>120||total>180*1024*1024){record.status='limit';continue}
      try{
        const blob=await imageBlob(url,signal)
        if(want)avatarBlob=blob
        if(assets&&all){
          const ext=blob.type.split('/')[1]
          record.file='assets/'+String(manifest.length).padStart(3,'0')+'.'+ext
          files[record.file]=new Uint8Array(await blob.arrayBuffer());total+=blob.size
        }
        record.status='loaded'
      }catch{signal?.throwIfAborted();record.status='failed';log('Не удалось получить изображение №'+manifest.length+'. URL сохранён.')}
    }
    try{files['character.png']=await makePNG(avatarBlob,card)}
    catch(err){if(!avatarBlob)throw err;avatarBlob=null;files['character.png']=await makePNG(null,card)}
    if(!avatarBlob)log('В PNG использована нейтральная заглушка.')
    log('PNG проверен • метаданные chara совпадают с JSON.')
  }
  files['assets/manifest.json']=json(manifest)
  files['source.json']=json({provenance,original:d.original,edited:d.fields,changes:d.changes,avatar:!(all||only==='character.png')?'not generated':avatarBlob?local?'local':'source':'placeholder',sourceChat:d.sourceChat,analysis:d.analysis?{model:d.analysis.model,processed:d.analysis.processed}:null})
  return files
}
