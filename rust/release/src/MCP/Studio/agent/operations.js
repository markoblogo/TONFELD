'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {failure,digest,StudioSession}=require('../app/src/studio-prototype/session');
const {exportPacket}=require('../app/src/studio-prototype/exports');
const {probe}=require('../app/src/studio-prototype/media');
const {metadata,witness}=require('../app/src/studio/collection');
const {hash,packet,videoChoice}=require('../app/src/studio/selections');
const {mapTime,validateMapping}=require('../app/src/studio/comparison');
const {selection}=require('../app/src/studio/inspection');

const sha=value=>createHash('sha256').update(value).digest('hex');
async function regular(file) {
    const stat=await fs.lstat(file);
    if(!stat.isFile() || stat.nlink!==1 || await fs.realpath(file)!==file) throw failure('OUTPUT_CHANGED');
    return stat;
}
async function selectRanges(session,job,{ranges,includeLocal},inputArgs) {
    const signal=job.controller.signal;
    const m=session.material, file=m.file, root=session.root;
    const stat=await fs.stat(file,{bigint:true});
    const {source}=metadata(await probe(file,{signal,inputArgs}),m.revision,Number(stat.size));
    const pin=witness(stat);
    const location={root,path:file,witness:pin,id:hash({root,path:file,witness:pin,sha256:m.revision})};
    const data=packet(ranges.map(range=>({source,location,choice:videoChoice(source,m,range)})),{includeLocal});
    const raw=JSON.stringify(data,null,2)+'\n';
    const target=path.join(session.output,'selections-'+sha(raw)+'.json');
    const pending=path.join(session.output,'.partial-'+randomUUID());
    await session.validateSource(true,signal);
    signal.throwIfAborted();
    job.phase='committing';
    let reused=false;
    try {
        await fs.writeFile(pending,raw,{flag:'wx',mode:0o600});
        try {await fs.link(pending,target);} catch(e) {
            if(e.code!=='EEXIST')throw e;
            await regular(target);
            if(await digest(target)!==sha(raw))throw failure('OUTPUT_CHANGED');
            reused=true;
        }
    } finally {await fs.unlink(pending).catch(()=>{});}
    return {packetId:data.packetId,manifest:target,sha256:sha(raw),count:data.selections.length,reused};
}

async function range(session,job,{startSec,endSec},inputArgs) {
    const m=session.material, signal=job.controller.signal;
    const name='range-'+sha(JSON.stringify([m.id,m.revision,startSec,endSec]));
    const dir=path.join(session.output,name),manifest=path.join(dir,'receipt.json');
    let cached;
    try {cached=await fs.lstat(dir);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(cached) {
        if(!cached.isDirectory() || (await regular(manifest)).size>1048576)throw failure('OUTPUT_CHANGED');
        const receipt=JSON.parse(await fs.readFile(manifest,'utf8'));
        if(receipt.materialId!==m.id || receipt.materialRevision!==m.revision ||
            receipt.range.requestedStart!==startSec || receipt.range.requestedEnd!==endSec)throw failure('OUTPUT_CHANGED');
        for(const file of ['frame.png','range.mp4','range.wav']){
            const target=path.join(dir,file);
            await regular(target);
            if(await digest(target,{signal})!==receipt.outputs.find(x=>x.name===file)?.sha256)throw failure('OUTPUT_CHANGED');
        }
        await session.validateSource(true,signal);
    } else {
        await exportPacket(session,job,{startSec,endSec},{inputArgs:[...inputArgs,'-threads','2','-filter_complex_threads','1'],destinationName:name});
    }
    return {manifest,sha256:await digest(manifest),directory:dir,reused:!!cached};
}

async function compare(session,job,{other,mapping,timesSec},otherFile) {
    const signal=job.controller.signal;
    const second=new StudioSession({root:session.root,output:session.output,inspectMedia:session.inspectMedia});
    await second.open(otherFile,{signal});
    const a=session.material,b=second.material;
    if(b.revision!==other.sha256)throw failure('SOURCE_CHANGED');
    const source=m=>({startSec:Math.max(0,m.frames[0].time),summary:{duration:m.duration}});
    const sources={A:source(a),B:source(b)};
    const pair={sources,mapping:validateMapping(mapping,sources)};
    const frames=selection(a,timesSec,'A').requests;
    const pin=({frameIndex,sourcePts,timeBase,normalizedTimeSec})=>({frameIndex,sourcePts,timeBase,normalizedTimeSec});
    const pairs=timesSec.map((time,i)=>{
        const link=mapTime(pair,'A',time);
        if(link.status!=='mapped')throw failure('UNMAPPED_TIME');
        return {aTime:time,bTime:link.bTime,A:pin(frames[i]),B:pin(selection(b,[link.bTime],'B').requests[0])};
    });
    await session.validateSource(true,signal);
    await second.validateSource(true,signal);
    return {sha256A:a.revision,sha256B:b.revision,pairs};
}
module.exports={selectRanges,range,compare};
