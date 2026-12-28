'use strict';
const composition=import('./video_composition.mjs');
const {execFile}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const planner=path.join(__dirname,'tonfeld-video');
const run=(bin,args,input,timeout=8000)=>new Promise((resolve,reject)=>{
    const child=execFile(bin,args,{encoding:'buffer',timeout,maxBuffer:16<<20},(err,out)=>
        err?reject(Object.assign(Error('Could not read media or run planner'),{
            code:(bin===planner?'VIDEO_PLANNER':'VIDEO_PROBE')+(err.killed?'_TIMEOUT':'_FAILED')
        })):resolve(out));
    child.stdin.on('error',()=>{});
    child.stdin.end(input);
});
const local=['-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi'];
async function probe(file,tool,plan){
    const {streams}=JSON.parse(await run(tool('ffprobe'),[...local,'-show_streams','-of','json',file]));
    const v=streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic);
    const a=streams.find(s=>s.codec_type==='audio');
    if(!v||v.width*v.height>33554432)throw Error('Unsupported picture');
    const [n,d]=v.avg_frame_rate.split('/').map(Number);
    const duration=Number(v.duration);
    if(!Number.isFinite(duration)||duration<=0)throw Error('Missing video duration');
    const vfr=v.avg_frame_rate!==v.r_frame_rate||!Number.isSafeInteger(+v.nb_frames)||
        !d||!n||Math.abs(duration*n/d-Number(v.nb_frames))>.51;
    const [num,den]=vfr?(plan?.clips.length?[plan.num,plan.den]:[30,1]):[n,d];
    const frames=vfr?Math.ceil(duration*num/den-0.0001):Number(v.nb_frames);
    if(!Number.isSafeInteger(frames)||frames<=0)throw Error('Invalid video duration');
    if(a&&(!Number.isFinite(+a.duration)||Math.abs(a.duration-v.duration)>den/num||
        !(Math.abs(+a.start_time-v.start_time)<.001)))throw Error('Audio and video boundaries differ');
    const rotation=Number(v.side_data_list?.find(x=>x.rotation!=null)?.rotation||0);
    const aspect=Math.abs(rotation)%180===90?v.height/v.width:v.width/v.height;
    return {aspect,num,den,frames,vfr,audio:!!a,name:path.basename(file),width:v.width,height:v.height,index:v.index};
}
function session(pick,tool){
    const files=new Map(),undo=[],redo=[];
    let current={plan:{clips:[],num:0,den:1,next:0},audio:[]},busy=false;
    const {preview,stamp}=require('./video_preview.cjs');
    const media=preview(tool,files);
    async function corrected(state,details){
        const {gainDb,align,limiter=false}=details||{};
        if(typeof limiter!=='boolean'||!Number.isFinite(gainDb)||gainDb < -48||gainDb>12||typeof align!=='boolean'||!state.plan.clips.some(c=>c.audio))
            throw Error('Invalid audio correction');
        let next=state;
        if(align){
            const move=require('./video_audio_check.cjs').alignment(state.plan);
            if(!move)throw Error('Ambiguous audio alignment');
            next=JSON.parse(await run(planner,[],JSON.stringify([state.plan,move])));
            if(next.error)throw Error(next.error);
            next.scene=state.scene;
        }
        return {...next,plan:{...next.plan,gainDb,limiter}};
    }
    async function edit(cmd,timeout=8000){
        if(cmd.op==='overview')return media.overview(cmd.asset);
        if(cmd.op==='proxy')return media.proxy(cmd.asset);
        if(cmd.op==='play'){
            const preview=cmd.details?await corrected(current,cmd.details):current;
            return media.play(preview.plan,cmd.at,cmd.proxy);
        }
        if(cmd.op==='read-preview')return media.read(cmd.id);
        if(cmd.op==='stop')return media.cancel('play',cmd.id);
        if(busy)throw Error('Editor busy');
        busy=true;
        try{
            const {op,details}=cmd;
            const {blank,change,afterCut}=await composition;
            current.scene??=blank();
            if(op==='undo'||op==='redo'){
                const [from,to]=op==='undo'?[undo,redo]:[redo,undo];
                if(from.length){to.push(current);current=from.pop();}
            }else if(op==='frame'){
                const c=current.plan.clips.find(v=>v.id===cmd.id&&v.video);
                if(!c||!Number.isInteger(cmd.at)||cmd.at<c.at||cmd.at>=c.at+c.end-c.start)return null;
                const {file,meta,proxy}=await media.source(c.asset);
                const copy=!cmd.photo&&cmd.proxy&&proxy;
                const index=c.start+cmd.at-c.at;
                const sec=index*meta.den/meta.num;
                const mapped=meta.vfr&&!copy;
                const filter=mapped?require('./video_stream.cjs').grid(meta):'';
                return run(tool('ffmpeg'),[...local,...(mapped?['-noaccurate_seek']:[]),'-ss',sec.toFixed(8),'-i',copy||file,'-map',copy?'0:v:0':'0:'+meta.index,
                    '-frames:v','1','-vf',filter+(cmd.photo?'scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=rgb24':require('./video_preview.cjs').fit),'-f','image2pipe','-c:v',cmd.photo?'png':'mjpeg','pipe:1'],undefined,timeout);
            }else if(op!=='state'){
                let source;
                if(op==='append'){
                    const file=await pick();
                    if(!file)return null;
                    if(!(await fs.stat(file)).isFile())throw Error('Select local video');
                    const meta=await probe(file,tool,current.plan);
                    source={file,meta,stamp:await stamp(file)};
                    cmd={op,...meta,asset:randomUUID()};
                }else cmd={op,id:cmd.id,at:cmd.at};
                const next=op==='correct'?await corrected(current,details):op==='compose'?{...current,scene:change(current.scene,current.plan,details)}:
                    JSON.parse(await run(planner,[],JSON.stringify([current.plan,cmd])));
                if(next.error)throw Error(next.error);
                if(op!=='compose'&&op!=='correct'){
                    next.scene=afterCut(current.scene,next.plan,cmd);
                    if(next.plan.clips.some(c=>c.audio)){
                        if(current.plan.gainDb)next.plan.gainDb=current.plan.gainDb;
                        if(current.plan.limiter)next.plan.limiter=true;
                    }
                }
                if(source)files.set(cmd.asset,source);
                undo.push(current);
                if(undo.length>64)undo.shift();
                redo.length=0;
                current=next;
                const live=new Set([...undo,current].flatMap(s=>s.plan.clips.map(c=>c.asset)));
                for(const key of files.keys())if(!live.has(key))files.delete(key);
            }
            const assets=Object.fromEntries(current.plan.clips.map(c=>[c.asset,files.get(c.asset).meta]));
            return {...current,assets,undo:!!undo.length,redo:!!redo.length};
        }finally{busy=false;}
    }
    edit.preflight=async(sheet=false)=>{
        const {createCanvas}=require('./render/node_modules/@napi-rs/canvas');
        const {preflight}=await import('./video_composition.mjs');
        const state=await edit({op:'state'});
        for(const key of Object.keys(state.assets))await media.source(key);
        const {runs}=require('./video_preview.cjs');
        const inputs=['video','audio'].reduce((n,lane)=>n+runs(state.plan.clips,lane).length,0);
        const report=preflight(createCanvas(1,1).getContext('2d'),state,inputs);
        await require('./video_visual.cjs').inspect(state,report,
            (clip,at,timeout)=>edit({op:'frame',id:clip.id,at},timeout),{
                sheet,scan:(visual,warn)=>require('./video_scan.cjs').scan(
                    state,tool,media.source,local,visual,warn)
            });
        for(const key of Object.keys(state.assets))await media.source(key);
        await require('./video_audio_check.cjs').inspect(state,report,media,tool);
        for(const key of Object.keys(state.assets))await media.source(key);
        if(report.verdict!=='BLOCKED')report.audio.correction=require('./video_audio_check.cjs').suggest(state.plan,report.audio);
        return report;
    };
    edit.export=async (folder,originalAudio)=>{
        const state=await edit({op:'state'});
        const graph=await media.play(state.plan,0,false,true);
        const verify=async()=>{for(const key of Object.keys(state.assets))await media.source(key);};
        return require('./video_export.cjs').render(state,graph,tool,folder,verify,originalAudio);
    };
    edit.close=media.close;
    return edit;
}
module.exports={session,probe};
