'use strict';
const {check}=require('./policy');
function viewport(display){
    const {width,height}=display.workAreaSize;
    const units=Math.max(1,Math.floor(Math.min(80/display.scaleFactor,width/16,height/9)));
    return [units*16,units*9];
}
function verify(streams){
    check(streams.some(s=>s.codec_type==='video'&&s.width===1280&&s.height===720),'QUALITY_CHANGED');
}
function codec(v){
    check(v?.width&&v.height,'VIDEO_OUTPUT_STALLED');
    if(v.width===1280&&v.height===720)return ['-c','copy'];
    return ['-vf','scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,setsar=1',
        '-enc_time_base','1:1000','-fps_mode','passthrough','-c:v','libvpx','-deadline','realtime','-cpu-used','6','-threads','3','-b:v','4M','-c:a','copy'];
}
async function options(dir,signal,probe){
    const meta=await probe(require('node:path').join(dir,'capture.partial.webm'),{signal,inputArgs:['-format_whitelist','matroska,webm']});
    return codec(meta.streams.find(t=>t.codec_type==='video'));
}
module.exports={viewport,verify,codec,options};
