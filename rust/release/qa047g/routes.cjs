const assert=require('node:assert/strict');
const root=process.cwd()+'/pair/Browser/';
const net=require(root+'network.cjs'),{actions}=require(root+'src/browser/context-actions.js')
assert(net.available())
let raw
const mock=(file,args,opts)=>{
 const embedded=require('node:fs').existsSync(root+'../TONFELD PLAYER R6-D.app/Contents/Resources/network-embedded')
 assert(file.endsWith(embedded?'Contents/MacOS/PLAYER':'Network.app/Contents/MacOS/Network'))
 assert.deepEqual(args,[embedded?'--network-stdin':'--stdin'])
 return {once(){},unref(){},stdin:{on(){},end(s){raw=s}}}
}
const send=s=>net.start(s,mock)
const link='https://example.org/a.m3u8?sample=1'
net.menu({getURL:()=>link},send);assert.equal(raw,link)
net.menu({getURL:()=>'https://example.org/'},send);assert.equal(raw,'')
for(const u of ['file:///tmp/x','javascript:1','https://user:pass@example.org','http://example.org'])assert.throws(()=>send(u))
const t={id:1,documentId:1,wc:{getURL:()=>'https://example.org/',isDestroyed:()=>false}}
const b={visible:true,selected:1,tabs:new Map([[1,t]]),openNetwork:send}
const item=actions(b,t,{srcURL:link,mediaType:'video'},{}).find(i=>i.label==='Open in Network Player')
item.click();assert.equal(raw,link)
t.documentId++;raw=null;item.click();assert.equal(raw,null)
console.log('PASS menu, stdin, invalid inputs, context media, stale tab')
