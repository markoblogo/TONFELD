'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {session}=require('./video_session.cjs');
const {stamp}=require('./video_preview.cjs');
const {pack,unpack,digest}=require('./video_portable.cjs');
const schema='tonfeld-video-edits/1';
const valid=/^(save|draft)-[0-9a-f-]{36}-\d{13}-[0-9a-f-]{36}$/;
const actions=new Set(['append','split','delete','move','in','out','unlink','link','compose','correct']);
const check=(v,code='INVALID_PROJECT')=>{if(!v)throw Object.assign(Error(code),{code});};
function store({root,pick,tool,input,output}){
    let project=randomUUID(),log=[],future=[],name='New edit',revision=null,lock=false;
    const create=()=>session(()=>chosen,tool);
    let chosen,core=create();
    async function init(){
        await fs.mkdir(root,{recursive:true,mode:0o700});
        check((await fs.lstat(root)).isDirectory());
        if(input)for(const d of [root,input,output])check(await fs.realpath(d)===d,'INVALID_ROOT');
    }
    async function resolve(file){
        check(typeof file==='string');
        if(input){
            check(file===path.basename(file)&&!file.startsWith('.')&&!/[\\\x00-\x1f]/.test(file)&&/\.(mp4|mov|m4v)$/i.test(file),'INVALID_FILE');
            file=path.join(input,file);
            check(await fs.realpath(file)===file,'INVALID_FILE');
        }
        check(path.isAbsolute(file)&&(await fs.lstat(file)).isFile(),'SOURCE_MISSING');
        return file;
    }
    async function apply(target,cmd){
        check(actions.has(cmd.op));
        if(cmd.op==='append'){
            chosen=await resolve(cmd.file);
            check(await stamp(chosen)===cmd.stamp,'SOURCE_CHANGED');
        }
        return target(cmd);
    }
    async function read(id){
        check(valid.test(id));
        const file=path.join(root,id+'.json'),st=await fs.lstat(file);
        check(st.isFile()&&st.size<=8388608);
        const {body,hash}=JSON.parse(await fs.readFile(file,'utf8'));
        check(hash===createHash('sha256').update(JSON.stringify(body)).digest('hex')&&
            body.schema===schema&&body.id===id&&Array.isArray(body.log)&&body.log.length<=4096);
        return body;
    }
    async function ids(){
        return (await fs.readdir(root)).filter(f=>f.endsWith('.json')&&valid.test(f.slice(0,-5)))
            .map(f=>f.slice(0,-5)).sort((a,b)=>+b.slice(-50,-37)- +a.slice(-50,-37));
    }
    async function write(type){
        const id=[type,project,Date.now(),randomUUID()].join('-');
        const body={schema,id,name,log};
        const data=JSON.stringify({body,hash:createHash('sha256').update(JSON.stringify(body)).digest('hex')});
        check(Buffer.byteLength(data)<=8388608&&log.length<=4096,'PROJECT_LIMIT');
        const dest=path.join(root,id+'.json'),tmp=dest+'.tmp';
        try{
            const fd=await fs.open(tmp,'wx',0o600);
            try{await fd.writeFile(data);await fd.sync();}finally{await fd.close();}
            await fs.rename(tmp,dest);
        }finally{await fs.rm(tmp,{force:true});}
        revision=id;
        if(type==='draft'){
            const older=(await ids()).filter(x=>x.startsWith('draft-'+project+'-')&&x!==id);
            for(const stale of older.slice(1))await fs.rm(path.join(root,stale+'.json'),{force:true});
        }
    }
    async function open(id,body=undefined){
        body??=await read(id);
        const other=create();
        try{for(const cmd of body.log)await apply(other,cmd);}
        catch(error){await other.close();throw error;}
        await core.close();core=other;project=randomUUID();name=body.name;log=body.log;future=[];revision=id;
    }
    async function run(cmd){
        const photo=cmd.op==='photo-append'&&!input;
        const op=photo?'append':cmd.op;
        if(['frame','play','stop','read-preview','overview','proxy'].includes(op))return core(cmd);
        check(!lock,'BUSY');lock=true;
        try{
            await init();
            if(op==='list'){
                const rows=[];
                for(const id of await ids()){
                    try{const b=await read(id);rows.push({id,name:b.name,draft:id.startsWith('draft'),time:+id.slice(-50,-37)});}catch{}
                }
                return rows;
            }
            if(op==='pack'){
                const folder=output||await cmd.folder();
                if(!folder)return null;
                return await pack(folder,name,log,resolve);
            }
            if(op==='restore'){
                const manifest=input?path.join(input,'project.tfvideo'):await cmd.pickManifest();
                if(!manifest)return null;
                await open(null,await unpack(manifest,input));
                await write('save');
            }else if(op==='relink'){
                const body=await read(cmd.version);
                const changed=new Map();
                for(const item of body.log){
                    if(item.op!=='append')continue;
                    try{if(await stamp(await resolve(item.file))===item.stamp)continue;}catch{}
                    check(item.digest,'NO_SOURCE_DIGEST');
                    if(!changed.has(item.file)){
                        const replacement=input?cmd.files?.find(x=>x.from===item.file)?.to:await pick(path.basename(item.file));
                        if(!replacement)return null;
                        const file=await resolve(replacement),before=await stamp(file);
                        check(await digest(file)===item.digest&&await stamp(file)===before,'SOURCE_CHANGED');
                        changed.set(item.file,{file:replacement,stamp:before});
                    }
                    Object.assign(item,changed.get(item.file));
                }
                await open(null,body);await write('save');
            }else if(op==='open')await open(cmd.version);
            else if(op==='new'){
                await core.close();core=create();project=randomUUID();log=[];future=[];revision=null;name='New edit';
            }else if(op==='save'){
                name=cmd.name?.trim().slice(0,100)||name;await write('save');
            }else if(op==='preflight'){
                return await core.preflight(cmd.contactSheet===true);
            }else if(op==='export'){
                const preflight=await core.preflight();
                if(preflight.verdict==='BLOCKED'||(preflight.count&&!cmd.allowReview))return {preflight,blocked:true};
                const folder=output||await cmd.folder();
                if(!folder)return null;
                return {...await core.export(folder,preflight.audio),preflight};
            }else if(op!=='state'){
                if(op==='undo'||op==='redo'){
                    const [from,to]=op==='undo'?[log,future]:[future,log];
                    const state=await core({op:'state'});
                    if(state[op]&&from.length){await core(cmd);to.push(from.pop());}
                }else{
                    const item={op,id:cmd.id,at:cmd.at,details:cmd.details};
                    if(op==='append'){
                        item.file=photo?await require('./photo_video.cjs').still(root,tool,cmd,(await core({op:'state'})).plan):input?cmd.file:await pick();
                        if(!item.file)return null;
                        const file=await resolve(item.file);
                        item.stamp=await stamp(file);
                        item.digest=await digest(file);
                    }
                    try{await apply(core,item);}
                    catch(e){
                        if(photo)await fs.rm(path.dirname(item.file),{recursive:true,force:true});
                        throw e;
                    }
                    log.push(item);future=[];
                }
                try{await write('draft');}
                catch(e){if(input)throw e;revision=null;}
            }
            return {...await core({op:'state'}),name,revision,dirty:!!log.length&&!revision};
        }finally{lock=false;}
    }
    run.close=()=>core.close();
    return run;
}
module.exports={store};
