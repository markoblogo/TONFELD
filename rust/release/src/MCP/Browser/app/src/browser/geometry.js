'use strict';
const {run}=require('../studio-prototype/media');
function timing(pts){
    const gaps=pts.slice(1).map((t,i)=>t-pts[i]).sort((a,b)=>a-b);
    const span=pts.at(-1)-pts[0];
    const valid=gaps.length>0&&gaps[0]>0;
    return {frames:pts.length,lastMs:pts.at(-1)??null,monotonic:valid,fps:span>0?Math.round(gaps.length*1e6/span)/1000:null,
        firstGapMs:pts.length>1?pts[1]-pts[0]:null,p95Ms:gaps[Math.ceil(gaps.length*.95)-1]??null,
        maxGapMs:gaps.at(-1)??null,gapsOver50ms:gaps.filter(g=>g>50).length};
}
function content(config,encoded,viewport){
    const [x,y,w,h]=config.crop||[0,0,1,1];
    const ratio=w*viewport.width/(h*viewport.height);
    const width=Math.min(encoded.width,encoded.height*ratio),height=width/ratio;
    return {x:(encoded.width-width)/2,y:(encoded.height-height)/2,width,height};
}
function mapBox(box,viewport,target,crop=[0,0,1,1]){
    const [x,y,w,h]=crop;
    return {x:target.x+(box.x/viewport.width-x)*target.width/w,
        y:target.y+(box.y/viewport.height-y)*target.height/h,
        width:box.width/viewport.width*target.width/w,height:box.height/viewport.height*target.height/h};
}
async function describe(file,stream,config,viewport,signal,sample,prepared){
    const encoded={width:stream.width,height:stream.height};
    const requested={width:config.width,height:config.height,fps:config.fps};
    const pts=prepared??await timestamps(file,signal);
    const cadence=timing(pts);
    const sampling=sample?require('./sampling').audit(sample,pts):undefined;
    return {requested,viewport,encoded,...(sampling?{sampling}:{}),content:(config.fixed||config.height===720)&&viewport?content(config,encoded,viewport):{x:0,y:0,...encoded},
        cadence,declaredRate:stream.avg_frame_rate,actual:{...encoded,frameRate:cadence.fps}};
}
module.exports={describe,timing,mapBox,content};

async function timestamps(file,signal){
    const raw=await run('ffprobe',['-v','error','-protocol_whitelist','file','-format_whitelist','matroska,webm',
        '-select_streams','v:0','-show_entries','packet=pts_time','-of','csv=p=0',file],{signal,timeout:30000});
    const pts=raw.trim().split(/\s+/).filter(Boolean).map(Number).filter(Number.isFinite).map(t=>Math.round(t*1000));
    return pts;
}
module.exports.timestamps=timestamps;
