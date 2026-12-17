'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
const {check}=require('./policy');
const {digest}=require('../studio-prototype/session');
const {safeName}=require('./downloads');

function filename(receipt,url){
    const ext=path.extname(receipt.name).toLowerCase();
    let stem=path.basename(receipt.name,ext);
    if(!receipt.gallery&&receipt.kind==='download'){
        try{
            const last=decodeURIComponent(new URL(url).pathname.split('/').pop());
            const raw=safeName(last);
            if(last&&raw!=='download')stem=path.basename(raw,path.extname(raw));
        }catch{}
    }
    return safeName(stem+ext);
}
async function intact(root,r){
    if(!r||!r.flatId||typeof r.name!=='string'||path.basename(r.name)!==r.name||
        r.file!==path.join(root,r.name)||!Number.isSafeInteger(r.bytes))return false;
    try{
        const st=await fs.lstat(r.file);
        return st.isFile()&&st.nlink===1&&st.size===r.bytes&&await fs.realpath(r.file)===r.file;
    }catch{return false}
}
async function publish(picker,root,file,receipt,url,id,signal){
    check(await picker.target()===root&&await fs.realpath(root)===root,'FOLDER_UNAVAILABLE');
    const proposed=filename(receipt,url),ext=path.extname(proposed),stem=path.basename(proposed,ext);
    for(const r of picker.flat){
        signal.throwIfAborted();
        if(r.sha256!==receipt.sha256||r.kind!==receipt.kind||r.source!==receipt.source||
            r.publication?.id!==receipt.publication?.id||r.publication?.site!==receipt.publication?.site||
            !!r.gallery!==!!receipt.gallery||r.gallery?.authenticated!==receipt.gallery?.authenticated||
            path.extname(r.name)!==ext||!await intact(root,r))continue;
        if(await digest(r.file,{signal})===receipt.sha256)return {...r,duplicate:true};
    }
    for(let n=0;n<10000;n++){
        signal.throwIfAborted();
        const name=n?stem+' ('+n+')'+ext:proposed;
        const dest=path.join(root,name);
        try{
            // The staging directory is on the same volume. Never replace an existing entry.
            try{await fs.link(file,dest)}
            catch(e){
                if(!['ENOTSUP','EOPNOTSUPP','EPERM','EXDEV'].includes(e.code))throw e;
                await fs.copyFile(file,dest,constants.COPYFILE_EXCL);
            }
        }catch(e){if(e.code==='EEXIST')continue;throw e}
        await fs.unlink(file);
        const row={...receipt,file:dest,name,flatId:id};
        picker.flat=[row,...picker.flat.filter(x=>x.file!==dest)].slice(0,256);
        try{picker.save()}catch{picker.owner.notice='File saved. Download history unavailable.'}
        return row;
    }
    throw Error('NAME_LIMIT');
}
module.exports={intact,publish,filename};
