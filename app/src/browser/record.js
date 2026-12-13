'use strict';
const {BrowserWindow}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const {check,randomUUID}=require('./policy');
const {run}=require('../studio-prototype/media');

// This runs only in an empty, sandboxed local recorder. No preload on any web page.
async function startStream(){
    const stream=await navigator.mediaDevices.getDisplayMedia({video:{width:{max:1920},height:{max:1080},frameRate:{max:30}},audio:true});
    const v=stream.getVideoTracks()[0],a=stream.getAudioTracks()[0];
    if(!a || !v || v.getSettings().displaySurface!=='browser'){
        stream.getTracks().forEach(t=>t.stop());throw Error('TAB_STREAM_UNAVAILABLE');
    }
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:6000000});
    const parts=[];
    let error=false;
    recorder.onerror=()=>{error=true;};
    recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
    window.drain=async stop=>{
        if(stop && recorder.state!=='inactive'){
            await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop();});
            stream.getTracks().forEach(t=>t.stop());
        }
        if(error || !stop && recorder.state==='inactive')throw Error('RECORDING_INTERRUPTED');
        return new Blob(parts.splice(0)).arrayBuffer();
    };
    recorder.start(1000);
    return v.getSettings().displaySurface;
}

async function capture(source,job,dir){
    const recorder=new BrowserWindow({show:false,frame:false,webPreferences:{
        partition:'recorder-'+randomUUID(),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    const wc=recorder.webContents,frame=source.mainFrame;
    const staging=path.join(dir,'capture.partial.webm');
    const file=await fs.open(staging,'wx',0o600);
    const signal=job.abort.signal;
    let granted=false;
    wc.session.setDisplayMediaRequestHandler((req,cb)=>{
        if(granted || req.frame!==wc.mainFrame || source.isDestroyed() || source.mainFrame!==frame)return cb({});
        granted=true;
        cb({video:frame,audio:frame,enableLocalEcho:false});
    });
    try {
        await wc.loadFile(path.join(__dirname,'recorder.html'));
        await wc.executeJavaScript('('+startStream.toString()+')()',true);
        signal.throwIfAborted();
        job.phase='recording';job.started=Date.now();
        while(true){
            await new Promise(resolve=>setTimeout(resolve,300));
            signal.throwIfAborted();
            check(!source.isDestroyed() && frame===source.mainFrame,'TAB_CHANGED');
            const final=job.stop || Date.now()-job.started>=job.seconds*1000;
            const chunk=Buffer.from(await wc.executeJavaScript('window.drain('+Boolean(final)+')'));
            if(chunk.length){
                await file.writeFile(chunk);
                job.bytes+=chunk.length;
                check(job.bytes<=2*1024**3,'SIZE_LIMIT');
                const disk=await fs.statfs(dir);
                check(disk.bavail*disk.bsize>job.bytes+512*1024**2,'LOW_DISK_SPACE');
            }
            if(final)break;
        }
    }finally{
        if(!recorder.isDestroyed())recorder.destroy();
        await file.close();
    }
    job.phase='finalizing';
    const target=path.join(dir,'recording.webm');
    await run('ffmpeg',['-v','error','-nostdin','-n','-i',staging,'-map','0:v:0','-map','0:a:0','-c','copy',target],{signal});
    await fs.unlink(staging);
    return target;
}
module.exports={capture};

