'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {digest}=require('../studio-prototype/session');

// Use only bounded, application-created receipts. Revalidate the actual media.
// Never reuse metadata or an arbitrary path supplied by a receipt.
async function retained(root,current,signal){
    const entries=await fs.readdir(root,{withFileTypes:true});
    const prefix=current.kind+'-';
    const dirs=entries.filter(d=>d.isDirectory()&&d.name.startsWith(prefix)&&/^[a-f0-9-]{36}$/.test(d.name.slice(prefix.length)));
    for(const dir of dirs.slice(-256)){
        signal.throwIfAborted();
        const base=path.join(root,dir.name);
        try{
            const info=path.join(base,'source.json');
            const attrs=await fs.lstat(info);
            if(!attrs.isFile()||attrs.size>65536||await fs.realpath(info)!==info)continue;
            const prev=JSON.parse(await fs.readFile(info,'utf8'));
            if(prev.schema!=='tonfeld-browser/1'||prev.kind!==current.kind||prev.source!==current.source||
                prev.bytes!==current.bytes||prev.sha256!==current.sha256||
                prev.publication?.site!==current.publication?.site||prev.publication?.id!==current.publication?.id||
                !!prev.gallery!==!!current.gallery||prev.gallery?.authenticated!==current.gallery?.authenticated)continue;
            if(typeof prev.name!=='string'||!/^([a-z0-9_-]+\.)+[a-z0-9]+$/i.test(prev.name)||
                path.extname(prev.name)!==path.extname(current.name))continue;
            const file=path.join(base,prev.name);
            const stat=await fs.lstat(file);
            if(!stat.isFile()||stat.size!==current.bytes||await fs.realpath(file)!==file)continue;
            if(await digest(file,{signal})===current.sha256)return {...current,name:prev.name,file,duplicate:true};
        }catch{signal.throwIfAborted();}
    }
}
module.exports={retained};
