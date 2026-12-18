'use strict';
const {Browser}=require('./engine');
const {Library,destination,stored}=require('./library');
const {check,address}=require('./policy');
const {dashboard}=require('./spaces');

class Desktop extends Browser {
    constructor(options){
        super(options);
        this.library=new Library(options.file);
        this.shortcut=options.shortcut;
        this.opened=false;
        const {Logins,preload}=require('./logins');
        this.loginPreload=preload;
        this.logins=new Logins(this,require('node:path').join(require('node:path').dirname(options.file),'browser-vault.json'));
    }
    persist(){
        if(this.opened&&!this.closing&&!this.restoring){
            try{this.library.save(this.status());this.saveError=false;}
            catch{this.saveError=true;}
        }
    }
    prepare(t){
        const {wc,id}=t;
        if(!t.origins)this.logins.observe(t);
        require('./discovery').observe(this,t);
        const visit=()=>{
            if(wc.isDestroyed()||!this.tabs.has(id))return;
            this.library.visit(wc.getURL(),wc.getTitle().slice(0,150));
            this.persist();
        };
        wc.on('did-finish-load',visit);
        wc.on('did-navigate-in-page',(_event,_url,main)=>{if(main)visit();});
        wc.on('before-input-event',(event,key)=>{
            if(t.id!==this.selected||!this.visible||key.type!=='keyDown'||!key.meta||key.alt||key.control)return;
            const action={KeyL:'url',KeyT:'new',KeyW:'close',KeyF:'find',KeyR:'reload',KeyD:'star',Minus:'minus',Equal:'plus',Digit0:'reset'}[key.code];
            if(action){event.preventDefault();this.shortcut(action);}
        });
        wc.on('found-in-page',(_event,result)=>{
            if(result.finalUpdate&&id===this.selected)this.shortcut({found:result.activeMatchOrdinal,total:result.matches});
        });
        wc.setWindowOpenHandler(({url,disposition})=>{
            // Never give the new page access to the opener or its preload.
            if(this.visible&&!this.covered&&this.selected===id&&['foreground-tab','background-tab','new-window'].includes(disposition)){
                try{
                    const u=address(url,t.origins);
                    if(u.protocol==='https:')setImmediate(()=>{if(!this.closing&&this.tabs.has(id))this.open(u.href).catch(()=>{});});
                }catch{}
            }
            return {action:'deny'};
        });
    }
    async restore(){
        if(this.opened)return;
        this.opened=true;
        this.restoring=true;
        const entries=this.library.restore;
        const ids=await Promise.allSettled(entries.map(url=>this.open(url)));
        const chosen=ids[entries.indexOf(this.library.selected)]?.value;
        if(chosen&&this.tabs.has(chosen))this.selected=chosen;
        this.restoring=false;this.layout();if(!entries.length||ids.some(i=>i.status==='fulfilled'))this.persist();
        return ids.filter(item=>item.status==='rejected').length;
    }
    status(){
        const state=super.status();
        for(const row of state.tabs){
            const tab=this.tabs.get(row.id);
            row.muted=!!tab.muted;
            row.private=!!tab.blocked;
            row.loginBlocked=!!tab.loginBlocked;
            row.exportReady=tab.blocked?null:tab.exportReady;
            row.login=tab.offer?'save':tab.form&&this.logins.loaded&&!this.logins.never.has(new URL(tab.form.login).origin)?'fill':null;
            row.star=this.library.favorites.some(f=>f.url===stored(row.url));
            row.zoom=Math.round(tab.wc.getZoomFactor()*100);
        }
        return {...state,saveError:this.saveError};
    }
    async command(p){
        const a=p.action;
        if(a==='screenSettings'){
            check(this.visible&&this.covered&&this.host.isFocused(),'FOCUS_BROWSER');
            await require('electron').shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
            return true;
        }
        if(a==='captureSources')return require('./desktop-takes').choose(this,p);
        if(a==='exportMP4'){
            const job=this.jobs.get(p.jobId);
            check(this.visible&&this.covered&&this.host.isFocused(),'FOCUS_BROWSER');
            check(job?.kind==='record'&&job.phase==='complete','INVALID_TAKE');
            if(this.mp4){
                check(this.mp4.id===job.id,'EXPORT_BUSY');
                this.mp4.controller.abort();
                return false;
            }
            const controller=new AbortController();
            this.mp4={id:job.id,controller};
            const cancel=()=>controller.abort();
            this.host.once('closed',cancel);
            try{
                const file=await require('./mp4').exportMP4(this.output,job.id,job.result.sha256,controller.signal);
                require('electron').shell.showItemInFolder(file);
                return true;
            }catch(e){
                if(e.code==='EEXIST')throw Error('MP4_ALREADY_EXISTS');
                throw e;
            }finally{this.host.removeListener('closed',cancel);this.mp4=null;}
        }
        if(a==='downloadHistory')return require('./history').history(this);
        if(a==='takeLibrary')return require('./desktop-takes').library(this);
        if(a==='importWav')return require('./desktop-takes').importWav(this);
        if(a==='record')await require('./desktop-takes').authorize(this,p);
        if(a==='gallery'||a==='gallery-save')return require('./gallery').gallery(this,p);
        if(a==='save-link'){
            const {post}=require('./posts');
            const {assetPage}=require('./post-assets');
            const pub=post(p.url),asset=assetPage(p.url);
            const video=['YouTube','TikTok'].includes(pub?.site);
            check(video||asset,'USE_MEDIA_FOR_THIS_ITEM');
            if(!this.publicSession){
                this.publicSession=require('electron').session.fromPartition('public-link-'+require('node:crypto').randomUUID());
                require('./policy').secure(this.publicSession,null,true);
            }
            const target=video?pub:asset;
            const source={id:null,responses:new Map(),wc:{session:this.publicSession,isDestroyed:()=>false,getURL:()=>target.url}};
            return this.start(source,video?'post':target.site==='Suno'?'audio':target.site==='X'&&p.full===true?'image':'preview',600,target.url);
        }
        if(a==='logins'){
            try{return await this.logins.command(p);}
            catch(e){return {error:/^[A-Z_]+$/.test(e.message)?e.message:'VAULT_UNAVAILABLE'};}
        }
        if(['record','snapshot','screenshot','download','subtitles'].includes(a))check(!this.tab(p.tab).blocked,'PRIVATE_PAGE');
        if(a==='restore')return this.restore();
        if(a==='spaces'||a==='control')return dashboard(p);
        if(a==='library')return {history:this.library.history,favorites:this.library.favorites};
        if(a==='clearHistory'){this.library.history=[];this.persist();return true;}
        if(a==='cover'){this.covered=!!p.value;this.layout();return true;}
        if(a==='navigate'){
            check(!this.closing,'BROWSER_CLOSED');
            const url=destination(p.url,this.library.engine);
            if(!p.tab)return {tab:await this.open(url)};
            const t=this.tab(p.tab);
            if(t.origins?.[0]!== (url.startsWith('http:')?new URL(url).origin:undefined))return {tab:await this.open(url)};
            try{await t.wc.loadURL(url);}catch{throw Error('PAGE_UNAVAILABLE');}
            return {tab:t.id};
        }
        if(['star','find','zoom','mute'].includes(a)){
            const t=this.tab(p.tab),wc=t.wc;
            if(a==='star'){this.library.star(wc.getURL(),wc.getTitle().slice(0,150));this.persist();}
            if(a==='mute'){t.muted=!t.muted;this.layout();}
            if(a==='find'){
                check(typeof p.text==='string'&&p.text.length<=256,'INVALID_QUERY');
                if(p.text)wc.findInPage(p.text,{forward:!p.reverse,findNext:!p.next});
                else wc.stopFindInPage('clearSelection');
            }
            if(a==='zoom'){
                check([-1,0,1].includes(p.delta),'INVALID_ZOOM');
                wc.setZoomFactor(p.delta?Math.max(.5,Math.min(2,wc.getZoomFactor()+p.delta*.1)):1);
            }
            return true;
        }
        const result=await super.command(p);
        if(['close','select'].includes(a))this.persist();
        return result;
    }
    async close(){this.closing=true;this.logins.close();await super.close();}
}
module.exports={Desktop};
