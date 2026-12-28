'use strict';
const {spawn}=require('node:child_process');
const {grid}=require('./video_stream.cjs');
const width=160,height=90,size=width*height*4;
const linear=Array.from({length:256},(_,i)=>{
    const x=i/255;
    return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
});
function luminance(bytes,i){
    return .2126*linear[bytes[i]]+.7152*linear[bytes[i+1]]+.0722*linear[bytes[i+2]];
}
// The mask excludes antialiased edges. Compare against the same composition
// with glyphs removed but the actual backing plate still present.
function contrast(ink,back,mask){
    const ratios=[];
    for(let i=0;i<ink.length;i+=4){
        if(mask[i+3]<230)continue;
        const a=luminance(ink,i),b=luminance(back,i);
        ratios.push((Math.max(a,b)+.05)/(Math.min(a,b)+.05));
    }
    ratios.sort((a,b)=>a-b);
    return ratios[Math.floor(ratios.length*.05)]??0;
}
async function reader(state){
    const {createCanvas,ImageData}=require('./render/node_modules/@napi-rs/canvas');
    const {paint,formats}=await import('./video_composition.mjs');
    const [w,h]=formats[state.scene.ratio];
    const make=()=>createCanvas(w,h).getContext('2d');
    const ink=make(),back=make(),mask=make(),src=createCanvas(width,height);
    return async(bytes,at,index)=>{
        src.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bytes),width,height),0,0);
        mask.clearRect(0,0,w,h);
        const cue=state.scene.cues[index];
        await paint(ink,state,at,src,1,undefined,{cue,mask});
        await paint(back,state,at,src,1,undefined,{cue,hide:true});
        return contrast(ink.canvas.data(),back.canvas.data(),mask.canvas.data());
    };
}
// Only threshold crossings matter. RGB sums cannot decrease. Ignore alpha.
const channels=width*height*3;
function delta(a,b){
    if(a===b||a.equals(b))return 0;
    let sum=0;
    for(let i=0;i<size;){
        const end=i+1024<size?i+1024:size;
        for(;i<end;i+=4)
            sum+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
        if(sum>channels)return 2;
    }
    return sum/channels;
}
function detector(minimum,emit){
    let start=0,previous,reference,entry=false;
    function finish(end,exit){
        if(end-start>=minimum)emit(start,end,entry||exit);
    }
    return {
        push(frame,i){
            if(!previous)reference=frame;
            else{
                const change=delta(frame,previous);
                if(change>.55||(previous!==reference&&delta(frame,reference)>.55)){
                    finish(i,change>1);
                    entry=change>1;start=i;reference=frame;
                }
            }
            previous=frame;
        },
        retained(frame){return previous===frame||reference===frame;},
        end(n){finish(n,false);}
    };
}
async function decode(bin,args,count,retained,consume){
    const child=spawn(bin,args,{stdio:['ignore','pipe','ignore']});
    const closed=new Promise(resolve=>{
        child.once('error',()=>resolve(-1));child.once('close',resolve);
    });
    // The detector retains at most two frames. Never overwrite either.
    const pool=Array.from({length:3},()=>Buffer.allocUnsafe(size));
    let expired=false,timer,used=0,n=0,frame=pool[0];
    function reset(){
        if(timer)return timer.refresh();
        timer=setTimeout(()=>{expired=true;child.kill('SIGKILL');},4500);
    }
    reset();
    try{
        for await(const chunk of child.stdout){
            reset();
            for(let off=0;off<chunk.length;){
                const len=Math.min(size-used,chunk.length-off);
                chunk.copy(frame,used,off,off+len);off+=len;used+=len;
                if(used===size){
                    if(n>=count)throw Error('Excess frames');
                    await consume(frame,n++);
                    frame=pool.find(f=>!retained(f));used=0;
                }
            }
        }
        const code=await closed;
        if(expired)throw Error('VISUAL_TIMEOUT');
        if(code!==0||used||n!==count)throw Error('Incomplete frame scan');
    }finally{
        clearTimeout(timer);
        if(child.exitCode===null)child.kill('SIGKILL');
        await closed;
    }
}
async function scan(state,tool,source,local,visual,warn){
    const {plan,scene}=state;
    const clips=require('./video_preview.cjs').runs(plan.clips,'video').sort((a,b)=>a.at-b.at);
    const freeze=visual.freeze={scope:'all-video-clips',seconds:2,planned:clips.length,
        expected:clips.reduce((n,c)=>n+c.end-c.start,0),checked:0,complete:false,windows:[]};
    const cues=new Map();
    const text=visual.contrast={scope:'subtitle-midpoints',threshold:4.5,expected:0,checked:0,low:0,minimum:null,samples:[]};
    scene.cues.forEach((c,i)=>{
        if(c.kind!=='subtitle')return;
        const at=Math.floor((c.start+c.end-1)/2);
        if(!cues.has(at))cues.set(at,[]);
        cues.get(at).push(i);text.expected++;
    });
    const read=text.expected&&await reader(state);
    for(const clip of clips){
        const {file,meta}=await source(clip.asset);
        const count=clip.end-clip.start,at=clip.at;
        const window={start:at,end:at+count,holds:[],checked:0};
        freeze.windows.push(window);
        const detectorState=detector(Math.ceil(2*plan.num/plan.den),(a,b,motion)=>{
            if(window.holds.length<100)window.holds.push({start:at+a,end:at+b,motion});
            else window.truncated=true;
            if(motion)warn('POSSIBLE_FREEZE',at+a,false,at+b);
        });
        // Use the presentation grid, including VFR normalization, before trimming.
        const seek=!meta.vfr&&clip.start?['-ss',(clip.start*meta.den/meta.num).toFixed(8)]:[];
        const filter=grid(meta)+'trim=start_frame='+(meta.vfr?clip.start:0)+':end_frame='+(meta.vfr?clip.end:count)+
            ',setpts=PTS-STARTPTS,scale=160:90:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=160:90:(ow-iw)/2:(oh-ih)/2,format=rgba';
        const args=[...local,'-nostdin','-xerror','-threads','5',...seek,'-i',file,'-map','0:'+meta.index,
            '-vf',filter,'-fps_mode','passthrough','-frames:v',String(count),'-threads','1','-f','rawvideo','pipe:1'];
        try{
            await decode(tool('ffmpeg'),args,count,detectorState.retained,async(frame,i)=>{
                detectorState.push(frame,i);
                const t=at+i;
                for(const index of cues.get(t)||[]){
                    const ratio=await read(frame,t,index);
                    text.checked++;
                    text.minimum=Math.min(text.minimum??Infinity,ratio);
                    if(text.samples.length<100)text.samples.push({index,at:t,ratio:+ratio.toFixed(3),low:ratio<text.threshold});
                    else text.truncated=true;
                    if(ratio<text.threshold){text.low++;warn('LOW_CONTRAST',t);}
                }
                cues.delete(t);
                window.checked++;freeze.checked++;
            });
            detectorState.end(count);
        }catch(e){
            warn(e.message==='VISUAL_TIMEOUT'?'VISUAL_TIMEOUT':'VISUAL_DECODE',at+Math.min(window.checked,count-1),true);
            return;
        }
    }
    freeze.complete=freeze.checked===freeze.expected;
    for(const at of cues.keys())warn('NO_SUBTITLE_FRAME',at,true);
}
module.exports={scan,contrast,detector};
