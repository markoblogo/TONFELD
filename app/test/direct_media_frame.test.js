const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
test('native RGBA presentation preserves slice offsets and owns no extra pixel copy',()=>{
 let present,received,image,ack;const context={putImageData:data=>{image=data}},canvas={width:2,height:2,dataset:{},parentElement:{getBoundingClientRect:()=>({width:2,height:2})},getContext:()=>context};const media={preload:'',addEventListener(){}};
 const ipcRenderer={on(name,fn){if(name==='direct-media-command')received=v=>fn(null,v);if(name==='direct-media-frame')present=v=>fn(null,v)},send(name,v){if(name==='file-media-frame-ready')ack=v}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/main/preload.js'),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld(){}},ipcRenderer}),window:{addEventListener(){}},document:{getElementById:()=>canvas},ImageData:class{constructor(data,width,height){Object.assign(this,{data,width,height})}},Uint8ClampedArray,Number});
 received({action:'load',id:'native',revision:4,backend:'mpv',mediaType:'video'});
 const backing=new Uint8Array(24);backing.fill(91);const rgba=backing.subarray(4,20);rgba[0]=255;present({id:'native',revision:4,width:2,height:2,rgba});
 assert.equal(image.data.buffer,rgba.buffer,'present the IPC-owned buffer without duplicating pixels');assert.equal(image.data.byteOffset,4);assert.deepEqual([...image.data],[...rgba]);assert.equal(image.width,2);assert.equal(image.height,2);assert.equal(canvas.dataset.mediaFrames,'1');assert.equal(ack.revision,4);
 const saved=image;present({id:'older',revision:3,width:2,height:2,rgba});assert.equal(image,saved,'stale frames never replace the displayed image');
});

test('two overlapping frames coalesce backlog and ignore stale or repeated acknowledgements',()=>{
 const {NativeMedia}=require('../src/main/native_media');
 const sent=[];
 const n=new NativeMedia({visible:()=>true,send:x=>sent.push(x)});
 Object.assign(n,{id:'clip',revision:4,width:2,height:2,inFlight:0,acknowledged:0,renderTotalMs:0,player:{renderFrame:()=>({})}});
 for(let i=0;i<20;i++)n.render();
 assert.equal(sent.length,2);
 n.acknowledge({...sent[0],revision:3});
 assert.equal(sent.length,2);
 n.acknowledge(sent[0]);n.acknowledge(sent[0]);
 assert.equal(sent.length,3);assert.equal(n.inFlight,2);
 n.acknowledge(sent[1]);n.acknowledge(sent[2]);
 assert.equal(n.inFlight,0);assert.equal(n.acknowledged,3);
});
