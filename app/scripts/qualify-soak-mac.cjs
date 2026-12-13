const fs=require('fs'),p=require('path'),ws=require('ws'),{spawn}=require('child_process'),delay=ms=>new Promise(r=>setTimeout(r,ms)),assert=require('assert/strict');
// Explicitly supplied synthetic copies only. Never reuse an application profile.
const [appPath,results]=process.argv.slice(2);
assert.ok(p.isAbsolute(appPath)&&p.isAbsolute(results)&&p.basename(appPath)==='TONFELD MEDIA Preview '+process.env.EXPECT+'.app');
assert.ok(['0.31.0','0.31.1'].includes(process.env.EXPECT));
const out=fs.mkdtempSync(p.join(results,'run-')),profile=out+'/profile',bundle=appPath,exe=bundle+'/Contents/MacOS/'+p.basename(bundle,'.app');
fs.mkdirSync(profile);fs.writeFileSync(profile+'/settings.json',JSON.stringify({startAtLogin:false,checkForUpdates:false,localVolume:0}));
const child=spawn(exe,['--inspect=0','--user-data-dir='+profile],{env:{...process.env,BRIDGE_TOKEN:require('crypto').randomBytes(32).toString('hex'),INTEGRATION_PORT:'24981',LASTFM_ENABLED:'false'}}),exit=new Promise(r=>child.on('exit',r));
let expectedQuit=false;
child.once('exit',(code,signal)=>{
 if(!expectedQuit||code!==0){
  console.error('Unexpected Preview exit',child.pid,code,signal);
  process.exitCode=1;
 }
});
let logs='',sock,id=0;child.stderr.on('data',d=>logs+=d);child.stdout.resume();
async function until(fn){for(let i=0;i<1800;i++){if(await fn())return;await delay(100)}throw Error(logs.slice(-500))}
function ev(expression){return new Promise((resolve,reject)=>{let ix=++id;const cb=d=>{const m=JSON.parse(d);if(m.id!==ix)return;sock.off('message',cb);sock.off('close',disconnect);if(m.result?.exceptionDetails||m.error)reject(Error(JSON.stringify(m).slice(0,600)));else resolve(m.result.result.value)};const disconnect=()=>reject(Error('Preview disconnected'));sock.once('close',disconnect);sock.on('message',cb);sock.send(JSON.stringify({id:ix,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}))})}
(async()=>{try{
await until(()=>logs.includes('Debugger listening'));sock=new ws(logs.match(/ws:\/\/127\.0\.0\.1:\d+\/[\w-]+/)[0]);await new Promise(r=>sock.once('open',r));
await until(()=>ev("!!process.mainModule?.exports?.getFileMedia"));assert.deepEqual(await ev("globalThis.el=process.mainModule.require('electron');globalThis.m=process.mainModule.exports;globalThis.win=()=>el.BrowserWindow.getAllWindows()[0];[el.app.getPath('userData'),process.pid,el.app.getVersion()]"),[profile,child.pid,process.env.EXPECT||'0.19.0']);
await until(()=>ev('!!(globalThis.m=process.mainModule.exports).getFileMedia?.()&&!!win()&&!win().webContents.isLoading()'));await delay(1200);
console.log(out);
const openFile=async file=>{
 const old=await ev('m.getFileMedia().player.revision');
 await ev("el.app.emit('open-file',{preventDefault(){}},"+JSON.stringify(file)+");true");
 await until(()=>ev('m.getFileMedia().player.revision>'+old+'&&m.getNativeMedia()?.acknowledged>2&&m.getNativeMedia().state.playing'));
};
const sample=()=>ev("(()=>{const n=m.getNativeMedia(), metrics=el.app.getAppMetrics();return {changes:globalThis.events?.splice(0),available:m.getFileMedia().player.current?.available,t:Date.now(),pos:n.state.positionSec,playing:n.state.playing,end:n.atEnd,visible:win().isVisible(),focus:win().isFocused(),throttling:win().webContents.backgroundThrottling,dimensions:[n.width,n.height],...n.statistics(),memory:metrics.map(x=>[x.type,x.memory.workingSetSize,x.pid]),cpu:metrics.reduce((v,x)=>v+x.cpu.percentCPUUsage,0),load:process.mainModule.require('os').loadavg()[0]}})()");
if(process.env.STALL==='1'){
 await openFile(p.join(results,'fhd.mp4'));
 await ev('win().blur();true');
 await delay(2500);
 const before=await sample();
 // Hold only the isolated Preview main loop past the 1.8 s watchdog.
 // Audio and the renderer can advance while their reports queue up.
 await until(()=>ev("(()=>{const n=m.getNativeMedia();if(!n.inFlight)return false;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,2300);return true})()"));
 await delay(4000);
 const after=await sample();
 fs.writeFileSync(out+'/stall.json',JSON.stringify({before,after},null,2));
 console.log('stall',before.pos,after.pos,after.playing,after.output,after.fallback);
 assert.ok(after.engine&&after.playing&&after.pos>before.pos+2&&after.acknowledged>5);
 return;
}
if(process.env.SWITCH==='1'){
 await openFile(p.join(results,'fhd.mp4'));
 if(process.env.RESUME){
  await delay(1050);
  await ev("m.getFileMedia().suspend();true");await delay(500);
  await ev("m.getFileMedia().resume()");await delay(600);
  await ev("m.getFileMedia().player.command({cmd:'playPause'})");await delay(1000);
 }else await delay(3500);
 console.log('before switch',await sample());
 await ev(`win().webContents.executeJavaScript("(()=>{const s=document.getElementById('source-select');s.value='radio';if(s.value!=='radio')throw Error('Missing source');s.dispatchEvent(new Event('change',{bubbles:true}));return true})()")`);
 await delay(2500);
 assert.equal(await ev('m.getFileMedia().active'),false);
 assert.equal(await ev('!!m.getNativeMedia().player'),false);
 console.log('radio switch completed');
 return;
}
if(process.env.CONTROL==='1'){
 for(let i=0;i<8;i++){
  await openFile(p.join(results,'fhd.mp4'));
  await delay(1050);
  await ev("m.getFileMedia().suspend();true");
  await delay(500);
  await ev('m.getFileMedia().resume()');await delay(600);
  await ev("m.getFileMedia().player.command({cmd:'playPause'})");
  await delay(1000);
  const closed=await ev("(()=>{const n=m.getNativeMedia(),s={flight:n.inFlight,output:n.statistics().output,pos:n.state.positionSec};m.getFileMedia().deactivate();return s})()");
  console.log('close',i,closed);
  await delay(500);
  assert.equal(await ev('!!m.getNativeMedia().player'),false);
 }
 return;
}
if(process.env.FULL==='1'){
 const names=process.env.CLIP?[process.env.CLIP]:['uhd','fhd'];
 for(const name of names){
  assert.ok(['fhd','uhd'].includes(name));
  await openFile(p.join(results,name+'.mp4'));
  await until(()=>ev('win().isVisible()&&win().isFocused()&&!win().isFullScreen()&&win().getBounds().width>=360'));
  await delay(800);
  await ev("win().webContents.executeJavaScript(\"document.getElementById('file-fullscreen').click()\")");
  await until(()=>ev('win().isFullScreen()&&!m.getNativeMedia().transition&&!m.getNativeMedia().drawTimer'));
  for(let i=0;i<60;i++){
   await delay(1000);
   const row=await sample();
   row.window=await ev('win().getBounds()');
   row.full=await ev('win().isFullScreen()&&win().isVisible()');
   row.screen=await ev('el.screen.getDisplayMatching(win().getBounds()).bounds');
   row.workArea=await ev('el.screen.getDisplayMatching(win().getBounds()).workArea');
   fs.appendFileSync(out+'/full-'+name+'.jsonl',JSON.stringify(row)+'\n');
   // A MacBook may reserve a strip above fullscreen content for the camera.
   assert.ok(row.full&&row.engine&&row.playing&&row.focus);
   assert.equal(row.window.width,row.screen.width);
   assert.equal(row.window.x,row.screen.x);
   assert.ok(row.window.y>=row.screen.y&&row.window.y<=row.workArea.y);
   assert.equal(row.window.height+row.window.y,row.screen.height+row.screen.y);
  }
  await ev("win().webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});true");
  await until(()=>ev('!win().isFullScreen()&&!m.getNativeMedia().transition'));
  await delay(500);
 }
 return;
}
if(process.env.RECOVERY==='1'){
 const {execFileSync}=require('node:child_process');
 const base=process.env.QA_IMAGE_DIR||p.basename(out);
 assert.match(base,/^run-[a-zA-Z0-9]{6}$/);
 const image=p.join(results,base,'offline.dmg'),folder=p.join(out,'source'),mount='/Volumes/TF-QA-'+base;
 const disk=(...args)=>execFileSync('/usr/bin/hdiutil',args,{encoding:'utf8',timeout:120000});
 const filename='external.mp4',file=p.join(mount,filename);
 if(!process.env.QA_IMAGE_DIR){
  fs.mkdirSync(folder);
  execFileSync(p.join(bundle,'Contents/Resources/media/bin/ffmpeg'),['-nostdin','-v','error','-i',p.join(results,'fhd.mp4'),'-t','90','-c','copy',p.join(folder,filename)],{timeout:90000});
  disk('create','-quiet','-format','UDRO','-fs','HFS+','-volname','TF-QA-'+base,'-srcfolder',folder,image);
 }
 let attached=false;
 function attach(){
  if(!fs.existsSync(mount))execFileSync('/usr/sbin/diskutil',['image','attach','--readOnly','--nobrowse',image],{timeout:90000});
  verifyMount();
  attached=true;
  assert.ok(fs.existsSync(file));
 }
 function verifyMount(){
  const metadata=JSON.parse(execFileSync('/usr/bin/plutil',['-convert','json','-o','-','--','-'],{input:disk('info','-plist'),encoding:'utf8'}));
  const owned=metadata.images.find(item=>item['image-path']===image);
  assert.ok(owned?.['system-entities'].some(part=>part['mount-point']===mount),'test mount identity mismatch');
 }
 function detach(force){
  verifyMount();
  disk('detach',mount,...(force?['-force']:[]));
  attached=false;
 }
 const status=()=>ev("(()=>{const f=m.getFileMedia(),n=m.getNativeMedia();return {revision:f.player.revision,available:f.player.current?.available,playing:f.player.state.playing,pos:f.player.state.positionSec,loaded:!!n.player,frames:n.acknowledged,output:n.statistics().output}})()");
 const save=(phase,r)=>{console.log(phase,r);fs.appendFileSync(out+'/recovery.jsonl',JSON.stringify({phase,...r})+'\n')};
 try{
  attach();
  await openFile(file);
  await until(()=>ev('m.getFileMedia().player.state.positionSec>6'));
  const before=await status();save('before',before);
  const started=Date.now();
  detach(true);
  await until(()=>ev('m.getFileMedia().player.current.available===false&&!m.getNativeMedia().player'));
  const offline=await status();save('offline',{...offline,elapsed:Date.now()-started});
  assert.equal(offline.playing,false);
  attach();
  await delay(2600);
  const back=await status();save('reconnected',back);
  assert.equal(back.playing,false);assert.equal(back.loaded,false);
  await openFile(file);
  await delay(600);
  const reopened=await status();save('reopened',reopened);
  assert.ok(reopened.playing&&reopened.available&&reopened.frames>3);
  await ev("m.getFileMedia().suspend();true");
  await delay(500);
  const paused=await status();save('suspend',paused);
  await ev('m.getFileMedia().resume()');await delay(600);
  const resumed=await status();save('resume',resumed);
  assert.ok(!paused.playing&&!resumed.playing&&Math.abs(paused.pos-resumed.pos)<.2);
  await ev("m.getFileMedia().player.command({cmd:'playPause'})");
  await delay(1000);
  const play=await status();save('manualPlay',play);
  assert.ok(play.playing&&play.pos>resumed.pos+.5);
 }finally{
  try{
   save('preClose',await status());
   await ev('m.getFileMedia().deactivate();true');
   await delay(750);
   save('postClose',await status());
  }finally{if(attached)detach(false);}
 }
 return;
}
if(process.env.FAULT){
 const file=p.join(results,'fhd.mp4');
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

await ev(`(()=>{
 globalThis.events=[];
 const f=m.getFileMedia(), proto=process.mainModule.require('./native_media').NativeMedia.prototype;
 const record=(event,detail)=>{events.push([Date.now(),event,String(detail).slice(0,480)]);if(events.length>15)events.shift()};
 f.on('notice',t=>record('notice',t));
 f.on('audio',c=>record('command',c.action));
 for(const k of ['error','close','failGPU','load']){
  const orig=proto[k];
  proto[k]=function(...args){
   record(k,k==='close'?new Error().stack:args[0]);
   try{return orig.apply(this,args)}catch(e){record(k+' exception',e.message);throw e}
  };
 }
 return true;
})()`);
for(const name of (process.env.BLUR || process.env.ORIGINAL ? ['fhd'] : ['uhd','fhd'])){
 const file=p.join(results,name+'.mp4');
 await openFile(file);
 if(process.env.BLUR)await ev("win().blur();true");
 const start=Date.now();
 let last=0,blurred=false;
 for(;;){
  const row=await sample();
  fs.appendFileSync(out+'/'+name+'.jsonl',JSON.stringify(row)+'\n');
  if(!last||row.pos-last>=60||row.end){console.log(name,row.pos,row.output,row.engine?.avsync,row.engine?.['frame-drop-count'],row.acknowledged);last=row.pos;}
  if(process.env.ORIGINAL&&!blurred&&row.pos>=86){
   await ev('win().blur();true');blurred=true;
  }
  if(row.end||(process.env.BLUR&&row.pos>=310))break;
  if(Date.now()-start>670000||!row.engine){console.error('stopped',name,row.pos,row.changes);process.exitCode=1;break;}
  await delay(1000);
 }
}

}finally{fs.writeFileSync(out+'/diagnostics.txt',logs.replace(/ws:\/\/[^\s]+/g,'[inspector]'));if(sock?.readyState===1){expectedQuit=true;await ev('setImmediate(()=>el.app.quit());true');sock.close()}else child.kill();assert.equal(await exit,0)}})().catch(e=>{console.error(e);process.exitCode=1})
