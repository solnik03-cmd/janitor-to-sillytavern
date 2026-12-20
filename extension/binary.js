const enc=new TextEncoder(),dec=new TextDecoder()
export const utf=s=>enc.encode(s)
export const json=o=>JSON.stringify(o,null,2)
const table=Uint32Array.from({length:256},(_,c)=>{
  for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)
  return c>>>0
})
function crc(bytes){
  let n=-1
  for(const x of bytes)n=table[(n^x)&255]^(n>>>8)
  return (n^-1)>>>0
}
function concat(...blocks){
  const out=new Uint8Array(blocks.reduce((n,x)=>n+x.length,0))
  let p=0;for(const b of blocks){out.set(b,p);p+=b.length}
  return out
}
function num(n,len=4,le=true){
  const a=new Uint8Array(len)
  new DataView(a.buffer)['setUint'+len*8](0,n,le)
  return a
}
function b64(arr){
  let s=''
  for(let i=0;i<arr.length;i+=16384)s+=String.fromCharCode(...arr.subarray(i,i+16384))
  return btoa(s)
}
export function readPng(bytes,writeCard){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(dv.getUint32(0)!==0x89504e47||dv.getUint32(4)!==0x0d0a1a0a)throw Error('Неверная сигнатура PNG')
  const parts=[bytes.subarray(0,8)]
  let found
  for(let p=8;p+12<=bytes.length;){
    const size=dv.getUint32(p),end=p+8+size,tag=dec.decode(bytes.subarray(p+4,p+8))
    if(end+4>bytes.length||dv.getUint32(end)!==crc(bytes.subarray(p+4,end)))throw Error('Повреждён PNG')
    const data=bytes.subarray(p+8,end)
    const keyword=/^(tEXt|iTXt|zTXt)$/.test(tag)?dec.decode(data.subarray(0,Math.max(0,Math.min(12,data.indexOf(0))))).toLowerCase():''
    if(tag==='IEND'){
      if(!writeCard)return found
      const chunk=utf('tEXtchara\0'+b64(utf(JSON.stringify(writeCard))))
      return concat(...parts,num(chunk.length-4,4,false),chunk,num(crc(chunk),4,false),bytes.subarray(p,end+4))
    }
    if(keyword==='chara'&&!writeCard&&tag==='tEXt')found=JSON.parse(dec.decode(Uint8Array.from(atob(dec.decode(data.subarray(6))),c=>c.charCodeAt(0))))
    if(!['ccv3','chara'].includes(keyword))parts.push(bytes.subarray(p,end+4))
    p=end+4
  }
  throw Error('PNG без IEND')
}
export async function makePNG(blob,card){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  if(blob){
    const bmp=await createImageBitmap(blob)
    if(bmp.width*bmp.height>36000000){bmp.close();throw Error('Слишком большое изображение')}
    canvas.width=bmp.width;canvas.height=bmp.height
    ctx.drawImage(bmp,0,0);bmp.close()
  }else{
    canvas.width=480;canvas.height=720
    ctx.fillStyle='#212631';ctx.fillRect(0,0,480,720)
    ctx.strokeStyle='#657282';ctx.lineWidth=3;ctx.strokeRect(180,300,120,120)
    ctx.fillStyle='#b8c2cd';ctx.font='22px sans-serif';ctx.textAlign='center';ctx.fillText('NO AVATAR',240,475)
  }
  const png=await new Promise(r=>canvas.toBlob(r,'image/png'))
  const result=readPng(new Uint8Array(await png.arrayBuffer()),card)
  if(JSON.stringify(readPng(result))!==JSON.stringify(card))throw Error('Проверка chara не прошла')
  return result
}
// ZIP32 stored entries, paths generated only by the exporter.
export function archive(files){
  let offset=0
  const head=[],index=[],short=x=>num(x,2)
  for(const [path,value] of Object.entries(files)){
    if(!/^[a-z0-9_./-]+$/i.test(path)||path.includes('..')||path.startsWith('/'))throw Error('Недопустимый путь')
    const data=typeof value==='string'?utf(value):value
    const name=utf(path),fields=concat(short(20),short(2048),short(0),short(0),short(33),num(crc(data)),num(data.length),num(data.length),short(name.length),short(0))
    const entry=concat(num(0x04034b50),fields,name)
    head.push(entry,data)
    index.push(concat(num(0x02014b50),short(20),fields,new Uint8Array(10),num(offset),name))
    offset+=entry.length+data.length
    if(offset>512*1024*1024||index.length>65000)throw Error('Архив слишком большой. Экспортируйте без картинок.')
  }
  const n=short(index.length),directory=concat(...index)
  return new Blob([...head,directory,concat(num(0x06054b50),num(0),n,n,num(directory.length),num(offset),short(0))],{type:'application/zip'})
}
export function download(name,data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:name.endsWith('.png')?'image/png':'application/octet-stream'}))
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
