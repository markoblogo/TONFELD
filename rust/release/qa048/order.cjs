'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const run=require('node:child_process').execFileSync;
const root=path.resolve(process.argv[2]),ff=path.join(root,'bin/ffmpeg');
const {audit}=require(path.join(root,'Sources/src/studio-prototype/video_postflight.cjs'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tf-order-'));
const w=640,h=360,seq=[0,1,2,3,3,3,4,5,6,7,8,9];
function frame(n){
    const rgba=Buffer.alloc(w*h*4,32);
    for(let i=3;i<rgba.length;i+=4)rgba[i]=255;
    for(let y=40;y<320;y++)rgba.fill(255,4*(y*w+n*54),4*(y*w+n*54+36));
    return rgba;
}
const state={plan:{num:30,den:1,clips:[{at:0,start:0,end:12,video:true}]},scene:{cues:[]}};
async function test(name,ids){
    const file=path.join(tmp,name+'.mp4');
    const qa=audit(state,w,h,seq.length,path.join(tmp,name+'.bin'));
    try{
        for(const n of seq)qa.capture(frame(n));
        run(ff,['-nostdin','-v','error','-f','rawvideo','-s','640x360','-pix_fmt','rgba','-r','30','-i','pipe:0',
            '-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','0.4','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-c:a','aac',file],
            {input:Buffer.concat(ids.map(frame)),timeout:5000});
        const streams=JSON.parse(run(path.join(root,'bin/ffprobe'),['-v','error','-show_streams','-of','json',file])).streams;
        const r=await qa.verify(ff,file,streams,{verdict:'PASS'});
        console.log(name,r.verdict,r.order,r.findings);
        assert.equal(r.order.checked,12);
        return r;
    }finally{qa.close()}
}
(async()=>{try{
 const hold=await test('hold',seq);
 assert.equal(hold.verdict,'PASS');
 for(const [name,ids,dup,skip] of [['early',[...seq.slice(0,7),6,7,8,9,9],11,7],['late',[...seq.slice(0,7),4,5,6,7,9],7,10]]){
    const r=await test(name,ids);
    assert.equal(r.verdict,'REVIEW');
    assert.equal(r.order.repeated,1);assert.equal(r.order.skipped,1);
    assert.equal(r.findings.find(f=>f.code==='FRAME_REPEATED').at,dup);
    assert.equal(r.findings.find(f=>f.code==='FRAME_SKIPPED').at,skip);
 }
}finally{fs.rmSync(tmp,{recursive:true,force:true})}})()
