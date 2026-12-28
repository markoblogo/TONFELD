'use strict';
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {address,check,secure,randomUUID}=require('./policy');
const {saveSettingsFile}=require('../main/settings_file');

async function capture(url){
    const {BrowserWindow,session}=require('electron');
    const origin=address(url).origin;
    const isolated=session.fromPartition('cover-'+randomUUID(),{cache:false});
    secure(isolated,null,true,null,null,origin);
    isolated.webRequest.onBeforeSendHeaders((d,done)=>{
        const headers=d.requestHeaders;
        for(const name of Object.keys(headers))if(/^(cookie|authorization)$/i.test(name))delete headers[name];
        done({requestHeaders:headers});
    });
    const win=new BrowserWindow({show:false,focusable:false,width:1024,height:640,
        webPreferences:{session:isolated,offscreen:true,sandbox:true,contextIsolation:true,
            nodeIntegration:false,javascript:false,webgl:false,disableDialogs:true}});
    const wc=win.webContents;
    let timer;
    try{
        wc.setAudioMuted(true);
        wc.on('login',e=>e.preventDefault());
        wc.setWindowOpenHandler(()=>({action:'deny'}));
        wc.on('will-navigate',e=>e.preventDefault());
        wc.on('will-redirect',(e,next)=>{if(new URL(next).origin!==origin)e.preventDefault();});
        const work=async()=>{
            await wc.loadURL(url);
            if(wc.isDestroyed()||new URL(wc.getURL()).origin!==origin)return;
            await wc.insertCSS('noscript{display:none!important} img[src]{opacity:1!important;transition:none!important}');
            await new Promise(resolve=>setTimeout(resolve,250));
            if(wc.isDestroyed())return;
            const image=await wc.capturePage(undefined,{stayHidden:true});
            if(image.isEmpty())return;
            const pixels=image.resize({width:24,height:15}).toBitmap();
            let min=255,max=0;
            for(let i=0;i<pixels.length;i+=4){
                const light=(pixels[i]+pixels[i+1]+pixels[i+2])/3;
                min=Math.min(min,light);max=Math.max(max,light);
            }
            if(max-min<12)return;
            for(const width of [800,480]){
                const jpeg=image.resize({width}).toJPEG(74);
                if(jpeg.length<=120*1024)return 'data:image/jpeg;base64,'+jpeg.toString('base64');
            }
        };
        return await Promise.race([work(),new Promise(resolve=>{timer=setTimeout(resolve,6000);})]);
    }finally{
        clearTimeout(timer);
        if(!win.isDestroyed())win.destroy();
        isolated.closeAllConnections().catch(()=>{});
    }
}
const key=(bank,url)=>createHash('sha256').update(bank+' '+url).digest('hex');
class Covers{
    constructor(library,make=capture){
        this.library=library;this.file=library.file+'.covers';this.make=make;
        this.queue=Promise.resolve();this.pending=new WeakMap();this.cache={};
        try{
            if(fs.statSync(this.file).size>3*1024*1024)return;
            const data=JSON.parse(fs.readFileSync(this.file,'utf8'));
            for(const id of this.keys()){
                const value=data[id];
                if(typeof value==='string'&&value.length<=164000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(value))this.cache[id]=value;
            }
        }catch{}
    }
    keys(){return this.library.sites.flatMap((list,b)=>list.map(i=>key(b,i.url)));}
    prune(){
        const live=new Set(this.keys());
        for(const id in this.cache)if(!live.has(id))delete this.cache[id];
        saveSettingsFile(this.file,this.cache);
    }
    get(bank,url,refresh){
        const list=this.library.sites[bank];
        const item=list.find(x=>x.url===url);
        check(item,'UNKNOWN_SITE');
        const id=key(bank,url);
        if(this.pending.has(item))return this.pending.get(item);
        if(!refresh)return this.cache[id]||null;
        const live=()=>this.library.sites[bank].includes(item);
        const task=this.queue.then(async()=>{
            if(!live())return null;
            const image=await this.make(url);
            if(!live()||!image)return null;
            this.cache[id]=image;this.prune();return image;
        }).finally(()=>this.pending.delete(item));
        this.pending.set(item,task);
        this.queue=task.catch(()=>null);
        return task;
    }
}
module.exports={Covers,capture};
