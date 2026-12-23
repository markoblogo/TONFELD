'use strict';
const effects=require('./audio_fx.cjs');
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const {spawn}=require('node:child_process');
const {randomUUID,createHash}=require('node:crypto');
const path=require('node:path');
const {pipeline}=require('node:stream/promises');
const formats={wav:'wav',flac:'flac',mp3:'mp3',m4a:'mov',aac:'aac',ogg:'ogg',opus:'ogg',aiff:'aiff',aif:'aiff'};
const codecs={wav:'pcm_s16le',flac:'flac',mp3:'libmp3lame',m4a:'aac'};
const limit=48000*3600*6;
function check(ok,code='INVALID_AUDIO_PROJECT'){
    if(!ok)throw Object.assign(Error(code),{code});
}
const integer=x=>Number.isSafeInteger(x)&&x>=0&&x<=limit;
const versionId=/^\d{13}-[a-f0-9-]{36}$/;
const draftId=/^draft-[a-f0-9-]{36}-\d{13}$/;
const digest=/^[a-f0-9]{64}$/;
async function openFile(file){
    const fd=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{check((await fd.stat()).isFile(),'INVALID_SOURCE');return fd;}
    catch(e){await fd.close();throw e;}
}
async function publish(tmp,dest){
    try{await fs.link(tmp,dest);}
    catch(e){
        if(!['ENOTSUP','EPERM','EOPNOTSUPP','ENOSYS'].includes(e.code))throw e;
        await fs.copyFile(tmp,dest,constants.COPYFILE_EXCL);
    }
}
async function hash(file,signal){
    const fd=await openFile(file);
    const h=createHash('sha256');
    try{for await(const chunk of fd.createReadStream({autoClose:false})){signal?.throwIfAborted();h.update(chunk);}}
    finally{await fd.close();}
    return h.digest('hex');
}
async function transcode(bin,args,signal,stream){
    const child=spawn(bin,['-v','error','-nostdin','-xerror','-n',...args],{
        stdio:[stream?'pipe':'ignore','ignore','ignore'],signal});
    const done=new Promise((resolve,reject)=>{
        child.once('error',reject);
        child.once('close',code=>code===0?resolve():reject(Object.assign(Error('Audio conversion failed'),{code:'AUDIO_CONVERSION_FAILED'})));
    });
    try{await Promise.all([done,stream&&pipeline(stream,child.stdin,{signal})]);}
    catch(e){child.kill();throw e;}
}
function validate(p){
    check(p?.schema==='tonfeld-audio/1' && typeof p.name==='string' && p.name.trim() && p.name.length<=100);
    check(Array.isArray(p.sources)&&p.sources.length>0&&p.sources.length<=16);
    const markers=p.markers??[];
    check(Array.isArray(markers)&&markers.length<=256);
    for(const m of markers)check(integer(m?.at)&&typeof m.label==='string'&&m.label.length<=64);
    if(p.bpm!==undefined)check(Number.isFinite(p.bpm)&&p.bpm>=30&&p.bpm<=300);
    if(p.cursor!==undefined)check(integer(p.cursor));
    effects.validate(p.fx);
    check(Array.isArray(p.clips)&&p.clips.length>0&&p.clips.length<=256);
    const tracks=p.tracks??[];
    check(Array.isArray(tracks)&&tracks.length<=16);
    const seen=new Set();
    for(const t of tracks){
        check(integer(t?.lane)&&!seen.has(t.lane)&&p.clips.some(c=>c?.lane===t.lane)&&t.fx);
        seen.add(t.lane);
        effects.validate(t.fx);
    }
    for(const s of p.sources)check(typeof s?.key==='string'&&digest.test(s.key)&&integer(s.frames)&&s.frames>0&&typeof s.name==='string'&&s.name.length<=255);
    let frames=0;
    for(const c of p.clips){
        check(c&&[c.id,c.lane,c.start,c.end,c.at,c.fadeIn??0,c.fadeOut??0,c.left??0,c.right??0].every(integer));
        check(c.id<p.sources.length&&c.lane<1024&&c.start<c.end&&c.end<=p.sources[c.id].frames);
        check(Number.isFinite(c.gain)&&c.gain>=0&&c.gain<=2);
        check((c.fadeIn??0)+(c.fadeOut??0)<=c.end-c.start+(c.left??0)+(c.right??0));
        frames=Math.max(frames,c.at+c.end-c.start);
    }
    check(frames<=limit && (!p.range || (Array.isArray(p.range)&&p.range.length===2&&p.range.every(integer)&&p.range[0]<p.range[1]&&p.range[1]<=frames)));
    return frames;
}
function store(root,bin){
    const abort=new AbortController(),temporary=new Map(),known=new Map();
    const permanent=key=>path.join(root,key+'.pcm');
    const fileFor=key=>temporary.get(key)||permanent(key);
    const signal=abort.signal;
    let busy=false,finished=Promise.resolve();
    async function init(){
        await fs.mkdir(root,{recursive:true,mode:0o700});
        check((await fs.lstat(root)).isDirectory(),'INVALID_DIRECTORY');
    }
    async function verify(p,jobSignal=signal){
        const frames=validate(p);
        for(const s of p.sources){
            signal.throwIfAborted();
            const file=fileFor(s.key);
            check((await fs.lstat(file)).size===s.frames*4 && await hash(file,jobSignal)===s.key,'SOURCE_CHANGED');
        }
        return frames;
    }
    async function importAup3(file){
        const stat=await fs.lstat(file,{bigint:true});
        check(stat.isFile() && path.extname(file).toLowerCase()==='.aup3','INVALID_SOURCE');
        async function unchanged(){
            const now=await fs.lstat(file,{bigint:true});
            check(now.ino===stat.ino&&now.dev===stat.dev&&now.ctimeNs===stat.ctimeNs,'SOURCE_CHANGED');
            for(const suffix of ['-wal','-journal']){
                const side=await fs.lstat(file+suffix).catch(e=>{if(e.code!=='ENOENT')throw e;});
                check(!side||side.size===0,'Close Audacity and save the project before importing');
            }
        }
        await unchanged();
        const scratch=await fs.mkdtemp(path.join(root,'.aup3-'));
        const before=new Set(temporary.keys());
        try{
            const python=path.resolve(__dirname,'../../../python/bin/python3');
            const run=require('node:util').promisify(require('node:child_process').execFile);
            const {stdout}=await run(python,['-I','-B',path.join(__dirname,'aup3.py'),file,scratch],
                {signal,timeout:30000,maxBuffer:262144}).catch(e=>{
                    if(e.code==='ENOENT')throw Error('Missing bundled Python runtime');
                    throw Error('Cannot import AUP3. Save in Audacity or export WAV stems. '+(e.stderr?.match(/ValueError: ([^\n]+)/)?.[1]||''));
                });
            await unchanged();
            const {clips,markers}=JSON.parse(stdout);
            const sources=[];
            for(const clip of clips){
                const {id,rate,fmt,channels,name,tail}=clip;
                const raw=path.join(scratch,String(id)),tmp=raw+'.pcm';
                const frames=(await fs.stat(raw)).size/channels/(fmt==='f32le'?4:2);
                check(frames*48000/rate<=limit,'AUDIO_LENGTH');
                await transcode(bin,['-protocol_whitelist','file','-f',fmt,'-ar',String(rate),'-ac',String(channels),
                    '-i',raw,'-ar','48000','-ac','2','-f','s16le',tmp],signal);
                const staged=path.join(root,randomUUID()+'.part');
                await fs.rename(tmp,staged);
                try{sources.push(await retain(staged,name.slice(0,255)));}
                finally{await fs.rm(staged,{force:true});}
                clip.end=sources[id].frames-tail;
                for(const k of ['rate','fmt','channels','name','tail'])delete clip[k];
            }
            const p={schema:'tonfeld-audio/1',name:path.parse(file).name.slice(0,100),sources,clips,markers,fx:{enabled:false}};
            validate(p);
            return p;
        }catch(e){
            for(const [key,tmp] of temporary)if(!before.has(key)){
                temporary.delete(key);known.delete(key);await fs.rm(tmp,{force:true});
            }
            throw e;
        }finally{await fs.rm(scratch,{recursive:true,force:true});}
    }
    async function add(file){
        const ext=path.extname(file).slice(1).toLowerCase();
        check(Object.hasOwn(formats,ext),'UNSUPPORTED_AUDIO');
        check((await fs.lstat(file)).isFile(),'INVALID_SOURCE');
        const tmp=path.join(root,randomUUID()+'.part');
        try{
            await transcode(bin,['-protocol_whitelist','file','-f',formats[ext],'-i',file,'-map','0:a:0','-ar','48000','-ac','2','-f','s16le','-fs',String(limit*4+65536),tmp],signal);
            return await retain(tmp,path.basename(file));
        }finally{await fs.rm(tmp,{force:true});}
    }
    async function retain(tmp,name){
        const frames=(await fs.stat(tmp)).size/4;
        check(integer(frames)&&frames>0,'AUDIO_LENGTH');
        const key=await hash(tmp);
        signal.throwIfAborted();
        if(!temporary.has(key)){
            try{check(await hash(permanent(key))===key,'SOURCE_CHANGED');}
            catch(e){
                if(e.code!=='ENOENT')throw e;
                const staged=tmp+'.pcm';
                await fs.rename(tmp,staged);
                temporary.set(key,staged);
            }
        }
        known.set(key,frames);
        return {key,frames,name};
    }
    let take;
    async function capture(action,data){
        if(action==='mic-start'){
            check(!take,'ALREADY_RECORDING');
            const file=path.join(root,randomUUID()+'.mic');
            const fd=await fs.open(file,'wx',0o600);
            take={file,fd,frames:0};
            return true;
        }
        if(!take&&action==='mic-discard')return;
        check(take,'NOT_RECORDING');
        if(action==='mic-data'){
            check(data instanceof Int16Array&&data.length>0&&data.length%2===0&&data.length<=16384);
            check(take.frames+data.length/2<=limit,'AUDIO_LENGTH');
            await take.fd.writeFile(Buffer.from(data.buffer,data.byteOffset,data.byteLength));
            take.frames+=data.length/2;
            return take.frames;
        }
        check(action==='mic-stop'||action==='mic-discard');
        const {fd,file}=take;
        take=null;
        try{
            await fd.close();
            if(action==='mic-stop')return await retain(file,'Mic '+new Date().toISOString().slice(11,19));
        }finally{await fs.rm(file,{force:true});}
    }
    async function read(key,offset,count){
        check(known.has(key)&&Number.isSafeInteger(offset)&&offset>=0&&Number.isInteger(count)&&count>0&&count<=1048576&&offset+count<=known.get(key)*4);
        const fd=await openFile(fileFor(key));
        try{
            const data=Buffer.alloc(count);
            check((await fd.read(data,0,count,offset)).bytesRead===count,'SOURCE_CHANGED');
            return data;
        }finally{await fd.close();}
    }
    async function open(id){
        check(typeof id==='string'&&(versionId.test(id)||draftId.test(id)));
        const fd=await openFile(path.join(root,id+'.json'));
        let project;
        try{check((await fd.stat()).size<=262144);project=JSON.parse(await fd.readFile('utf8'));}
        finally{await fd.close();}
        await verify(project);
        for(const s of project.sources)known.set(s.key,s.frames);
        return project;
    }
    let lastDraftTime=0,pending=Promise.resolve();
    const linked=new Set();
    function autosave(p,draft){
        check(typeof draft==='string'&&/^[a-f0-9-]{36}$/.test(draft));
        const op=pending.then(async()=>{await init();return save(p,draft);});
        pending=op.catch(()=>{});
        return op;
    }
    async function save(p,draft){
        check(JSON.stringify(p).length<262144);
        if(draft){
            validate(p);
            for(const s of p.sources)check(known.get(s.key)===s.frames,'SOURCE_CHANGED');
        }else await verify(p);
        const prefix='draft-'+draft+'-';
        const id=draft?prefix+(lastDraftTime=Math.max(Date.now(),lastDraftTime+1)):Date.now()+'-'+randomUUID();
        const dest=path.join(root,id+'.json');
        try{
            const body=JSON.stringify(p);
            check(Buffer.byteLength(body)<=262144);
            for(const {key} of p.sources){
                if(!temporary.has(key)||linked.has(key))continue;
                try{await publish(fileFor(key),permanent(key));}
                catch(e){if(e.code!=='EEXIST')throw e;check(await hash(permanent(key))===key,'SOURCE_CHANGED');}
                linked.add(key);
            }
            const fd=await fs.open(dest+'.part','wx',0o600);
            try{await fd.writeFile(body);await fd.sync();}finally{await fd.close();}
            await fs.rename(dest+'.part',dest);
            if(draft){
                const previous=(await fs.readdir(root)).filter(f=>f.startsWith(prefix)&&f.endsWith('.json')&&draftId.test(f.slice(0,-5))).sort().reverse();
                for(const stale of previous.slice(2))await fs.rm(path.join(root,stale),{force:true});
            }
            return id;
        }finally{await fs.rm(dest+'.part',{force:true});}
    }
    let cached,previewController;
    async function preview(p){
        const controller=new AbortController();
        previewController=controller;
        try{return await prepare(p,AbortSignal.any([controller.signal,signal]));}
        finally{previewController=null;}
    }
    function cancelPreview(){previewController?.abort();}
    async function prepare(p,previewSignal){
        const jobSignal=previewSignal||signal;
        const frames=validate(p);
        const tracks=(p.tracks||[]).filter(t=>t.fx.enabled);
        check(p.fx?.enabled||tracks.length,'FX_DISABLED');
        const key='fx-'+createHash('sha256').update(JSON.stringify([p.sources,p.clips,p.fx,tracks])).digest('hex');
        if(!previewSignal||cached?.key!==key)await verify(p,jobSignal);
        jobSignal.throwIfAborted();
        if(cached?.key===key)return cached;
        const output=path.join(root,randomUUID()+'.fx.pcm');
        const stems=[],scratch=[];
        try{
            // Process each lane as one stream, preserving silence between edits.
            for(const t of tracks){
                jobSignal.throwIfAborted();
                const clips=p.clips.filter(c=>c.lane===t.lane);
                const start=Math.min(...clips.map(c=>c.at));
                const count=Math.max(...clips.map(c=>c.at+c.end-c.start))-start;
                const lane={...p,clips:clips.map(c=>({...c,at:c.at-start}))};
                const tmp=path.join(root,randomUUID()+'.stem');
                scratch.push(tmp);
                await effects.processMix(bin,jobSignal,()=>chunks(lane,count,true),t.fx,tmp,true);
                check((await fs.stat(tmp)).size===count*8,'FX_LENGTH_MISMATCH');
                stems.push({fd:await openFile(tmp),start,end:start+count});
            }
            const dry={...p,clips:p.clips.filter(c=>!tracks.some(t=>t.lane===c.lane))};
            const master=p.fx?.enabled?p.fx:{};
            const meter=await effects.processMix(bin,jobSignal,()=>chunks(dry,frames,true,null,stems),master,output);
            jobSignal.throwIfAborted();
            check((await fs.stat(output)).size===frames*4,'FX_LENGTH_MISMATCH');
            if(cached){
                await fs.rm(fileFor(cached.key),{force:true});
                known.delete(cached.key);temporary.delete(cached.key);
            }
            temporary.set(key,output);known.set(key,frames);
            cached={key,frames,...meter};
            return cached;
        }catch(e){await fs.rm(output,{force:true});throw e;}
        finally{
            await Promise.all(stems.map(s=>s.fd.close()));
            await Promise.all(scratch.map(f=>fs.rm(f,{force:true})));
        }
    }
    async function* chunks(p,frames,float,meter,stems=[]){
        const {mix}=await import('./audio_pcm.mjs');
        const sources=p.sources.map(s=>({channels:2,offset:0,file:{slice:(a,b)=>({arrayBuffer:async()=>(await read(s.key,a,b-a)).buffer})}}));

        for(let i=0;i<frames;i+=48000){
            signal.throwIfAborted();
            const pair=await mix(p.clips,sources,i,Math.min(frames,i+48000));
            for(const stem of stems){
                const a=Math.max(i,stem.start),b=Math.min(i+pair[0].length,stem.end);
                if(b<=a)continue;
                const data=Buffer.alloc((b-a)*8);
                check((await stem.fd.read(data,0,data.length,(a-stem.start)*8)).bytesRead===data.length,'STEM_READ_FAILED');
                for(let j=0;j<b-a;j++){
                    pair[0][a-i+j]+=data.readFloatLE(j*8);
                    pair[1][a-i+j]+=data.readFloatLE(j*8+4);
                }
            }
            const block=Buffer.alloc(pair[0].length*(float?8:4));
            for(let j=0;j<pair[0].length;j++)for(let ch=0;ch<2;ch++){
                if(float){block.writeFloatLE(pair[ch][j],j*8+ch*4);continue;}
                const sample=Math.round(pair[ch][j]*32768);
                if(sample>32767||sample< -32768)meter.clipped++;
                block.writeInt16LE(Math.max(-32768,Math.min(32767,sample)),j*4+ch*2);
            }
            yield block;
        }
    }
    async function render(p,format,dir){
        check(Object.hasOwn(codecs,format),'INVALID_FORMAT');
        const processed=(p.fx?.enabled||p.tracks?.some(t=>t.fx.enabled))?await prepare(p):null;
        const frames=processed?.frames??await verify(p);
        const meter={clipped:0};
        const tmp=path.join(dir,'.tf-'+randomUUID()+'.'+format);
        const title=p.name.replace(/[^\p{L}\p{N} _-]/gu,'_').trim().slice(0,44)||'Mix';
        const output=path.join(dir,title+'-'+randomUUID().slice(0,8)+'.'+format);
        try{
            await transcode(bin,['-f','s16le','-ar','48000','-ac','2','-i',processed?fileFor(processed.key):'pipe:0','-c:a',codecs[format],tmp],signal,processed?null:chunks(p,frames,false,meter));
            check((await fs.stat(tmp)).size>0,'EMPTY_OUTPUT');
            await publish(tmp,output);
            return {output,frames,clipped:processed?.clipped??meter.clipped,peak:processed?.peak,gainDb:processed?.gainDb,inputLUFS:processed?.inputLUFS};
        }finally{await fs.rm(tmp,{force:true});}
    }
    async function list(){
        await pending;
        const ids=(await fs.readdir(root)).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5))
            .filter(id=>versionId.test(id)||draftId.test(id));
        const timestamp=id=>Number(id.startsWith('draft-')?id.slice(-13):id.slice(0,13));
        ids.sort((a,b)=>timestamp(b)-timestamp(a));
        const rows=[];
        for(const id of ids){
            let fd;
            try{
                fd=await openFile(path.join(root,id+'.json'));
                if((await fd.stat()).size<=262144){
                    const p=JSON.parse(await fd.readFile('utf8'));validate(p);
                    rows.push({id,name:p.name,...(draftId.test(id)?{draft:true,time:timestamp(id)}:{})});
                }
            }catch{ /* Ignore incomplete or unrelated manifests. */ }
            finally{await fd?.close();}
        }
        return rows;
    }
    async function exclusive(fn){
        if(previewController?.signal.aborted)await finished;
        check(!busy,'AUDIO_BUSY');busy=true;
        let done;
        finished=new Promise(resolve=>{done=resolve;});
        try{signal.throwIfAborted();await init();return await fn();}
        finally{busy=false;done();}
    }
    async function close(){
        abort.abort();
        await finished;
        await pending;
        if(take)await capture("mic-discard");
        for(const file of temporary.values())await fs.rm(file,{force:true});
    }
    return {add,importAup3,capture,read,open,save,autosave,preview,cancelPreview,render,list,exclusive,close};
}
module.exports={store,validate,extensions:Object.keys(formats)};
