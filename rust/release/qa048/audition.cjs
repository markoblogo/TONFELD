const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
const root=path.resolve(process.argv[2]),tool=n=>path.join(root,'bin',n);
const {session}=require(path.join(root,'Sources/src/studio-prototype/video_session.cjs'));
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tf-audio-'));
const file=path.join(tmp,'test.mov');
const edit=session(async()=>file,tool);
(async()=>{
 try{
 const tone="if(lt(t,0.01),0.99,0.04)*sin(2*PI*1000*t)";
 execFileSync(tool('ffmpeg'),['-v','error','-f','lavfi','-i','color=gray:s=320x180:r=30','-f','lavfi','-i',"aevalsrc='"+tone+"|"+tone+"':s=48000",'-t','1','-threads','2','-c:v','libx264','-c:a','pcm_f32le',file]);
 const original=await edit({op:'append'});
 const before=(await edit.preflight()).audio;
 const {gainDb,align}=before.correction,details={gainDb,align};
 assert.ok(before.integratedLUFS < -16 && gainDb<0);
 const {id}=await edit({op:'play',at:0,details});
 const chunks=[];
 for(;;){const c=await edit({op:'read-preview',id});if(!c)break;chunks.push(c)}
 const webm=Buffer.concat(chunks);
 const pcm=execFileSync(tool('ffmpeg'),['-v','error','-i','pipe:0','-map','0:a','-f','f32le','pipe:1'],{input:webm});
 assert.ok(pcm.length>350000);
 assert.deepEqual((await edit({op:'state'})).plan,original.plan);
 await edit({op:'correct',details});
 const after=(await edit.preflight()).audio;
 assert.ok(after.truePeakDBTP<=-1);
 assert.deepEqual((await edit({op:'undo'})).plan,original.plan);
 assert.equal((await edit({op:'redo'})).plan.gainDb,gainDb);
 await assert.rejects(edit({op:'correct',details:{gainDb:0,align:true}}));
 console.log('PASS preview bytes',webm.length,'LUFS',before.integratedLUFS,'dBTP',before.truePeakDBTP,after.truePeakDBTP,'undo redo');
 }finally{await edit.close();fs.rmSync(tmp,{recursive:true,force:true})}
})()
