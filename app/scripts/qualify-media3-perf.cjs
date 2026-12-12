const fs=require('fs'),p=require('path'),ws=require('ws'),{spawn}=require('child_process'),delay=ms=>new Promise(r=>setTimeout(r,ms)),assert=require('assert/strict');
// Explicitly supplied synthetic copies only. Never reuse an application profile.
const [appPath,internal,external,results]=process.argv.slice(2);
assert.ok([appPath,internal,external,results].every(v=>v&&p.isAbsolute(v)));
assert.ok(process.env.EXPECT);
for(const [name,sha] of [['fullhd60','086dff1273070971063fe80732d55bf9fe98a9ee7bde09ba1f50e9d28cd404dd'],['uhd30','278e27a2ed5d4d5c45a45b70a0a0ceedf149b6386992cdb1004941277b309576']]){
 for(const root of [internal,external])assert.equal(require('crypto').createHash('sha256').update(fs.readFileSync(p.join(root,name+'.mp4'))).digest('hex'),sha);
}
const out=fs.mkdtempSync(p.join(results,'run-')),profile=out+'/profile',bundle=appPath,exe=bundle+'/Contents/MacOS/'+p.basename(bundle,'.app');
fs.mkdirSync(profile);fs.writeFileSync(profile+'/settings.json',JSON.stringify({startAtLogin:false,checkForUpdates:false,volume:0}));
const child=spawn(exe,['--inspect=0','--user-data-dir='+profile],{env:{...process.env,BRIDGE_TOKEN:'isolated-benchmark',INTEGRATION_PORT:'24981',LASTFM_ENABLED:'false'}}),exit=new Promise(r=>child.on('exit',r));
let logs='',sock,id=0;child.stderr.on('data',d=>logs+=d);child.stdout.resume();
async function until(fn){for(let i=0;i<300;i++){if(await fn())return;await delay(100)}throw Error(logs.slice(-500))}
function ev(expression){return new Promise((resolve,reject)=>{let ix=++id;const cb=d=>{const m=JSON.parse(d);if(m.id!==ix)return;sock.off('message',cb);if(m.result?.exceptionDetails||m.error)reject(Error(JSON.stringify(m).slice(0,600)));else resolve(m.result.result.value)};sock.on('message',cb);sock.send(JSON.stringify({id:ix,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}))})}
(async()=>{try{
await until(()=>logs.includes('Debugger listening'));sock=new ws(logs.match(/ws:\/\/127\.0\.0\.1:\d+\/[\w-]+/)[0]);await new Promise(r=>sock.once('open',r));
await until(()=>ev("!!process.mainModule?.exports?.getFileMedia"));assert.deepEqual(await ev("globalThis.el=process.mainModule.require('electron');globalThis.m=process.mainModule.exports;globalThis.win=()=>el.BrowserWindow.getAllWindows()[0];[el.app.getPath('userData'),process.pid,el.app.getVersion()]"),[profile,child.pid,process.env.EXPECT||'0.19.0']);
await until(()=>ev('!!(globalThis.m=process.mainModule.exports).getFileMedia?.()&&!!win()&&!win().webContents.isLoading()'));await delay(1200);
console.log(out);
if(process.env.COLOR){
 const file=out+'/quadrants.mp4';
 require('child_process').execFileSync(p.join(__dirname,'../native/runtime/darwin-arm64/bin/ffmpeg'),['-loglevel','error','-f','lavfi','-i','color=red:s=320x180:d=10,drawbox=x=160:y=0:w=160:h=90:color=lime:t=fill,drawbox=x=0:y=90:w=160:h=90:color=blue:t=fill,drawbox=x=160:y=90:w=160:h=90:color=white:t=fill','-c:v','libx264',file]);
 await ev("el.app.emit('open-file',{preventDefault(){}},"+JSON.stringify(file)+");true");
 await until(()=>ev('m.getNativeMedia()?.acknowledged>5'));
 const pixels=await ev(`win().webContents.executeJavaScript("(()=>{const c=document.getElementById('gif-media');return [[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([x,y])=>[...c.getContext('2d').getImageData(c.width*x,c.height*y,1,1).data])})()")`);
 const output=await ev("m.getNativeMedia().statistics().output");
 console.log({pixels,output});fs.writeFileSync(out+'/color.json',JSON.stringify({pixels,output}));
 assert.equal(output,'gpu');
 for(const [i,pixel] of pixels.entries())for(let j=0;j<3;j++)assert.ok(Math.abs(pixel[j]-(i===3||i===j?255:0))<15);
 return;
}
if(process.env.FAULT){
 const file=internal+'/fullhd60.mp4';
 for(const fault of ['reject','no-ack']){
  await ev("el.app.emit('open-file',{preventDefault(){}},"+JSON.stringify(file)+");true");
  await until(()=>ev("m.getNativeMedia()?.state.positionSec>2&&m.getNativeMedia().gpu"));
  const state=()=>ev("(()=>{const n=m.getNativeMedia();return {...n.state,output:n.statistics().output,reason:n.fallback,frames:n.acknowledged,volume:n.source.volume,revision:n.revision}})()");
  if(fault==='no-ack'){await ev("m.getFileMedia().player.pause();true");await delay(400)}
  const before=await state();
  console.log({before});
  await ev(`(()=>{const n=m.getNativeMedia();if('${fault}'==='reject'){
   n.textures={importSharedTexture:el.sharedTexture.importSharedTexture.bind(el.sharedTexture),sendSharedTexture:async()=>{throw Error('QA')}};
  }else{
   const ack=n.acknowledge;n.acknowledge=function(d){if(d.generation!==undefined){this.acknowledge=ack;return}ack.call(this,d)};
  }n.render();return true})()`);
  await until(()=>ev("!!m.getNativeMedia().fallback&&m.getNativeMedia().acknowledged>0"));
  await delay(2000);
  const after=await state();
  console.log({after});
  assert.equal(after.reason,fault==='reject'?'transfer':'timeout');
  assert.equal(after.output,'software');assert.equal(after.revision,before.revision);assert.equal(after.volume,before.volume);assert.equal(after.playing,before.playing);
  assert.ok(before.playing?after.positionSec>before.positionSec+1&&after.frames>25:Math.abs(after.positionSec-before.positionSec)<.15);
  await ev("m.getFileMedia().player.command({cmd:'seek',valueSec:8});true");
  await delay(700);const seek=await state();assert.ok(seek.positionSec>=7.9&&seek.positionSec<10);assert.ok(seek.frames>after.frames);
  fs.appendFileSync(out+'/faults.jsonl',JSON.stringify({fault,before,after,seek})+'\n');
  await ev("m.getNativeMedia().textures=el.sharedTexture;true");
 }
 return;
}

for(const full of [false,true])for(let i=1;i<=Number(process.env.N||3);i++)for(const storage of ['internal','external'])for(const clip of ['fullhd60','uhd30']){
 const key=[full?'full':'window',storage,clip].join('-');
 if(process.env.CASES&&!process.env.CASES.split(',').includes(key))continue;
 const opened=Date.now();const file=(storage==='internal'?internal:external)+'/'+clip+'.mp4';
 if(full&&await ev('win().isFullScreen()')){await ev("win().webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});true");await until(()=>ev('!win().isFullScreen()&&!m.getNativeMedia().transition'));await delay(500)}
 
 await ev("el.app.emit('open-file',{preventDefault(){}},"+JSON.stringify(file)+");true");
 await until(()=>ev("!!m.getNativeMedia()?.frames&&!m.getNativeMedia().atEnd&&m.getNativeMedia().state.positionSec<2"));
 await ev(`(()=>{const n=m.getNativeMedia();if(!n.traced){const ticks=new Map();n.traced=true;const send=n.send,ack=n.acknowledge,present=n.present;if(present)n.present=function(...args){ticks.set(this.frames+1,performance.now());return present.apply(this,args)};n.send=function(x){ticks.set(x.sequence,performance.now());return send.call(this,x)};n.acknowledge=function(x){const t=ticks.get(x.sequence);ticks.delete(x.sequence);if(t&&this.inFlight)this.acks.push(performance.now()-t);return ack.call(this,x)}}n.acks=[];return true})()`);
 const start=Date.now();if(full){await ev("win().webContents.executeJavaScript(\"document.getElementById('file-fullscreen').click()\")");await until(()=>ev('win().isFullScreen()&&win().isFocused()&&!m.getNativeMedia().transition&&!m.getNativeMedia().drawTimer'));}const transitionMs=Date.now()-start;
 let rows=[];for(let j=0;j<23;j++){await delay(1000);let r=await ev(`(()=>{let n=m.getNativeMedia(),a=n.acks.splice(0).sort((a,b)=>a-b);return {t:Date.now(),pos:n.state.positionSec,end:n.atEnd,focus:win().isFocused(),full:win().isFullScreen(),load:process.mainModule.require('os').loadavg()[0],cpu:el.app.getAppMetrics().reduce((s,x)=>s+x.cpu.percentCPUUsage,0),ackP95:a[Math.floor(a.length*.95)],...n.statistics()}})()`);rows.push(r);if(r.end||r.pos>=15.99)break}
 const canvas=await ev(`win().webContents.executeJavaScript("Number(document.getElementById('gif-media').dataset.mediaFrames)")`);const a=rows.find(x=>x.pos>=2),b=rows.at(-1),last=rows.filter(x=>x.pos<15.9&&!x.end).at(-1),d=x=>x.engine['frame-drop-count'],summary={wallMs:Date.now()-opened,transitionMs,output:b.output,fallback:b.fallback,canvas,clip,full,i,storage,size:b.surface,focused:rows.every(r=>r.focus&&r.full===full),end:b.pos,drops:d(b),decoder:b.engine['decoder-frame-drop-count'],warm:a?d(b)-d(a):null,fps:!a||!last?null:+((last.acknowledged-a.acknowledged)*1000/(last.t-a.t)).toFixed(1),renderMs:+(b.renderTotalMs/b.rendered).toFixed(2),ackMaxP95:Math.round(Math.max(...rows.map(x=>x.ackP95||0)))};
 fs.appendFileSync(out+'/samples.jsonl',JSON.stringify({summary,rows})+'\n');console.log(JSON.stringify(summary))
}
}finally{fs.writeFileSync(out+'/diagnostics.txt',logs.replace(/ws:\/\/[^\s]+/g,'[inspector]'));if(sock?.readyState===1){await ev('setImmediate(()=>el.app.quit());true');sock.close()}else child.kill();assert.equal(await exit,0)}})().catch(e=>{console.error(e);process.exitCode=1})

