'use strict';
const fs=require('node:fs/promises');
const {createReadStream}=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {check}=require('./policy');
const {request}=require('./streams');
const sha=value=>createHash('sha256').update(value).digest('hex');
const reserve=512*1024**2;
const step=4*1024**2;
const validPart=/^\.partial-[a-zA-Z0-9_-]+$/;
const validName=/^(?:original|item-\d+)\.[a-z0-9]+$/i;

async function checkpoints(root){
    const rows=[];
    for(const entry of (await fs.readdir(root,{withFileTypes:true})).filter(e=>e.isDirectory()&&validPart.test(e.name)).slice(-128)){
        try{
            const dir=path.join(root,entry.name),meta=path.join(dir,'transfer.json');
            const st=await fs.lstat(meta);
            if(!st.isFile()||st.size>2048||await fs.realpath(meta)!==meta)continue;
            const data=JSON.parse(await fs.readFile(meta,'utf8'));
            if(data.schema!=='tonfeld-transfer/1'||!validName.test(data.name)||!Number.isSafeInteger(data.bytes)||data.bytes<=0||
                !Number.isSafeInteger(data.total)||data.total<=data.bytes||data.total>4*1024**3||!/^([a-f0-9]{64})$/.test(data.key))continue;
            const file=path.join(dir,data.name),attr=await fs.lstat(file);
            if(!attr.isFile()||attr.nlink!==1||attr.size<data.bytes||await fs.realpath(file)!==file)continue;
            if(data.pid!==null){
                if(!Number.isSafeInteger(data.pid)||data.pid<=0)continue;
                try{process.kill(data.pid,0);continue;}catch(e){if(e.code!=='ESRCH')continue;}
            }
            rows.push({...data,dir,file,meta});
        }catch{}
    }
    return rows.sort((a,b)=>b.bytes-a.bytes);
}
async function discard(row){
    if(await fs.realpath(row.file)!==row.file)return;
    await fs.unlink(row.file);
    await fs.unlink(row.meta);
    await fs.rmdir(row.dir).catch(()=>{});
}
function rangeMatches(res,offset,total,tag,type){
    return res.status===206&&res.headers.get('etag')===tag&&!res.headers.get('content-encoding')&&
        res.headers.get('content-range')==='bytes '+offset+'-'+(total-1)+'/'+total&&
        (!res.headers.has('content-length')||Number(res.headers.get('content-length'))===total-offset)&&
        res.headers.get('content-type')===type;
}
async function transfer(tab,url,job,target,response){
    const signal=job.abort.signal;
    const dir=path.dirname(target),root=path.dirname(dir),name=path.basename(target);
    const disk=await fs.statfs(dir);
    const budget=Math.min(4*1024**3,disk.bavail*disk.bsize-reserve);
    const tag=response.headers.get('etag'),type=response.headers.get('content-type');
    const total=job.total=Number(response.headers.get('content-length'))||null;
    const encoded=response.headers.get('content-encoding');
    const ranged=tab.responses&&Number.isSafeInteger(total)&&total>0&&/^"[^"]+"$/.test(tag)&&
        !encoded&&response.headers.get('accept-ranges')==='bytes';
    // Never persist bearer URLs, cookies, validators, or authenticated partials.
    const persist=ranged&&job.kind==='download'&&!job.pick?.authenticated&&validName.test(name);
    const key=persist&&sha(JSON.stringify([url,tag,type,total,job.pick?.kind||null]));
    const meta=path.join(dir,'transfer.json');
    let hash=createHash('sha256'),written=0,next=step,previous;
    const file=await fs.open(target,'wx',0o600);
    async function checkpoint(pid){
        await file.sync();
        const data={schema:'tonfeld-transfer/1',id:job.id,name,key,total,bytes:job.bytes,sha256:hash.copy().digest('hex'),pid};
        await fs.writeFile(meta+'.tmp',JSON.stringify(data),{mode:0o600});
        await fs.rename(meta+'.tmp',meta);
        written=job.bytes;
    }
    async function resume(){
        const res=await request(tab,url,signal,{Range:'bytes='+job.bytes+'-','If-Range':tag},job.pick?.authenticated);
        if(!rangeMatches(res,job.bytes,total,tag,type)){
            await res.body.cancel().catch(()=>{});
            throw Error('SOURCE_CHANGED');
        }
        return res;
    }
    try{
        check(!total||total<=budget,'SIZE_LIMIT');
        if(persist){
            previous=(await checkpoints(root)).find(item=>item.key===key&&item.total===total);
            if(previous){
                job.replaces=previous.id;
                for await(const part of createReadStream(previous.file,{end:previous.bytes-1,signal})){
                    await file.writeFile(part);hash.update(part);job.bytes+=part.length;
                }
                if(job.bytes===previous.bytes&&hash.copy().digest('hex')===previous.sha256){
                    await response.body.cancel().catch(()=>{});
                    response=await resume();job.resumed=job.bytes;
                }else{
                    await file.truncate(0);hash=createHash('sha256');job.bytes=0;
                }
            }
        }
        for(let attempt=0;;attempt++){
            try{
                for await(const part of response.body){
                    signal.throwIfAborted();
                    check(job.bytes+part.length<=budget,'SIZE_LIMIT');
                    if(total&&!encoded)check(job.bytes+part.length<=total,'SOURCE_CHANGED');
                    // Explicit offsets also cover a discarded, corrupt cached prefix.
                    let offset=0;
                    while(offset<part.length){
                        const {bytesWritten}=await file.write(part,offset,part.length-offset,job.bytes+offset);
                        check(bytesWritten>0,'WRITE_FAILED');offset+=bytesWritten;
                    }
                    if(persist)hash.update(part);
                    job.bytes+=part.length;
                    if(job.bytes>=next){
                        check((await fs.statfs(dir)).bavail*disk.bsize>reserve,'LOW_DISK_SPACE');
                        if(persist&&job.bytes<total)await checkpoint(process.pid);
                        next=job.bytes+step;
                    }
                }
                if(!total||job.bytes===total||encoded)break;
                throw Error('SHORT_DOWNLOAD');
            }catch(err){
                if(attempt||signal.aborted||!ranged||!job.bytes||job.bytes>=total||
                    ['SIZE_LIMIT','LOW_DISK_SPACE','SOURCE_CHANGED','WRITE_FAILED','ENOSPC'].includes(err.code))throw err;
                response=await resume();job.resumed=job.bytes;
            }
        }
        check(job.bytes>0&&(!total||encoded||total===job.bytes),'SHORT_DOWNLOAD');
        if(written)await fs.unlink(meta);
        if(previous)job.oldTransfer=previous;
        return target;
    }catch(error){
        if(persist&&job.bytes>0&&job.bytes<total&&(!signal.aborted||job.closing)&&error.code!=='SOURCE_CHANGED'){
            await checkpoint(null);
            job.recoverable=true;
            if(previous)await discard(previous).catch(()=>{});
        }
        throw error;
    }finally{
        if(!response.body.locked)await response.body.cancel().catch(()=>{});
        await file.close();
    }
}
module.exports={transfer,checkpoints,discard,rangeMatches};
