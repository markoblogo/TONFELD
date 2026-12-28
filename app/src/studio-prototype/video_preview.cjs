'use strict';
const {stream,envelope,grid}=require('./video_stream.cjs');
const fs=require('node:fs/promises');
const {execFile}=require('node:child_process');
const path=require('node:path');
const os=require('node:os');
const {randomUUID}=require('node:crypto');
const local=['-protocol_whitelist','file','-format_whitelist','mov'];
const common=['-v','error','-nostdin','-threads','2'];
const fit='scale=640:360:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=640:360:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p';
async function stamp(file){
    const s=await fs.stat(file);
    return [s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join('/');
}
// Collapse only continuous decoder runs. Composition still uses the original clip IDs.
function runs(clips,lane){
    const out=[];
    for(const c of clips){
        if(!c[lane])continue;
        const prev=out.at(-1);
        if(prev&&prev.asset===c.asset&&prev.end===c.start&&prev.at+prev.end-prev.start===c.at)
            prev.end=c.end;
        else out.push({...c});
    }
    return out;
}
function preview(tool,files){
    let directory,closed=false,active,generation=0;
    const jobs=new Map();
    function cancel(key,id){if(id&&active?.id!==id)return;if(key==='play'){generation++;active=null;}jobs.get(key)?.kill('SIGKILL');}
    function run(key,args,timeout=30000){
        if(closed)throw Error('Closed');
        cancel(key);
        return new Promise((resolve,reject)=>{
            const child=execFile(tool('ffmpeg'),[...common,...args],
                {encoding:'buffer',timeout,maxBuffer:32<<20,killSignal:'SIGKILL'},(err,data)=>{
                    if(jobs.get(key)===child)jobs.delete(key);
                    if(err)reject(Error(err.killed?'Preview interrupted':'Preview conversion failed'));
                    else resolve(data);
                });
            jobs.set(key,child);
        });
    }
    async function source(key){
        const s=files.get(key);
        if(!s||s.stamp!==await stamp(s.file))throw Error('Source changed · reimport');
        return s;
    }
    async function overview(key){
        const s=await source(key),m=s.meta;
        if(s.overview)return s.overview;
        const stride=Math.ceil(m.frames/12);
        const scale='scale=120:68:force_original_aspect_ratio=decrease,pad=120:68:(ow-iw)/2:(oh-ih)/2,setsar=1';
        const raw=['-pix_fmt','rgba','-f','rawvideo','pipe:1'];
        const input=['-i',s.proxy||s.file,'-map',s.proxy?'0:v:0':'0:'+m.index];
        const normalize=s.proxy?'':grid(m);
        let thumb;
        if(m.frames*m.den>60*m.num){
            const tiles=[];
            for(let i=0;i<m.frames;i+=stride){
                const tile=await run('thumb',[...local,...(normalize?['-noaccurate_seek']:[]),
                    '-ss',(i*m.den/m.num).toFixed(8),...input,'-vf',normalize+scale,'-frames:v','1',...raw]);
                if(tile.length!==120*68*4)throw Error('Missing thumbnail');
                tiles.push(tile);
            }
            thumb=Buffer.concat(tiles);
        }else{
            thumb=await run('thumb',[...local,...input,'-vf',normalize+
                `select=not(mod(n\\,${stride})),`+scale,'-fps_mode','passthrough','-frames:v','12',...raw]);
        }
        const peaks=m.audio?await envelope(stream(tool('ffmpeg'),[...common,...local,'-i',s.file,
            '-map','0:a:0','-ac','1','-ar','8000','-f','s16le','pipe:1'],jobs,'wave'),
            Math.ceil(m.frames*m.den*8000/m.num)):[];
        await source(key);
        return s.overview={thumb,stride,peaks};
    }
    async function proxy(key){
        const s=await source(key);
        if(s.proxy)return true;
        directory??=fs.mkdtemp(path.join(os.tmpdir(),'tf-video-'));
        const dest=path.join(await directory,randomUUID()+'.mp4');
        try{
            await run('proxy',[...local,'-i',s.file,'-map','0:'+s.meta.index,'-an','-vf',
                grid(s.meta)+"scale=w='min(iw,1280)':h='min(ih,720)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                '-fps_mode','passthrough','-c:v','libx264','-preset','veryfast','-crf','21','-threads','2','-g','15','-pix_fmt','yuv420p','-fs','512M',dest],120000);
            const m=await require('./video_session.cjs').probe(dest,tool);
            if(m.frames!==s.meta.frames||m.num*s.meta.den!==s.meta.num*m.den)throw Error('Proxy timing mismatch');
            await source(key);
            if(closed)throw Error('Closed');
            s.proxy=dest;
            return true;
        }catch(e){await fs.rm(dest,{force:true});throw e;}
    }
    async function play({clips,num,den,gainDb=0,limiter=false},at,useProxy,render=false,meter=false){
        const total=Math.max(...clips.map(c=>c.at+c.end-c.start));
        if(!Number.isSafeInteger(at)||at<0||at>=total)throw Error('Invalid start');
        if(!meter)cancel('play');
        const ticket=generation,last=total;
        const args=[],filters=[],fps=num+'/'+den;
        const sample=k=>Number((BigInt(k)*48000n*BigInt(den)+BigInt(num)/2n)/BigInt(num));
        let input=0;
        for(const lane of meter?['audio']:['video','audio']){
            const video=lane==='video',tag=lane[0],parts=[];
            let cursor=at;
            async function add(end,c){
                if(end<=cursor)return;
                const count=video?end-cursor:sample(end)-sample(cursor);
                let graph=video?'color=black:s=640x360:r='+fps:'anullsrc=r=48000:cl=stereo';
                if(c){
                    if(input>=48)throw Error('Too many cuts in preview window');
                    const s=await source(c.asset),copy=video&&useProxy&&s.proxy;
                    const src=c.start+(cursor-c.at);
                    const start=video?src*den/num:sample(src)/48000;
                    const mapped=video&&!copy&&s.meta.vfr;
                    args.push(...local,'-threads','1',...(mapped?['-noaccurate_seek']:[]),'-ss',start.toFixed(8),'-i',copy||s.file);
                    const normalize=mapped?grid(s.meta):'';
                    graph=video?'['+input+':'+(copy?'v:0':s.meta.index)+']'+normalize+fit:
                        '['+input+':a:0]aresample=48000,aformat=channel_layouts=stereo,apad';
                    input++;
                }
                const label='['+tag+parts.length+']';
                filters.push(graph+(video?',trim=end_frame='+count+',setpts=PTS-STARTPTS':
                    ',atrim=end_sample='+count+',asetpts=N/SR/TB')+label);
                parts.push(label);cursor=end;
            }
            for(const c of runs(clips,lane)){
                const end=c.at+c.end-c.start;
                if(!c[lane]||end<=at||c.at>=last)continue;
                await add(c.at);
                await add(Math.min(last,end),c);
            }
            await add(last);
            filters.push(parts.join('')+'concat=n='+parts.length+(video?':v=1:a=0,setpts=N*'+den+'/('+num+'*TB)[v]':':v=0:a=1'+(gainDb?',volume='+gainDb+'dB:precision=float':'')+(limiter?
                ',aresample=192000,alimiter=limit=0.794328:attack=5:release=80:level=false:latency=true,aresample=48000,apad,atrim=end_sample='+
                (sample(last)-sample(at))+',asetpts=N/SR/TB':'')+'[a]'));
        }
        if(ticket!==generation||closed)throw Error('Stopped');
        if(meter){
            filters.push('[a]aformat=sample_fmts=flt,ebur128=peak=true:framelog=quiet[meter]');
            return {args:['-hide_banner','-nostdin','-nostats','-v','info','-xerror',...args,
                '-filter_complex_threads','1','-filter_complex',filters.join(';'),
                '-map','[meter]','-c:a','pcm_f32le','-f','f32le','pipe:1']};
        }
        if(render)return {args:[...common,...args,'-filter_complex_threads','2','-filter_complex',
            filters.join(';').replaceAll('640:360','1920:1080').replaceAll('640x360','1920x1080')],fps,total};
        active=stream(tool('ffmpeg'),[...common,...args,'-filter_complex_threads','2','-filter_complex',filters.join(';'),
            '-map','[v]','-map','[a]','-r',fps,'-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','7',
            '-threads','2','-b:v','1500k','-c:a','libopus','-g','15','-lag-in-frames','0','-f','webm','-cluster_time_limit','250','pipe:1'],jobs,'play');
        return {id:active.id,last};
    }
    async function read(id){
        if(!active||active.id!==id)throw Error('Inactive preview');
        return active.read();
    }
    async function close(){
        closed=true;
        for(const key of jobs.keys())cancel(key);
        if(directory)await fs.rm(await directory,{recursive:true,force:true});
    }
    return {play,read,proxy,overview,cancel,close,source};
}
module.exports={preview,stamp,fit,runs};
