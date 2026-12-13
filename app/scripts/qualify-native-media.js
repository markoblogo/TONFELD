// Real installed libmpv + donor adapter, no owner media or application profile.
const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {NativeMedia}=require('../src/main/native_media');
const {signature}=require('../src/main/file_media');
const root=p.resolve(__dirname,'../../.tmp/media-core'),report={schema:'tonfeld-native-media/1',result:'pending',cases:[]};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn,label)=>{const end=Date.now()+10000;while(Date.now()<end){if(fn())return;await delay(30);}throw Error('Timeout: '+label)};
(async()=>{
 const matrix=JSON.parse(await fs.readFile(p.join(root,'qualification.json')));
 for(const fixture of [...matrix.fixtures,{name:'animation.gif',kind:'video'}].filter(f=>!process.argv.includes('--replay-only')||f.name==='h264.mp4')){
  let state={},frames=0,video=false,lastFrame,replayRequested=false,replayObserved=false;
  const native=new NativeMedia({send:frame=>{frames++;lastFrame=frame;setImmediate(()=>native.acknowledge(frame));},report:value=>{state=value;if(replayRequested&&value.playing&&value.positionSec<.7)replayObserved=true;},view:value=>{video=value},visible:()=>true});
  const row={name:fixture.name};report.cases.push(row);
  try{
   const start=performance.now();native.load({filePath:p.join(root,fixture.name),signature:signature(await fs.stat(p.join(root,fixture.name)))},{id:'test',revision:1,volume:0});
   await wait(()=>state.error||state.durationSec>0,'duration');assert.ok(!state.error,state.error);row.readyMs=performance.now()-start;
   native.command({revision:1,action:'play'});await wait(()=>state.error||state.positionSec>0.15,'advance');assert.ok(!state.error,state.error);
   native.command({revision:1,action:'pause'});await wait(()=>!state.playing,'pause');await delay(300);const paused=state.positionSec;await delay(200);row.pauseDriftSec=Math.abs(state.positionSec-paused);assert.ok(row.pauseDriftSec<0.08);
   native.command({revision:1,action:'seek',positionSec:1});await wait(()=>Math.abs(state.positionSec-1)<0.15,'seek');
   if(fixture.kind==='video'){await wait(()=>frames>0,'pixels');assert.ok(video);assert.ok(lastFrame.rgba.some(v=>v>0));row.frameSha256=crypto.createHash('sha256').update(lastFrame.rgba).digest('hex');}
   if(fixture.name==='h264.mp4'){native.command({revision:1,action:'play'});await wait(()=>native.atEnd,'native end');replayRequested=true;native.command({revision:1,action:'play'});await wait(()=>replayObserved,'replay after EOF');row.replayAfterEof=true;}
   row.result='pass';row.duration=state.durationSec;row.position=state.positionSec;row.frames=frames;row.codec=native.codec;row.video=video;
  }catch(e){row.result='fail';row.error=e.message;row.lastState=state;row.atEnd=native.atEnd;row.pendingReplay=native.pendingReplay;}finally{native.close();}
  console.log(row.name,row.result,row.error||'');
 }
 report.result=report.cases.every(c=>c.result==='pass')?'pass':'fail';
})().catch(e=>{report.result='fail';report.error=e.stack}).finally(async()=>{await fs.writeFile(p.join(root,'native-qualification.json'),JSON.stringify(report,null,2));process.exitCode=report.result==='pass'?0:1});
