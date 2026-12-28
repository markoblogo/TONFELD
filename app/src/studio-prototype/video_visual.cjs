'use strict';
// Budget independent of timeline duration. Frames are zero-based, ends exclusive.
const limit=12;
function select({plan,scene}){
    const clips=plan.clips.filter(c=>c.video).sort((a,b)=>a.at-b.at);
    const points=new Map(),cuts=[],keys=[],titles=[],subtitles=[],centres=[];
    function add(at,reason,group){
        if(!points.has(at))points.set(at,new Set());
        points.get(at).add(reason);
        group.push(at);
    }
    const chosen=new Set();
    for(const c of clips){
        const last=c.at+c.end-c.start-1;
        add(c.at,'in',cuts);
        add(last,'out',cuts);
        add(Math.floor((c.at+last)/2),'middle',centres);
        for(const k of scene.looks[c.id]?.keys||[]){
            if(k.frame>=c.start&&k.frame<c.end)add(c.at+k.frame-c.start,'motion',keys);
        }
    }
    if(!clips.length)return {total:0,frames:[]};
    chosen.add(cuts[0]);chosen.add(cuts.at(-1));
    for(const cue of scene.cues){
        const at=Math.floor((cue.start+cue.end-1)/2);
        if(clips.some(c=>at>=c.at&&at<c.at+c.end-c.start))
            add(at,cue.kind,cue.kind==='title'?titles:subtitles);
    }
    // Spread each category over time, reserve space for cut pairs.
    function take(group,n){
        const pool=[...new Set(group)].filter(i=>!chosen.has(i)).sort((a,b)=>a-b);
        n=Math.min(n,pool.length,limit-chosen.size);
        for(let i=0;i<n;i++)chosen.add(pool[n===1?Math.floor(pool.length/2):Math.round(i*(pool.length-1)/(n-1))]);
    }
    const groups=[cuts,keys,titles,subtitles,centres];
    const quotas=[4,2,2,1,1];
    const sizes=groups.map(g=>new Set(g.filter(at=>!chosen.has(at))).size);
    const slots=sizes.map((size,i)=>Math.min(size,quotas[i]));
    let spare=limit-chosen.size-slots.reduce((a,b)=>a+b,0);
    for(let i=0;i<groups.length;i++){
        const extra=Math.min(spare,sizes[i]-slots[i]);
        slots[i]+=extra;
        spare-=extra;
    }
    groups.forEach((g,i)=>take(g,slots[i]));
    for(const g of groups)take(g,limit);
    return {total:points.size,frames:[...chosen].sort((a,b)=>a-b).map(at=>({at,reasons:[...points.get(at)]}))};
}
function statistics(ctx){
    const {width:w,height:h}=ctx.canvas;
    const rgba=ctx.getImageData(0,0,w,h).data;
    let black=0,white=0,brightness=0;
    for(let i=0;i<rgba.length;i+=4){
        const y=(54*rgba[i]+183*rgba[i+1]+19*rgba[i+2])/256;
        black+=y<12;white+=y>245;brightness+=y;
    }
    const percent=n=>Math.round(n*1000/(w*h))/10;
    return {blackPct:percent(black),whitePct:percent(white),mean:Math.round(brightness/(w*h))};
}
async function inspect(state,report,decode,options={}){
    const {createCanvas,loadImage}=require('./render/node_modules/@napi-rs/canvas');
    const {paint,opacity}=await import('./video_composition.mjs');
    report.scope='timeline-text-full-motion-and-sampled-frames';
    const selection=select(state);
    const visual=report.visual={schema:'tonfeld.video.visual/1',mode:'monitor',limit,
        candidates:selection.total,selected:selection.frames.length,checked:0,samples:[]};
    if(report.verdict==='BLOCKED'||!selection.frames.length){
        visual.skipped=report.verdict==='BLOCKED'?'INPUT_LIMIT':'NO_VIDEO';
        return report;
    }
    const ctx=createCanvas(1,1).getContext('2d');
    const deadline=performance.now()+4500;
    const contact=options.sheet&&require('./video_sampling.cjs').sheet(createCanvas,state,visual);
    function warn(code,at,blocked=false,end=at+1){
        report.count++;
        report.counts[code]=(report.counts[code]||0)+1;
        if(report.findings.length<100)report.findings.push({code,kind:'video',start:at,end,samples:[at]});
        else report.truncated=true;
        report.verdict=blocked?'BLOCKED':'REVIEW';
    }
    for(const sample of selection.frames){
        const {at}=sample;
        const clip=state.plan.clips.find(c=>c.video&&at>=c.at&&at<c.at+c.end-c.start);
        const remaining=Math.floor(deadline-performance.now());
        if(remaining<=0){warn('VISUAL_TIMEOUT',at,true);break;}
        try{
            const bytes=await decode(clip,at,remaining);
            const image=await loadImage(bytes);
            await paint(ctx,state,at,image);
            Object.assign(sample,statistics(ctx));
            const dip=opacity(state.scene,state.plan.clips,clip,at);
            sample.fade=!!dip&&dip.alpha>=.9;
            if(sample.blackPct>=98&&!(sample.fade&&dip.color==='black'))warn('BLACK_FRAME',at);
            if(sample.whitePct>=98&&!(sample.fade&&dip.color==='white'))warn('WHITE_FRAME',at);
            const issue=report.findings.find(f=>f.kind==='video'&&f.start===at);
            if(issue)sample.warning=issue.code;
            if(contact)contact.add(ctx.canvas,sample);
            visual.samples.push(sample);
            visual.checked++;
        }catch(e){
            if(e.code==='SOURCE_CHANGED'||e.message?.startsWith('Source changed'))throw e;
            warn(e.code==='VIDEO_PROBE_TIMEOUT'?'VISUAL_TIMEOUT':'VISUAL_DECODE',at,true);
            break;
        }
    }
    if(contact&&visual.checked)visual.sheet=contact.finish();
    if(report.verdict!=='BLOCKED'&&options.scan)await options.scan(visual,warn);
    return report;
}
module.exports={select,inspect};
