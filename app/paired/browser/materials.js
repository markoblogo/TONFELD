'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {digest}=require('./src/studio-prototype/session');
const {extensions}=require('./src/main/file_media');
const playable=new Set(extensions);
const check=(v,code)=>{if(!v)throw Error(code)};
const ext=file=>path.extname(file).slice(1).toLowerCase();
const maximum=16*1024**3;

// Only the native download completion handler can register a file outside the catalogue.
async function fingerprint(file,bytes){
    if(!playable.has(ext(file))||!Number.isSafeInteger(bytes)||bytes<=0||bytes>maximum)return;
    const st=await fs.lstat(file);
    if(!st.isFile()||st.nlink!==1||st.size!==bytes||await fs.realpath(file)!==file)return;
    return digest(file);
}
async function resolve(browser,{jobId,variant}){
    check(typeof jobId==='string'&&jobId.length<110,'INVALID_MATERIAL');
    if(variant==='native'){
        const row=browser.downloads.recent.find(x=>x.id===jobId&&x.phase==='complete');
        check(row?.mediaHash&&playable.has(ext(row.name)),'NOT_READY');
        const file=await browser.downloads.locate(jobId);
        check(path.basename(file)===row.name,'SOURCE_CHANGED');
        return {key:'native-'+jobId,file,name:'download.'+ext(row.name),bytes:row.bytes,sha256:row.mediaHash};
    }
    check(variant===undefined||variant==='original'||variant==='mp4','INVALID_MATERIAL');
    const job=browser.jobs.get(jobId);
    const r=job?.phase==='complete'?job.result:browser.historyFiles?.get(jobId);
    check(r?.file&&r.sha256,'NOT_READY');
    if(r.flatId){
        check(variant!=='mp4'&&await require('./src/browser/flat').intact(await browser.downloads.target(),r),'SOURCE_CHANGED');
        return {...r,key:'flat-'+r.flatId,name:'download.'+ext(r.file)};
    }
    const folder=path.dirname(r.file),key=path.basename(folder);
    const root=path.dirname(folder);
    check((root===browser.output||root===await browser.downloads.target())&&
        /^(download|post|record|wav|audio|preview|image)-[a-f0-9-]{36}$/.test(key)&&
        path.basename(r.file)===r.name&&await fs.realpath(r.file)===r.file,'INVALID_SOURCE');
    if(variant!=='mp4')return {...r,key};
    check(key==='record-'+jobId&&r.name==='recording.webm','INVALID_TAKE');
    const file=path.join(folder,'recording.mp4'),stamp=path.join(folder,'mp4.json');
    const st=await fs.lstat(stamp);
    check(st.isFile()&&st.size<2048&&await fs.realpath(stamp)===stamp&&await fs.realpath(file)===file,'MP4_CHANGED');
    const info=JSON.parse(await fs.readFile(stamp,'utf8'));
    check(info.schema==='tonfeld-mp4/1'&&info.source===r.sha256,'MP4_CHANGED');
    return {key:key+'-mp4',file,name:'recording.mp4',bytes:info.bytes,sha256:info.sha256};
}
module.exports={resolve,fingerprint};
