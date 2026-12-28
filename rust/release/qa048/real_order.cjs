'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const run=require('node:child_process').execFileSync;
const root=path.resolve('preview'),tool=n=>path.join(root,'bin',n),dir='Sources/src/studio-prototype/';
const mod=require(path.join(root,dir,'video_postflight.cjs')),current=mod.audit;
const fixtures=path.resolve(process.env.TF_FIXTURES);
const old=require(path.resolve(process.env.TF_REFERENCE_RUNTIME,dir,'video_postflight.cjs')).audit;
const {session}=require(path.join(root,dir,'video_session.cjs'));
async function test(name,reverse){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tf-order-'));
 const src=path.join(fixtures,name+'.mp4');
 const hash=require('node:crypto').createHash('sha256');
 for await(const buf of fs.createReadStream(src))hash.update(buf);
 const sha=hash.digest('hex');
 assert.equal(sha,JSON.parse(fs.readFileSync(path.join(fixtures,name+'.json'))).expected);
 const input=path.join(tmp,'cut.mp4'),edit=session(async()=>input,tool);
 const times={old:{capture:0},current:{capture:0}};
 mod.audit=(state,w,h,total,file)=>{
    const audits={old:old(state,w,h,total,file+'.old'),current:current(state,w,h,total,file)};
    const keys=reverse?['current','old']:['old','current'];
    return {
     capture(...args){for(const k of keys){const start=performance.now();audits[k].capture(...args);times[k].capture+=performance.now()-start}},
     async verify(...args){
        for(const k of keys){
            const start=performance.now();
            const r=await audits[k].verify(...args);
            times[k].verify=performance.now()-start;
            times[k].report=r;
        }
        return times.current.report;
     },
     close(){for(const q of Object.values(audits))q.close()}
    };
 };
 try{
 run(tool('ffmpeg'),['-nostdin','-v','error','-ss','10','-threads','2','-i',src,'-t','1','-c:v','libx264','-preset','veryfast','-threads','2','-c:a','aac',input],{timeout:10000});
 await edit({op:'append'});
 const pre=await edit.preflight();
 const result=await edit.export(tmp,pre.audio);
 const qc=result.postflight;
 fs.writeFileSync(name+'.json',JSON.stringify({name,sha,times},null,2));
 console.log(name,qc.verdict,qc.order,Object.keys(times).map(k=>[k,Math.round(times[k].capture+times[k].verify)]));
 assert.equal(qc.order.checked,30);
 assert.equal(qc.order.skipped+qc.order.repeated,0);
 assert.equal(times.old.report.worstGridMAE,qc.worstGridMAE);
 }finally{mod.audit=current;await edit.close();fs.rmSync(tmp,{recursive:true,force:true})}
}
(async()=>{if(!process.env.SECOND_ONLY)await test('Downhill',false);await test('Signals',true)})()
