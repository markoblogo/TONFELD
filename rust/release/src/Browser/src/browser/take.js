'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {check,randomUUID}=require('./policy');
const {run,probe}=require('../studio-prototype/media');
const {digest}=require('../studio-prototype/session');
function delayForTab(value,allowed){
    const ms=value??0;
    check(Number.isInteger(ms)&&ms>=0&&ms<=250&&(!ms||allowed),'INVALID_VIDEO_DELAY');
    return ms;
}
function settings(p,desktop){
    const size=p.quality??'1080p30';
    check(['720p30','1080p30','1080p60','2160p30'].includes(size),'INVALID_QUALITY');
    const [height,fps]=size.split('p').map(Number);
    const countdown=p.countdown??0;
    check(Number.isInteger(countdown)&&countdown>=0&&countdown<=10,'INVALID_COUNTDOWN');
    check(desktop||(!p.pointer&&!p.sourceId&&!p.microphone&&!p.systemAudio),'TAB_ONLY');
    const masks=p.masks??[];
    check(Array.isArray(masks)&&masks.length<=8,'INVALID_MASK');
    for(const box of [...masks,...(p.crop?[p.crop]:[])]){
        check(Array.isArray(box)&&box.length===4&&box.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&box[2]>0&&box[3]>0&&box[0]+box[2]<=1+Number.EPSILON&&box[1]+box[3]<=1+Number.EPSILON,'INVALID_RECT');
    }
    if(p.crop)check(p.crop[2]>=0.05&&p.crop[3]>=0.05,'INVALID_RECT');
    const videoDelayMs=delayForTab(p.videoDelayMs,!desktop&&p.audio!==false&&!p.sourceId);
    return {...(videoDelayMs?{videoDelayMs}:{}),pointer:desktop&&p.pointer===true,height,width:height*16/9,fps,countdown,masks,crop:p.crop||null,audio:p.sourceId?!!p.systemAudio:p.audio!==false,
        mic:desktop&&p.microphone===true,monitor:desktop&&p.monitor===true};
}
function elapsed(j,now=performance.now()){
    return Math.max(0,Math.round((j.pauseAt??now)-(j.origin??now)-(j.pausedMs||0)));
}
function control(j,op,label){
    check(j&&j.kind==='record'&&!j.finished&&!j.stop&&!j.abort.signal.aborted,'UNKNOWN_JOB');
    if(op==='stop'){j.stop=true;return true;}
    check(['paused','recording'].includes(j.phase),'NOT_RECORDING');
    if(op==='mark'){
        check(typeof label==='string'&&label.trim()&&label.length<=100&&!/[\x00-\x1f]/.test(label)&&j.markers.length<500,'INVALID_MARKER');
        const event={ms:elapsed(j),label:label.trim()};
        j.markers.push(event);return event;
    }
    check(op===(j.phase==='paused'?'resumeRecord':'pauseRecord')&&!j.transition,'INVALID_TRANSITION');
    j.transition=op;return true;
}
async function mux(dir,config,signal,job,inspect=false){
    const input=name=>['-protocol_whitelist','file','-format_whitelist','matroska,webm','-i',path.join(dir,name)];
    const file=path.join(dir,'recording.webm');
    const ms=delayForTab(config.videoDelayMs,config.audio&&!config.mic);
    const args=['-nostdin','-v','error','-n'];
    // Shift only the video input. Copy both encoded tracks without resampling.
    if(ms)args.push('-itsoffset',(ms/1000).toFixed(3));
    args.push(...input('capture.partial.webm'));
    if(ms)args.push(...input('capture.partial.webm'));
    if(config.mic)args.push(...input('microphone.partial.webm'));
    args.push('-map','0:v:0');
    if(config.audio)args.push('-map',ms?'1:a:0':'0:a:0','-metadata:s:a:0','title=Source');
    if(config.mic)args.push('-map','1:a:0','-metadata:s:a:'+(config.audio?1:0),'title=Microphone');
    const codec=config.height===720?await require('./hd720').options(dir,signal,probe):['-c','copy'];
    await run('ffmpeg',[...args,...codec,file],{signal,timeout:300000});
    // A stream header alone is not a playable video. Decode one frame.
    const decode=run('ffmpeg',['-nostdin','-v','error',...input('recording.webm'),
        '-map','0:v:0','-frames:v','1','-vf','scale=1:1','-pix_fmt','gray','-f','rawvideo','pipe:1'],{signal,timeout:15000});
    const checks=await Promise.allSettled([decode,...(inspect?[probe(file,{inputArgs:['-format_whitelist','matroska,webm']}),digest(file)]:[])]);
    for(const c of checks)if(c.status==='rejected')throw c.reason;
    check(checks[0].value.length===1,'VIDEO_OUTPUT_STALLED');
    if(inspect)return [file,checks[1].value,checks[2].value];
    return file;
}
async function journal(dir,job,failed=false){
    const tmp=path.join(dir,'pending.tmp');
    await fs.writeFile(tmp,JSON.stringify({schema:'tonfeld-take/1',id:job.id,pid:failed?null:process.pid,config:job.config,peaks:job.peaks,markers:job.markers,source:job.surface||'tab'}),{mode:0o600});
    await fs.rename(tmp,path.join(dir,'pending.json'));
}
const restore=require('./restore.cjs');
async function scan(root){
    await restore.sweep(root).catch(()=>{});
    return require('./native.cjs').scan(root);
}
async function recover(root,id){
    const item=(await scan(root)).find(x=>x.data.id===id);
    check(item,'NO_PENDING_TAKE');
    const {dir,data}=item,config={mic:data.config?.mic===true,audio:data.config?.audio===true};
    if(data.config?.height===720)config.height=720;
    const delay=delayForTab(data.config?.videoDelayMs,data.source==='tab'&&config.audio&&!config.mic);
    if(delay)config.videoDelayMs=delay;
    let tx;const tmp=await fs.mkdtemp(path.join(root,'.restore-'));
    try{
        tx=await restore.claim(tmp);
        for(const name of ['capture.partial.webm',...(config.mic?['microphone.partial.webm']:[])]){
            const f=path.join(dir,name),stat=await fs.lstat(f);
            check(stat.isFile()&&stat.nlink===1&&await fs.realpath(f)===f,'INVALID_TAKE');
            await fs.copyFile(f,path.join(tmp,name),fs.constants.COPYFILE_FICLONE|fs.constants.COPYFILE_EXCL);
        }
        const [file,meta,sha256]=await mux(tmp,config,undefined,undefined,true);
        check(meta.streams.some(s=>s.codec_type==='video')&&meta.streams.filter(s=>s.codec_type==='audio').length===Number(config.audio)+Number(config.mic),'INCOMPLETE_TAKE');
        if(config.height===720)require('./hd720').verify(meta.streams);
        const markers=Array.isArray(data.markers)?data.markers.filter(m=>Number.isFinite(m?.ms)&&m.ms>=0&&typeof m.label==='string'):[];
        const recording={source:['tab','window','screen'].includes(data.source)?data.source:'',config,markers,peaks:data.peaks};
        const result={recording,schema:'tonfeld-browser/1',kind:'record',recovered:true,config,name:'recording.webm',createdAt:new Date().toISOString(),
            tracks:meta.streams.map(s=>({type:s.codec_type,codec:s.codec_name,width:s.width,height:s.height})),duration:Number(meta.format.duration),
            bytes:(await fs.stat(file)).size,sha256,markers};
        await fs.writeFile(path.join(tmp,'source.json'),JSON.stringify(result),{mode:0o600});
        for(const name of ['capture.partial.webm','microphone.partial.webm'])await fs.unlink(path.join(tmp,name)).catch(()=>{});
        const dest=path.join(root,'record-'+id);
        await require('./native.cjs').publish(tx,dest);
        await fs.unlink(path.join(dest,restore.marker)).catch(()=>{});
        for(const name of ['capture.partial.webm','microphone.partial.webm','pending.json'])await fs.unlink(path.join(dir,name)).catch(()=>{});
        await fs.rmdir(dir).catch(()=>{});
        return {...result,file:path.join(dest,result.name)};
    }finally{if(tx)await restore.clean(tmp,tx).catch(()=>{});}
}
module.exports={settings,control,elapsed,scan,journal,recover,mux};
