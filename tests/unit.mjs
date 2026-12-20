import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,fromPage,books,getLinks} from '../extension/cards.js'
import {parseChat,nativeChat,canNative,prepend} from '../extension/history.js'
import {readPng,archive} from '../extension/binary.js'
import {normalizeBase} from '../extension/store.js'
import {normalizeAI} from '../extension/analysis.js'
const page={mode:'A',fields:{title:'Станция',chatName:'Ива',greetings:['Привет, {{user}}!','Второй путь'],personality:'Спокойная',bio:'Био',author:'@demo',url:'https://example.org/station'}}
test('V2 names, macro, alternatives, attribution',()=>{
 const d=fromPage(page);d.fields.author='altered'
 const {card}=generate(d)
 assert.equal(card.spec,'chara_card_v2');assert.equal(card.data.creator,'@demo')
 assert.equal(card.data.name,'Ива');assert.equal(card.data.description,'')
 assert.equal(card.data.first_mes,page.fields.greetings[0]);assert.deepEqual(card.data.alternate_greetings,['Второй путь'])
})
test('Empty and hidden are distinct in source',()=>{
 const d=fromPage({...page,audit:{scenario:'empty',personality:'hidden'}})
 assert.equal(d.original.audit.personality,'hidden')
 assert.equal(d.original.audit.scenario,'empty')
 assert.equal(d.original.audit.warnings,undefined)
})
test('World Info and Character Book keys, activation',()=>{
 const {book,world}=books([{comment:'Север',keys:['маяк'],constant:false,content:'У моря'}],'Мир')
 assert.deepEqual(book.entries[0].keys,world.entries[0].key)
 assert.throws(()=>books([{keys:[],content:'x'}],'X'))
 assert.equal(books([{keys:[],content:'x',constant:true}],'X').world.entries[0].constant,true)
})
test('History boundaries, OOC and metadata',()=>{
 const rows=parseChat('Ива: Здравствуй!\nЯ: Да\nЯ: Да\nИва: OOC: Пример\nНа второй строке','Ива','test.txt')
 assert.equal(rows.length,4);assert(rows.at(-1).ooc);assert(canNative(rows))
 assert.equal(prepend(rows.slice(0,3),rows.slice(2)).length,4) // the overlap ends before the OOC reply
 rows.forEach((v,i)=>v.id=i)
 assert.equal(prepend(rows.slice(0,3),rows.slice(2)).length,4)
 assert.deepEqual(parseChat(nativeChat(rows,'Ива'),'Ива','test.jsonl').map(x=>x.text),rows.map(x=>x.text))
 assert(!canNative([{role:'unknown'}]))
})
test('Manual JSON with attachments',()=>{
 const d=fromPage(page)
 d.chat=parseChat(JSON.stringify({chat:{messages:[{is_bot:true,message:'[site](https://example.org/page)',images:['https://example.org/a.png']}]}}))
 assert.equal(d.chat[0].role,'assistant');assert.equal(getLinks(d).images.length,1);assert.deepEqual(getLinks(d).links.map(x=>x.source),['original','message-1'])
})
test('Invalid AI outputs and base URLs are rejected',()=>{
 assert.throws(()=>normalizeAI('bad'))
 assert.throws(()=>normalizeBase('https://example.org/v1?key=x'))
 assert.throws(()=>normalizeBase('http://example.org/v1'))
 assert.equal(normalizeBase('https://api.rout.my/v1/'),'https://api.rout.my/v1')
})
test('No relative traversal in ZIP and no fake PNG',()=>{
 assert.throws(()=>archive({'../file.txt':'x'}));assert.throws(()=>readPng(new Uint8Array(64)))
})
