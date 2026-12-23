'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);

// A generated asset belongs to the project library. Its path never comes from IPC.
async function still(root,tool,{bytes,seconds},plan){
    if(!(bytes instanceof Uint8Array)||bytes.length<33||bytes.length>67108864||
       !Number.isInteger(seconds)||seconds<1||seconds>10)throw Error('Invalid still');
    const data=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const w=data.readUInt32BE(16),h=data.readUInt32BE(20);
    if(data.toString('hex',0,8)!=='89504e470d0a1a0a'||!w||!h||w*h>16000000||Math.max(w,h)>8192)throw Error('Invalid PNG');
    const num=plan.clips.length?plan.num:30,den=plan.clips.length?plan.den:1;
    const frames=Math.round(seconds*num/den);
    const scale=Math.min(1,1920/Math.max(w,h));
    const even=n=>Math.max(2,Math.round(n*scale/2)*2);
    const dir=await fs.mkdtemp(path.join(root,'Photo-'));
    const img=path.join(dir,'source.png'),file=path.join(dir,'Still.mp4');
    try{
        await fs.writeFile(img,data,{mode:0o600,flag:'wx'});
        await exec(tool('ffmpeg'),['-nostdin','-v','error','-protocol_whitelist','file','-f','image2','-pattern_type','none',
            '-framerate',num+'/'+den,'-i',img,'-vf','scale='+even(w)+':'+even(h)+':flags=lanczos,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop='+frames,
            '-frames:v',String(frames),'-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','12','-n',file],
            {timeout:14000,killSignal:'SIGKILL'});
        await fs.unlink(img);
        return file;
    }catch(e){await fs.rm(dir,{recursive:true,force:true});throw Error('Cannot create photo clip');}
}
module.exports={still};
