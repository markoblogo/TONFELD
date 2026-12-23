'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const path=require('node:path');
const os=require('node:os');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const tool=path.join(__dirname,'tonfeld-photo');

async function fingerprint(file,copy){
    const fd=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    let output;
    try{
        const stat=await fd.stat();
        if(!stat.isFile()||!stat.size||stat.size>128*1024*1024)throw Error('Use a regular image under 128 MiB');
        const hash=createHash('sha256');
        if(copy)output=await fs.open(copy,'wx',0o600);
        for await(const chunk of fd.createReadStream({autoClose:false,end:stat.size-1})){
            hash.update(chunk);
            if(output)await output.writeFile(chunk);
        }
        const after=await fd.stat();
        if(stat.size!==after.size||stat.ctimeMs!==after.ctimeMs)throw Error('Source changed');
        return hash.digest('hex');
    }finally{await fd.close();await output?.close();}
}

function createPhoto({dialog,shell,root,scope}){
    let current,active,closed=false,tail=Promise.resolve();
    async function run(mode,src,dst,edit,signal){
        const params=JSON.stringify(edit);
        if(params.length>2048)throw Error('Invalid settings');
        try{
            const r=await exec(tool,[mode,src,dst,params],{timeout:20000,signal,maxBuffer:16384});
            return r.stdout;
        }catch(e){throw Error(signal.aborted?'Cancelled':e.stderr?.trim().slice(-180)||'Photo worker failed');}
    }
    const clean=item=>item?fs.rm(item.dir,{recursive:true,force:true}):Promise.resolve();
    const {batch,settings}=require('./photo_batch.cjs');
    const queue=root&&batch({root,dialog,shell,run,fingerprint,scope});
    async function action(data,signal){
        if(data.op.startsWith('batch-')&&queue)return queue(data,signal);
        if(data.op==='cutout'){
            if(typeof data.png!=='string'||data.png.length>56000000||!data.png.startsWith('iVBORw0KGgo'))throw Error('Invalid PNG layer');
            const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tf-subject-'));
            try{
                const src=path.join(dir,'input'),dst=path.join(dir,'result');
                await fs.writeFile(src,data.png,{encoding:'base64',mode:0o600,flag:'wx'});
                const {w,h}=JSON.parse(await run('inspect',src,'-',{},signal));
                if(w*h>16000000)throw Error('Resize to 16 MP first');
                await run('png',src,dst,settings(w,h,0,true),signal);
                return await fs.readFile(dst,'base64');
            }finally{await clean({dir});}
        }
        if(data.op==='close'){await clean(current);current=null;return;}
        if(data.op==='project-open'){
            const choice=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Photo project',extensions:['tfphoto']}]});
            if(choice.canceled)return null;
            const fd=await fs.open(choice.filePaths[0],constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
            try{
                const stat=await fd.stat();
                if(!stat.isFile()||stat.size>64*1024*1024)throw Error('Project exceeds 64 MiB');
                return await fd.readFile('utf8');
            }finally{await fd.close();}
        }
        if(data.op==='compose-save'){
            const {ext,bytes}=data;
            if(!['tfphoto','png','jpg'].includes(ext)||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>64*1024*1024)throw Error('Invalid output or over 64 MiB');
            const choice=await dialog.showSaveDialog({defaultPath:'Composition.'+ext,filters:[{name:ext,extensions:[ext]}]});
            if(choice.canceled)return null;
            const dst=choice.filePath;
            if(path.extname(dst).toLowerCase()!=='.'+ext)throw Error('Choose a .'+ext+' filename');
            const stage=await fs.mkdtemp(path.join(path.dirname(dst),'.tf-photo-'));
            try{
                const tmp=path.join(stage,'result');
                await fs.writeFile(tmp,bytes,{flag:'wx',mode:0o600,flush:true});
                signal.throwIfAborted();
                await fs.link(tmp,dst);
                shell.showItemInFolder(dst);
                return path.basename(dst);
            }catch(e){if(e.code==='EEXIST')throw Error('Choose a new filename');throw e;}
            finally{await fs.rm(stage,{recursive:true,force:true});}
        }
        if(data.op==='layer'||data.op==='base'){
            const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tf-layer-'));
            try{
                let source=path.join(dir,'source'),edit=data.edit,name;
                if(data.op==='layer'){
                    const choice=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Photo',extensions:['jpg','jpeg','png','webp','heic','heif','tif','tiff']}]});
                    if(choice.canceled)return null;
                    const file=choice.filePaths[0];
                    name=path.basename(file);
                    await fingerprint(file,source);
                    const {w,h}=JSON.parse(await run('inspect',source,'-',{},signal));
                    edit={w,h,width:w,height:h,x:0,y:0,turns:0,exposure:0,contrast:1,brightness:0,saturation:1,warmth:0,filter:'Original'};
                }else{
                    if(!current||current.id!==data.id)throw Error('Reopen photo');
                    source=current.source;name=path.basename(current.file);
                }
                if(edit.width*edit.height>16000000)throw Error('Resize to 16 MP first');
                const dest=path.join(dir,'layer.png');
                await run('png',source,dest,edit,signal);
                if((await fs.stat(dest)).size>40*1024*1024)throw Error('Layer too large');
                return {name,png:await fs.readFile(dest,'base64')};
            }finally{await clean({dir});}
        }
        if(data.op==='open'){
            const choice=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Photo',extensions:['png','jpg','jpeg','heic','heif','tif','tiff','webp']}]});
            if(choice.canceled)return null;
            signal.throwIfAborted();
            const file=choice.filePaths[0],dir=await fs.mkdtemp(path.join(os.tmpdir(),'tf-photo-'));
            try{
                const source=path.join(dir,'source'),key=await fingerprint(file,source);
                const size=JSON.parse(await run('inspect',source,'-',{},signal));
                signal.throwIfAborted();
                await clean(current);
                current={file,dir,source,key,id:randomUUID()};
                return {...size,name:path.basename(file),id:current.id};
            }catch(e){await clean({dir});throw e;}
        }
        if(!current||data.id!==current.id)throw Error('Reopen the image');
        const {file,dir,source,key}=current;
        if(data.op==='preview'){
            const dest=path.join(dir,'preview.png');
            try{
                await run('preview',source,dest,data.edit,signal);
                return await fs.readFile(dest);
            }finally{await fs.rm(dest,{force:true});}
        }
        if(data.op!=='export'||!['png','jpeg'].includes(data.format))throw Error('Invalid operation');
        const ext=data.format==='png'?'png':'jpg';
        const choice=await dialog.showSaveDialog({title:'Export a new photo',defaultPath:path.join(path.dirname(file),path.parse(file).name+'-edit.'+ext),filters:[{name:ext.toUpperCase(),extensions:[ext]}]});
        if(choice.canceled)return null;
        const dst=choice.filePath;
        if(path.extname(dst).toLowerCase()!=='.'+ext)throw Error('Choose a .'+ext+' filename');
        const stage=await fs.mkdtemp(path.join(path.dirname(dst),'.tf-photo-'));
        const tmp=path.join(stage,'result');
        try{
            await run(data.format,source,tmp,data.edit,signal);
            if(await fingerprint(file)!==key)throw Error('Original changed. Reopen before exporting.');
            const f=await fs.open(tmp,'r+');
            try{await f.chmod(0o600);await f.sync();}finally{await f.close();}
            signal.throwIfAborted();
            await fs.link(tmp,dst);
            shell.showItemInFolder(dst);
            return path.basename(dst);
        }catch(e){
            if(e.code==='EEXIST')throw Error('File exists. Choose a new name.');
            throw e;
        }finally{await fs.rm(stage,{recursive:true,force:true});}
    }
    function command(data){
        if(closed)throw Error('Photo closed');
        if(active?.op==='preview'||data.op==='close')active?.abort();
        const controller=new AbortController();
        controller.op=data.op;
        active=controller;
        const result=tail.then(()=>{controller.signal.throwIfAborted();return action(data,controller.signal);});
        tail=result.catch(()=>{});
        return result.catch(e=>{
            if(data.op==='preview'&&controller.signal.aborted)return null;
            throw e;
        });
    }
    return {command,async close(){closed=true;active?.abort();await tail;await clean(current);}};
}
module.exports={createPhoto};
