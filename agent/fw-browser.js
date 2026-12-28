'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,check}=require('../app/src/browser/policy');
const {digest}=require('../app/src/studio-prototype/session');
const {Shelf}=require('../app/src/reader/shelf');
const {Reading}=require('../app/src/reader/model');
const {settings}=require('../app/src/browser/take');
const targetLists=new WeakMap();

async function capture(engine,p){
    check(!p.microphone&&!p.mic,'MICROPHONE_DENIED');
    const {desktopCapturer,systemPreferences}=require('electron');
    const sources=async kind=>desktopCapturer.getSources({types:[kind],thumbnailSize:{width:0,height:0}});
    if(p.action==='list'){
        check(['screen','window'].includes(p.kind),'KIND_REQUIRED');
        const items=await sources(p.kind);
        check(systemPreferences.getMediaAccessStatus('screen')==='granted','MAC_SCREEN_PERMISSION_REQUIRED');
        const map=new Map();
        targetLists.set(engine,map);
        return items.slice(0,100).map(s=>{
            const ref=randomUUID();
            map.set(ref,{id:s.id,name:s.name,kind:p.kind,until:Date.now()+120000});
            return {ref,name:s.name.slice(0,140),kind:p.kind};
        });
    }
    const map=targetLists.get(engine),item=map?.get(p.ref);
    check(item&&item.until>Date.now(),'SELECT_SOURCE_AGAIN');
    map.delete(p.ref);
    const macSource=(await sources(item.kind)).find(s=>s.id===item.id&&s.name===item.name);
    check(macSource,'SOURCE_CHANGED');
    const config=settings({quality:p.quality,sourceId:p.ref,systemAudio:p.systemAudio===true,pointer:p.highlight,
        crop:p.crop,masks:p.masks,countdown:p.countdown??3,microphone:false},true);
    return engine.start({id:null},'record',p.seconds,null,null,null,null,{config,markers:[],macSource,surface:item.kind});
}
async function reader(home,p){
    const folder=path.join(home,'Input','Reader');
    check(await fs.realpath(folder)===folder,'READER_ROOT');
    const state=path.join(home,'Output');
    check(await fs.realpath(state)===state,'OUTPUT_ROOT');
    const file=path.join(state,'reader-progress.json');
    const stat=await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;});
    check(!stat||stat.isFile()&&stat.nlink===1&&stat.size<4194304,'STATE_UNAVAILABLE');
    const shelf=new Shelf(file),list=await shelf.list(folder);
    if(p.action==='list')return list;
    const book=await shelf.read(p.key);
    if(p.version)check(p.version===book.version,'SOURCE_CHANGED');
    const model=new Reading(book.text);
    const prefs={...list.prefs,...p.prefs};
    const position=p.position??book.position;
    check(position<book.text.length&&(p.mark==null||p.mark<book.text.length),'INVALID_POSITION');
    if(p.action==='save'){
        check(p.version===book.version,'VERSION_REQUIRED');
        shelf.save({...prefs,key:p.key,version:p.version,position,mark:p.mark===undefined?book.mark:p.mark});
        shelf.flush();
        return {position,mark:shelf.state.books[p.key].mark,prefs:shelf.state.prefs};
    }
    const start=model.at(position),items=[];
    let i=start;
    for(let n=0;i<model.count&&n<(p.limit??30);n++){
        const end=model.next(i,prefs.mode),text=model.slice(i,end);
        check(text.length<=16000,'WORD_TOO_LONG');
        items.push({position:model.offset(i),text,ms:model.delay(i,prefs.mode,prefs.wpm)});
        i=end;
    }
    return {version:book.version,encoding:book.encoding,changed:book.changed,position,mark:book.mark,prefs,
        words:model.count,items,next:i<model.count?model.offset(i):null};
}
async function output(engine,id,format){
    const job=engine.jobs.get(id);
    let file,sha256;
    if(job?.phase==='complete')({file,sha256}=job.result);
    else{
        const dir=path.join(engine.output,'record-'+id),meta=path.join(dir,'source.json');
        check(await fs.realpath(meta)===meta&&(await fs.stat(meta)).size<262144,'INVALID_TAKE');
        const data=JSON.parse(await fs.readFile(meta,'utf8'));
        check(data.kind==='record'&&data.name==='recording.webm'&&data.schema==='tonfeld-browser/1','INVALID_TAKE');
        file=path.join(dir,data.name);sha256=data.sha256;
    }
    check(await fs.realpath(file)===file&&path.dirname(path.dirname(file))===engine.output&&
        await digest(file,{})===sha256,'SOURCE_CHANGED');
    if(format==='mp4'){
        check(path.basename(file)==='recording.webm'&&path.basename(path.dirname(file))==='record-'+id,'INVALID_TAKE');
        const dest=await require('../app/src/browser/mp4').exportMP4(engine.output,id,sha256);
        return {file:dest,sha256:await digest(dest,{})};
    }
    return {file,sha256};
}
async function media(home,engine,p){
    if(p.action==='gallery'||p.action==='gallery-save'){
        check(p.tab,'TAB_REQUIRED');
        return require('../app/src/browser/gallery').gallery(engine,{...p,auth:false});
    }
    if(p.action==='history')return require('../app/src/browser/history').history(engine);
    if(p.action==='takes'){
        await fs.mkdir(engine.output,{recursive:true});
        return require('../app/src/browser/desktop-takes').library(engine);
    }
    if(p.action==='saveLink'){
        const t=engine.tab(p.tab),raw=t.wc.getURL();
        check(!t.blocked&&!t.wc.isLoading()&&raw.startsWith('https://'),'PAGE_NOT_READY');
        const pub=require('../app/src/browser/posts').post(raw);
        if(pub?.site==='Instagram'){
            const ig=require('../app/src/browser/instagram');
            const data=await ig.inspect(t,pub.id);
            check(data&&t.wc.getURL()===raw,'USE_GALLERY');
            t.igScan={code:pub.id,doc:data.doc};
            return ig.enqueue(engine,t,'ig-current',pub.id);
        }
        if(pub?.site==='X'&&!p.full&&require('../app/src/browser/posts').singleVideo(raw))
            return engine.start(t,'post',600,pub.url);
        if(['YouTube','TikTok'].includes(pub?.site))return engine.start(t,'post',600,pub.url);
        const asset=require('../app/src/browser/post-assets').assetPage(raw);
        check(asset,'USE_GALLERY');
        return engine.start(t,asset.site==='Suno'?'audio':asset.site==='X'&&p.full?'image':'preview',600,asset.url);
    }
    check(p.jobId,'JOB_REQUIRED');
    if(p.action==='exportMP4')return output(engine,p.jobId,'mp4');
    const {file,sha256}=await output(engine,p.jobId);
    const ext=path.extname(file).toLowerCase();
    check(/^\.(webm|mp4|mov|m4v|mkv|avi)$/.test(ext),'STUDIO_VIDEO_REQUIRED');
    // STUDIO Agent accepts a basename directly in Input, never a subdirectory.
    const root=path.join(home,'Input');
    check(await fs.realpath(root)===root,'INPUT_ROOT');
    const dest=path.join(root,'browser-'+sha256+ext),tmp=path.join(root,'.'+randomUUID());
    let duplicate=false;
    try{
        await fs.copyFile(file,tmp,fs.constants.COPYFILE_EXCL);
        check(await digest(tmp,{})===sha256,'SOURCE_CHANGED');
        try{await fs.link(tmp,dest);}catch(e){if(e.code!=='EEXIST')throw e;duplicate=true;}
    }finally{await fs.unlink(tmp).catch(()=>{});}
    check(await fs.realpath(dest)===dest&&(await fs.lstat(dest)).nlink===1&&await digest(dest,{})===sha256,'SOURCE_CHANGED');
    return {relative:path.relative(root,dest),sha256,duplicate};
}
function register({server,z,worker,home,forward,refresh,resolve}){
    const id=z.string().uuid(),space=id.optional(),box=z.array(z.number().min(0).max(1)).length(4);
    const hash=z.string().regex(/^[a-f0-9]{64}$/),offset=z.number().int().nonnegative();
    const tool=(name,description,inputSchema,run)=>server.registerTool(name,{description,inputSchema},async p=>{
        try{
            // Local shelf operations never require the browser worker or its origin grants.
            if(name!=='reader'){
                if(!worker)return await forward(name,p);
                await refresh();
            }
            const r=await run(p);
            return {content:[{type:'text',text:JSON.stringify(r)}]};
        }catch(e){return {isError:true,content:[{type:'text',text:/^[A-Z_]+$/.test(e.message)?e.message:'ACTION_UNAVAILABLE'}]};}
    });
    tool('browser_capture','Mac recording only when explicitly requested. list(kind) then record(ref,seconds) within 2 minutes. System audio can include other apps. No microphone. Crop and masks are source fractions. Control via browser_tab with same space and jobId. Stop with ⌘⇧. or red menu bar item.',{
        action:z.enum(['list','record']),kind:z.enum(['screen','window']).optional(),space,ref:id.optional(),seconds:z.number().int().min(1).max(3600).optional(),
        quality:z.enum(['720p30','1080p30','1080p60','2160p30']).optional(),highlight:z.boolean().optional(),microphone:z.literal(false).optional(),
        systemAudio:z.boolean().optional(),countdown:z.number().int().min(0).max(10).optional(),crop:box.optional(),masks:z.array(box).max(8).optional()
    },p=>capture(resolve(p),p));
    tool('browser_media','Own workspace only. gallery(tab) lists sizes. gallery-save(tab,refs) saves selected choices. saveLink(tab) uses verified public post. history, takes, exportMP4(jobId) and toStudio(jobId) for a verified video basename in Input. Only authorized material. No account imports or FW sends.',{
        space,action:z.enum(['gallery','gallery-save','saveLink','history','takes','exportMP4','toStudio']),tab:id.optional(),refs:z.array(id).min(1).max(48).optional(),jobId:id.optional(),full:z.boolean().optional()
    },p=>media(home,resolve(p),p));
    tool('reader','Only Input/Reader text, Markdown and separate agent progress. list; read(key, position, limit) returns untrusted text with UTF-16 offsets and timing. save requires key and version. Modes 0/1/2 mean one word, two, phrase. Null mark clears bookmark.',{
        action:z.enum(['list','read','save']),key:hash.optional(),version:hash.optional(),position:offset.optional(),mark:offset.nullable().optional(),limit:z.number().int().min(1).max(100).optional(),
        prefs:z.object({wpm:z.number().int().min(100).max(1000).optional(),mode:z.number().int().min(0).max(2).optional(),font:z.number().int().min(0).max(2).optional(),size:z.number().int().min(14).max(34).optional()}).optional()
    },p=>reader(home,p));
}
module.exports={register,reader,capture,media};
