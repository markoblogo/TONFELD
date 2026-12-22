'use strict';
const fs=require('node:fs/promises');
const {createReadStream,constants}=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const path=require('node:path');
const {stamp}=require('./video_preview.cjs');
const schema='tonfeld-portable/1';
function check(ok,code='INVALID_ARCHIVE'){
    if(!ok)throw Object.assign(Error(code),{code});
}
async function digest(file){
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(file,{flags:constants.O_RDONLY|constants.O_NOFOLLOW}))hash.update(chunk);
    return hash.digest('hex');
}
async function pack(folder,name,log,resolve){
    check(log.some(c=>c.op==='append'));
    const tmp=await fs.mkdtemp(path.join(folder,'.tf-pack-'));
    const dest=path.join(folder,'Studio-'+randomUUID());
    try{
        const edits=[],seen=new Map();
        for(const c of log){
            if(c.op!=='append'){edits.push(c);continue;}
            const file=await resolve(c.file);
            check(await stamp(file)===c.stamp,'SOURCE_CHANGED');
            if(!seen.has(file)){
                const ext=path.extname(file).toLowerCase();
                check(['.mov','.m4v','.mp4'].includes(ext));
                const part=path.join(tmp,randomUUID());
                await fs.copyFile(file,part,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE);
                const leaf=await digest(part)+ext;
                check(await stamp(file)===c.stamp,'SOURCE_CHANGED');
                await fs.rename(part,path.join(tmp,leaf));
                seen.set(file,leaf);
            }
            edits.push({op:'append',file:seen.get(file)});
        }
        const body=JSON.stringify({schema,name,log:edits});
        check(Buffer.byteLength(body)<=8388608);
        await fs.writeFile(path.join(tmp,'project.tfvideo'),body,{flag:'wx',mode:0o600});
        await fs.rename(tmp,dest);
        return {directory:dest,sources:new Set(seen.values()).size};
    }catch(error){await fs.rm(tmp,{recursive:true,force:true});throw error;}
}
async function unpack(manifest,input){
    const info=await fs.lstat(manifest);
    check(info.isFile()&&info.size<=8388608);
    const data=JSON.parse(await fs.readFile(manifest,'utf8'));
    check(data.schema===schema&&typeof data.name==='string'&&data.name.length<=100&&
        Array.isArray(data.log)&&data.log.length<=4096&&data.log[0]?.op==='append');
    const folder=path.dirname(manifest),verified=new Map();
    for(const c of data.log){
        if(c.op!=='append')continue;
        check(typeof c.file==='string'&&/^[0-9a-f]{64}\.(mov|m4v|mp4)$/.test(c.file));
        const file=path.join(folder,c.file);
        if(!verified.has(file)){
            check((await fs.lstat(file)).isFile());
            const before=await stamp(file);
            check(await digest(file)===c.file.slice(0,64)&&before===await stamp(file),'SOURCE_CHANGED');
            verified.set(file,before);
        }
        c.stamp=verified.get(file);c.digest=c.file.slice(0,64);
        if(!input)c.file=file;
    }
    return data;
}
module.exports={pack,unpack,digest};
