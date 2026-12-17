'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {desktopCapturer,dialog,Tray,Menu,nativeImage,systemPreferences}=require('electron');
const {check,randomUUID}=require('./policy');
const {digest}=require('../studio-prototype/session');
const {probe}=require('../studio-prototype/media');

async function choose(browser,p){
    check(browser.visible&&browser.covered&&browser.host.isFocused(),'FOCUS_BROWSER');
    const t=browser.tab(p.tab);
    check(t.id===browser.selected&&!t.blocked,'PRIVATE_PAGE');
    if(p.mode==='tab'){
        const url=t.wc.getURL();
        const image=await t.wc.capturePage();
        check(!t.blocked&&url===t.wc.getURL()&&t.id===browser.selected,'TAB_CHANGED');
        return [{id:'',name:t.wc.getTitle().slice(0,100),preview:image.isEmpty()?null:image.resize({width:480}).toDataURL()}];
    }
    check(['screen','window'].includes(p.mode),'INVALID_SOURCE');
    const request=browser.captureRequest=randomUUID();
    browser.captureSources=null;
    let list;
    try{
        list=p.mode==='screen'?await require('./displays').displays(desktopCapturer,()=>request===browser.captureRequest):await desktopCapturer.getSources({types:[p.mode],thumbnailSize:{width:480,height:270}});
    }catch{
        check(systemPreferences.getMediaAccessStatus('screen')==='granted','MAC_SCREEN_PERMISSION_REQUIRED');
        throw Error('MAC_SOURCE_FAILED');
    }
    check(request===browser.captureRequest,'SELECT_SOURCE_AGAIN');
    check(systemPreferences.getMediaAccessStatus('screen')==='granted','MAC_SCREEN_PERMISSION_REQUIRED');
    check(list.length,'NO_MAC_SOURCES');
    browser.captureSources=new Map();browser.sourcesUntil=Date.now()+120000;
    return list.slice(0,60).map(s=>{
        const id=randomUUID();browser.captureSources.set(id,s);
        return {id,name:s.name.slice(0,110),preview:s.thumbnail.isEmpty()?null:s.thumbnail.toDataURL()};
    });
}
function indicator(job){
    const tray=new Tray(nativeImage.createEmpty());
    tray.setTitle('🔴 REC');
    const stop=()=>{job.stop=true;};
    tray.setToolTip('TONFELD • Stop recording');
    tray.setContextMenu(Menu.buildFromTemplate([{label:'Stop recording',click:stop}]));
    tray.on('click',stop);
    return ()=>tray.destroy();
}
async function authorize(browser,p){
    check(browser.host.isFocused()&&browser.visible,'FOCUS_BROWSER');
    if(p.sourceId){
        const source=browser.captureSources?.get(p.sourceId);
        check(source&&browser.sourcesUntil>Date.now(),'SELECT_SOURCE_AGAIN');
        const result=await dialog.showMessageBox(browser.host,{type:'question',title:'Record Mac source',
            message:'Record '+source.name.slice(0,120)+'?',detail:'Anything visible in the selected area may be saved, including private fields.'+
            (p.systemAudio?' System audio may include other applications.':'')+(p.microphone?' Microphone on.':'')+' Stop with ⌘⇧. or the red menu bar item.',
            buttons:['Cancel','Start recording'],defaultId:0,cancelId:0});
        check(result.response===1,'NOT_STARTED');
    }
    if(p.microphone)check(await systemPreferences.askForMediaAccess('microphone'),'MIC_PERMISSION_REQUIRED');
}
function attach(browser,id,result){
    if(!browser.jobs.has(id))browser.jobs.set(id,{id,kind:result.kind,phase:'complete',finished:true,result,bytes:result.bytes});
}
async function library(browser){
    const root=browser.output;
    if(await fs.realpath(root).catch(()=>null)!==root)return [];
    const rows=[];
    for(const entry of (await fs.readdir(root,{withFileTypes:true})).filter(d=>d.isDirectory()&&/^(record|wav)-[a-f0-9-]{36}$/.test(d.name)).slice(-100)){
        try{
            const dir=path.join(root,entry.name),meta=path.join(dir,'source.json');
            if(await fs.realpath(meta)!==meta||(await fs.stat(meta)).size>262144)continue;
            const data=JSON.parse(await fs.readFile(meta,'utf8'));
            const kind=entry.name.split('-')[0];
            if(data.schema!=='tonfeld-browser/1'||data.kind!==kind||data.name!==(kind==='wav'?'recording.wav':'recording.webm'))continue;
            const file=path.join(dir,data.name);
            if(await fs.realpath(file)!==file||(await fs.stat(file)).size!==data.bytes)continue;
            const id=entry.name.slice(kind.length+1);
            const result={kind,name:data.name,file,bytes:data.bytes,sha256:data.sha256,tracks:[],duration:Number(data.duration)};
            if(kind==='record')result.tracks=[{type:'video'}];
            attach(browser,id,result);
            const mp4=kind==='record'&&await fs.lstat(path.join(dir,'recording.mp4')).then(s=>s.isFile(),()=>false);
            rows.push({id,kind,date:data.createdAt,duration:result.duration,bytes:data.bytes,mp4,...require('./screencast').summary(data)});
        }catch{}
    }
    return rows.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
}
async function importWav(browser){
    const answer=await dialog.showOpenDialog(browser.host,{title:'Add a WAV recording',properties:['openFile'],filters:[{name:'Audio',extensions:['wav']}]});
    if(answer.canceled)return false;
    const source=answer.filePaths[0],root=browser.output;
    check(/\.wav$/i.test(source)&&(await fs.lstat(source)).isFile(),'WAV_REQUIRED');
    await fs.mkdir(root,{recursive:true,mode:0o700});
    check(await fs.realpath(root)===root,'INVALID_OUTPUT');
    const disk=await fs.statfs(root);
    check((await fs.stat(source)).size<disk.bavail*disk.bsize-512*1024**2,'LOW_DISK_SPACE');
    const dir=await fs.mkdtemp(path.join(root,'.partial-')),file=path.join(dir,'recording.wav');
    try{
        await fs.copyFile(source,file);await fs.chmod(file,0o600);
        const info=await probe(file,{inputArgs:['-format_whitelist','wav']});
        check(info.streams.some(t=>t.codec_type==='audio'),'WAV_REQUIRED');
        const receipt={schema:'tonfeld-browser/1',kind:'wav',name:'recording.wav',duration:Number(info.format.duration),
            bytes:(await fs.stat(file)).size,sha256:await digest(file),createdAt:new Date().toISOString()};
        await fs.writeFile(path.join(dir,'source.json'),JSON.stringify(receipt),{mode:0o600});
        await fs.rename(dir,path.join(root,'wav-'+randomUUID()));
        return true;
    }finally{await fs.rm(dir,{recursive:true,force:true});}
}
module.exports={choose,authorize,indicator,library,importWav};
