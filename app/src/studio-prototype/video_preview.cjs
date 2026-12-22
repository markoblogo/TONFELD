'use strict';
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
function preview(tool,files){
    let directory,closed=false;
    const jobs=new Map();
    function cancel(key){jobs.get(key)?.kill('SIGKILL');}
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
        const thumb=await run('thumb',[...local,'-i',s.proxy||s.file,'-map',s.proxy?'0:v:0':'0:'+m.index,
            '-vf',`select=not(mod(n\\,${stride})),scale=120:68:force_original_aspect_ratio=decrease,pad=120:68:(ow-iw)/2:(oh-ih)/2,setsar=1`,
            '-fps_mode','passthrough','-frames:v','12','-pix_fmt','rgba','-f','rawvideo','pipe:1']);
        const peaks=[];
        if(m.audio){
            const pcm=await run('wave',[...local,'-i',s.file,'-map','0:a:0','-ac','1','-ar','8000','-f','s16le','pipe:1']);
            const block=Math.max(1,Math.ceil(pcm.length/2/4096));
            for(let i=0;i<pcm.length;i+=block*2){
                let min=0,max=0;
                for(let j=i;j<Math.min(pcm.length,i+block*2);j+=2){
                    const v=pcm.readInt16LE(j);min=Math.min(v,min);max=Math.max(v,max);
                }
                peaks.push(min/32768,max/32768);
            }
        }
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
                "scale=w='min(iw,1280)':h='min(ih,720)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                '-fps_mode','passthrough','-c:v','libx264','-preset','veryfast','-crf','21','-threads','2','-g','15','-pix_fmt','yuv420p','-fs','512M',dest],120000);
            const m=await require('./video_session.cjs').probe(dest,tool);
            if(m.frames!==s.meta.frames||m.num*s.meta.den!==s.meta.num*m.den)throw Error('Proxy timing mismatch');
            await source(key);
            if(closed)throw Error('Closed');
            s.proxy=dest;
            return true;
        }catch(e){await fs.rm(dest,{force:true});throw e;}
    }
    async function play({clips,num,den},at,useProxy){
        const total=Math.max(...clips.map(c=>c.at+c.end-c.start));
        if(!Number.isSafeInteger(at)||at<0||at>=total)throw Error('Invalid start');
        const last=Math.min(total,at+Math.ceil(10*num/den));
        const args=[],filters=[],fps=num+'/'+den;
        const sample=k=>Number((BigInt(k)*48000n*BigInt(den)+BigInt(num)/2n)/BigInt(num));
        let input=0;
        for(const lane of ['video','audio']){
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
                    args.push(...local,'-threads','1','-ss',start.toFixed(8),'-i',copy||s.file);
                    graph=video?'['+input+':'+(copy?'v:0':s.meta.index)+']'+fit:
                        '['+input+':a:0]aresample=48000,aformat=channel_layouts=stereo,apad';
                    input++;
                }
                const label='['+tag+parts.length+']';
                filters.push(graph+(video?',trim=end_frame='+count+',setpts=PTS-STARTPTS':
                    ',atrim=end_sample='+count+',asetpts=N/SR/TB')+label);
                parts.push(label);cursor=end;
            }
            for(const c of clips){
                const end=c.at+c.end-c.start;
                if(!c[lane]||end<=at||c.at>=last)continue;
                await add(c.at);
                await add(Math.min(last,end),c);
            }
            await add(last);
            filters.push(parts.join('')+'concat=n='+parts.length+(video?':v=1:a=0,setpts=N*'+den+'/('+num+'*TB)[v]':':v=0:a=1[a]'));
        }
        const data=await run('play',[...args,'-filter_complex_threads','2','-filter_complex',filters.join(';'),
            '-map','[v]','-map','[a]','-r',fps,'-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','7',
            '-threads','2','-b:v','1500k','-c:a','libopus','-f','webm','pipe:1']);
        return {data,last};
    }
    async function close(){
        closed=true;
        for(const key of jobs.keys())cancel(key);
        if(directory)await fs.rm(await directory,{recursive:true,force:true});
    }
    return {play,proxy,overview,cancel,close,source};
}
module.exports={preview,stamp};
