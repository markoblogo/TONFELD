'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {spawn,execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const {once}=require('node:events');
async function render(state,graph,tool,folder,verify,originalAudio){
    const {createCanvas,ImageData}=require('./render/node_modules/@napi-rs/canvas');
    const {formats,paint,fxPresets,drawTitles}=await import('./video_composition.mjs');
    const {args,fps,total}=graph;
    const [w,h]=formats[state.scene.ratio].map(n=>n*2);
    const tmp=await fs.mkdtemp(path.join(folder,'.tf-render-'));
    const wav=path.join(tmp,'audio.wav'),picture=path.join(tmp,'video.mp4'),out=path.join(tmp,'mix.mp4');
    const processes=[];
    let audit;
    function start(argv,bin=tool('ffmpeg')){
        const p=spawn(bin,argv,{stdio:['pipe','pipe','ignore']});
        processes.push(p);
        p.stdin.on('error',()=>{});
        p.result=new Promise(resolve=>{
            p.once('error',()=>resolve(false));
            p.once('close',code=>resolve(code===0));
        });
        return p;
    }
    try{
        audit=require("./video_postflight.cjs").audit(state,w,h,total,path.join(tmp,"reference.bin"));
        const src=createCanvas(1920,1080),dst=createCanvas(w,h);
        const input=src.getContext('2d'),ctx=dst.getContext('2d');
        const buf=new Uint8ClampedArray(1920*1080*4);
        const decode=start([...args,'-map','[a]','-c:a','pcm_s16le','-ar','48000',wav,
            '-map','[v]','-r',fps,'-threads','2','-pix_fmt','rgba','-f','rawvideo','pipe:1']);
        const encode=start(['-v','error','-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-r',fps,'-i','pipe:0',
            '-c:v','libx264','-threads','3','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',picture]);
        let processFX,worker;
        if(state.scene.fx?.strength){
            const {preset,strength}=state.scene.fx;
            const mode=fxPresets.indexOf(preset);
            worker=start([w,h,mode,strength,state.plan.num,state.plan.den].map(String),path.join(__dirname,'tonfeld-fx'));
            const stream=worker.stdout[Symbol.asyncIterator]();
            const rgba=new Uint8ClampedArray(w*h*4);
            processFX=async context=>{
                if(worker.stdin.destroyed)throw Error('Metal FX stopped');
                worker.stdin.write(Buffer.from(dst.data()));
                let offset=0;
                while(offset<rgba.length){
                    const {value,done}=await stream.next();
                    if(done)throw Error('Metal FX frame incomplete');
                    rgba.set(value,offset);offset+=value.length;
                }
                context.putImageData(new ImageData(rgba,w,h),0,0);
            };
        }
        let used=0,frame=0;
        for await(const chunk of decode.stdout){
            for(let pos=0;pos<chunk.length;){
                const n=Math.min(chunk.length-pos,buf.length-used);
                buf.set(chunk.subarray(pos,pos+n),used);pos+=n;used+=n;
                if(used===buf.length){
                    input.putImageData(new ImageData(buf,1920,1080),0,0);
                    await paint(ctx,state,frame++,src,2,processFX);
                    if(encode.stdin.destroyed)throw Error('Encoder stopped');
                    const rgba=Buffer.from(dst.data());
                    audit.capture(rgba,drawTitles,createCanvas);
                    if(!encode.stdin.write(rgba))await once(encode.stdin,'drain');
                    used=0;
                }
            }
        }
        if(worker){
            worker.stdin.end();
            if(!await worker.result)throw Error('Metal FX failed');
        }
        encode.stdin.end();
        const [decoded,encoded]=await Promise.all([decode.result,encode.result]);
        if(!decoded||!encoded||used||frame!==total){
            throw Error(`Incomplete render (decode=${decoded}, encode=${encoded}, frames=${frame}/${total}, partial=${used})`);
        }
        await exec(tool('ffmpeg'),['-nostdin','-v','error','-i',picture,'-i',wav,'-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',out]);
        const {stdout}=await exec(tool('ffprobe'),['-v','error','-show_streams','-of','json',out]);
        const {streams}=JSON.parse(stdout),v=streams.find(s=>s.codec_type==='video'),a=streams.find(s=>s.codec_type==='audio');
        if(+v?.nb_frames!==total||v.width!==w||v.height!==h||!a||!(Math.abs(v.duration-a.duration)<0.05))throw Error('Export verification failed');
        await verify();
        const encodedAudio=await require('./video_audio_check.cjs').encoded(tool('ffmpeg'),out,
            Math.round(total*48000*state.plan.den/state.plan.num),!!state.plan.limiter);
        await verify();
        const postflight=await audit.verify(tool("ffmpeg"),out,streams,encodedAudio,originalAudio);
        await verify();
        const hash=createHash('sha256');
        for await(const chunk of require('node:fs').createReadStream(out))hash.update(chunk);
        const output=path.join(folder,'Studio-'+randomUUID()+'.mp4');
        await fs.link(out,output);
        return {output,encodedAudio,postflight,frames:total,width:w,height:h,sha256:hash.digest('hex')};
    }finally{
        audit?.close();
        for(const p of processes)if(p.exitCode===null)p.kill('SIGKILL');
        await fs.rm(tmp,{recursive:true,force:true});
    }
}
module.exports={render};
