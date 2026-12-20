export const categories={
 people:'Персонажи и NPC',groups:'Организации',places:'Локации',rules:'Правила мира',
 abilities:'Способности и предметы',relations:'Отношения',events:'История событий',state:'Текущее состояние сюжета'
}
export function category(x){
  if(Object.hasOwn(categories,x.category))return x.category
  const label=(x.category||'')+' '+(x.comment||'')
  for(const [key,re] of Object.entries({groups:/организац|гильд|фракц|organi/i,places:/мест|локац|город|place|location/i,rules:/правил|мир|rules/i,abilities:/способност|предмет|магия|артефакт|абилит|abilit|item/i,relations:/отношен|связ|relation/i,events:/истори|событ|event/i,state:/сюжет|текущ|state/i}))if(re.test(label))return key
  return 'people'
}
const canon=s=>s.toLowerCase().replace(/[\s.,!?…]+/gu,' ').trim()
export function selected(list){
  const seen=new Set()
  return list.filter(x=>{
    if(x.include===false||!x.content?.trim())return false
    const key=canon(x.content)
    if(seen.has(key))return false
    seen.add(key);return true
  })
}
export function addUnique(list,rows){
  const seen=new Set(list.map(x=>canon(x.content)))
  for(const row of rows){
    const key=canon(row.content)
    if(key&&seen.has(key))continue
    seen.add(key)
    list.push({...structuredClone(row),category:category(row)})
  }
}
export function fromFields(f){
  const keys=[f.chatName||f.title].filter(Boolean)
  const fields={scenario:['state','Сценарий'],extra:['people','Другие персонажи'],personality:['people','Личность'],description:['people','Описание']}
  return Object.entries(fields).filter(([k])=>f[k]).map(([k,[category,comment]])=>({
    category,comment,keys,constant:false,content:f[k],include:k==='extra'
  }))
}
export function greetingOptions(d){
  const values={}
  const first=d.chat.find(x=>x.role==='assistant'&&x.text?.trim())
  if(d.original?.fields?.greetings?.some(x=>x.trim()))values.original=d.original.fields.greetings
  if(first)values.chat=[first.text]
  if(d.analysis?.card?.greetings?.length)values.ai=d.analysis.card.greetings
  values.manual=d.manualGreetings||[]
  return values
}
