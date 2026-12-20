import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {archive} from './extension/binary.js'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
process.chdir(path.dirname(fileURLToPath(import.meta.url)))
const read=name=>fs.readFileSync(name)
const manifest=JSON.parse(read('extension/manifest.json'))
const version=manifest.version
if(!/^\d+\.\d+\.\d+$/.test(version)||JSON.parse(read('package.json')).version!==version)throw Error('Version mismatch')
const runtime='analysis.js api.js app.js binary.js cards.js extract.js files.js history.js index.html manifest.json memory.js profiles.js providers.js stage.js store.js style.css worker.js'.split(' ')
const tests=['unit.mjs','browser.mjs','features.mjs','tavern.mjs','releases.mjs']
const docs='README.md README.en.md CHANGELOG.md CONTRIBUTING.md SECURITY.md TESTS.md LICENSE .gitignore package.json pack.mjs'.split(' ')
const paths=[...docs,...runtime.map(x=>'extension/'+x),...tests.map(x=>'tests/'+x),...['ui','analysis','memory','profiles'].map(x=>'screenshots/'+x+'.png')]
const source={}
for(const name of paths){
  const bytes=read(name)
  if(fs.lstatSync(name).isSymbolicLink())throw Error('Unexpected symlink '+name)
  if(!name.endsWith('.png')){
    const text=bytes.toString('utf8')
    if(/(?:sk-(?:proj-|ant-|or-)?[a-z0-9_-]{18,}|AIza[\w-]{30,}|gh[pousr]_\w{20,}|-----BEGIN [\w ]*PRIVATE KEY|(?:password|api[_-]?key)\s*[:=]\s*['"][^\s'"]{8,}|Bearer [\w.-]{16,}|[A-Z]:[\\/]Users[\\/]|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(text))
      throw Error('Review possible private data in '+name)
  }
  source[name]=bytes
}
for(const name of runtime.filter(x=>x.endsWith('.js')))execFileSync(process.execPath,['--check','extension/'+name])
execFileSync(process.execPath,['--test','tests/unit.mjs','tests/features.mjs'],{stdio:'inherit'})
const out='releases'
fs.mkdirSync(out,{recursive:true})
const checks=[]
async function bundle(name,files){
  const data=Buffer.from(await archive(files).arrayBuffer())
  const file=name+'-'+version+'.zip'
  fs.writeFileSync(out+'/'+file,data)
  checks.push(createHash('sha256').update(data).digest('hex')+'  '+file)
}
await bundle('Janitor-to-SillyTavern',Object.fromEntries(runtime.map(x=>[x,source['extension/'+x]])))
await bundle('Source-and-tests',source)
fs.writeFileSync(out+'/SHA256SUMS-'+version+'.txt',checks.join('\n')+'\n')
console.log('Allowlisted files:',paths.length)
console.log(checks.join('\n'))
