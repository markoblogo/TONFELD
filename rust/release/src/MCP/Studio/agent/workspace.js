'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {StudioWorkspace}=require('../app/src/studio/workspace');
const {failure,inside,digest}=require('../app/src/studio-prototype/session');
const {probe,run,inspectMedia}=require('../app/src/studio-prototype/media');
const {framewright}=require('../app/src/studio/framewright');

const formats=['-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,gif,png_pipe,jpeg_pipe,image2'];
const assert=(ok,code='INVALID_REQUEST')=>{if(!ok)throw failure(code);};
const required=(p,...keys)=>keys.forEach(k=>assert(p[k]!==undefined));
async function safeFile(file) {
    const stat=await fs.lstat(file);
    assert(stat.isFile() && stat.nlink===1 && await fs.realpath(file)===file,'INVALID_FILE');
    return stat;
}
async function projects(home) {
    const file=path.join(home,'projects.json');
    try {
        const stat=await safeFile(file);
        assert(stat.size<=65536 && stat.uid===process.getuid() && !(stat.mode&0o022),'INVALID_ALLOWLIST');
        const entries=JSON.parse(await fs.readFile(file,'utf8'));
        assert(entries && typeof entries==='object' && !Array.isArray(entries),'INVALID_ALLOWLIST');
        for(const [alias,value] of Object.entries(entries)){
            assert(/^[a-zA-Z0-9_-]{1,60}$/.test(alias) && typeof value==='string' && path.isAbsolute(value)
                && value===path.normalize(value) && path.extname(value)==='.json','INVALID_ALLOWLIST');
        }
        return entries;
    } catch(e){if(e.code==='ENOENT')return {};throw e;}
}
async function grant(home,alias) {
    const allowed=await projects(home);
    assert(typeof alias==='string' && Object.hasOwn(allowed,alias),'PROJECT_NOT_ALLOWED');
    await safeFile(allowed[alias]);
    return allowed[alias];
}
async function checkedSource(root,file){
    assert(inside(root,file),'OUTSIDE_ROOT');
    await safeFile(file);
}
function bridge(home,p,job){
    return async(action,project,subject,packet)=>{
        const list=await projects(home);
        const alias=p.project ?? Object.keys(list).find(k=>list[k]===project);
        assert(await grant(home,alias)===project,'PROJECT_NOT_ALLOWED');
        if(action==='exchange'){
            assert(p.group==='send' && p.packetSha256===await digest(packet),'PACKET_CHANGED');
            job.controller.signal.throwIfAborted();
            job.phase='committing';
        } else if(action==='inspect'){
            const status=await framewright('status',project);
            const row=status.sources.find(s=>s.subject===subject);
            assert(row,'UNKNOWN_SUBJECT');
            await checkedSource(path.dirname(project),row.file);
        }
        const data=await framewright(action,project,subject,packet);
        if(action==='inspect'){
            await checkedSource(path.dirname(project),data.file);
            const expected=p.group==='ab'?(subject===p.aSubject?p.sha256A:p.sha256B):p.sha256;
            assert(expected===data.sha256,'FRAMEWRIGHT_SOURCE_CHANGED');
        }
        return data;
    };
}
// Decode the requested frame and compare its actual PTS, without using a window.
async function decode({material,frame,image},signal){
    await safeFile(material.file);
    const args=['-v','error','-xerror','-nostdin','-protocol_whitelist','file,pipe,fd',...formats,
        '-threads','2','-copyts','-i',material.file];
    if(!image)args.push('-map','0:'+material.video.index,'-vf','select=eq(n\\,'+frame.index+')');
    const text=await run('ffmpeg',[...args,'-frames:v','1','-fps_mode','passthrough',
        '-enc_time_base','demux','-an','-f','framecrc','-'],{signal});
    const row=text.split('\n').find(line=>line.startsWith('0,'));
    assert(row,'FRAME_MISMATCH');
    if(image)return {image:true};
    const pts=Number(row.split(',')[2]);
    const tb=/#tb 0: (\d+)\/(\d+)/.exec(text);
    assert(tb && Number.isSafeInteger(pts),'FRAME_MISMATCH');
    const [n,d]=material.video.timeBase.split('/').map(BigInt);
    assert(BigInt(pts)*BigInt(tb[1])*d===BigInt(frame.pts)*n*BigInt(tb[2]),'FRAME_MISMATCH');
    return {actualTime:pts*Number(tb[1])/Number(tb[2])-material.origin};
}
async function authorize(home,record,input){
    assert(record,'UNKNOWN_SESSION');
    const project=record.binding?.project;
    if(project){
        const list=await projects(home);
        assert(Object.values(list).includes(project),'PROJECT_NOT_ALLOWED');
        await safeFile(project);
    }
    const root=project?path.dirname(project):input;
    const files=[record.source?.file,record.collectionLocation?.path,...Object.values(record.comparison?.sources||{}).map(v=>v.file)];
    for(const file of files.filter(Boolean))await checkedSource(root,file);
}
function snapshot(w) {
    const s=w.state(), pair=s.comparison;
    return {sessionId:s.sessionId,revision:s.revision,title:s.title,sessions:s.sessions,material:s.material,
        position:s.position || w.record.position,range:s.range,noteCount:s.notes.length,binding:s.binding,
        comparison:pair && {side:pair.activeSide,mapping:pair.mapping,commonTimeSec:pair.commonTimeSec,
            reviewingNoteId:pair.reviewingNoteId,checks:pair.verifications.map(v=>({id:v.id,noteId:v.noteId,result:v.result,stale:v.stale}))},
        lastJob:s.job && {phase:s.job.phase,kind:s.job.kind,directory:s.job.directory,packetSha256:s.job.manifestSha256}};
}
async function finish(w,job,start){
    const signal=job.controller.signal;
    const cancel=()=>{if(w.engine.job?.phase!=='committing')w.engine.job?.controller.abort();};
    const tick=setInterval(()=>{job.phase=w.engine.job.phase;job.progress=w.engine.job.progress;},100);
    signal.addEventListener('abort',cancel,{once:true});
    try{
        const result=await w.waitForJob(start.jobId);
        assert(result.phase==='complete',result.error?.code || 'EXPORT_FAILED');
        assert(!w.saveError,'SAVE_FAILED');
        return {directory:result.directory,packetSha256:result.manifestSha256,
            images:result.receipt.files?.map(f=>f.path),reused:result.metrics?.reused};
    }finally{clearInterval(tick);signal.removeEventListener('abort',cancel);}
}
async function collect(w,p,job,input){
    const signal=job.controller.signal;
    switch(p.action){
    case 'scan': {
        const stop=()=>w.cancelCollectionScan();
        signal.addEventListener('abort',stop,{once:true});
        try {await w.chooseCollection(input,p.expectedRevision);}
        finally {signal.removeEventListener('abort',stop);}
        break;
    }
    case 'open': await w.openCollection(p);break;
    case 'labels':required(p,'labels','sourceId');w.setCollectionLabels(p);break;
    case 'mark':await w.markCollection(p);break;
    case 'add':await w.addCollectionChoice(p);break;
    case 'remove':w.removeCollectionChoice(p);break;
    case 'inspect':return finish(w,job,w.inspectCollection(p));
    case 'export':{
        const out=await w.exportCollection(p);
        return {file:out.file,sha256:out.sha256,packetId:out.packet.packetId,reused:out.reused};
    }
    case 'preview':{
        const pin=w.record.collectionLocation;
        assert(pin && w.collectionState()?.preview,'COLLECTION_PREVIEW_REQUIRED');
        const file=path.join(w.directory,'exports','preview-'+pin.sha256+'-'+(w.position?.frameIndex||0)+'.png');
        await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});
        const tmp=file+'.'+job.id+'.png';
        const args=['-v','error','-nostdin','-n','-protocol_whitelist','file,pipe,fd',...formats,'-threads','2','-i',pin.path];
        if(pin.kind==='video')args.push('-map','0:'+w.material.video.index,'-vf','select=eq(n\\,'+w.position.frameIndex+')');
        try {
            await run('ffmpeg',[...args,'-frames:v','1','-threads','2',tmp],{signal});
            await require('../app/src/studio/collection').validateLocation(pin);
            const sha256=await digest(tmp);
            try {await fs.link(tmp,file);} catch(e){
                if(e.code!=='EEXIST')throw e;
                await safeFile(file);assert(await digest(file)===sha256,'OUTPUT_CHANGED');
            }
            return {file,sha256,images:[path.basename(file)]};
        } finally {await fs.rm(tmp,{force:true});}
    }
    case 'filter':break;
    default:throw failure('UNKNOWN_ACTION');
    }
    const state=w.collectionState();
    assert(state,'COLLECTION_REQUIRED');
    const groups=w.queryCollection(p.action==='filter'?p:{});
    const offset=p.offset||0;
    return {groups:groups.slice(offset,offset+50),total:groups.length,skipped:state.skipped,
        preview:state.preview,draft:state.draft,selections:state.selections};
}
async function perform(w,p,job,agent,home){
    const {action,group,expectedRevision}=p;
    const signal=job.controller.signal;
    if(group==='session' && action==='state')return;
    assert(w.record.id===p.sessionId && w.revision===expectedRevision,'SESSION_CONFLICT');
    if(group==='session'){
        if(action==='new')return void await w.createSession(p);
        if(action==='rename')return void w.renameSession(p);
        if(action==='select'){
            await authorize(home,w.store.data.sessions.find(s=>s.id===p.id),agent.input);
            const state=await w.selectSession(p);
            assert(!state.sourceError,state.sourceError);return;
        }
        if(action==='open'){
            required(p,'file','sha256');
            assert(!w.record.binding && !w.record.collectionLocation,'NEW_SESSION_REQUIRED');
            const file=await agent.source(p.file);
            assert(await digest(file,{signal})===p.sha256,'SOURCE_CHANGED');
            if(!w.root)await w.grantRoot(agent.input);
            assert(w.root===agent.input,'OUTSIDE_ROOT');
            await w.open(file);return;
        }
    }
    if(group==='fw'){
        if(action==='projects')return {projects:Object.keys(await projects(home))};
        const project=await grant(home,p.project);
        if(action==='sources'){
            const view=await w.framewright('status',project);
            return {sources:view.sources.map(({subject,name,bytes,sha256})=>({subject,name,bytes,sha256}))};
        }
        required(p,'subject','sha256');
        assert(!w.record.source && !w.record.collectionLocation,'NEW_SESSION_REQUIRED');
        await w.framewright('inspect',project,p.subject);
        await w.bindFramewright(project);
        await w.importFramewright({...p,expectedRevision:w.revision});return;
    }
    if(group==='collection' && !['mark','add','inspect','preview'].includes(action))return collect(w,p,job,agent.input);
    if(group==='note' && ['list','get'].includes(action)){
        if(w.record.binding)await authorize(home,w.record,agent.input);
        const notes=w.state().notes;
        if(action==='get'){
            const note=notes.find(n=>n.id===p.id);assert(note,'UNKNOWN_NOTE');return {note};
        }
        const offset=p.offset||0;
        return {notes:notes.slice(offset,offset+25).map(({history,...note})=>({...note,edits:history.length})),total:notes.length};
    }
    await authorize(home,w.record,agent.input);
    const state=await w.restore();
    assert(!state.sourceError,state.sourceError);
    signal.throwIfAborted();
    if(group==='collection')return collect(w,p,job,agent.input);
    assert(w.material,'NO_MATERIAL');
    if(group==='session'){
        if(action==='range')w.setRange(p);
        else if(action==='seek'){
            assert((p.frameIndex===undefined)!==(p.timeSec===undefined));
            await w.seek(p);
        }
        return;
    }
    if(group==='note'){
        if(action==='add'){
            required(p,'text');await w.addNote(p);return {note:w.record.notes.at(-1)};
        }
        if(action==='update'){
            assert(p.text || p.status || p.category);
            assert(w.record.notes.some(n=>n.id===p.id && n.materialRevision===w.material.revision),'NOTE_VERSION_MISMATCH');
            w.updateNote(p);return {note:w.record.notes.find(n=>n.id===p.id)};
        }
        await w.jumpNote(p);return;
    }
    if(group==='ab'){
        switch(action){
        case 'create':
            required(p,'aSubject','bSubject','sha256A','sha256B');
            assert(w.record.binding?.subject===p.aSubject && w.material.revision===p.sha256A,'A_PIN_REQUIRED');
            await w.configureComparison(p);break;
        case 'mapping':w.setComparisonMapping(p);break;
        case 'switch':await w.switchComparison(p);break;
        case 'jump':await w.jumpComparisonNote({...p,id:p.noteId});break;
        case 'verify':await w.verifyComparisonNote({...p,actor:'TONFELD Agent'});break;
        case 'check':await w.checkComparisonSources();return {errors:w.comparisonErrors||{},verifications:w.comparisonState()?.verifications};
        }
        return;
    }
    if(group==='review'){
        if(action==='prepare')return w.exportFramewright({...p,prepareOnly:true});
        if(action==='inspect')return finish(w,job,w.beginInspection({...p,expectedMaterialRevision:w.material.revision}));
        return finish(w,job,w.beginExport(p));
    }
    if(group==='send'){
        assert(await grant(home,p.project)===w.record.binding?.project,'PROJECT_NOT_ALLOWED');
        return p.kind==='inspection'?w.exchangeInspection(p):w.exportFramewright(p);
    }
    throw failure('UNKNOWN_ACTION');
}

async function dispatch(agent,job,p){
    const home=path.dirname(agent.input);
    const directory=path.join(agent.output,'Studio');
    const signal=job.controller.signal;
    job.phase='workspace';
    await fs.mkdir(directory,{recursive:true,mode:0o700});
    assert(await fs.realpath(directory)===directory,'INVALID_DIRECTORY');
    for(const name of ['exports','packets','library.json','library.json.bak']){
        const file=path.join(directory,name);
        try{assert(!(await fs.lstat(file)).isSymbolicLink(),'INVALID_OUTPUT');}
        catch(e){if(e.code!=='ENOENT')throw e;}
    }
    const w=await StudioWorkspace.load({directory,root:agent.input,flatCollection:true,
        inspectMedia:async file=>{
            const data=await inspectMedia(file,{signal,inputArgs:formats});
            if(p.action==='open' && p.group==='session')assert(await digest(file,{signal})===p.sha256,'SOURCE_CHANGED');
            return data;
        },
        collectionProbe:(file,opts)=>probe(file,{...opts,inputArgs:formats}),
        render:request=>decode(request,signal),framewright:bridge(home,p,job)});
    try {
        signal.throwIfAborted();
        const extra=await perform(w,p,job,agent,home);
        if(extra?.images){
            const files=new Map();
            for(const name of extra.images){
                const file=extra.file || path.join(extra.directory,name);
                const sha256=extra.sha256 || w.record.job.receipt.files.find(f=>f.path===name).sha256;
                files.set(name,{file,sha256});
            }
            job.artifacts=files;
        }
        return {...snapshot(w),...extra};
    }finally{await w.close();}
}
module.exports={dispatch};
