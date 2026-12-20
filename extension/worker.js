chrome.action.onClicked.addListener(async tab=>{
  const page=chrome.runtime.getURL("index.html")
  const [old]=await chrome.tabs.query({url:page+"*"})
  if(old){
    await chrome.tabs.update(old.id,{active:true})
    await chrome.windows.update(old.windowId,{focused:true})
    await chrome.runtime.sendMessage({type:'source',id:tab.id}).catch(()=>{})
  }else await chrome.tabs.create({url:page+"?tab="+tab.id})
})
