'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {randomUUID}=require('node:crypto');

function settings(w,h,limit,cutout,filter='Original'){
    const s=limit?Math.min(1,limit/Math.max(w,h)):1;
    return {x:0,y:0,w,h,width:Math.max(1,Math.round(w*s)),height:Math.max(1,Math.round(h*s)),
        turns:0,exposure:0,brightness:0,contrast:1,saturation:1,warmth:0,filter,cutout};
}
function batch({root,dialog,shell,run,fingerprint,scope}){
    const journal=path.join(root,'queue.json');
    async function read(){
        try{
            const job=JSON.parse(await fs.readFile(journal,'utf8'));
            if(job.version!==1||!Array.isArray(job.files)||job.files.length>100||
               !/^[0-9a-f-]{36}$/.test(job.id)||!path.isAbsolute(job.folder)||
               !['jpg','png'].includes(job.ext)||job.files.some((f,i)=>!path.isAbsolute(f.file)||
                 f.output!==path.parse(f.file).name.slice(0,48)+'-TF-'+String(i+1).padStart(3,'0')+'.'+job.ext))throw Error('Unknown batch version');
            if(scope&&(job.folder!==scope.output||job.files.some(f=>path.dirname(f.file)!==scope.input||path.normalize(f.file)!==f.file)))throw Error("Invalid batch scope");
            return job;
        }catch(e){if(e.code==='ENOENT')return null;throw e;}
    }
    async function save(job){
        await fs.mkdir(root,{recursive:true,mode:0o700});
        const tmp=journal+'.new';
        await fs.rm(tmp,{force:true});
        await fs.writeFile(tmp,JSON.stringify(job),{mode:0o600,flag:'wx',flush:true});
        await fs.rename(tmp,journal);
    }
    const summary=j=>j&&({folder:path.basename(j.folder),ext:j.ext,limit:j.limit,cutout:j.cutout,filter:j.filter,
        files:j.files.map(f=>({name:path.basename(f.file),output:f.output,state:f.state,error:f.error}))});
    async function processOne(j,f,signal){
        const dst=path.join(j.folder,f.output);
        if(await fs.realpath(j.folder)!==j.folder)throw Error('Output folder changed');
        const work=path.join(j.folder,'.tf-'+j.id+'-'+j.files.indexOf(f));
        // Reuse only this queue slot. Never recursively remove a user directory.
        try{await fs.mkdir(work,{mode:0o700});}catch(e){
            if(e.code!=='EEXIST'||!(await fs.lstat(work)).isDirectory())throw e;
        }
        const input=path.join(work,'input'),tmp=path.join(work,'output');
        async function clear(){
            for(const p of [input,tmp])await fs.unlink(p).catch(e=>{if(e.code!=='ENOENT')throw e;});
        }
        try{
            await clear();
            if(await fs.lstat(dst).catch(e=>{if(e.code!=='ENOENT')throw e;})){
                if(f.hash&&await fingerprint(dst)===f.hash)return;
                throw Error('Name taken. Original preserved');
            }

            const key=await fingerprint(f.file,input);
            if(f.key&&key!==f.key)throw Error('Source changed');
            f.key=key;await save(j);
            const {w,h}=JSON.parse(await run('inspect',input,'-',{},signal));
            await run(j.ext==='jpg'?'jpeg':'png',input,tmp,settings(w,h,j.limit,j.cutout,j.filter),signal);
            if(await fingerprint(f.file)!==key)throw Error('Source changed during conversion');
            const fd=await fs.open(tmp,'r+');
            try{await fd.chmod(0o600);await fd.sync();}finally{await fd.close();}
            f.hash=await fingerprint(tmp);
            await save(j);
            signal.throwIfAborted();
            await fs.link(tmp,dst);
        }finally{await clear();await fs.rmdir(work);}
    }
    return async function command(data,signal){
        let j=await read();
        if(data.op==='batch-status')return summary(j);
        if(data.op==='batch-new'){
            if(j?.files.some(f=>f.state!=='done'))throw Error('Finish or forget the current queue first');
            const {ext,limit,cutout,filter}=data;
            if(!['jpg','png'].includes(ext)||![0,1280,1920,3840].includes(limit)||typeof cutout!=='boolean'||
                !['Original','Mono','Noir','Chrome','Fade','Instant','Sepia'].includes(filter))throw Error('Invalid preset');
            const pick=await dialog.showOpenDialog({title:'Choose up to 100 images',properties:['openFile','multiSelections'],
                filters:[{name:'Images',extensions:['png','jpg','jpeg','heic','heif','tiff','tif','webp']}]});
            if(pick.canceled)return summary(j);
            if(!pick.filePaths.length||pick.filePaths.length>100)throw Error('Choose 1–100 images');
            const out=await dialog.showOpenDialog({title:'Save converted copies here',properties:['openDirectory','createDirectory']});
            if(out.canceled)return summary(j);
            const folder=await fs.realpath(out.filePaths[0]);
            const files=pick.filePaths.map((file,i)=>({file,state:'pending',
                output:path.parse(file).name.slice(0,48)+'-TF-'+String(i+1).padStart(3,'0')+'.'+ext}));
            j={version:1,id:randomUUID(),folder,files,ext,limit,cutout,filter};
        }else if(!j)return null;
        else if(data.op==='batch-forget'){await fs.unlink(journal);return null;}
        else if(data.op==='batch-folder'){await shell.openPath(j.folder);return summary(j);}
        else if(data.op==='batch-retry'){
            for(const f of j.files)if(f.state==='failed'){f.state='pending';delete f.error;}
        }else if(data.op==='batch-step'){
            const f=j.files.find(f=>f.state==='pending');
            if(!f)return summary(j);
            try{await processOne(j,f,signal);f.state='done';}
            catch(e){if(signal.aborted)throw e;f.state='failed';f.error=e.code||e.message;}
        }else throw Error('Unknown batch operation');
        await save(j);
        return summary(j);
    };
}
module.exports={batch,settings};
