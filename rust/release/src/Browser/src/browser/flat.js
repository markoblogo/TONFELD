'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
const {check}=require('./policy');
const {digest}=require('../studio-prototype/session');
const {safeName}=require('./downloads');

function filename(receipt,url,title){
    const ext=path.extname(receipt.name).toLowerCase();
    if(receipt.gallery?.instagram)return 'Instagram-'+receipt.gallery.instagram+'-'+String(receipt.gallery.index).padStart(2,'0')+ext;
    const id=receipt.publication?.id;
    if(['.mp3','.m4a'].includes(ext)&&typeof id==='string'&&/^[\w-]{1,64}$/.test(id)){
        let label='';
        if(typeof title==='string')for(const ch of title.slice(0,512).normalize('NFC')){
            if(Buffer.byteLength(label+ch)>148)break;
            label+=ch;
        }
        label=label.replace(/[\\/:\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'');
        return safeName((label||'Podcast')+' ['+id+']'+ext);
    }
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
async function publish(picker,root,file,receipt,url,id,signal,tx,job){
    check(await picker.target()===root&&await fs.realpath(root)===root,'FOLDER_UNAVAILABLE');
    const proposed=filename(receipt,url,job.mediaTitle),ext=path.extname(proposed),stem=path.basename(proposed,ext);
    for(const r of picker.flat){
        signal.throwIfAborted();
        if((receipt.gallery?.instagram||r.gallery?.instagram)&&(receipt.gallery?.instagram!==r.gallery?.instagram||receipt.gallery?.index!==r.gallery?.index))continue;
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
            job.publishing=true;
            await require('./native.cjs').flat(tx,file,dest,receipt.sha256);
        }catch(e){if(e.code==='EEXIST'){job.publishing=false;continue}throw e}
        const row={...receipt,file:dest,name,flatId:id};
        picker.flat=[row,...picker.flat.filter(x=>x.file!==dest)].slice(0,256);
        try{picker.save()}catch{picker.owner.notice='File saved. Download history unavailable.'}
        return row;
    }
    throw Error('NAME_LIMIT');
}
module.exports={intact,publish,filename};
