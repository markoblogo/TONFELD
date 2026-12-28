'use strict';
const fs=require('node:fs');
const {spawn}=require('node:child_process');

// RGB averages on a sparse grid. A fixed-size record per frame stays in the render scratch directory.
function audit(state,width,height,total,filename){
    const w=width/4,h=height/4,bytes=w*h*3;
    const points=[];
    for(let y=4;y<h;y+=9)for(let x=4;x<w;x+=9)points.push(y*w+x);
    const ref=Buffer.alloc(points.length*3);
    const offsets=Int32Array.from(points,i=>16*((i%w)+width*Math.floor(i/w)));
    const indexes=Int32Array.from(points,i=>3*i);
    const cues=new Map(),cuts=new Set();
    for(const c of state.plan.clips)if(c.video){
        cuts.add(c.at);cuts.add(c.at+c.end-c.start-1);
    }
    state.scene.cues.forEach((c,index)=>{
        for(const at of new Set([c.start,Math.floor((c.start+c.end-1)/2),c.end-1])){
            if(at<0||at>=total)throw Error('POST_TEXT_RANGE');
            if(!cues.has(at))cues.set(at,[]);
            cues.get(at).push({index,c});
        }
    });
    let count=0,mask;
    const fd=fs.openSync(filename,'wx+',0o600);
    function average(data,i,k){
        const p=16*(i%w)+16*width*Math.floor(i/w);
        let sum=0;
        for(let y=0;y<4;y++)for(let x=0;x<4;x++)sum+=data[p+4*(width*y+x)+k];
        return Math.round(sum/16);
    }
    function capture(data,drawTitles,createCanvas){
        // Fuse channel reads and round exactly as the original 4x4 box average.
        for(let j=0,k=0;j<offsets.length;j++){
            let r=8,g=8,b=8;
            for(let y=offsets[j],end=y+16*width;y<end;y+=4*width){
                r+=data[y]+data[y+4]+data[y+8]+data[y+12];
                g+=data[y+1]+data[y+5]+data[y+9]+data[y+13];
                b+=data[y+2]+data[y+6]+data[y+10]+data[y+14];
            }
            ref[k++]=r>>4;ref[k++]=g>>4;ref[k++]=b>>4;
        }
        if(fs.writeSync(fd,ref)!==ref.length)throw Error('POST_REFERENCE_WRITE');
        for(const row of cues.get(count)||[]){
            mask??=createCanvas(w,h);
            const ctx=mask.getContext('2d');
            ctx.clearRect(0,0,w,h);
            ctx.save();ctx.scale(.25,.25);
            drawTitles(ctx,{cues:[row.c]},count,width,height);
            ctx.restore();
            const rgba=mask.data(),pixels=[];
            for(let i=0;i<w*h;i++)if(rgba[4*i]>195&&rgba[4*i+3]>230)pixels.push(i);
            row.probes=[];
            for(let j=0;j<pixels.length;j+=Math.max(1,Math.ceil(pixels.length/192))){
                const i=pixels[j],expected=average(data,i,1);
                if(expected>=160)row.probes.push([i,expected]);
            }
        }
        count++;
    }
    async function verify(bin,file,streams,audio,original){
        const v=streams.find(s=>s.codec_type==='video'),a=streams.find(s=>s.codec_type==='audio');
        const {num,den}=state.plan;
        const [n,d]=(v?.avg_frame_rate||'').split('/').map(Number);
        const duration=total*den/num;
        if(count!==total||streams.length!==2||v?.codec_name!=='h264'||a?.codec_name!=='aac'||
            +a.sample_rate!==48000||a.channels!==2||!n||!d||Math.abs(n/d-num/den)>0.001||
            !(Math.abs(+v.start_time)<.001&&Math.abs(+a.start_time)<.002&&
            Math.abs(+v.duration-duration)<.002&&Math.abs(+a.duration-duration)<.05))throw Error('POST_TIMELINE');
        const findings=[],counts={};
        function warn(code,at,detail={}){
            counts[code]=(counts[code]||0)+1;
            if(findings.length<50)findings.push({code,at,...detail});
        }
        if(audio.verdict!=='PASS')warn('AAC_PEAK',0);
        let deltaLU=null;
        if(original?.status==='CHECKED'){
            if(original.truePeakDBTP!=null&&audio.truePeakDBTP==null)throw Error('POST_AUDIO_MISSING');
            if(original.integratedLUFS!=null){
                if(audio.integratedLUFS==null)warn('AAC_LOUDNESS_UNAVAILABLE',0);
                else{
                    deltaLU=+(audio.integratedLUFS-original.integratedLUFS).toFixed(2);
                    if(Math.abs(deltaLU)>1)warn('AAC_LOUDNESS_DRIFT',0);
                }
            }
        }
        const frame=Buffer.allocUnsafe(bytes);
        let used=0,at=0,worst=0,textChecks=0,cutChecks=0;
        const order={checked:0,repeated:0,skipped:0,ambiguous:0};
        const actual=Buffer.allocUnsafe(ref.length),prior=Buffer.allocUnsafe(ref.length);
        const ring=[ref,Buffer.allocUnsafe(ref.length),Buffer.allocUnsafe(ref.length)];
        function load(n){
            if(n<total&&fs.readSync(fd,ring[n%3],0,ref.length,n*ref.length)!==ref.length)throw Error('POST_FRAME_COUNT');
        }
        load(0);
        // Consider only points with meaningful source motion. A static hold carries no order evidence.
        function matches(other,target){
            let changed=0,hit=0;
            for(let i=0;i<actual.length;i++){
                if(Math.abs(other[i]-target[i])<24)continue;
                changed++;
                if(Math.abs(actual[i]-other[i])<10&&Math.abs(actual[i]-target[i])>=16)hit++;
            }
            return changed>=Math.max(18,actual.length*.005)&&hit>=changed*.8;
        }
        let lastOffset=0;
        function compare(){
            if(at>=total)throw Error('POST_FRAME_COUNT');
            load(at+1);
            const target=ring[at%3];
            let diff=0,change=0;
            for(let j=0,k=0;j<indexes.length;j++){
                const pos=indexes[j];
                for(let c=0;c<3;c++,k++){
                    const value=frame[pos+c];
                    actual[k]=value;
                    diff+=Math.abs(target[k]-value);
                    if(at)change+=Math.abs(prior[k]-value);
                }
            }
            const mae=+(diff/ref.length).toFixed(2);
            const back=at>0&&matches(ring[(at+2)%3],target);
            const ahead=at+1<total&&matches(ring[(at+1)%3],target);
            const offset=back===ahead?0:back?-1:1;
            if(back&&ahead){order.ambiguous++;warn('ORDER_AMBIGUOUS',at);}
            if(offset!==lastOffset){
                if(offset===1){order.skipped++;warn('FRAME_SKIPPED',at,{matched:at+1});}
                if(offset===-1&&change/ref.length<3){order.repeated++;warn('FRAME_REPEATED',at,{matched:at-1});}
                else if(offset===-1)warn('ORDER_DRIFT',at,{matched:at-1});
                if(!offset&&lastOffset===1&&change/ref.length<3){
                    order.repeated++;warn('FRAME_REPEATED',at,{matched:at-1});
                }
                if(!offset&&lastOffset===-1){
                    order.skipped++;warn('FRAME_SKIPPED',at-1,{resumed:at});
                }
            }
            actual.copy(prior);lastOffset=offset;order.checked++;
            worst=Math.max(worst,mae);
            if(mae>35)throw Error('POST_PICTURE_MISMATCH F'+at+(offset?' offset '+offset:''));
            if(mae>12)warn('PICTURE_DRIFT',at,{mae});
            if(cuts.has(at))cutChecks++;
            for(const {probes,index,c} of cues.get(at)||[]){
                textChecks++;
                const good=probes.filter(([i,y])=>Math.abs(frame[i*3+1]-y)<50).length;
                if(probes.length<3||good/probes.length<.8)warn('TEXT_REVIEW',at,{index,kind:c.kind});
            }
            at++;
        }
        const proc=spawn(bin,['-v','error','-xerror','-nostdin','-filter_threads','1','-threads','2','-i',file,'-map','0:v:0',
            '-vf','scale='+w+':'+h+':flags=area','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
            {stdio:['ignore','pipe','ignore']});
        const closed=new Promise(resolve=>{proc.once('error',()=>resolve(-1));proc.once('close',resolve);});
        const timer=setTimeout(()=>proc.kill('SIGKILL'),5000);
        try{
            for await(const chunk of proc.stdout){
                timer.refresh();
                for(let pos=0;pos<chunk.length;){
                    const len=Math.min(bytes-used,chunk.length-pos);
                    chunk.copy(frame,used,pos,pos+len);used+=len;pos+=len;
                    if(used===bytes){compare();used=0;}
                }
            }
            if(await closed!==0||used||at!==total)throw Error('POST_DECODE');
        }finally{
            clearTimeout(timer);
            if(proc.exitCode===null)proc.kill('SIGKILL');
            await closed;
        }
        return {schema:'tonfeld.video.postflight/1',verdict:findings.length?'REVIEW':'PASS',
            frames:at,order,cutChecks,worstGridMAE:worst,cues:state.scene.cues.length,textChecks,
            audio:{...audio,deltaLU},counts,findings};
    }
    return {capture,verify,close:()=>fs.closeSync(fd)};
}
module.exports={audit};
