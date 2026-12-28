'use strict';
const {spawn}=require('node:child_process');
const rate=48000;
const limits={lowLUFS:-24,highLUFS:-12,truePeakDBTP:-1,silenceDBFS:-50,silenceSeconds:2};
const cutoff=10**(limits.silenceDBFS/20);
function sync(plan,warn){
    const end=c=>c.at+c.end-c.start;
    const video=plan.clips.filter(c=>c.video).sort((a,b)=>a.at-b.at);
    const audio=plan.clips.filter(c=>c.audio).sort((a,b)=>a.at-b.at);
    const out={scope:'timeline',matchedFrames:0,offsetFrames:0,unrelatedFrames:0,maxOffsetMs:0};
    let i=0,j=0;
    while(i<video.length&&j<audio.length){
        const v=video[i],a=audio[j],start=Math.max(v.at,a.at),stop=Math.min(end(v),end(a));
        if(stop>start){
            if(a.asset!==v.asset)out.unrelatedFrames+=stop-start;
            else{
                const delay=a.at-a.start-(v.at-v.start);
                if(!delay)out.matchedFrames+=stop-start;
                else{
                    out.offsetFrames+=stop-start;
                    const delayMs=+(1000*delay*plan.den/plan.num).toFixed(3);
                    out.maxOffsetMs=Math.max(Math.abs(delayMs),out.maxOffsetMs);
                    warn('AV_OFFSET',start,stop,{delayMs});
                }
            }
        }
        if(end(v)<=end(a))i++;
        if(end(a)<=end(v))j++;
    }
    return out;
}
async function measure(bin,args,consume){
    const child=spawn(bin,args,{stdio:['ignore','pipe','pipe']});
    const closed=new Promise(resolve=>{
        child.once('error',()=>resolve(-1));child.once('close',resolve);
    });
    let logs='',tail=Buffer.alloc(0),expired=false;
    child.stderr.setEncoding('utf8');
    child.stderr.on('data',s=>{logs=(logs+s).slice(-16384);});
    const timer=setTimeout(()=>{expired=true;child.kill('SIGKILL');},4500);
    try{
        for await(const chunk of child.stdout){
            timer.refresh();
            const data=tail.length?Buffer.concat([tail,chunk]):chunk;
            const n=data.length-data.length%8;
            for(let i=0;i<n;i+=8)consume(data.readFloatLE(i),data.readFloatLE(i+4));
            tail=data.subarray(n);
        }
        const code=await closed;
        if(expired)throw Error('AUDIO_TIMEOUT');
        if(code!==0||tail.length)throw Error('AUDIO_DECODE');
        const summary=logs.slice(logs.lastIndexOf('Summary:'));
        const loud=summary.match(/I:\s+(-?[\d.]+) LUFS/);
        const peak=summary.match(/True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/);
        if(!loud||!peak||!Number.isFinite(+loud[1])||(peak[1]!=='-inf'&&!Number.isFinite(+peak[1])))throw Error('AUDIO_METER');
        return {lufs:+loud[1],truePeakDBTP:peak[1]==='-inf'?null:+peak[1]};
    }finally{
        clearTimeout(timer);
        if(child.exitCode===null)child.kill('SIGKILL');
        await closed;
    }
}
async function inspect(state,report,media,tool){
    const {plan}=state;
    const audio=report.audio={schema:'tonfeld.audio.preflight/1',rate,channels:2,limits,status:'SKIPPED'};
    if(report.verdict==='BLOCKED')return;
    const frames=report.frames;
    const toFrame=n=>Math.floor(n*plan.num/(rate*plan.den));
    function warn(code,start=0,end=frames,details={},block=false){
        report.count++;
        report.counts[code]=(report.counts[code]||0)+1;
        if(report.findings.length<100)report.findings.push({code,kind:'audio',start,end,samples:[start],...details});
        else report.truncated=true;
        if(block)report.verdict='BLOCKED';
        else if(report.verdict==='PASS')report.verdict='REVIEW';
    }
    if(!plan.clips.some(c=>c.audio)){
        audio.status='NO_TRACK';
        if(plan.clips.some(c=>state.assets[c.asset]?.audio))warn('AUDIO_REMOVED');
        return;
    }
    audio.sync=sync(plan,warn);
    const expected=Number((BigInt(frames)*48000n*BigInt(plan.den)+BigInt(plan.num)/2n)/BigInt(plan.num));
    let samples=0,maximum=0,clipped=0,firstClip=-1,quiet=-1;
    const silence=audio.silence={count:0,intervals:[]};
    function finishQuiet(){
        if(quiet<0)return;
        if(samples-quiet>=rate*limits.silenceSeconds||quiet===0&&samples===expected){
            const start=toFrame(quiet),end=Math.min(frames,toFrame(samples-1)+1);
            silence.count++;
            if(silence.intervals.length<64)silence.intervals.push({start,end,startSample:quiet,endSample:samples});
            warn(quiet===0&&samples===expected?'AUDIO_SILENT':'AUDIO_SILENCE',start,end);
        }
        quiet=-1;
    }
    try{
        const {args}=await media.play(plan,0,false,true,true);
        const result=await measure(tool('ffmpeg'),args,(l,r)=>{
            const peak=Math.max(Math.abs(l),Math.abs(r));
            if(!Number.isFinite(peak))throw Error('AUDIO_DECODE');
            if(peak>maximum)maximum=peak;
            if(peak>=1){if(!clipped)firstClip=samples;clipped++;}
            if(peak<=cutoff){if(quiet<0)quiet=samples;}else finishQuiet();
            samples++;
        });
        if(!samples)throw Error('AUDIO_DECODE');
        finishQuiet();
        const integratedLUFS=samples>=rate*.4&&result.lufs> -70?result.lufs:null;
        Object.assign(audio,{status:'CHECKED',samples,expectedSamples:expected,integratedLUFS,
            truePeakDBTP:result.truePeakDBTP,samplePeakDBFS:maximum?+(20*Math.log10(maximum)).toFixed(3):null,
            clippedSampleFrames:clipped});
        if(samples!==expected){
            audio.status='INCOMPLETE';
            warn('AV_LENGTH',0,frames,{differenceSamples:samples-expected},true);
        }
        if(clipped)warn('AUDIO_CLIP',toFrame(firstClip),toFrame(firstClip)+1,{clipped});
        if(result.truePeakDBTP!==null&&result.truePeakDBTP>limits.truePeakDBTP)warn('AUDIO_PEAK');
        if(maximum>cutoff&&samples>=rate*.4){
            if(integratedLUFS===null||integratedLUFS<limits.lowLUFS)warn('AUDIO_LOW');
            else if(integratedLUFS>limits.highLUFS)warn('AUDIO_HIGH');
        }
    }catch(error){
        audio.status='FAILED';
        warn(['AUDIO_TIMEOUT','AUDIO_METER'].includes(error.message)?error.message:'AUDIO_DECODE',0,frames,{},true);
    }
}
// Align only unambiguous detached pairs. Never guess dialogue timing.
function alignment(plan){
    const [v,a]=[plan.clips.find(c=>c.video),plan.clips.find(c=>c.audio)];
    if(plan.clips.length!==2||!v||!a||v.audio||a.video||v.asset!==a.asset||
       v.start!==a.start||v.end!==a.end||v.at===a.at||Math.abs(v.at-a.at)>=v.end-v.start)return null;
    return {op:'move',id:a.id,at:v.at};
}
function suggest(plan,a){
    if(a.status!=='CHECKED'||a.truePeakDBTP==null||a.silence.intervals.some(i=>i.startSample===0&&i.endSample===a.samples))return null;
    const gain=plan.gainDb??0;
    if(!plan.limiter&&a.integratedLUFS!=null){
        const target=Math.max(-48,Math.min(12,+(gain-16-a.integratedLUFS).toFixed(1)));
        if(a.truePeakDBTP+target-gain > -1.2){
            const move=alignment(plan);
            a.dynamic={gainDb:target,align:!!move,limiter:true,deltaDb:+(target-gain).toFixed(1),
                shiftFrames:move?move.at-plan.clips.find(c=>c.audio).at:0};
        }
    }
    const delta=Math.min(a.integratedLUFS==null?0:-16-a.integratedLUFS,-1.2-a.truePeakDBTP,12-gain);
    const gainDb=Math.max(-48,Math.floor((gain+delta)*10+1e-6)/10);
    const move=alignment(plan);
    if(!move&&gainDb===gain)return null;
    return {gainDb,...(plan.limiter?{limiter:true}:{}),align:!!move,deltaDb:+(gainDb-gain).toFixed(1),shiftFrames:move?move.at-plan.clips.find(c=>c.audio).at:0};
}
async function encoded(bin,file,expected,limited){
    let samples=0,clipped=0;
    const result=await measure(bin,['-nostdin','-nostats','-hide_banner','-v','info','-xerror','-i',file,
        '-map','0:a:0','-af','aformat=sample_fmts=flt:sample_rates=48000:channel_layouts=stereo,ebur128=peak=true:framelog=quiet',
        '-c:a','pcm_f32le','-f','f32le','pipe:1'],(l,r)=>{
        if(!Number.isFinite(l)||!Number.isFinite(r))throw Error('AAC_DECODE');
        samples++;
        if(Math.max(Math.abs(l),Math.abs(r))>=1)clipped++;
    });
    if(!samples||Math.abs(samples-expected)>1024)throw Error('AAC_LENGTH');
    const over=clipped>0||result.truePeakDBTP>-1&&result.truePeakDBTP!==null;
    if(limited&&over)throw Error('AAC peak exceeds -1 dBTP. Reduce gain before export.');
    return {codec:'aac',samples,expectedSamples:expected,limiter:limited,clippedSampleFrames:clipped,
        integratedLUFS:samples>=19200&&result.lufs> -70?result.lufs:null,truePeakDBTP:result.truePeakDBTP,
        verdict:over?'REVIEW':'PASS'};
}
module.exports={inspect,sync,alignment,suggest,encoded};
