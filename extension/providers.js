export const providers={
 rout:['Rout.my','https://api.rout.my/v1'],
 openrouter:['OpenRouter','https://openrouter.ai/api/v1'],
 openai:['OpenAI','https://api.openai.com/v1'],
 deepseek:['DeepSeek','https://api.deepseek.com'],
 xai:['xAI','https://api.x.ai/v1'],
 gemini:['Google Gemini','https://generativelanguage.googleapis.com/v1beta/openai'],
 anthropic:['Anthropic','https://api.anthropic.com/v1'],
 ollama:['Ollama','http://localhost:11434/v1'],
 lmstudio:['LM Studio','http://localhost:1234/v1'],
 custom:['Свой OpenAI-совместимый API','']
}
export function normalizeBase(s){
  let u
  try{u=new URL(s.trim())}catch{throw Error('Проверьте адрес API.')}
  if(!(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname))||
    u.username||u.password||/[?#*]/.test(u.href)||/\/(?:models|messages|chat\/completions)\/?$/.test(u.pathname))
    throw Error('Укажите корень API без ключа, параметров и метода. HTTP доступен только на localhost и 127.0.0.1.')
  return u.href.replace(/\/+$/,'')
}
export function connect(base){
  const u=new URL(normalizeBase(base))
  return chrome.permissions.request({origins:[u.protocol+'//'+u.hostname+'/*']})
}
export function efforts(provider,model=''){
  const basic=['low','medium','high']
  switch(provider){
    case 'openai':
      if(/^gpt-5(\.|-|$)/i.test(model)&&!/chat/i.test(model))return /^gpt-5\./.test(model)?['none',...basic,'xhigh']:['minimal',...basic]
      return /^o[134]/i.test(model)?basic:[]
    case 'anthropic':return /(?:opus-4-5|(?:opus|sonnet)-4-[6-9]|claude-.*-5[-.]\d)/i.test(model)?basic:[]
    case 'deepseek':return /-v4/i.test(model)?['low','high','max']:[]
    case 'xai':return /grok-3-mini/i.test(model)?['low','high']:[]
    case 'gemini':return /gemini-(2\.5|3|4)/i.test(model)?['low','high']:[]
    case 'ollama':return /gpt-oss/i.test(model)?basic:[]
    case 'lmstudio':return basic
    default:return ['minimal',...basic,'xhigh']
  }
}
// Translate one logical request. Never retry by changing parameters after a rejection.
export function payload(c,body){
  const {provider,model,reasoning}=c
  const effort=efforts(provider,model).includes(reasoning)?reasoning:''
  if(provider==='anthropic'){
    const [system,...messages]=body.messages
    const data={model,system:system.content,messages,max_tokens:c.output}
    if(effort)data.output_config={effort}
    if(/-(?:3|4-[0-6])(?:-|$)/.test(model)&&!effort)data.temperature=Math.min(1,c.temperature)
    return data
  }
  const data={model,messages:body.messages,stream:false}
  if(provider==='openai'){
    data.max_completion_tokens=c.output
    if(/^o[134]/i.test(model))data.messages=body.messages.map(m=>m.role==='system'?{...m,role:'developer'}:m)
  }else data.max_tokens=c.output
  const skip=provider==='openai'&&/^(gpt-5|o[134])/i.test(model)||
    provider==='deepseek'&&/reasoner|-v4/i.test(model)||
    provider==='gemini'&&/gemini-[34]/i.test(model)||provider==='xai'&&!!effort
  if(!skip)data.temperature=c.temperature
  if(effort){
    if(provider==='openrouter')data.reasoning={effort}
    else data.reasoning_effort=effort
    if(provider==='deepseek')data.thinking={type:'enabled'}
  }
  return data
}
export function completion(provider,obj){
  if(provider!=='anthropic')return obj
  const text=obj.content?.filter(x=>x.type==='text').map(x=>x.text).join('')||''
  const u=obj.usage
  const usage=u&&{prompt_tokens:u.input_tokens+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0),completion_tokens:u.output_tokens}
  return {choices:[{message:{content:text}}],usage}
}
