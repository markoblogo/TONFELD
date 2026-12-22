'use strict';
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
async function hash(file){
    const fd=await openFile(file);
    const h=createHash('sha256');
    try{for await(const chunk of fd.createReadStream({autoClose:false}))h.update(chunk);}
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
    for(const s of p.sources)check(typeof s?.key==='string'&&digest.test(s.key)&&integer(s.frames)&&s.frames>0&&typeof s.name==='string'&&s.name.length<=255);
    check(Array.isArray(p.clips)&&p.clips.length>0&&p.clips.length<=16);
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
    async function verify(p){
        const frames=validate(p);
        for(const s of p.sources){
            signal.throwIfAborted();
            const file=fileFor(s.key);
            check((await fs.lstat(file)).size===s.frames*4 && await hash(file)===s.key,'SOURCE_CHANGED');
        }
        return frames;
    }
    async function add(file){
        const ext=path.extname(file).slice(1).toLowerCase();
        check(Object.hasOwn(formats,ext),'UNSUPPORTED_AUDIO');
        check((await fs.lstat(file)).isFile(),'INVALID_SOURCE');
        const tmp=path.join(root,randomUUID()+'.part');
        try{
            await transcode(bin,['-protocol_whitelist','file','-f',formats[ext],'-i',file,'-map','0:a:0','-ar','48000','-ac','2','-f','s16le','-fs',String(limit*4+65536),tmp],signal);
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
            return {key,frames,name:path.basename(file)};
        }finally{await fs.rm(tmp,{force:true});}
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
        check(typeof id==='string'&&/^[0-9]{13}-[a-f0-9-]{36}$/.test(id));
        const fd=await openFile(path.join(root,id+'.json'));
        let project;
        try{check((await fd.stat()).size<=65536);project=JSON.parse(await fd.readFile('utf8'));}
        finally{await fd.close();}
        await verify(project);
        for(const s of project.sources)known.set(s.key,s.frames);
        return project;
    }
    async function save(p){
        check(JSON.stringify(p).length<30000);
        await verify(p);
        const id=Date.now()+'-'+randomUUID(),dest=path.join(root,id+'.json');
        try{
            const body=JSON.stringify(p);
            check(Buffer.byteLength(body)<=65536);
            for(const {key} of p.sources){
                if(!temporary.has(key))continue;
                try{await publish(fileFor(key),permanent(key));}
                catch(e){if(e.code!=='EEXIST')throw e;check(await hash(permanent(key))===key,'SOURCE_CHANGED');}
            }
            await fs.writeFile(dest+'.part',body,{flag:'wx',mode:0o600});
            await fs.rename(dest+'.part',dest);

            return id;
        }finally{await fs.rm(dest+'.part',{force:true});}
    }
    async function render(p,format,dir){
        check(Object.hasOwn(codecs,format),'INVALID_FORMAT');
        const frames=await verify(p);
        const {mix}=await import('./audio_pcm.mjs');
        const sources=p.sources.map(s=>({channels:2,offset:0,file:{slice:(a,b)=>({arrayBuffer:async()=>(await read(s.key,a,b-a)).buffer})}}));
        let clipped=0;
        async function* chunks(){
            for(let i=0;i<frames;i+=48000){
                signal.throwIfAborted();
                const pair=await mix(p.clips,sources,i,Math.min(frames,i+48000));
                const block=Buffer.alloc(pair[0].length*4);
                for(let j=0;j<pair[0].length;j++)for(let ch=0;ch<2;ch++){
                    const sample=Math.round(pair[ch][j]*32768);
                    if(sample>32767||sample< -32768)clipped++;
                    block.writeInt16LE(Math.max(-32768,Math.min(32767,sample)),j*4+ch*2);
                }
                yield block;
            }
        }
        const tmp=path.join(dir,'.tf-'+randomUUID()+'.'+format);
        const title=p.name.replace(/[^\p{L}\p{N} _-]/gu,'_').trim().slice(0,44)||'Mix';
        const output=path.join(dir,title+'-'+randomUUID().slice(0,8)+'.'+format);
        try{
            await transcode(bin,['-f','s16le','-ar','48000','-ac','2','-i','pipe:0','-c:a',codecs[format],tmp],signal,chunks());
            check((await fs.stat(tmp)).size>0,'EMPTY_OUTPUT');
            await publish(tmp,output);
            return {output,frames,clipped};
        }finally{await fs.rm(tmp,{force:true});}
    }
    async function list(){
        const ids=(await fs.readdir(root)).filter(f=>/^\d{13}-[a-f0-9-]{36}\.json$/.test(f)).sort().reverse().map(f=>f.slice(0,-5));
        const rows=[];
        for(const id of ids){
            let fd;
            try{
                fd=await openFile(path.join(root,id+'.json'));
                if((await fd.stat()).size<=65536){
                    const p=JSON.parse(await fd.readFile('utf8'));validate(p);
                    rows.push({id,name:p.name});
                }
            }catch{ /* Ignore incomplete or unrelated manifests. */ }
            finally{await fd?.close();}
        }
        return rows;
    }
    async function exclusive(fn){
        check(!busy,'AUDIO_BUSY');busy=true;
        let done;
        finished=new Promise(resolve=>{done=resolve;});
        try{signal.throwIfAborted();await init();return await fn();}
        finally{busy=false;done();}
    }
    async function close(){
        abort.abort();
        await finished;
        for(const file of temporary.values())await fs.rm(file,{force:true});
    }
    return {add,read,open,save,render,list,exclusive,close};
}
module.exports={store,validate,extensions:Object.keys(formats)};
