const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {StudioSession,failure}=require('../studio-prototype/session');
const {run,probe}=require('../studio-prototype/media');
const {StudioStore}=require('./store');
const {inspector}=require('./player_link');

function frameAt(m,time) {
    if(!Number.isFinite(time)||time<0||time>m.duration+1e-6) throw failure('INVALID_TIME');
    if(!m.video) return null;
    const frame=m.frames.findLast(f=>f.time<=time+1e-9);
    if(!frame) throw failure('NO_FRAME_AT_CURSOR');
    return frame;
}
function interval(m,start,end) {
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>m.duration+1e-6)
        throw failure('Set In before Out within the current file.');
    const startSec=frameAt(m,start)?.time??start;
    const endSec=m.frames.find(f=>f.time>=end-1e-9)?.time??(m.video?m.duration:Math.min(end,m.duration));
    if(endSec<=startSec) throw failure('Empty selection.');
    return {startSec,endSec};
}
async function prepare(link,signal) {
    link.guard();
    const inspect=inspector(undefined,link.choice);
    const engine=new StudioSession({root:path.dirname(link.file),inspectMedia:file=>inspect(file,{signal})});
    await engine.open(link.file,{signal});
    link.guard();
    if(link.choice.defaultAudio && engine.material.audio)
        link.choice.audio={id:1,index:engine.material.audio.index};
    return engine;
}

function findReview(data,m) {
    return data.sessions.find(s=>s.player && !s.comparison && s.source?.file===m.file &&
        s.source.revision===m.revision && s.player.audio?.index===m.audio?.index);
}
function readRange({workspace,directory},engine) {
    if(workspace) workspace.check(workspace.revision);
    const store=workspace?.store || new StudioStore(directory,null);
    try {return findReview(store.data,engine.material)?.range;}
    finally {if(!workspace)store.close();}
}

// A synchronous transaction uses the existing store lock and never changes activeId.
function saveReview({workspace,directory},engine,link,change) {
    link.guard();
    if(workspace) workspace.check(workspace.revision);
    const store=workspace?.store || new StudioStore(directory,null);
    try {
        const data=structuredClone(store.data),m=engine.material;
        let record=findReview(data,m);
        if(!record) {
            if(data.sessions.length>=50) throw failure('SESSION_LIMIT');
            record=store.newSession(m.name.slice(0,120),path.dirname(m.file));
            record.scope='file';
            record.source={file:m.file,revision:m.revision,summary:engine.state().material};
            record.versions.push({...record.source,recordedAt:new Date().toISOString()});
            record.player=link.choice;
            data.sessions.push(record);
        }
        if(change.text!==undefined) {
            const text=change.text.trim();
            if(!text || text.length>4096) throw failure('INVALID_NOTE');
            if(record.notes.length>=500) throw failure('NOTE_LIMIT');
            const cursor=link.choice.cursor, frame=frameAt(m,cursor);
            if(!frame && cursor>=m.duration) throw failure('INVALID_NOTE_TIME');
            record.notes.push({id:randomUUID(),materialId:m.id,materialRevision:m.revision,
                startSec:frame?.time??cursor,endSec:null,
                ...(frame?{frameIndex:frame.index,sourcePts:frame.pts,timeBase:m.video.timeBase}:{}),
                text,category:frame?'general':'audio',status:'open',createdAt:new Date().toISOString(),history:[]});
        } else record.range=change.range;
        record.updatedAt=new Date().toISOString();
        record.revision++; data.generation++;
        store.save(data);
        return record.id;
    } finally { if(!workspace) store.close(); }
}

function encodeArgs(m,kind,cursor,range) {
    const {video,audio,origin}=m;
    if(!video && kind!=='wav') throw failure('Video required.');
    if(kind==='png') {
        const frame=frameAt(m,cursor);
        if(!frame) throw failure('Video required.');
        return ['-map','0:'+video.index,'-vf','select=eq(n\\,'+frame.index+')','-frames:v','1','-fps_mode','passthrough'];
    }
    if(!range) throw failure('Set In and Out first.');
    const {startSec,endSec}=interval(m,range.startSec,range.endSec);
    const duration=endSec-startSec;
    if(duration>(kind==='gif'?15:kind==='mp4'?120:7200)+1e-6)
        throw failure('Selection too long. GIF up to 15 s, MP4 up to 120 s.');
    const start=origin+startSec,end=origin+endSec;
    const af=audio?'[0:'+audio.index+']atrim=start='+start+':end='+end+',asetpts=PTS-('+start+')/TB,aresample=48000:async=1:first_pts=0,apad,atrim=duration='+duration+'[a]':'';
    if(kind==='wav') {
        if(!audio) throw failure('Select an audio track first.');
        return ['-filter_complex',af,'-map','[a]','-c:a','pcm_s16le'];
    }
    const vf='[0:'+video.index+']trim=start='+start+':end='+end+',setpts=PTS-STARTPTS';
    if(kind==='gif') return ['-filter_complex',vf+",fps=12:round=up,scale=w='min(720,iw)':h=-1:flags=lanczos,split[x][y];[x]palettegen[p];[y][p]paletteuse[v]",
        '-map','[v]','-loop','0','-an'];
    if(kind!=='mp4') throw failure('INVALID_FORMAT');
    return ['-filter_complex',vf+',pad=ceil(iw/2)*2:ceil(ih/2)*2[v]'+(af?';'+af:''),
        '-map','[v]',...(af?['-map','[a]','-c:a','aac']:['-an']),'-c:v','libx264','-preset','fast',
        '-threads','2','-crf','18','-pix_fmt','yuv420p','-fps_mode','passthrough','-t',String(duration),'-movflags','+faststart'];
}

async function exportFile(engine,link,kind,range,destination,signal) {
    link.guard();
    const m=engine.material;
    const args=encodeArgs(m,kind,link.choice.cursor,range);
    if(path.extname(destination).toLowerCase()!=='.'+kind) throw failure('Use the suggested file extension.');
    const stage=await fs.mkdtemp(path.join(path.dirname(destination),'.tonfeld-'));
    const output=path.join(stage,'result.'+kind);
    try {
        await run('ffmpeg',['-v','error','-nostdin','-n','-protocol_whitelist','file,pipe,fd','-copyts','-i',m.file,
            '-filter_complex_threads','2',...args,output],{signal,timeout:600000});
        const data=await probe(output,{signal});
        if(!data.streams.some(s=>s.codec_type===(kind==='wav'?'audio':'video'))) throw failure('EMPTY_OUTPUT');
        if(kind!=='png' && !(Math.abs(Number(data.format.duration)-(range.endSec-range.startSec))<0.15))
            throw failure('Unexpected output duration.');
        if(kind==='mp4' && !!m.audio!==data.streams.some(s=>s.codec_type==='audio')) throw failure('AUDIO_MISMATCH');
        await engine.validateSource(true,signal);
        link.guard(); signal.throwIfAborted();
        // Atomic no-clobber publication, even if a different file appeared during encoding.
        await fs.link(output,destination);
    } finally { await fs.rm(stage,{recursive:true,force:true}); }
}
module.exports={readRange,prepare,saveReview,frameAt,interval,exportFile,encodeArgs};
