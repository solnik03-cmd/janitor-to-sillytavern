import {selected,category,categories} from './memory.js'
export const names={title:'Название',chatName:'Имя в чате',author:'Автор',authorUrl:'Профиль автора',url:'Исходная страница',avatar:'Аватар',bio:'Публичное био',personality:'Личность',scenario:'Сценарий',greetings:'Начальные сообщения',examples:'Примеры диалогов',extra:'Другие персонажи',description:'Дополнительное описание V2',tags:'Теги',rating:'Возрастной рейтинг',warnings:'Предупреждения',created:'Создано',updated:'Обновлено',published:'Опубликовано'}
export const states={available:'Доступно',empty:'Пустое',hidden:'Скрыто автором',missing:'Не обнаружено',ai:'Адаптация ИИ',chat:'Из переписки',original:'Оригинал',manual:'Отредактировано'}
export function books(entries,name){
  const valid=selected(entries)
  if(!valid.length)return {}
  const book={name,description:'Заметки для продолжения истории',extensions:{},entries:[]},world={entries:{}}
  valid.forEach((e,id)=>{
    const keys=[...new Set(e.keys.map(x=>x.trim()).filter(Boolean))],comment=categories[category(e)]+' · '+(e.comment||keys[0]||'Память '+(id+1)),content=e.content.trim(),constant=!!e.constant
    if(!constant&&!keys.length)throw Error('Для записи «'+comment+'» укажите ключи или включите постоянную активацию.')
    const priority=100+id
    book.entries.push({id,keys,secondary_keys:[],comment,content,constant,selective:false,enabled:true,insertion_order:priority,position:'before_char',extensions:{position:0,probability:100,useProbability:true}})
    world.entries[id]={uid:id,key:keys,keysecondary:[],comment,content,constant,selective:false,order:priority,position:0,disable:false,addMemo:true,displayIndex:id,probability:100,useProbability:true,depth:4,selectiveLogic:0,group:'',groupWeight:100,preventRecursion:false,excludeRecursion:false,extensions:{}}
  })
  return {book,world}
}
export function generate(d){
  const f=d.fields, name=(f.chatName||f.title||'').trim()
  if(!name)throw Error('Не удалось определить имя персонажа. Проверьте страницу или укажите его в редакторе.')
  const {book,world}=books(d.lore,name)
  const src=d.original?.fields||{},author=src.author||f.author||'',url=src.url||f.url||''
  const provenance={platform:'JanitorAI',url,title:src.title||f.title||name,chatName:f.chatName||'',author,authorUrl:src.authorUrl||f.authorUrl||'',rating:f.rating||'',warnings:f.warnings||'',created:f.created||'',updated:f.updated||'',published:f.published||'',changes:d.changes,mode:d.original?.mode||'manual'}
  const greetings=(f.greetings||[]).filter(s=>s.trim())
  const notes=[f.bio, [f.rating,f.warnings].filter(Boolean).join(' · '),'JanitorAI · '+(author||'автор не определён'),provenance.authorUrl,url,
    Object.values(d.changes).includes('ai')?'Пользовательская адаптация с помощью ИИ. Содержит интерпретации, не является авторским определением.':''].filter(Boolean).join('\n\n')
  const description=f.description||(!f.personality?f.bio:'')||''
  const data={name,description,personality:description===f.personality?'':f.personality||'',scenario:f.scenario||'',first_mes:greetings[0]||'',alternate_greetings:greetings.slice(1),mes_example:f.examples||'',creator_notes:notes,creator:author,tags:f.tags||[],system_prompt:'',post_history_instructions:'',character_version:'1.0',extensions:{janitorai:provenance}}
  if(book&&d.embed!==false)data.character_book=book
  return {card:{spec:'chara_card_v2',spec_version:'2.0',data},world,book,provenance}
}
export function blank(){
  return {fields:{},original:null,changes:{},chat:[],lore:[],embed:true,sourceChat:'',analysis:null}
}
export function fromPage(page){
  const d=blank()
  d.original=structuredClone(page);d.fields=structuredClone(page.fields)
  d.original.captured=new Date().toISOString()
  return d
}
export function getLinks(d){
  const images=[],links=[],seen=new Set()
  const push=(list,entry,source)=>{
    if(!entry?.url||!/^https?:\/\//i.test(entry.url))return
    const id=[list===images,entry.url,entry.alt,entry.title,entry.caption,source].join('|')
    if(seen.has(id))return
    seen.add(id);list.push({...entry,source})
  }
  const src=d.original?.fields||d.fields
  push(links,{url:src.url,title:src.title},'original')
  push(links,{url:src.authorUrl,title:src.author},'author')
  if(d.fields.avatar)push(images,{url:d.fields.avatar,alt:d.fields.title||''},'avatar')
  for(const item of d.original?.images||[])push(images,item,'card')
  for(const item of d.original?.links||[])push(links,item,'card')
  for(const [i,m] of d.chat.entries()){
    for(const it of m.images||[])push(images,it,'message-'+(i+1))
    for(const it of m.links||[])push(links,it,'message-'+(i+1))
  }
  return {images,links}
}
