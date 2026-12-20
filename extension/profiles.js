import {setup,profiles,activate,saveSettings,getKey,forgetKey,removeProfile,defaults,isPersistent,checkSecrets} from './store.js'
import {providers,efforts,normalizeBase,connect} from './providers.js'
import {catalog} from './api.js'
import {validate} from './analysis.js'

const $=id=>document.getElementById(id)
const option=(text,id)=>new Option(text,id)
const status=s=>{$('settingsStatus').textContent=s}
const keys=['base','model','temperature','context','output','budget','requests','reasoning']
const cache=new Map()
const listFor=c=>cache.get(c.id+'|'+c.base)||[]
const label=c=>c.label+(c.label===providers[c.provider][0]?'':' · '+providers[c.provider][0])
function populate(el,list){
  el.replaceChildren(...list.map(m=>{
    const item=option(m.id+(m.multiplier!=null?' · ×'+m.multiplier:'')+(m.available===false?' · недоступна':''),m.id)
    item.disabled=m.available===false
    return item
  }))
}
function support(reason=$('reasoning').value){
  const levels=efforts($('provider').value,$('model').value)
  $('reasoning').replaceChildren(option('По умолчанию',''),...levels.map(x=>option(x,x)))
  if(levels.includes(reason))$('reasoning').value=reason
  $('reasoning').disabled=!levels.length
  $('support').textContent=(levels.length?'Указывайте reasoning только при поддержке моделью. ':'Для этой модели reasoning не передаётся. ')+'Для ряда моделей температура пропускается. В Anthropic её предел равен 1.'
}
function prices(rates){
  $('priceIn').value=rates?.input??''
  $('priceOut').value=rates?.output??''
}
function readForm(id){
  const c={id,provider:$('provider').value,label:$('profileName').value.trim(),mode:$('depth').value}
  for(const k of keys)c[k]=$(k).type==='number'?$(k).valueAsNumber:$(k).value.trim()
  if(!c.label)throw Error('Введите название профиля.')
  c.base=normalizeBase(c.base)
  validate({...c,allowEmpty:true})
  const input=$('priceIn').valueAsNumber,output=$('priceOut').valueAsNumber
  if($('priceIn').value||$('priceOut').value){
    if(!c.model||![input,output].every(x=>Number.isFinite(x)&&x>=0))throw Error('Укажите модель и оба тарифа или очистите тарифы.')
    c.rates={id:c.model,input,output}
  }
  return c
}
export async function setupProfiles({log,busy,changed}){
  let active=await setup(),draft,loading,sequence=0
  for(const [k,[name]] of Object.entries(providers))$('provider').add(option(name,k))
  function quickList(list){
    $('quickList').hidden=!list.length
    populate($('quickModel'),list)
    $('quickModel').prepend(option('Выберите модель из каталога',''))
    $('quickModel').value=list.some(x=>x.id===active.model)?active.model:''
  }
  async function render(){
    const list=await profiles()
    $('activeProfile').replaceChildren(...list.map(x=>option(label(x),x.id)))
    $('activeProfile').value=active.id
    $('analysisModel').value=active.model
    $('depth').value=active.mode
    populate($('modelsList'),listFor(active));quickList(listFor(active))
    changed()
  }
  async function edit(c){
    const step=++sequence
    draft=c
    $('key').value='';$('key').placeholder='Не задан'
    $('provider').value=c.provider;$('profileName').value=c.label
    keys.forEach(k=>$(k).value=c[k])
    support(c.reasoning);prices(c.rates)
    const list=await profiles()
    if(step!==sequence)return
    $('profileList').replaceChildren(...list.map(x=>option(label(x),x.id)))
    if(!list.some(x=>x.id===c.id))$('profileList').add(option('Новый профиль',c.id))
    $('profileList').value=c.id
    $('removeProfile').hidden=list.length<=1||!list.some(x=>x.id===c.id)
    populate($('catalog'),listFor(c));$('catalog').prepend(option('Выберите модель',''));$('catalog').value=''
    const [key,persistent]=await Promise.all([getKey(c.base,c.id),isPersistent(c.id)])
    if(step!==sequence)return
    $('persist').checked=persistent
    $('key').placeholder=key?'Ключ сохранён для этого адреса':'Не задан'
    status('')
  }
  $('settings').onclick=$('editProfile').onclick=async()=>{await edit(active);$('prefs').showModal()}
  $('newProfile').onclick=()=>edit({...defaults,id:crypto.randomUUID(),label:'Новый профиль',mode:active.mode})
  $('profileList').onchange=async e=>{const c=(await profiles()).find(x=>x.id===e.target.value);if(c)await edit(c)}
  $('base').oninput=()=>{
    $('key').value='';$('key').placeholder='Введите ключ для нового адреса'
    $('catalog').replaceChildren(option('Не загружен',''));prices(null)
  }
  $('provider').onchange=()=>{
    const [name,base]=providers[$('provider').value]
    $('profileName').value=name;$('base').value=base;$('model').value=''
    $('base').oninput();support('')
  }
  $('model').oninput=()=>{
    const id=$('model').value
    prices(listFor(draft).find(m=>m.id===id)?.rates||(id===draft.model?draft.rates:null))
    support()
  }
  $('catalog').onchange=()=>{$('model').value=$('catalog').value;$('model').oninput()}
  $('close').onclick=()=>$('prefs').close()
  $('prefs').onclose=()=>{loading?.abort();$('key').value=''}
  $('deleteKey').onclick=async()=>{await forgetKey(draft.id);$('key').value='';$('key').placeholder='Не задан';$('persist').checked=false;status('Ключ удалён.')}
  $('removeProfile').onclick=async()=>{
    if(!confirm('Удалить профиль и его ключ?'))return
    try{active=await removeProfile(draft.id);await render();await edit(active)}catch(e){status(e.message)}
  }
  async function load(c,signal){
    const models=await catalog(c,signal)
    signal.throwIfAborted()
    cache.set(c.id+'|'+c.base,models)
    populate($('modelsList'),models);quickList(models)
    return models
  }
  for(const id of ['save','models'])$(id).onclick=async()=>{
    const enabled=[...$('prefs').querySelectorAll('input,button:not(#close),select')].filter(e=>!e.disabled)
    try{
      const c=readForm(draft.id)
      enabled.forEach(e=>e.disabled=true)
      loading=new AbortController()
      const {signal}=loading
      if(id==='models'&&!await connect(c.base))throw Error('Нет разрешения для подключения.')
      signal.throwIfAborted()
      await saveSettings(c,$('key').value,$('persist').checked)
      active=c;await render()
      if(id==='save'){$('prefs').close();log('Профиль сохранён.');return}
      await edit(c)
      status('Загрузка каталога…')
      const list=await load(c,signal)
      populate($('catalog'),list);$('catalog').prepend(option('Выберите модель',''));$('catalog').value=''
      status('Получено моделей • '+list.length+'. Выберите модель и сохраните профиль.')
    }catch(e){status(e.message)}finally{enabled.forEach(e=>e.disabled=false);support();loading=null}
  }
  $('activeProfile').onchange=e=>busy(async()=>{
    active=(await profiles()).find(x=>x.id===e.target.value)||active
    await activate(active);await render()
  })
  const config=()=>{
    const model=$('analysisModel').value.trim()
    const rates=(model===active.model&&active.rates)||listFor(active).find(x=>x.id===model)?.rates
    return {...active,model,rates,mode:$('depth').value,reasoning:model===active.model?active.reasoning:''}
  }
  async function commit(){
    const next=config()
    await checkSecrets(next)
    active=next;await activate(next)
    return next
  }
  $('quickModel').onchange=()=>{
    if(!$('quickModel').value)return
    $('analysisModel').value=$('quickModel').value
    $('analysisModel').onchange()
  }
  $('analysisModel').oninput=()=>{$('quickModel').value='';changed()}
  $('analysisModel').onchange=$('depth').onchange=async()=>{
    try{await commit();changed()}catch(e){log(e.message);await render()}
  }
  $('loadModels').onclick=()=>busy(async signal=>{
    if(!await connect(active.base))throw Error('Нет доступа к API.')
    const list=await load(active,signal)
    log('Каталог обновлён • '+list.length+'. Для выбора нажмите поле модели.')
    changed()
  })
  await render()
  return {config,commit}
}
