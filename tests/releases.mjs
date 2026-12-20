import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const build=path.resolve(process.env.EXPORT_TEST_DIR||path.join(project,'../build/export-tests'))
const {chromium}=createRequire(build+'/package.json')('playwright')
for(let stage=1;stage<=6;stage++){
 const name=stage<5?'stage-'+stage:stage===5?'Janitor-to-SillyTavern-1.0.0':'Janitor-to-SillyTavern-1.1.0'
 if(stage<6&&!fs.existsSync(project+'/releases/'+name+'.zip'))continue
 const buf=fs.readFileSync(project+'/releases/'+name+'.zip')
 const dir=fs.mkdtempSync(build+'/release-')
 for(let pos=0;buf.readUInt32LE(pos)===0x04034b50;){
   const end=pos+30+buf.readUInt16LE(pos+26),start=end+buf.readUInt16LE(pos+28)
   const size=buf.readUInt32LE(pos+18),file=buf.subarray(pos+30,end).toString()
   assert(/^[a-z0-9_-]+\.(js|html|json|css)$/.test(file))
   const data=buf.subarray(start,start+size)
   if(stage===6)assert(data.equals(fs.readFileSync(project+'/extension/'+file)))
   fs.writeFileSync(dir+'/'+file,data)
   pos=start+size
 }
 const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--disable-background-networking']})
 try{
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000})
  const page=await ctx.newPage()
  page.setDefaultTimeout(7500)
  await page.goto(worker.url().replace('worker.js','index.html'))
  await page.fill('#field-title','Маяк')
  if(stage===6){
    assert.equal(await page.evaluate(()=>chrome.runtime.getManifest().version),'1.1.0')
    assert.deepEqual(fs.readdirSync(dir).sort(),fs.readdirSync(project+'/extension').sort())
    const before=await page.evaluate(()=>chrome.permissions.getAll())
    await page.click('#settings')
    await page.click('#newProfile')
    await page.selectOption('#provider','lmstudio')
    await page.fill('#model','example')
    await page.click('#save')
    await page.waitForSelector('#prefs',{state:'hidden'})
    assert.deepEqual(await page.evaluate(()=>chrome.permissions.getAll()),before)
    console.log('Saving local profile needs no additional permissions')
  }
  assert.equal(await page.isVisible('#settings'),stage>=4)
  assert.equal(await page.isVisible('[data-page=chat]'),stage>=3)
  assert.equal(await page.isVisible('[data-page=materials]'),stage>=2)
  const wait=page.waitForEvent('download')
  await page.click('#zip')
  const download=await wait
  assert.equal(download.suggestedFilename(),'JanitorAI-Маяк.zip')
  assert.equal(await download.failure(),null)
  console.log('Unmodified release starts and exports ZIP',name)
 }finally{await ctx.close()}
}
