'use strict';
const {check}=require('./policy');
const {timing}=require('./geometry');
const {run}=require('../studio-prototype/media');

// Select one genuine presentation nearest each 30 Hz tick, anchored at the
// first visible frame. Never repair timestamps or manufacture missing frames.
function plan(raw,trim){
    check(raw.length<=3000&&raw.every(Number.isSafeInteger)&&timing(raw).monotonic,'INVALID_TIMESTAMPS');
    const start=raw.findIndex(t=>t>=trim);
    check(start>=0&&raw.length-start>=2,'VIDEO_OUTPUT_STALLED');
    const pts=raw.slice(start).map(t=>t-trim);
    const chosen=[0];
    let i=0;
    for(let k=1;k<raw.length;k++){
        const tick=pts[0]+k*1000/30;
        if(tick>pts.at(-1)+1000/60)break;
        while(i+1<pts.length&&Math.abs(pts[i+1]-tick)<Math.abs(pts[i]-tick))i++;
        if(i>chosen.at(-1))chosen.push(i);
    }
    // Preserve the genuine tail even when it falls short of the next tick.
    if(chosen.at(-1)!==pts.length-1)chosen.push(pts.length-1);
    // A nearest-tick choice can skip a genuine presentation and turn a
    // short interval followed by a normal interval into a >50 ms gap.
    // Prefer a different neighbouring sample with the same frame count.
    // Never move the first/last frame or hide a gap in the input.
    for(let n=1;n<chosen.length;n++){
        const a=chosen[n-1],b=chosen[n];
        if(b===a+1||pts[b]-pts[a]<=50)continue;
        let best=Infinity,replace=-1,index;
        for(let j=a+1;j<b;j++){
            for(const k of [n-1,n]){
                if(k===0||k===chosen.length-1)continue;
                const left=pts[j]-pts[chosen[k-1]],right=pts[chosen[k+1]]-pts[j];
                if(Math.max(left,right)>50)continue;
                const cost=Math.abs(left-1000/30)+Math.abs(right-1000/30);
                if(cost<best){best=cost;replace=k;index=j}
            }
        }
        if(replace>=0)chosen[replace]=index;
        else chosen.splice(n,0,...Array.from({length:b-a-1},(_,j)=>a+j+1));
    }
    check(chosen.length>=2,'VIDEO_OUTPUT_STALLED');
    return {indices:chosen.map(i=>start+i),expected:chosen.map(i=>pts[i]),source:timing(pts)};
}
async function prepare(file,trim,signal){
    const data=await run('ffprobe',['-v','error','-protocol_whitelist','file','-format_whitelist','matroska,webm',
        '-select_streams','v:0','-show_entries','packet=pts_time','-of','csv=p=0',file],{signal,timeout:10000,limit:128*1024});
    const raw=data.trim().split(/\s+/).map(t=>Math.round(Number(t)*1000));
    const {indices,expected,source}=plan(raw,trim);
    return {filter:"select='"+indices.map(i=>'eq(n,'+i+')').join('+')+"',",expected,source};
}
function audit(sample,actual){
    check(sample.source.lastMs===actual.at(-1)&&sample.expected.length===actual.length&&actual.every((t,i)=>t===sample.expected[i]),'TIMESTAMP_MISMATCH');
    return {source:sample.source,selectedFrames:actual.length,originalPtsVerified:true};
}
module.exports={plan,prepare,audit};
