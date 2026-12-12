// Source-only FW-LOCAL-4 qualification. Never launches/rewrites the MEDIA-3 app.
const {app,protocol,BrowserWindow}=require('electron');
const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=process.env.TONFELD_COLLECTION_QA;
assert.ok(root&&p.isAbsolute(root)&&root.startsWith('/private/tmp/tonfeld-fw-local4/'),'explicit synthetic QA root required');
const profile=p.join(root,'profile');assert.ok(process.argv.includes('--user-data-dir='+profile));app.setPath('userData',profile);
require('../src/studio/scheme').registerStandalone(protocol);
const {run}=require('../src/studio-prototype/media'),{canonical,hash}=require('../src/studio/selections');
const pause=ms=>new Promise(r=>setTimeout(r,ms)),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
let controller;const report={schema:'tonfeld-fw-local4-native/1',result:'pending',scope:'source-only generic Electron SDK, isolated synthetic folder; not0.19.0 acceptance',checks:{}};
async function wait(fn,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await pause(50)}throw Error('Timeout '+label)}
// Keep Electron alive until the final report has been flushed and read back.
app.on('window-all-closed',()=>{});
report.phase=process.env.TONFELD_COLLECTION_RESTART==='1'?'restart':'first';
app.whenReady().then(async()=>{
 const synthetic=p.join(root,'synthetic'),chosen=p.join(synthetic,'chosen');await fs.mkdir(chosen,{recursive:true});
 const a=p.join(chosen,'A.mp4'),b=p.join(chosen,'copy.mp4'),image=p.join(chosen,'still.png'),legacy=p.join(synthetic,'legacy.mp4');
 if(!(await fs.stat(a).catch(()=>null))?.size){
  await run('ffmpeg',['-v','error','-nostdin','-y','-f','lavfi','-i','testsrc2=size=160x96:rate=10:duration=0.8','-vf','select=eq(n\\,0)+eq(n\\,1)+eq(n\\,3)+eq(n\\,6)','-fps_mode','vfr','-c:v','libx264','-preset','ultrafast','-threads','2','-bf','0','-video_track_timescale','1000','-output_ts_offset','2','-x264-params','colorprim=bt709:transfer=bt709:colormatrix=bt709',a]);
  await fs.copyFile(a,b);await fs.copyFile(a,legacy);
  await run('ffmpeg',['-v','error','-nostdin','-y','-f','lavfi','-i','color=c=red:size=96x64','-frames:v','1','-threads','1',image]);
 }
 const originalBytes=sha(await fs.readFile(a));
 controller=await require('../src/studio/window').createStudioWindow({directory:p.join(profile,'studio'),root:synthetic,show:true});const w=controller.workspace,wc=controller.window.webContents;
 report.identity={pid:process.pid,executable:process.execPath,profile:app.getPath('userData'),entry:__filename,bootstrap:process.mainModule.filename,packaged:app.isPackaged};assert.equal(report.identity.profile,profile);assert.equal(report.identity.packaged,false);assert.ok(process.argv.some(arg=>p.resolve(arg)===p.resolve(__filename)));assert.ok(process.execPath.includes('/electron-sdk/Electron.app/Contents/MacOS/'));assert.equal(BrowserWindow.getAllWindows().length,1);
 const js=text=>wc.executeJavaScript(text,true),call=(action,data={})=>js('window.studio.command('+JSON.stringify(action)+','+JSON.stringify({...data,expectedRevision:w.revision})+')');
 const packetPath=p.join(root,'first-export.json'),oldPath=p.join(root,'original-session.json');
 if(process.env.TONFELD_COLLECTION_RESTART==='1'){
  await js('document.querySelector("[data-panel=collection]").click();true');
  assert.equal(w.state().collection.preview.kind,'image');assert.equal(w.state().material,null);const after=await call('collection-export',{includeLocal:true}),before=JSON.parse(await fs.readFile(packetPath,'utf8'));assert.equal(after.packet.packetId,before.packetId);assert.equal(after.sha256,before.sha256);assert.equal(after.reused,true);report.checks.restartIdenticalLocalPacket=true;assert.deepEqual(w.store.data.sessions[0],JSON.parse(await fs.readFile(oldPath,'utf8')));report.checks.originalSessionUnchanged=true;
 }else{
  await w.open(legacy);await w.seek({frameIndex:0,expectedRevision:w.revision});await w.addNote({text:'Preserved old review',startSec:0,expectedRevision:w.revision});await pause(800);await fs.writeFile(oldPath,JSON.stringify(w.store.data.sessions[0]));
  await w.chooseCollection(chosen,w.revision);const data=w.store.data.collection,dupe=w.queryCollection({type:'video'});assert.equal(dupe.length,1);assert.equal(dupe[0].totalCopies,2);report.checks.byteIdenticalDuplicates=true;
  const pin=data.entries.find(e=>e.name==='A.mp4');await call('collection-open',{locationId:pin.id});await js('document.querySelector("[data-panel=collection]").click();true');
  await call('seek',{frameIndex:1});await call('collection-mark',{edge:'in'});await call('collection-mark',{edge:'out'});await call('collection-add');
  const selected=w.store.data.collection.selections[0].choice;assert.equal(w.position.frameIndex,1);assert.equal(w.position.sourcePts,2100);assert.equal(selected.time.in,2100);assert.equal(selected.time.out,2300);assert.equal(selected.frames.outFrameExclusive,2);report.checks.confirmedVfrSourcePtsAndExclusiveEnd=true;
  await call('collection-inspect');const job=w.engine.job;await job.done;assert.equal(job.phase,'complete');const inspection=await w.verifyInspectionJob();assert.equal(inspection.manifest.requests[0].sourcePts,2100);assert.equal(inspection.manifest.source.origin,2);report.checks.existingInspectionUnchanged=true;
  const reference=p.join(root,'reference.png');await run('ffmpeg',['-v','error','-nostdin','-y','-i',a,'-vf','select=eq(n\\,1)','-frames:v','1','-fps_mode','passthrough','-threads','2',reference]);
  const png=p.join(job.directory,inspection.manifest.requests[0].file);const raw=async file=>{const {execFile}=require('node:child_process');return new Promise((resolve,reject)=>execFile(process.env.TONFELD_FFMPEG||'/opt/homebrew/bin/ffmpeg',['-v','error','-i',file,'-f','rawvideo','-pix_fmt','rgba','pipe:1'],{encoding:'buffer',maxBuffer:1048576},(e,out)=>e?reject(e):resolve(sha(out))))};assert.equal(await raw(png),await raw(reference));report.checks.inspectionPixelsMatchReference=true;
  const photo=data.entries.find(e=>e.kind==='image');await call('collection-open',{locationId:photo.id});await call('collection-add');await pause(700);
  const dom=await js('({position:document.getElementById("position").textContent,mode:document.getElementById("mode").textContent,width:document.getElementById("frame").width,height:document.getElementById("frame").height,temporalHidden:document.querySelector(".transport").hidden})');assert.equal(dom.mode,'IMAGE');assert.equal(dom.position,'No timeline');assert.equal(dom.temporalHidden,true);assert.equal(dom.width,96);assert.equal(dom.height,64);report.photo=dom;report.checks.imageInSameCanvasWithoutTime=true;
  const portable=await call('collection-export');assert.equal('local'in portable.packet,false);assert.ok(!canonical(portable.packet).includes(root));await fs.writeFile(p.join(root,'portable-example.json'),canonical(portable.packet)+'\n');
  const local=await call('collection-export',{includeLocal:true}),again=await call('collection-export',{includeLocal:true});assert.equal(again.sha256,local.sha256);assert.equal(again.reused,true);assert.equal(local.packet.packetId,portable.packet.packetId);await fs.writeFile(packetPath,JSON.stringify({packetId:local.packet.packetId,sha256:local.sha256}));report.checks.portableAndLocalRepeatStable=true;
  await fs.rename(a,a+'.away');await assert.rejects(call('collection-export'),/SOURCE_UNAVAILABLE/);await fs.copyFile(b,a);await assert.rejects(call('collection-export'),/SOURCE_CHANGED/);await fs.rename(a,a+'.replacement');await fs.rename(a+'.away',a);assert.equal(sha(await fs.readFile(a)),originalBytes);report.checks.missingReplacementRefuseNoFallback=true;
  // Export itself is additionally verified in Python by the parent, with no FW code edits.
  const body={schema:portable.packet.schema,sources:portable.packet.sources,selections:portable.packet.selections};assert.equal(hash(body),portable.packet.packetId);assert.deepEqual(w.store.data.sessions[0],JSON.parse(await fs.readFile(oldPath,'utf8')));report.checks.originalSessionUnchanged=true;
 }
 await pause(500);await fs.writeFile(p.join(root,'collection-view-'+(process.env.TONFELD_COLLECTION_RESTART||'0')+'.png'),(await wc.capturePage()).toPNG());await fs.writeFile(p.join(root,'ready-'+(process.env.TONFELD_COLLECTION_RESTART||'0')+'.json'),JSON.stringify({identity:report.identity,state:w.state()},null,2));
 if(process.env.TONFELD_COLLECTION_HOLD==='1')await wait(()=>fs.stat(p.join(root,'continue')).then(()=>true).catch(()=>false),'operator visual check',3600000);
 report.result='pass';require('node:fs').writeFileSync(p.join(root,'preclose-'+(process.env.TONFELD_COLLECTION_RESTART||'0')+'.json'),JSON.stringify(report,null,2));await controller.close();controller=null;await fs.writeFile(p.join(root,'native-'+(process.env.TONFELD_COLLECTION_RESTART||'0')+'.json'),JSON.stringify(report,null,2));const saved=JSON.parse(await fs.readFile(p.join(root,'native-'+(report.phase==='restart'?1:0)+'.json'),'utf8'));assert.deepEqual(saved,report);console.log('FW_LOCAL4_NATIVE PASS',report.phase);app.quit();
}).catch(async error=>{report.result='fail';report.error=error.stack;report.state=controller?.workspace.state();require('node:fs').mkdirSync(root,{recursive:true});require('node:fs').writeFileSync(p.join(root,'native-failure.json'),JSON.stringify(report,null,2));console.error(error.stack);try{await controller?.close();}catch{}app.exit(1);});
