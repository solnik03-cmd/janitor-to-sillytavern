// Injected only by an explicit action, in Chrome's isolated world. No network or page state.
export async function inspectPage(op='read',args={}) {
  const wait=ms=>new Promise(r=>setTimeout(r,ms))
  const all=(q,node=document)=>[...node.querySelectorAll(q)]
  const visible=e=>!!e && !e.closest('[hidden],[inert],[aria-hidden=true]') && e.getClientRects().length>0 &&
    e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
  const first=(q,node)=>all(q,node).find(visible)
  const clean=s=>String(s??'').replace(/\u00a0/g,' ').trim()
  const txt=e=>clean(e?.innerText??e?.textContent)
  const norm=s=>clean(s).toLowerCase().replace(/\s+/g,' ')
  const url=v=>{try{if(!v)return '';const u=new URL(v,location.href);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}}
  const scope=first('main,[role=main]')||document.body
  const sourceUrl=new URL(location.origin+location.pathname)
  for(const name of ['chat_id','chatId','character_id','characterId','id']) {
    const value=new URL(location.href).searchParams.get(name)
    if(value&&/^[a-z0-9_-]{1,100}$/i.test(value))sourceUrl.searchParams.set(name,value)
  }
  const href=sourceUrl.href
  if(args.url && args.url!==href)throw Error('Страница изменилась во время сбора')
  function pic(e){
    const link=e.closest('a')?.href
    const candidates=(e.getAttribute('srcset')||'').split(',').map(s=>s.trim().split(/\s+/)).filter(([s])=>/^https?:|^\//i.test(s)).sort((a,b)=>parseFloat(b[1])-parseFloat(a[1]))
    const list=[/\.(?:png|webp|jpg|gif|jpeg|avif)(\?|$)/i.test(link||'')?link:'',e.dataset.original,e.dataset.src,candidates[0]?.[0],e.currentSrc,e.getAttribute('src')]
    return {url:list.map(url).find(Boolean)||'',alt:e.alt||e.getAttribute('aria-label')||'',caption:txt(first('figcaption',e.closest('figure')||e))||e.title||''}
  }
  function media(node){
    if(!node)return {images:[],links:[]}
    const images=all('img',node).filter(visible).map(pic).filter(x=>x.url)
    const links=all('a[href]',node).filter(visible).map(a=>({url:url(a.href),title:txt(a)||a.title||a.querySelector('img')?.alt||''})).filter(x=>x.url)
    for(const [raw] of txt(node).matchAll(/https?:\/\/[^\s<>"()]+/ig)){
      const href=url(raw.replace(/[.,!?]+$/,''))
      if(href&&![...images,...links].some(x=>x.url===href))links.push({url:href,title:''})
    }
    return {images,links}
  }
  // Serialize only visible nodes from the original DOM. Never insert untrusted HTML.
  function safe(n){
    const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
    if(n.nodeType===3)return esc(n.nodeValue)
    if(n.nodeType!==1 || !visible(n) || n.matches('script,style,svg,iframe,canvas,object,form,input,button,video,audio,template,embed'))return ''
    let t=n.localName
    if(t==='img')return '<img src="'+esc(pic(n).url)+'" alt="'+esc(n.alt)+'">'
    if(t==='br'||t==='hr')return '<'+t+'>'
    const body=[...n.childNodes].map(safe).join('')
    if(!/^(p|a|div|span|b|strong|em|i|u|s|del|code|pre|h[1-6]|blockquote|ol|ul|li|figure|figcaption|table|tbody|tr|th|td)$/.test(t))return body
    return '<'+t+(t==='a'?' href="'+esc(url(n.href))+'"':'')+'>'+body+'</'+t+'>'
  }
  if(op==='selection')return String(getSelection()).trim()
  if(op==='chat'){
    const root=first('[role=log],[data-chat-messages],[class*="message-list" i],[class*="messagelist" i]',scope)||scope
    const selectors=['[data-message-id],[data-message-author-role]','[data-role="assistant"],[data-role="user"],[data-is-user]','[data-testid*="chat-message" i],.chat-message,.message-row,[class*="message-wrapper" i],[class*="messagecontainer" i]','[role=listitem],article','[class*="message-content" i],[class*="messagetext" i]']
    let rows=[]
    for(const q of selectors){
      rows=all(q,root).filter(visible).filter(x=>!x.parentElement.closest(q)&&!x.closest('nav,aside,form'))
      if(rows.length) break
    }
    if(!rows.length)return {problem:'Сообщения не найдены. Проверьте вкладку или импортируйте JSON/TXT.'}
    let sc=rows[0].parentElement
    while(sc && !(sc.scrollHeight>sc.clientHeight+1 && /auto|scroll/.test(getComputedStyle(sc).overflowY)))sc=sc.parentElement
    sc=sc||document.scrollingElement
    if(args.restore!=null){sc.scrollTop=args.restore;return {}}
    const top=sc.scrollTop
    const messages=rows.map(e=>{
      const content=first('[data-message-content],.message-content,.markdown,[class*="markdown" i],[class*="messagetext" i],[class*="message-content" i]',e)||e
      const author=txt(first('[data-author],.author,.username,[class*="author" i],[class*="sender" i]',e))||e.dataset.author||''
      const role=norm([e.dataset.role,e.dataset.messageAuthorRole,e.className,e.getAttribute('aria-label')].join(' '))
      const data=e.dataset.isUser
      const who=data==='true'||/(^|[\s_-])(user|human|outgoing|own|you|пользователь)($|[\s_-])/.test(role)||/^(вы|you)$/i.test(author)?'user':
        data==='false'||/(^|[\s_-])(assistant|character|bot|incoming|ai|персонаж)($|[\s_-])/.test(role)||author&&[args.name,args.title].some(x=>norm(x)===norm(author))?'assistant':'unknown'
      const text=txt(content)
      return {id:e.dataset.messageId||e.id||null,role:who,author,date:e.querySelector('time')?.dateTime||e.dataset.timestamp||txt(first('time',e))||null,
        text,ooc:/(?:\booc\b|вне роли|вне игры)/i.test(text),...media(content)}
    }).filter(x=>x.text||x.images.length)
    const reversed=rows.at(-1).getBoundingClientRect().top<rows[0].getBoundingClientRect().top
    if(reversed)messages.reverse()
    const reverse=getComputedStyle(sc).flexDirection==='column-reverse'
    const start=reverse?sc.clientHeight-sc.scrollHeight:0, end=reverse?0:sc.scrollHeight-sc.clientHeight
    const move=args.move==='bottom'?end:args.move==='older'?Math.max(start,top-Math.max(80,sc.clientHeight*.72)):top
    if(move!==top)sc.scrollTop=move
    return {messages,top,atStart:Math.abs(start-top)<3,url:href}
  }
  const labels={
    title:/^(название|название персонажа|character name|character title|name|title)$/,
    chatName:/^(имя в чате|chat name|character chat name|name in chat|chatname)$/,
    bio:/^(био|описание|биография|bio|character bio|public description|description)$/,
    personality:/^(личность|характер|personality|character personality)$/,
    scenario:/^(сценарий|scenario)$/,
    greetings:/^(начальные сообщения|первые сообщения|начальное сообщение|первое сообщение|first messages?|initial messages?|greetings?)$/,
    examples:/^(примеры диалогов|примеры диалога|пример диалога|example dialogs?|example dialogues?|example messages?|dialogue examples?)$/,
    warnings:/^(предупреждения|content warnings?|предупреждения о содержании|trigger warnings?)$/,
    extra:/^(дополнительные персонажи|other characters|additional characters|supporting characters)$/
  }
  const key=s=>{
    let t=norm(s).replace(/[＊*:]/g,'').replace(/\s*[\[(](?:[\d\s,.]+\s*(?:токен\w*|токен[а-я]*|tokens?)|первые сообщения|first messages?|\d+\s*\/\s*\d+)[\])]/gi,'').trim()
    return Object.keys(labels).find(k=>labels[k].test(t))
  }
  const controls='input:not([type=hidden],[type=file],[type=submit],[type=password],[type=radio],[type=checkbox]),textarea,[contenteditable=true],[role=textbox]'
  const fields={},audit={},notes=[],resources=[]
  function set(k,value,state){
    fields[k]=value
    audit[k]=state||((Array.isArray(value)?value.length:clean(value))?'available':'empty')
  }
  const definitions=['scenario','personality','greetings','examples']
  const attribute=e=>[e.name,e.id,e.placeholder,e.getAttribute('aria-label'),...[...(e.labels||[])].map(txt)].filter(Boolean)
  const guess=e=>{
    for(const a of attribute(e)){
      let tag=key(a.replace(/[_-]/g,' '))
      if(tag)return tag
      if(/unique name|уникальное название/i.test(a))return 'title'
      if(/показывается в чате|displayed in chat/i.test(a))return 'chatName'
      if(/опиши личность|describe (?:the |your )?character.?s personality/i.test(a))return 'personality'
      if(/контекст и обстановку|context and setting/i.test(a))return 'scenario'
      if(/первое сообщение от|first message from|initialmessage/i.test(a))return 'greetings'
      if(/приведи примеры разговоров|exampledialogs|example dialog/i.test(a))return 'examples'
    }
    for(let n=e;n&&n!==scope;n=n.parentElement){
      const label=all('label,h2,h3,h4,legend,[class*=label i]',n).find(x=>visible(x)&&key(txt(x)))
      if(label&&all(controls,n).filter(visible).length<=1)return key(txt(label))
      if(n.previousElementSibling&&key(txt(n.previousElementSibling)))return key(txt(n.previousElementSibling))
    }
  }
  const forms=all(controls,scope).filter(visible).map(x=>[x,guess(x)]).filter(x=>x[1])
  const editor=forms.some(([,k])=>definitions.includes(k))||(/\/(create|edit)([-/]|$)/i.test(location.pathname)&&forms.length)
  const gs=[]
  // An owner may have a local preview with no remote image. Offer the original file input in the dashboard.
  if(editor)for(const [e,k] of forms){
    const value=k==='greetings'?(e.value??e.innerText):clean(e.value??txt(e))
    if(k==='greetings'){if(value)gs.push(value);set(k,gs)}
    else set(k,value)
    if(k==='bio'){fields.bioHTML=e.isContentEditable?safe(e):'';resources.push(media(e))}
  }
  const meta=k=>document.querySelector('meta[property="'+k+'"],meta[name="'+k+'"]')?.content
  const candidates=()=>all('button,[role=button],summary,[aria-expanded],h2,h3,h4,h5,span,div,p',scope)
    .filter(n=>n.childElementCount<7 && n.textContent.length<130 && visible(n))
  const hidden=/((character )?definition|определени[ея]|поля персонажа).{0,55}(hidden|private|скрыт|приватн|закрыт)|(?:скрыл|скрыто|скрыта|hidden|hide|приватное).{0,35}(определени|definition)/i
  const hiddenAll=candidates().some(n=>(hidden.test(txt(n))||/^(hidden tokens|скрытые токены)$/i.test(txt(n)))&&!n.closest('[contenteditable=true],.markdown,[data-bio],article p'))
  function locate(k){
    const matching=candidates().filter(e=>key(txt(e))===k&&!e.closest('[contenteditable=true],.markdown,[data-bio]'))
    const head=matching.find(e=>e.matches('summary,button,[role=button],[aria-expanded]'))||
      matching.findLast(e=>/\d+\s*(токен|token)/i.test(txt(e)))||matching.at(-1)
    if(!head)return {}
    const button=head.closest('button,summary,[role=button],[aria-expanded]')||head
    let body=document.getElementById(button.getAttribute('aria-controls')||'')
    if(!body)for(let n=button;n&&n!==scope;n=n.parentElement){
      const sib=n.nextElementSibling
      if(sib && !sib.matches('svg,button,[role=button]') && !/^[([]?\d+\s*(токен|token)/i.test(txt(sib)) && !key(txt(sib)) && !all('button,summary,[aria-expanded],h2,h3,h4,span,div',sib).some(x=>definitions.includes(key(txt(x))))){
        if(!n.matches('span')||!sib.matches('svg')){body=sib;break}
      }
      if(n.parentElement && all('button,summary,[aria-expanded]',n.parentElement).filter(x=>definitions.includes(key(txt(x)))).length>1)break
    }
    return {button,body}
  }
  async function greetings(node){
    const tabs=()=>all('button,[role=tab]',node).filter(e=>visible(e)&&/^(сообщение|message|initial message|первое сообщение|greeting)\s*#?\s*\d+$/i.test(txt(e)))
    const out=[],buttons=tabs()
    const read=()=>{const f=first('textarea,[role=tabpanel],[data-greeting],.markdown,[class*=markdown i]',node);return f?.value??f?.innerText??''}
    if(buttons.length>1&&op==='collect'){
      const active=buttons.findIndex(x=>x.getAttribute('aria-selected')==='true'||x.dataset.state==='active')
      for(let j=0;j<buttons.length;j++){
        let tab=tabs()[j]
        if(!tab||tab.disabled||tab.type==='submit'&&tab.form)continue
        tab.click();await wait(180)
        const value=read()
        resources.push(media(node))
        if(value)out.push(value)
      }
      if(active>=0)tabs()[active]?.click()
    }else{
      let items=all('[data-greeting],[data-initial-message],[role=tabpanel],.initial-message,textarea',node).filter(visible)
      if(!items.length){const blocks=all('.markdown,[class*="markdown-body" i]',node).filter(visible);if(blocks.length>1)items=blocks}
      if(items.length)out.push(...items.filter(e=>!items.some(p=>p!==e&&p.contains(e))).map(e=>e.value??e.innerText).filter(Boolean))
      else if(buttons.length&&read())out.push(read())
      else out.push(...txt(node).split(/^(?:сообщение|начальное сообщение|initial message|message|greeting)\s*#?\s*\d+\s*[:.]?\s*$/gim).map(clean).filter(Boolean))
    }
    if(buttons.length>out.length)notes.push('Проверьте число приветствий во вкладках.')
    return out
  }
  if(editor&&op==='collect'){
    const f=forms.find(([,k])=>k==='greetings')?.[0]
    for(let n=f?.parentElement;n&&n!==scope;n=n.parentElement){
      if(all('button,[role=tab]',n).some(e=>/^(сообщение|message)\s*\d+/i.test(txt(e)))){
        const results=await greetings(n);if(results.length)set('greetings',results);break
      }
    }
  }
  if(!editor)for(const k of [...definitions,'bio','warnings','extra']){
    let {button,body}=locate(k)
    const header=txt(button)
    if(button&&(/hidden by|скрыто автором/i.test(button.title||'')||button.getAttribute('aria-disabled')==='true'&&hidden.test(txt(button.parentElement)))){audit[k]='hidden';continue}
    if(hiddenAll&&definitions.includes(k)){audit[k]='hidden';continue}
    if(!button)continue
    if(/[(\[]0\s*(?:tokens?|токен[а-я]*)[)\]]/i.test(header)){set(k,k==='greetings'?[]:'');continue}
    const collapsed=()=>button.getAttribute('aria-expanded')==='false'||button.matches('summary')&&!button.parentElement.open||button.dataset.state==='closed'
    const canOpen=button.matches('summary,[aria-expanded=false],[data-state=closed]')||(/\d+\s*(?:tokens?|токен)/i.test(header)&&!txt(visible(body)?body:null))
    if(op==='collect'&&canOpen&&button.getAttribute('aria-disabled')!=='true'&&!button.disabled&&!button.closest('a,form')&&(collapsed()||!visible(body))){
      button.click()
      for(let i=0;i<10;i++){await wait(140);body=locate(k).body;if(visible(body)&&txt(body)&&!/^loading|^загрузка/i.test(txt(body)))break}
    }
    if(!visible(body)||collapsed()||/^(loading|загрузка)/i.test(txt(body))||!txt(body)&&/\d+\s*(токен|token)/i.test(header)){
      if(op==='collect')notes.push('Не удалось прочитать раздел «'+header+'». Откройте его вручную.')
      continue
    }
    if(hidden.test(txt(body).slice(0,100))||/^(hidden by|скрыто автором)/i.test(txt(body))){audit[k]='hidden';continue}
    set(k,k==='greetings'?await greetings(body):txt(body));resources.push(media(body))
    if(k==='bio')fields.bioHTML=safe(body)
  }
  const author=first('a[href*="/profiles/"],a[href*="/profile/"],a[href*="/users/"],a[rel=author]',scope)
  if(author){set('author',txt(author)||author.title);set('authorUrl',url(author.href))}
  const nodes=candidates()
  const short=nodes.map(txt)
  const title=txt(first('[data-character-name],h1,[class*="character-name" i]',scope))||meta('og:title')?.replace(/\s*[-|–]\s*JanitorAI.*$/i,'')
  if(!editor&&title&&!/^janitorai$/i.test(title))set('title',title)
  const chat=short.find(x=>/^(чат с|chat with)\s+/i.test(x))
  if(chat&&!audit.chatName)set('chatName',chat.replace(/^(чат с|chat with)\s+/i,''))
  let bio=first('[data-bio],[data-testid*=bio i],[class*="character-bio" i],[class*="characterbio" i],[class*="character-description" i],.bio',scope)
  const dateNode=nodes.find(x=>/^(создано|created)\s+.{1,30}$/i.test(txt(x)))
  if(!bio&&dateNode)for(let n=dateNode;n&&n!==scope;n=n.parentElement){
    const sib=n.previousElementSibling
    if(visible(sib)&&txt(sib).length>30&&!sib.querySelector('button,h1,input')&&!/^(создано|created)/i.test(txt(sib))){bio=sib;break}
  }
  if(!bio&&!editor)bio=all('.markdown,[class*="markdown-body" i],article',scope).find(x=>visible(x)&&txt(x).length>15&&!x.closest('[role=region],details,[data-message-id]')&&!definitions.some(k=>fields[k]&&JSON.stringify(fields[k]).includes(txt(x).slice(0,25))))
  if(!editor&&bio){set('bio',txt(bio));fields.bioHTML=safe(bio);resources.push(media(bio))}
  else if(!editor&&!audit.bio&&meta('og:description')){set('bio',meta('og:description'));notes.push('Био из метаданных страницы может быть сокращено.')}
  for(const gallery of all('[data-gallery],[class*="character-gallery" i],figure',scope)){
    if(visible(gallery)&&!gallery.closest('aside,nav,[data-message-id]'))resources.push(media(gallery))
  }
  const avatar=first('img[data-character-avatar],[data-character-avatar] img,img[class*="character-avatar" i]',scope)||all('img',scope).filter(e=>visible(e)&&!bio?.contains(e)&&!e.closest('a[href*="/profile"],nav,aside,[data-message-id]')).sort((a,b)=>b.width*b.height-a.width*a.height).find(x=>x.width>=96||/character|персонаж/i.test(x.alt))
  const photo=avatar?pic(avatar):null
  if(photo?.url||url(meta('og:image')))set('avatar',photo?.url||url(meta('og:image')))
  if(photo?.url)resources.push({images:[photo],links:[]})
  const badges=[...new Set([...all('[data-tag],a[href*="tag="],[class*="badge" i],[class*="chip" i],[class*="tag" i]',scope).filter(e=>visible(e)&&!bio?.contains(e)).map(txt),...short.filter(t=>/^#[^\s]+$/.test(t))].filter(t=>t&&t.length<48&&!t.includes('\n')))]
  const rating=/^(безлимитн\w*|безлимитн[а-я]*|безграничн[а-я]*|ограниченн[а-я]*|limitless|limited|unlimited|nsfw|sfw)$/i
  const selected=first('input[type=radio]:checked,[role=radio][aria-checked=true]',scope)
  const age=(selected&&txt(selected.labels?.[0]||selected.closest('label')||selected))||(!editor&&short.find(t=>rating.test(t)))
  if(age)set('rating',age)
  for(const [k,re] of [['created',/^(создан[ао]?|created(?: on)?)\s*:?\s+(.+)/i],['updated',/^(обновлен[ао]?|updated(?: on)?)\s*:?\s+(.+)/i],['published',/^(опубликован[ао]?|published)\s*:?\s+(.+)/i]]){
    const found=short.find(x=>x.length<45&&re.test(x))
    if(found)set(k,found.match(re)[2])
  }
  const tags=badges.filter(x=>!rating.test(x)&&!/^(создан|обновлен|опубликован|created|updated|published|добавить тег|теги)/i.test(x))
  // On the compact layout, tag pills are between the publication row and the proxy/persona labels.
  if(dateNode){
    const stop=nodes.find(x=>/^(прокси разрешены|прокси запрещены|proxies (?:allowed|disabled)|играешь за|playing as|чат с |chat with )/i.test(txt(x)))
    if(stop)for(const e of nodes){
      if(!(dateNode.compareDocumentPosition(e)&4)||!(e.compareDocumentPosition(stop)&4))continue
      const t=txt(e)
      if(!t||t.length>36||t.includes('\n')||rating.test(t)||/^(создан|обновлен|опубликован|updated|published|created|\d)/i.test(t))continue
      if(!tags.includes(t)&&(e.childElementCount===0||e.matches('button,[role=button]'))&&!e.closest('time'))tags.push(t)
    }
  }
  if(tags.length)set('tags',tags)
  const warnings=tags.filter(x=>/dead dove|trigger warning|^cw\b/i.test(x))
  if(warnings.length&&!audit.warnings)set('warnings',warnings.join(', '))
  if(!fields.extra){
    const mentioned=[...new Set([...([fields.personality,fields.scenario,fields.examples].filter(Boolean).join('\n')).matchAll(/^(?:NPC|персонаж|character|имя|name)\s*[:=]\s*([^\n,;|]{2,45})/gim)].map(x=>clean(x[1])).filter(x=>!/[{}]/.test(x)&&![fields.title,fields.chatName].includes(x)))]
    if(mentioned.length){set('extra',mentioned.join('\n'));notes.push('Проверьте возможные имена, выделенные из определения.')}
  }
  set('url',href)
  const unique=(k)=>[...new Map(resources.flatMap(r=>r[k]).map(x=>[x.url+'|'+(x.alt||x.title||'')+'|'+(x.caption||''),x])).values()]
  return {fields,audit,notes,images:unique('images'),links:unique('links'),mode:editor?'C':hiddenAll||definitions.some(k=>audit[k]==='hidden')?'B':definitions.every(k=>audit[k])?'A':'?',url:href}
}
