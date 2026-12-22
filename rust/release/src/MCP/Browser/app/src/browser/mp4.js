'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {check}=require('./policy');
const {run,probe}=require('../studio-prototype/media');
const {digest}=require('../studio-prototype/session');

function encodeArgs(count){
    check(Number.isInteger(count)&&count>=0&&count<=2,'INVALID_AUDIO_TRACKS');
    const args=['-map','0:v:0','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-threads','2','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-fps_mode','passthrough'];
    if(count===2)args.push('-filter_complex','[0:a:0][0:a:1]amix=inputs=2:duration=longest:normalize=1[mix]',
        '-map','[mix]','-map','0:a:0','-map','0:a:1','-metadata:s:a:0','handler_name=Mix','-metadata:s:a:1','handler_name=Source','-metadata:s:a:2','handler_name=Microphone',
        '-disposition:a:0','default','-disposition:a:1','0','-disposition:a:2','0');
    if(count===1)args.push('-map','0:a:0');
    if(count)args.push('-c:a','aac','-b:a','192k');
    return [...args,'-movflags','+faststart'];
}
async function exportMP4(root,id,hash,signal){
    check(/^[a-f0-9-]{36}$/.test(id)&&/^[a-f0-9]{64}$/.test(hash),'INVALID_TAKE');
    const dir=path.join(root,'record-'+id),source=path.join(dir,'recording.webm'),dest=path.join(dir,'recording.mp4');
    check(await fs.realpath(source)===source&&await digest(source,{signal})===hash,'TAKE_CHANGED');
    const disk=await fs.statfs(dir);
    check(disk.bavail*disk.bsize>512*1024**2+2*(await fs.stat(source)).size,'LOW_DISK_SPACE');
    const inputArgs=['-format_whitelist','matroska,webm'];
    const input=await probe(source,{inputArgs,signal});
    const count=input.streams.filter(t=>t.codec_type==='audio').length;
    const tmp=await fs.mkdtemp(path.join(dir,'.mp4-'));
    const output=path.join(tmp,'recording.mp4');
    try{
        await run('ffmpeg',['-nostdin','-v','error','-n','-protocol_whitelist','file',...inputArgs,'-i',source,...encodeArgs(count),output],{signal,timeout:7200000});
        const result=await probe(output,{signal});
        const audio=result.streams.filter(t=>t.codec_type==='audio');
        check(result.streams.some(t=>t.codec_name==='h264')&&audio.length===(count===2?3:count)&&audio.every(t=>t.codec_name==='aac')&&
            Math.abs(Number(result.format.duration)-Number(input.format.duration))<0.5,'MP4_VERIFY_FAILED');
        check(await digest(source,{signal})===hash,'TAKE_CHANGED');
        await fs.chmod(output,0o600);
        await fs.link(output,dest);
        return dest;
    }finally{await fs.rm(tmp,{recursive:true,force:true});}
}
module.exports={encodeArgs,exportMP4};
