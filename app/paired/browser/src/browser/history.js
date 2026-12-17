'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {check}=require('./policy');
const {digest}=require('../studio-prototype/session');
const {checkpoints}=require('./transfer');

async function history(browser){
    const root=browser.downloads?.folder||browser.output;
    if(await fs.realpath(root).catch(()=>null)!==root)return [];
    const items=[];
    const existing=new Set([...browser.jobs.values()].map(j=>j.result?.file));
    for(const r of browser.downloads?.flat||[]){
        if(existing.has(r.file)||!await require('./flat').intact(root,r))continue;
        items.push({id:r.flatId,kind:r.kind,bytes:r.bytes,phase:'Saved',date:r.createdAt,result:r});
    }
    for(const dir of (await fs.readdir(root,{withFileTypes:true})).filter(e=>e.isDirectory()&&/^(download|post|image|audio|preview|subtitles)-[a-f0-9-]{36}$/.test(e.name)).slice(-256)){
        const folder=path.join(root,dir.name),info=path.join(folder,'source.json');
        try{
            const st=await fs.lstat(info);
            if(!st.isFile()||st.size>65536||await fs.realpath(info)!==info)continue;
            const data=JSON.parse(await fs.readFile(info,'utf8'));
            const kind=dir.name.split('-')[0];
            if(data.schema!=='tonfeld-browser/1'||data.kind!==kind||!/^([a-z0-9_-]+\.)+[a-z0-9]+$/i.test(data.name)||
                !/^[a-f0-9]{64}$/.test(data.sha256)||!Number.isFinite(Date.parse(data.createdAt)))continue;
            const file=path.join(folder,data.name),attr=await fs.lstat(file);
            if(existing.has(file)||!attr.isFile()||attr.size!==data.bytes||attr.nlink!==1||await fs.realpath(file)!==file)continue;
            items.push({id:dir.name,kind,bytes:data.bytes,phase:'Saved',date:data.createdAt,
                result:{file,name:data.name,bytes:data.bytes,sha256:data.sha256,tracks:data.tracks?.some(t=>t.type==='video')?[{type:'video'}]:[]}});
        }catch{}
    }
    items.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
    const saved=items.slice(0,80).reverse();
    browser.historyFiles=new Map(saved.map(j=>[j.id,j.result]));
    const pending=await checkpoints(root);
    return [...saved,...pending.map(x=>({kind:x.name,id:x.id||path.basename(x.dir),bytes:x.bytes,total:x.total,phase:'interrupted'}))];
}
async function verified(browser,id){
    const result=browser.historyFiles?.get(id);
    check(result&&await fs.realpath(result.file)===result.file&&await digest(result.file,{})===result.sha256,'SOURCE_CHANGED');
    return result;
}
module.exports={history,verified};
