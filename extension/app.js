import {inspectPage} from './extract.js'
import {blank,fromPage,names,states,getLinks} from './cards.js'
import {parseChat,collectChat,canNative} from './history.js'
import {archive,download,json} from './binary.js'
import {buildFiles,permission,imageBlob} from './files.js'
import {read,put,clearAll,checkSecrets} from './store.js'
import {setupProfiles} from './profiles.js'
import {connect} from './providers.js'
import {plan,analyze,modes} from './analysis.js'
import {categories,category,selected,addUnique,fromFields,greetingOptions} from './memory.js'
import {stage} from './stage.js'
const $=id=>document.getElementById(id)
const node=(tag,text='',cls='')=>{let e=document.createElement(tag);e.className=cls;e.textContent=text;return e}
const button=(text,action,cls='')=>{let e=node('button',text,cls);e.onclick=action;return e}
const option=(text,value)=>new Option(text,value)
const show=(id,text)=>{$(id).textContent=text}
const nav=[...document.querySelectorAll('nav button')]
let d=await read('active')||blank(),controller=null,pageNo=0,local=null,preview='',saveTimer
let target=Number(new URLSearchParams(location.search).get('tab'))
const signal=()=>controller?.signal
function log(text){
  $('log').prepend(node('div',text))
  if($('log').children.length>60)$('log').lastChild.remove()
  show('status',text)
}
function persist(){
  clearTimeout(saveTimer)
  saveTimer=setTimeout(()=>put('active',d).catch(()=>log('Не удалось сохранить черновик. Скачайте ZIP.')),280)
}
function mark(k,type='manual'){
  d.changes[k]=type
  const tag=$('tag-'+k)
  if(tag){tag.className='chip '+type;tag.textContent=states[type]}
  if(['chatName','title','author'].includes(k))hero()
  persist()
}
async function busy(task){
  if(controller)return
  controller=new AbortController()
  $('stop').hidden=false;$('progress').hidden=false;$('progress').removeAttribute('value')
  document.body.classList.add('busy')
  const controls=[...document.querySelectorAll('main button,main input,main select,main textarea,#settings')].filter(e=>e.id!=='stop'&&!e.disabled)
  controls.forEach(e=>e.disabled=true)
  try{await task(controller.signal)}
  catch(e){log(controller.signal.aborted?'Остановлено. Завершённые шаги сохранены.':e.message||'Ошибка операции.')}
  finally{show('local','● Локально');controller=null;$('stop').hidden=true;$('progress').hidden=true;controls.forEach(e=>e.disabled=false);document.body.classList.remove('busy')}
}
$('stop').onclick=()=>controller?.abort()
function go(id){
  nav.forEach(e=>{e.classList.toggle('active',e.dataset.page===id);$(e.dataset.page).hidden=e.dataset.page!==id})
  if(id==='materials')show('resources',json({source:d.original,materials:getLinks(d)}))
  if(id==='profile')renderFields()
  if(id==='chat')renderChat()
  if(id==='memory')renderLore()
  if(id==='analysis')renderAnalysis()
}
nav.forEach(e=>e.onclick=()=>go(e.dataset.page))
for(const el of document.querySelectorAll('[data-min]'))el.hidden=stage<Number(el.dataset.min)
$('settings').hidden=stage<4
async function tabs(prefer=target){
  const list=await chrome.tabs.query({url:['https://janitorai.com/*','https://www.janitorai.com/*','https://*.janitorai.com/*']})
  $('source').replaceChildren(...list.map(x=>option((x.title||'JanitorAI')+' · '+new URL(x.url).pathname.slice(0,42),x.id)))
  if(!list.length)$('source').add(option('Нет вкладки JanitorAI • доступен ручной ввод',''))
  if(list.some(x=>x.id===prefer))$('source').value=String(prefer)
  target=Number($('source').value)
}
async function call(op,args={}){
  if(!target)throw Error('Откройте карточку или свою беседу на JanitorAI и обновите список вкладок.')
  const [x]=await chrome.scripting.executeScript({target:{tabId:target},func:inspectPage,args:[op,args]})
  if(x?.result===undefined)throw Error('Вкладка недоступна или её разметка изменилась. Попробуйте выделение или импорт.')
  if(x.result.problem)throw Error(x.result.problem)
  return x.result
}
function report(p){
  $('report').replaceChildren()
  const keys=['title','chatName','bio','scenario','personality','greetings','examples','author','avatar','tags','rating']
  for(const k of keys){
    const status=p?.audit?.[k]||'missing'
    const tag=node('span',names[k]+' · '+states[status],'chip '+status)
    $('report').append(tag)
  }
  show('warnings',[...(p?.notes||[]),...(p?.mode==='B'?['Закрытые поля не извлекаются. Можно подготовить собственную адаптацию.']:[])].join(' '))
}
async function audit(){
  if(!target){log('Нет вкладки JanitorAI. Можно работать с локальным черновиком.');return}
  const p=await call('read');report(p)
  log('Страница • '+(p.fields.title||p.fields.chatName||'имя не определено')+'. Проверка не меняет черновик.')
}
$('refresh').onclick=()=>busy(async()=>{await tabs();await audit()})
$('source').onchange=()=>{target=Number($('source').value);busy(audit)}
$('audit').onclick=()=>busy(audit)
chrome.runtime.onMessage.addListener(m=>{
  if(m.type==='source'&&!controller)busy(async()=>{await tabs(m.id);await audit()})
})
function hero(){
  const f=d.fields
  show('name',f.title||f.chatName||'Новая карточка')
  show('by',[f.author,f.rating,f.chatName!==f.title?f.chatName:''].filter(Boolean).join(' · ')||'Автор и имя в чате пока не указаны')
  show('mode',({A:'A • Открытое определение',B:'B • Скрытое определение',C:'C • Редактор автора','?':'Неполные данные'})[d.original?.mode]||'CHARACTER CARD V2')
}
async function thumbnail(){
  const url=d.fields.avatar,file=local
  URL.revokeObjectURL(preview);show('avatar','✦')
  $('dropAvatar').hidden=!file
  if(!$('useAvatar').checked||!url&&!file)return
  try{
    const blob=file||await imageBlob(url)
    if(url!==d.fields.avatar||file!==local)return
    const img=node('img');img.alt='Аватар';preview=URL.createObjectURL(blob);img.src=preview;$('avatar').replaceChildren(img)
  }catch{show('avatar','◇')}
}
function setter(k,value){
  d.fields[k]=k==='tags'?value.split(',').map(x=>x.trim()).filter(Boolean):value
  mark(k)
}
function renderFields(){
  $('fields').replaceChildren()
  for(const [k,title] of Object.entries(names)){
    const status=d.changes[k]||d.original?.audit?.[k]||'missing'
    const label=node('label',title)
    const tag=node('span',states[status],'chip '+status);tag.id='tag-'+k;label.append(tag)
    const multi=['bio','personality','scenario','examples','description','extra','warnings'].includes(k)
    if(multi||k==='greetings'||k==='url'||k==='avatar')label.className='full'
    if(k==='greetings'){
      const cur=d.fields.greetings||[]
      const box=node('div','','full');box.append(label)
      const choices=greetingOptions(d),actions=node('div','','actions')
      actions.id='greetingChoices'
      const use=(type,add=false)=>{
        if(cur.some(x=>x.trim())&&(!d.changes.greetings&&!choices.original||d.changes.greetings==='manual'))d.manualGreetings=[...cur]
        const items=type==='manual'?d.manualGreetings||['']:choices[type]
        if(add){
          d.fields.greetings=[...cur.filter(x=>x.trim()),...items.filter(x=>!cur.includes(x))]
          if(type==='ai')d.changes.alternate='ai'
          mark(k,'manual')
        }else{
          d.fields.greetings=[...items];delete d.changes.alternate
          mark(k,type)
        }
        renderFields()
      }
      for(const [type,title] of Object.entries({original:'Оригиналы',chat:'Первая реплика персонажа',ai:'Вариант ИИ',manual:'Свой вариант'})){
        if(!choices[type])continue
        const b=button(title,()=>use(type),'small')
        b.id='greet-'+type;actions.append(b)
        if(type!=='manual'&&cur.length&&choices[type].some(x=>!cur.includes(x)))actions.append(button('+ как альтернативу',()=>use(type,true),'small'))
      }
      box.append(actions)
      if(!choices.original&&choices.chat)box.append(node('p','Можно взять первую доступную реплику персонажа. Проверьте, что история начинается с начала.'))
      cur.forEach((v,i)=>{
        const area=node('textarea');area.value=v;area.rows=4;area.placeholder='Сообщение '+(i+1)
        area.oninput=()=>{cur[i]=area.value;mark(k)}
        box.append(area)
        if(i)box.append(button('Сделать основным',()=>{cur.unshift(...cur.splice(i,1));mark(k);renderFields()},'small'))
        box.append(button('Убрать №'+(i+1),()=>{cur.splice(i,1);mark(k);renderFields()},'small'))
      })
      box.append(button('+ Приветствие',()=>{d.fields.greetings=[...cur,''];mark(k);renderFields()},'small'))
      $('fields').append(box);continue
    }
    const input=node(multi?'textarea':'input')
    input.id='field-'+k;input.value=k==='tags'?(d.fields[k]||[]).join(', '):d.fields[k]||''
    if(multi)input.rows=k==='bio'||k==='personality'?5:3
    input.oninput=()=>setter(k,input.value)
    if(k==='avatar')input.onchange=thumbnail
    label.append(input);$('fields').append(label)
  }
}
function render(){
  hero();thumbnail();renderFields();report(d.original);renderChat();renderLore();renderAnalysis();downloads()
}
function clearFile(){local=null;$('localAvatar').value=''}
async function collect(quick){
  const p=await call('collect')
  if(stage===1&&p.mode==='B')throw Error('Для скрытых определений откройте полную версию.')
  if(!p.fields.title&&!p.fields.chatName&&!p.fields.bio&&!p.fields.personality)throw Error('Карточка не распознана. Откройте страницу персонажа и разверните разделы.')
  if((d.original&&d.original.url!==p.url||Object.keys(d.changes).length||d.chat.length||d.lore.length||d.analysis||local)&&!confirm('Заменить текущий проект данными этой страницы? Сначала скачайте ZIP, если нужен старый проект.'))return
  signal()?.throwIfAborted()
  d=fromPage(p);clearFile();pageNo=0;render();persist();go('profile')
  log('Собрано • '+(p.fields.greetings?.length||0)+' приветствий. Проверьте аудит.')
  if(quick)await saveFile('zip',true)
}
$('collect').onclick=()=>busy(()=>collect(false))
$('quick').onclick=()=>busy(()=>collect(true))
for(const [k,t] of Object.entries(names))$('dest').add(option(t,k))
$('take').onclick=()=>busy(async()=>{
  const text=await call('selection'),k=$('dest').value
  if(!text)throw Error('Выделите фрагмент на странице JanitorAI.')
  if(k!=='greetings'&&d.fields[k]&&!confirm('Заменить текущее поле выделением?'))return
  setter(k,k==='greetings'?[...(d.fields.greetings||[]),text]:text)
  renderFields();log('Перенесено • '+names[k])
})
$('imageAccess').onclick=()=>busy(async()=>{
  if(await permission(getLinks(d).images.map(x=>x.url))){await thumbnail();log('Проверены разрешения для доменов картинок.')}
  else log('Разрешение не выдано. Исходные адреса будут сохранены.')
})
$('localAvatar').onchange=e=>{local=e.target.files[0];thumbnail()}
$('dropAvatar').onclick=()=>{clearFile();thumbnail()}
$('useAvatar').onchange=thumbnail
function downloads(){
  const files=['character.png','character.json',...(selected(d.lore).length?['lorebook.json','character-book.json']:[]),...(d.chat.length?['source-chat.json']:[]),...(canNative(d.chat)?['tavern-chat.jsonl']:[]),...(d.analysis?['summary.md','analysis.json']:[]),'source.json','links.json']
  const labels={
    'character.png':'Импорт персонажа с аватаром','character.json':'Тот же персонаж без изображения',
    'tavern-chat.jsonl':'Импорт чата в SillyTavern','source-chat.json':'Архив • не импортировать как чат',
    'lorebook.json':d.embed?'World Info • книга уже встроена':'Импорт в World Info','character-book.json':'Копия встроенной книги',
    'source.json':'Исходные поля и правки','links.json':'Авторы, ссылки и иллюстрации','summary.md':'Память о сюжете','analysis.json':'Отчёт ИИ'
  }
  files.sort((a,b)=>Number(b==='tavern-chat.jsonl')-Number(a==='tavern-chat.jsonl'))
  $('downloads').replaceChildren(...files.map(name=>{
    const b=button(name,()=>busy(()=>saveFile(name)),['character.png','tavern-chat.jsonl'].includes(name)?'importFile':'')
    b.append(node('small',labels[name]));return b
  }))
}
async function saveFile(name,quick=false){
  await checkSecrets(d)
  if(name==='source.json'&&!d.fields.title&&!d.fields.chatName){download(name,json({original:d.original,changes:d.changes,edited:d.fields,sourceChat:d.sourceChat}));return}
  if(name==='source-chat.json'&&d.chat.length){download(name,json({format:'janitor-visible-history/1',source:d.sourceChat,character:d.fields.chatName||d.fields.title||'',collection:d.collection,messages:d.chat}));return}
  if(name==='links.json'){download(name,json(getLinks(d)));return}
  const assets=stage>=2&&$('assets').checked,avatar=$('useAvatar').checked
  if(name==='summary.md'&&d.analysis){download(name,d.analysis.summary||'');return}
  if(name==='analysis.json'&&d.analysis){download(name,json(d.analysis));return}
  const urls=assets&&name==='zip'?getLinks(d).images.map(x=>x.url):[]
  if(avatar&&!local&&['zip','character.png'].includes(name)&&d.fields.avatar)urls.push(d.fields.avatar)
  if(!quick&&urls.length&&!await permission(urls).catch(()=>false))log('Нет разрешения на часть изображений. Исходные адреса сохранятся.')
  const files=await buildFiles(d,{avatar,local,assets,signal:signal(),log,only:name})
  signal().throwIfAborted()
  if(name==='zip')download('JanitorAI-'+(d.fields.title||d.fields.chatName).replace(/[^\p{L}\d _-]/gu,'').slice(0,70)+'.zip',archive(files))
  else if(files[name])download(name,files[name])
  else throw Error('Нет данных для этого файла.')
  log('Файл подготовлен • '+name)
}
$('zip').onclick=()=>busy(()=>saveFile('zip'))
function reset(){clearFile();d=blank();pageNo=0;render();go('profile')}
$('reset').onclick=()=>{if(confirm('Начать новый локальный проект? Текущий черновик будет заменён.')){reset();persist()}}
$('forget').onclick=()=>busy(async()=>{
  if(confirm('Удалить локальный черновик и все промежуточные результаты ИИ? Ключ удаляется отдельно.')){
    clearTimeout(saveTimer);await clearAll();reset();log('Локальные данные проекта очищены.')
  }
})
$('displayMedia').onchange=()=>{d.displayMedia=$('displayMedia').checked;persist()}
function setChat(messages,src,collection){
  d.chat=messages;d.sourceChat=src;d.collection=collection
  d.analysis=null;pageNo=0;renderChat();renderFields();downloads();persist()
}
function renderChat(){
  $('displayMedia').checked=!!d.displayMedia
  const n=d.chat.length
  show('count',n);$('messages').replaceChildren()
  const authors=[...new Set(d.chat.map(m=>m.author).filter(Boolean))]
  $('speaker').replaceChildren(...authors.map(a=>option(a,a)))
  show('span',n?(pageNo*20+1)+'–'+Math.min(n,pageNo*20+20)+' из '+n:'Нет сообщений')
  show('chatStatus',n?'Без определённой роли • '+d.chat.filter(x=>x.role==='unknown').length+' · '+(d.collection||''):'')
  $('prev').hidden=!pageNo;$('next').hidden=(pageNo+1)*20>=n
  d.chat.slice(pageNo*20,pageNo*20+20).forEach((m,j)=>{
    const el=node('div','','message'),role=node('select')
    for(const [k,v] of Object.entries({unknown:'Не определено',user:'Я',assistant:'Персонаж',system:'Система'}))role.add(option(v,k))
    role.value=m.role;role.onchange=()=>{m.role=role.value;persist();renderChat();downloads()}
    el.append(role,node('span',' #'+(pageNo*20+j+1)+' · '+[m.author,m.date,m.ooc?'OOC':''].filter(Boolean).join(' · ')),node('div',m.text))
    if(m.images.length||m.links.length)el.append(node('pre',json({images:m.images,links:m.links})))
    $('messages').append(el)
  })
}
for(const [id,role] of [['asUser','user'],['asChar','assistant']])$(id).onclick=()=>{
  const author=$('speaker').value
  if(!author){log('В этой переписке нет подписей. Выберите роли рядом с репликами.');return}
  if(!confirm('Назначить роль для всех сообщений автора «'+author+'»?'))return
  for(const m of d.chat)if(m.author===author)m.role=role
  renderChat();downloads();persist()
}
$('prev').onclick=()=>{pageNo--;renderChat()}
$('next').onclick=()=>{pageNo++;renderChat()}
$('clearChat').onclick=()=>{if(confirm('Убрать историю и сводку из проекта? JanitorAI не изменится.'))setChat([],'','')}
const replaceChat=()=>!d.chat.length||confirm('Заменить переписку и сводку в этом локальном проекте?')
$('import').onchange=e=>busy(async()=>{
  const file=e.target.files[0];e.target.value=''
  if(!file||!replaceChat())return
  const rows=parseChat(await file.text(),d.fields.chatName||d.fields.title,file.name)
  setChat(rows,'local','Импорт из файла');log('Прочитано сообщений • '+rows.length)
})
$('history').onclick=()=>busy(async signal=>{
  if(!target)throw Error('Выберите вкладку своей переписки.')
  if(!replaceChat()||!confirm('Выбрана вкладка вашей переписки с нужным персонажем? Будет прочитана только открытая беседа.'))return
  let partial=[]
  try{
    const chat=await collectChat(call,{name:d.fields.chatName,title:d.fields.title},signal,(rows,step)=>{
      partial=rows;show('status','Сбор истории • '+rows.length+' сообщений · прокрутка '+step)
    })
    setChat(chat.messages,chat.source,chat.ended?'Начало прокрутки достигнуто. Проверьте первую реплику.':'Лимит прокрутки. История может быть неполной.')
    log('Собрано реплик • '+d.chat.length)
  }catch(e){if(partial.length)setChat(partial,'partial','Сбор прерван. Неполная история.');throw e}
})
function renderLore(){
  $('entries').replaceChildren();$('embed').checked=d.embed; $('summary').value=d.analysis?.summary||''
  d.lore.forEach((v,i)=>{
    const item=node('div','','entry')
    const choose=node('input');choose.type='checkbox';choose.checked=v.include!==false
    choose.onchange=()=>{v.include=choose.checked;lorePreview();persist()}
    const labelOn=node('label',' В экспорт','inline');labelOn.prepend(choose)
    const group=node('select')
    for(const [k,name] of Object.entries(categories))group.add(option(name,k))
    group.value=category(v);group.onchange=()=>{v.category=group.value;lorePreview();persist()}
    const top=node('div','','heading');top.append(labelOn,group);item.append(top)
    for(const [key,text] of [['comment','Название'],['keys','Ключи через запятую'],['content','Содержание']]){
      const label=node('label',text),el=node(key==='content'?'textarea':'input')
      el.value=key==='keys'?v.keys.join(', '):v[key]
      el.oninput=()=>{v[key]=key==='keys'?el.value.split(',').map(x=>x.trim()).filter(Boolean):el.value;lorePreview();persist()}
      label.append(el);item.append(label)
    }
    const row=node('div','','actions'),box=node('input');box.type='checkbox';box.checked=v.constant
    box.onchange=()=>{v.constant=box.checked;lorePreview();persist()}
    const label=node('label',' Постоянная запись','inline');label.prepend(box)
    row.append(label,button('Убрать',()=>{d.lore.splice(i,1);renderLore();persist();downloads()},'small'))
    item.append(row);$('entries').append(item)
  })
  lorePreview()
}
function lorePreview(){
  const list=selected(d.lore)
  const estimate=rows=>Math.ceil(new TextEncoder().encode(rows.map(x=>x.content).join('\n')).length/2.6)
  show('loreCount','В экспорт • '+list.length+' из '+d.lore.length+' · постоянно ≈ '+estimate(list.filter(x=>x.constant))+' ток. · все вместе ≈ '+estimate(list)+' ток.')
  show('lorePreview',list.map(x=>categories[category(x)]+' · '+x.comment+' · '+(x.constant?'всегда':x.keys.join(', ')||'нужен ключ')+'\n'+x.content).join('\n\n')||'Выберите записи для экспорта.')
  downloads()
}
function addLore(rows){
  addUnique(d.lore,rows)
  renderLore();persist()
}
$('addEntry').onclick=()=>addLore([{comment:'',content:'',keys:[],constant:false}])
$('autoLore').onclick=()=>{
  const rows=fromFields(d.fields)
  if(!rows.length)log('Сначала заполните сценарий, личность или дополнительные сведения.')
  else {addLore(rows);log('Копии полей карточки по умолчанию выключены. Выберите нужные записи для экспорта.')}
}
$('embed').onchange=()=>{d.embed=$('embed').checked;persist();downloads()}
$('summary').oninput=()=>{d.analysis??={};d.analysis.summary=$('summary').value;persist();downloads()}
function renderAnalysis(){
  const a=d.analysis,area=$('result');area.replaceChildren()
  refreshAnalysis()
  if(!a)return
  if(a.model)area.append(node('p','Последний результат • '+a.model+' · '+(modes[a.mode]||'предыдущая версия')))
  const usable=Object.entries(a.card||{}).filter(([k,v])=>k!=='greetings'&&v)
  if(usable.length)area.append(button('Заполнить пустые поля карточки',()=>{
    let n=0
    for(const [k,v] of usable)if(!d.fields[k]?.trim()){d.fields[k]=v;mark(k,'ai');n++}
    renderFields();log('Заполнено полей • '+n+'. Выберите приветствие отдельно в карточке.')
  },'primary'))
  area.append(node('h3',a.partial?'Промежуточный результат':'Сводка и предложения'),node('pre',a.summary))
  for(const [key,label] of [['facts','Факты по версии модели • сверьте с текстом'],['inferences','Предположения'],['missing','Нет данных в разборе'],['character','Персонаж'],['story','История'],['others','Другие персонажи'],['lore','Предложенные записи']]){
    if(a[key])area.append(node('h3',label),node('pre',json(a[key])))
  }
  for(const [k,v] of Object.entries(a.card||{})){
    area.append(node('h3',names[k]),node('pre',Array.isArray(v)?v.join('\n\n——\n\n'):v))
    area.append(button('Применить • '+names[k],()=>{
      if(d.fields[k]?.length&&!confirm('Заменить поле «'+names[k]+'» вариантом ИИ? Оригинал останется в source.json.'))return
      if(k==='greetings'&&d.changes.greetings==='manual')d.manualGreetings=[...d.fields.greetings]
      d.fields[k]=structuredClone(v);mark(k,'ai');renderFields();log('Применено предложение ИИ • '+names[k])
    }))
  }
  if(a.lore?.length)area.append(button('Добавить записи в память',()=>{addLore(a.lore);d.changes.lore='ai';go('memory')}))
}

let profilesUI,revision=0
function meter(at,total){
  const pct=total?Math.floor(at*100/total):0
  $('completion').value=pct
  show('coverage','Обработано '+pct+'%'+(total?' · '+at+' из '+total+' знаков':''))
}
function usage(p){
  const money=p.usd!=null?' · '+(p.estimated?'≈ ':'')+'$'+p.usd.toFixed(5):''
  show('accumulated',p.cumulative?.calls?'Всего за сохранённые шаги • запросов '+p.cumulative.calls+' · '+p.cumulative.tokens+' ток.'+(p.cumulative.reserved?' с резервом':''):'')
  show('usage',p.calls?'За запуск • '+(p.unknown?p.spent+' ток. с резервом':p.actual+' ток. по API')+money:'Без новых запросов')
}
async function refreshAnalysis(){
  if(!profilesUI)return
  const seq=++revision,c=profilesUI.config()
  $('resume').hidden=true
  show('scope',({
    economy:'Био, первые два приветствия и первые шесть реплик. Минимальный объём данных.',
    standard:'Доступные поля и вся история. Для подробного ответа рекомендуем от 3000 токенов.',
    deep:'Вся история по частям с разбором связей и мира. Для ответа рекомендуем от 5000 токенов и увеличенный контекст.'
  })[c.mode])
  meter(0,0);show('plan','')
  if(d.analysis?.model===c.model&&d.analysis.mode===c.mode&&d.analysis.provider===c.provider)usage(d.analysis)
  else {show('usage','');show('accumulated','')}
  if(!c.model)return
  try{
    const job=await plan(d,c,$('fresh').checked)
    if(seq!==revision)return
    meter(job.start,job.text.length)
    $('resume').hidden=!job.start||!job.remaining
    if(job.previous?.usage)usage({...((d.analysis?.mode===c.mode&&d.analysis?.model===c.model&&d.analysis?.provider===c.provider)?d.analysis:{}),cumulative:job.previous.usage})
    if(!job.remaining)show('plan','Готовый результат есть в кеше. Запуск не требует запроса.')
  }catch(e){if(seq===revision)show('plan',e.message)}
}
profilesUI=await setupProfiles({log,busy,changed:refreshAnalysis})
$('fresh').onchange=refreshAnalysis
function quote(job,c){
  const rates=c.rates,limit=job.remaining?Math.min(c.output*c.requests,c.budget):0
  const amount=limit&&rates?.id===c.model?'Оценка по тарифу без скидок и сборов • до $'+(c.budget*Math.max(rates.input,rates.output)/1e6).toFixed(5):''
  return [c.model+' · '+c.base+' · '+modes[c.mode],
    'Осталось '+job.remaining+' знаков. Ориентир на запуск • ≈ '+job.estimate+' входных токенов и до '+Math.min(c.output*job.batches,c.budget)+' токенов ответа без новых сводок.',
    'Лимиты за запуск • '+c.budget+' токенов, запросов до '+c.requests+', до '+c.output+' токенов на ответ.',amount,
    c.provider==='rout'?'Множитель квоты Rout.my учитывается отдельно.':''].filter(Boolean).join('\n')
}
function confirmConnection(message,base){
  const dialog=$('confirmApi')
  show('costDetails',message)
  return new Promise((resolve,reject)=>{
    $('permit').onclick=async()=>{
      try{
        if(!await connect(base))throw Error('Нет разрешения для подключения.')
        resolve(true)
      }catch(e){reject(e)}
      finally{dialog.close()}
    }
    $('decline').onclick=()=>dialog.close()
    dialog.onclose=()=>resolve(false)
    dialog.showModal()
  })
}
for(const id of ['run','estimate','resume'])$(id).onclick=()=>busy(async signal=>{
  const c=profilesUI.config()
  if(id==='estimate'&&!c.model)c.model='Без выбора модели'
  await checkSecrets(c)
  const job=await plan(d,c,id==='resume'?false:$('fresh').checked)
  if(id==='resume'&&!job.start)throw Error('Для этой модели и режима нет сохранённого шага.')
  const message=quote(job,c)
  show('plan',message);$('plan').style.whiteSpace='pre-line'
  if(id==='estimate')return
  if(job.remaining){
    if(!await confirmConnection(message,c.base))return
    show('local','● API · '+new URL(c.base).hostname)
  }
  await profilesUI.commit()
  ++revision
  let lastUsage
  try{
    const result=await analyze(job,c,signal,p=>{
      $('progress').max=p.total;$('progress').value=p.at
      meter(p.at,p.total)
      if(!p.request){
        lastUsage=p;usage(p)
        if(p.saved)log('Сохранён шаг '+p.calls+' · '+p.spent+(p.unknown?' токенов с резервом':' токенов по API'))
      }
      if(p.saved){d.analysis=p.result;$('fresh').checked=false;persist()}
    })
    d.analysis=result;$('fresh').checked=false
    log(result.partial?'Предел запуска достигнут. Нажмите «Продолжить анализ» для следующей части.':result.calls?'Анализ завершён. Выберите поля для применения.':'Загружен локальный результат без вызова API.')
  }finally{
    renderAnalysis();renderLore();renderFields();downloads();persist()
    if(lastUsage&&!lastUsage.saved){++revision;usage(lastUsage);meter(lastUsage.at,lastUsage.total);log('Последний ответ не сохранён. Расход за запуск • '+lastUsage.spent+' токенов'+(lastUsage.unknown?' с резервом':'')+'.')}
  }
})
await tabs();render();go('profile')
if(target&&!d.original)busy(audit)
else log(d.original?'Открыт локальный черновик.':'Выберите вкладку JanitorAI или заполните поля вручную.')
