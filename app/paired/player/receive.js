'use strict';
const path=require('node:path');
const {dialog}=require('electron');
const {StudioSession}=require('./src/studio-prototype/session');
async function review(w,file,m,signal,window){
    const same=w.store.data.sessions.find(x=>x.browserRequest===m.request);
    const rev=w.revision;
    w.check(rev);
    if(same&&(same.source?.revision!==m.hash||same.source.file!==file))throw Error('SOURCE_CHANGED');
    if(same?.id===w.record.id&&w.material?.revision===m.hash)return true;
    if(w.record.source||w.record.collectionLocation||w.record.comparison||w.record.notes?.length){
        const answer=await dialog.showMessageBox(window,{type:'question',buttons:['Cancel','Open review'],defaultId:0,
            cancelId:0,message:'Switch STUDIO review?',detail:'The current review will be saved. No files will be sent to Framewright.'});
        if(answer.response!==1)throw Error('CANCELLED');
    }
    signal.throwIfAborted();w.check(rev);
    if(same){
        const state=await w.selectSession({id:same.id,expectedRevision:rev});
        if(!state||w.material?.revision!==m.hash)throw Error('SOURCE_CHANGED');
        return true;
    }
    if(w.store.data.sessions.length>=50)throw Error('SESSION_LIMIT');
    await w.exclusive(async()=>{
        w.flushPreview();
        const root=path.dirname(file);
        const engine=new StudioSession({root,output:path.join(w.directory,'exports'),
            inspectMedia:w.options.inspectMedia,render:w.options.render});
        engine.allowedFile=file;
        const resolve=engine.resolve.bind(engine);
        engine.resolve=async input=>{
            const real=await resolve(input);
            if(real!==file)throw Error('OUTSIDE_ROOT');
            return real;
        };
        w.pendingMediaEngine=engine;
        try{
            await engine.open(file,{signal});
            signal.throwIfAborted();
            if(engine.material.revision!==m.hash)throw Error('SOURCE_CHANGED');
            const data=structuredClone(w.store.data);
            const record=w.store.newSession(('Browser · '+m.name).slice(0,120),root);
            record.scope='file';
            record.browserRequest=m.request;
            record.source={file,revision:m.hash,summary:engine.state().material};
            record.versions.push({...record.source,recordedAt:new Date().toISOString()});
            record.position=engine.position;
            engine.id=record.id;
            data.sessions.push(record);
            data.generation++;
            data.activeId=record.id;
            w.store.save(data);
            w.engine=engine;w.saveError=null;w.collectionImage=null;w.playerRuntime=null;
        }catch(e){
            if(w.material?.video)await w.engine.present(w.position?.frameIndex||0,{load:true}).catch(()=>{});
            else await w.options.clear?.();
            throw e;
        }finally{w.pendingMediaEngine=null}
    });
    return false;
}
module.exports={review};
