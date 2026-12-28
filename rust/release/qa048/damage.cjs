'use strict';
// Replace only the picture during final mux inside a disposable test session.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(process.argv[2]),dir=path.join(root,'Sources/src/studio-prototype');
const {session}=require(path.join(dir,'video_session.cjs'));
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tf-post-'));
const file=path.join(tmp,'input.mov'),ff=path.join(root,'bin/ffmpeg'),wrapper=path.join(tmp,'ffmpeg');
const edit=session(async()=>file,n=>n==='ffmpeg'?wrapper:path.join(root,'bin',n));
process.env.TF_QA_FFMPEG=ff;
fs.writeFileSync(wrapper,`#!/bin/bash
if [[ "$5" == */video.mp4 && "$7" == */audio.wav ]]; then
 exec "$TF_QA_FFMPEG" -v error -f lavfi -i "color=c=$TF_QA_COLOR:s=1920x1080:r=30" -i "$7" -t 0.3 -threads 2 -c:v libx264 -c:a aac "\${!#}"
fi
exec "$TF_QA_FFMPEG" "$@"
`,{mode:0o700});
(async()=>{try{
 require('node:child_process').execFileSync(ff,['-v','error','-f','lavfi','-i','color=gray:s=320x180:r=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','0.3','-threads','2','-c:v','libx264','-c:a','aac',file]);
 await edit({op:'append'});
 await edit({op:'compose',details:{action:'text',index:-1,kind:'subtitle',text:'Check',start:1,end:8}});
 const pre=await edit.preflight();
 process.env.TF_QA_COLOR='black';
 await assert.rejects(edit.export(tmp,pre.audio),/POST_PICTURE_MISMATCH/);
 assert.equal(fs.readdirSync(tmp).filter(n=>n.endsWith('.mp4')).length,0);
 console.log('PASS black substitution rejected, no MP4');
 process.env.TF_QA_COLOR='gray';
 const r=await edit.export(tmp,pre.audio);
 assert.equal(r.postflight.verdict,'REVIEW');
 assert.equal(r.postflight.counts.TEXT_REVIEW,3);
 console.log('PASS removed subtitle REVIEW',r.postflight.counts);
}finally{await edit.close();fs.rmSync(tmp,{recursive:true,force:true})}})()
