const path=require('node:path');
const fs=require('node:fs/promises');
const {StudioSession,failure}=require('../studio-prototype/session');
const {fromURL,fromManifest,verifyFile,saveCopy}=require('./delivery');

function copyFields(d) {
    return d.publication?.[d.files[d.selected].platform] || {};
}
function platformLabel(d,platform) {
    return ({youtube:d.shorts?'YouTube Shorts':'YouTube',tiktok:'TikTok',course:'Course'})[platform] || platform;
}
function publicDelivery(record) {
    const d=record.delivery;
    if(!d || !record.source || record.source.file!==d.files[d.selected]?.file || record.source.revision!==d.files[d.selected].sha) return null;
    const variants=d.files.flatMap((f,index)=>f.role==='video'?[{index,label:platformLabel(d,f.platform)}]:[]);
    return {variants,heading:platformLabel(d,d.files[d.selected].platform)+' · '+d.title,title:d.title,revision:d.revision,state:d.state,selected:d.selected,
        counts:Object.fromEntries(Object.entries(copyFields(d)).map(([k,v])=>[k,Array.from(v).length])),
        files:d.files.map(({name,role,platform,bytes})=>({name,role,platform,bytes}))};
}
async function openDelivery(w,request,revision=w.revision) {
    w.check(revision);
    await w.exclusive(async()=>{
        const d=Object.hasOwn(request,'manifest')?await fromManifest(request.manifest)
            :Object.hasOwn(request,'url')?await fromURL(request.url,w.directory):w.record.delivery;
        if(!d)throw failure('NO_DELIVERY');
        const sessions=w.store.data.sessions;
        const pinned=sessions.find(s=>s.delivery?.id===d.id);
        if(pinned && JSON.stringify(pinned.delivery.files)!==JSON.stringify(d.files))throw failure('DELIVERY_CHANGED');
        const selected=request.index ?? (w.record.delivery?.id===d.id ? w.record.delivery.selected : d.files.findIndex(f=>f.role==='video'));
        const item=d.files[selected];
        if(item?.role!=='video')throw failure('UNKNOWN_VARIANT');
        const file=await verifyFile(d,selected);
        const existing=sessions.find(s=>s.delivery?.id===d.id && s.delivery.selected===selected && publicDelivery(s));
        if(existing?.id===w.record.id && w.material?.revision===item.sha && !w.engine.sourceError)return;
        if(!existing && sessions.length>=50)throw failure('SESSION_LIMIT');
        w.flushPreview();
        const data=structuredClone(w.store.data);
        const record=existing?data.sessions.find(s=>s.id===existing.id):w.store.newSession(
            [d.title,d.revision,platformLabel(d,item.platform)].filter(Boolean).join(' · ').slice(0,120),path.dirname(file));
        const candidate=new StudioSession({root:path.dirname(file),output:require('./jobs.cjs').location(w.directory),
            inspectMedia:w.options.inspectMedia,render:w.options.render});
        candidate.id=record.id;
        candidate.allowedFile=file;
        const resolve=candidate.resolve.bind(candidate);
        candidate.resolve=async input=>{
            const real=await resolve(input);
            if(real!==file)throw failure('OUTSIDE_ROOT');
            return real;
        };
        w.pendingMediaEngine=candidate;
        try {
            await candidate.open(file);
            if(candidate.material.revision!==item.sha)throw failure('SOURCE_CHANGED');
            const time=record.position?.actualTime ?? record.position?.timeSec;
            if(time>0)await candidate.seek({timeSec:Math.min(time,candidate.material.duration-1e-6),expectedRevision:candidate.revision});
            if(!existing) {
                record.scope='file';
                record.delivery={...d,selected};
                record.source={file,revision:item.sha,summary:candidate.state().material};
                record.versions.push({...record.source,recordedAt:new Date().toISOString()});
                data.sessions.push(record);
            }
            record.position=candidate.position;
            data.activeId=record.id;data.generation++;
            w.store.save(data);
            w.engine=candidate;w.collectionImage=null;
        } catch(error) {
            w.pendingMediaEngine=null;
            if(w.material && w.options.render)await w.engine.present(w.position?.frameIndex||0,{load:true}).catch(()=>{});
            throw error;
        } finally {w.pendingMediaEngine=null;}
    });
    return w.state();
}
async function deliveryCommand(w,action,data,owner) {
    const {dialog,shell,clipboard,app}=require('electron');
    const revision=data.expectedRevision;
    w.check(revision);
    if(action==='delivery-choose'){
        const r=await dialog.showOpenDialog(owner,{title:'Open Framewright delivery manifest',properties:['openFile'],filters:[{name:'Manifest',extensions:['json']}]});
        if(!r.canceled)return openDelivery(w,{manifest:r.filePaths[0]},revision);
        return null;
    }
    if(action==='delivery-url')return openDelivery(w,{url:data.url},revision);
    if(!publicDelivery(w.record))throw failure('NO_DELIVERY');
    if(action==='delivery-switch')return openDelivery(w,{index:data.index},revision);
    const d=w.record.delivery;
    if(data.sessionId && data.sessionId!==w.record.id)throw failure('STALE_DELIVERY');
    const fields=copyFields(d);
    if(action==='delivery-copy'){
        if(typeof data.field!=='string' || !Object.hasOwn(fields,data.field))throw failure('NOT_PROVIDED');
        clipboard.writeText(fields[data.field]);
        return true;
    }
    const saveOptions=name=>({defaultPath:path.join(app.getPath('downloads'),name),
        title:'Save a new copy',buttonLabel:'Save Copy',showsTagField:false});
    if(action==='delivery-text'){
        if(!Object.keys(fields).length)throw failure('NOT_PROVIDED');
        const name=path.parse(d.files[d.selected].name).name+'-publication.txt';
        const r=await dialog.showSaveDialog(owner,saveOptions(name));
        if(r.canceled)return false;
        w.check(revision);
        const text=Object.entries(fields).map(([k,v])=>k.replaceAll('_',' ').toUpperCase()+'\n'+v).join('\n\n');
        await fs.writeFile(r.filePath,text+'\n',{flag:'wx',mode:0o600});
        return true;
    }
    const index=data.index;
    if(!Number.isInteger(index) || !d.files[index])throw failure('UNKNOWN_ATTACHMENT');
    const file=await verifyFile(d,index);
    w.check(revision);
    if(action==='delivery-reveal'){shell.showItemInFolder(file);return true;}
    if(action==='delivery-captions'){
        if(d.files[index].role!=='subtitles' || (await fs.stat(file)).size>4*1024*1024)throw failure('BAD_SUBTITLES');
        return fs.readFile(file,'utf8');
    }
    if(action==='delivery-save'){
        const r=await dialog.showSaveDialog(owner,saveOptions(d.files[index].name));
        if(!r.canceled){w.check(revision);await saveCopy(d,index,r.filePath);return true;}
        return false;
    }
    throw failure('UNKNOWN_COMMAND');
}
module.exports={openDelivery,publicDelivery,deliveryCommand};
