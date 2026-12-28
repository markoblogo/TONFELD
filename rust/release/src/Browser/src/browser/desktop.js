'use strict';
const {Browser}=require('./engine');
const {Library,destination,stored}=require('./library');
const {check,address}=require('./policy');
const {dashboard}=require('./spaces');

// Runs in the desktop tab's isolated world. Never choose between multiple videos.
function videoCommand(page,op,mark){
    if(location.href!==page||document.visibilityState!=='visible')return;
    if(op!=='pause'&&document.activeElement?.closest('input,textarea,select,[contenteditable]'))return;
    const youtube=location.hostname==='www.youtube.com'&&location.pathname==='/watch';
    const videos=[...document.querySelectorAll('video')].filter(v=>v.checkVisibility()&&v.clientWidth&&v.clientHeight&&
        (!youtube||v.closest('#movie_player')));
    // Multiple players require explicit focus. Never let a background pause
    // write the position of another element on the page.
    if(videos.length>1&&op==='pause')return;
    const v=videos.length===1?videos[0]:videos.find(node=>node===document.activeElement);
    if(!v||!v.currentSrc||v.srcObject||!Number.isFinite(v.duration)||!v.seekable.length)return;
    let source=v.currentSrc;
    // A watch page gets a new MediaSource blob on reload. Bind only the main
    // feature to its verified watch ID, never a preroll or a stale SPA player.
    if(youtube){
        const watch=new URL(page).searchParams.get('v');
        const player=v.closest('#movie_player');
        if(!player||player.matches('.ad-showing,.ad-interrupting')||
           !watch||!/^[a-zA-Z0-9_-]{11}$/.test(watch)||
           player.closest('ytd-watch-flexy')?.getAttribute('video-id')!==watch)return;
        source='youtube:'+watch;
    }
    const id=JSON.stringify([source,v.duration]);
    if(op==='pause'||op==='save'||op==='probe'){
        if(op==='probe'&&mark?.waiting&&v.currentTime>2)return {cancelled:true};
        if(v.seeking||op==='pause'&&(!v.paused||!v.ended&&v.currentTime<3))return;
        return {id,seconds:v.ended||v.currentTime<3||v.currentTime>=v.duration-2?0:v.currentTime};
    }
    const target=op==='resume'?mark?.seconds:Math.max(0,Math.min(v.duration,v.currentTime+op));
    if(op==='resume'&&(id!==mark?.id||target>=v.duration-2))return;
    for(let i=0;i<v.seekable.length;i++)if(target>=v.seekable.start(i)&&target<=v.seekable.end(i)){
        v.currentTime=target;return;
    }
}
function bindVideo(desktop,t){
    const {wc,id}=t;
    let local,request=0,timer,pending=false;
    function cancel(){
        request++;
        if(timer)clearTimeout(timer);
        timer=undefined;pending=false;
    }
    wc.on('did-start-navigation',(_e,_url,_inPlace,main)=>{if(main)cancel();});
    wc.once('destroyed',cancel);
    wc.on('blur',cancel);
    async function run(op,seq=request,until=0){
        if(seq!==request||pending&&op==='pause')return;
        if(wc.isDestroyed()||desktop.selected!==id||t.blocked||t.loginBlocked||desktop.covered)return;
        const page=wc.getURL();
        if(t.private)return;
        const persistent=t.partition==='persist:tonfeld-browser'&&stored(page)===page;
        const row=persistent?desktop.library.history.find(x=>x.url===page):undefined;
        const watch=page.startsWith('https://www.youtube.com/watch?')&&new URL(page).searchParams.get('v');
        const yt=watch&&/^[a-zA-Z0-9_-]{11}$/.test(watch);
        const sameVideo=x=>x.url.startsWith('https://www.youtube.com/watch?')&&new URL(x.url).searchParams.get('v')===watch;
        const hash=value=>require('node:crypto').createHash('sha256').update(value).digest('hex');
        const call=(cmd,mark)=>wc.executeJavaScriptInIsolatedWorld(1010,[{
            code:'('+videoCommand.toString()+')(...'+JSON.stringify([page,cmd,mark])+')'
        }]);
        if(typeof op==='number')return call(op);
        const snapshot=op==='resume'&&yt?await call('probe',{waiting:pending}):await call(op==='resume'?'save':op);
        if(snapshot?.cancelled)return;
        if(seq!==request||t.blocked||t.loginBlocked||t.private||desktop.covered||wc.isDestroyed()||wc.getURL()!==page||desktop.selected!==id)return;
        // A preroll can replace the content element. Only retry an explicit
        // resume, never play, skip an ad, or move an unrelated video.
        if(!snapshot){
            if(yt&&op==='resume'&&Date.now()<until&&(row?desktop.library.history.some(x=>x.position&&sameVideo(x)):local)){
                pending=true;
                timer=setTimeout(()=>{
                    timer=undefined;
                    run(op,seq,until).catch(()=>{}).finally(()=>{if(seq===request&&!timer)pending=false;});
                },400);
            }
            return;
        }
        const key=hash(JSON.stringify([page,snapshot.id]));
        if(op==='resume'){
            const previous=yt&&row?desktop.library.history.find(x=>x.position&&sameVideo(x)):row;
            const saved=row?previous?.position:local;
            const expected=previous&&previous!==row?hash(JSON.stringify([previous.url,snapshot.id])):key;
            if(saved?.key===expected)await call('resume',{id:snapshot.id,seconds:saved.seconds});
            return;
        }
        const position=snapshot.seconds?{key,seconds:snapshot.seconds}:undefined;
        if(row&&desktop.library.history.includes(row)){
            if(yt)for(const other of desktop.library.history)if(other!==row&&sameVideo(other))delete other.position;
            row.position=position;desktop.persist();
        }else local=position;
    }
    wc.on('media-paused',()=>run('pause').catch(()=>{}));
    wc.on('before-input-event',(_event,input)=>{
        if(input.type==='keyDown'&&pending)cancel();
        if(input.type!=='keyDown'||!input.alt||input.meta||input.control||input.isComposing)return;
        const step=input.shift?10:5;
        const op={ArrowLeft:-step,ArrowRight:step,KeyM:'save',KeyR:'resume'}[input.code];
        if(op||input.code==='Escape')cancel();
        if(op)run(op,request,op==='resume'?Date.now()+30000:0).catch(()=>{});
    });
}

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
        bindVideo(this,t);
        if(!t.origins)this.logins.observe(t);
        require('./discovery').observe(this,t);
        const visit=()=>{
            if(wc.isDestroyed()||!this.tabs.has(id))return;
            if(t.blocked||t.loginBlocked)return; t.lastVisit=wc.getURL();
            this.library.visit(wc.getURL(),wc.getTitle().slice(0,150));
            this.persist();
        };
        wc.on('did-finish-load',visit);
        wc.ipc.on('tf-login-state',()=>{if(!wc.isLoading()&&!t.blocked&&t.lastVisit!==wc.getURL())visit();});
        wc.on('did-navigate-in-page',(_event,_url,main)=>{if(main)visit();});
        wc.on('found-in-page',(_event,result)=>{
            if(result.finalUpdate&&id===this.selected)this.shortcut({found:result.activeMatchOrdinal,total:result.matches});
        });
        wc.setWindowOpenHandler(({url,disposition})=>{
            // Never give the new page access to the opener or its preload.
            if(this.visible&&!this.covered&&this.selected===id&&['foreground-tab','background-tab','new-window'].includes(disposition)){
                try{
                    const u=address(url,t.origins);
                    if(u.protocol==='https:')setImmediate(()=>{if(!this.closing&&this.tabs.has(id))this.follow(t,u.href,disposition==='background-tab');});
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
            if(tab.localUrl)row.url=tab.localUrl;
            row.muted=!!tab.muted;
            row.mediaReady=!!tab.embeds?.length||!!require('./posts').singleVideo(row.url)||
                [...tab.responses?.values()||[]].some(x=>x.manifest||/^(Video · |video\/)/.test(x.label));
            row.documentId=tab.documentId;row.private=!!tab.blocked;
            row.loginBlocked=!!tab.loginBlocked;
            row.exportReady=tab.exportReady;
            row.login=tab.offer?'save':tab.form&&this.logins.loaded&&!this.logins.never.has(new URL(tab.form.login).origin)?'fill':null;
            row.star=this.library.favorites.some(f=>f.url===stored(row.url));
            row.zoom=Math.round(tab.wc.getZoomFactor()*100);
        }
        return {...state,exporting:this.mp4?{id:this.mp4.id,percent:this.mp4.percent}:null,saveError:this.saveError};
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
            this.mp4={id:job.id,controller,percent:0};
            const cancel=()=>controller.abort();
            this.host.once('closed',cancel);
            try{
                const file=await require('./mp4').exportMP4(this.output,job.id,job.result.sha256,controller.signal,n=>{this.mp4.percent=n});
                if(!this.stopping)require('electron').shell.showItemInFolder(file);
                return true;
            }catch(e){
                if(controller.signal.aborted)return false;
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
            const {post,episode}=require('./posts');
            const podcast=episode(p.url);
            if(podcast&&p.format===undefined)return {episode:podcast.id,provider:podcast.site,formats:['m4a','mp3']};
            if(p.format!==undefined)check(podcast&&['mp3','m4a'].includes(p.format),'INVALID_AUDIO_FORMAT');
            if(!podcast&&/^https:\/\/(?:music\.youtube\.com|podcast\.ru)\//i.test(p.url))throw Error('EPISODE_REQUIRED');
            const {assetPage}=require('./post-assets');
            const pub=podcast||post(p.url),asset=assetPage(p.url);
            const video=['Podcast.ru','YouTube','TikTok','Facebook','LinkedIn','9GAG'].includes(pub?.site)||
                (pub?.site==='X'&&!p.full&&!!require('./posts').singleVideo(p.url));
            check(video||asset,'USE_MEDIA_FOR_THIS_ITEM');
            if(!this.publicSession){
                this.publicSession=require('electron').session.fromPartition('public-link-'+require('node:crypto').randomUUID());
                require('./policy').secure(this.publicSession,null,true);
            }
            const target=video?pub:asset;
            const source={id:null,responses:new Map(),wc:{session:this.publicSession,isDestroyed:()=>false,getURL:()=>target.url}};
            if(podcast)return this.start(source,'post',600,target.url,undefined,undefined,undefined,{podcastFormat:p.format});
            return this.start(source,video?'post':target.site==='Suno'?'audio':target.site==='X'&&p.full===true?'image':'preview',600,target.url);
        }
        if(a==='logins'){
            try{return await this.logins.command(p);}
            catch(e){return {error:/^[A-Z_]+$/.test(e.message)?e.message:'VAULT_UNAVAILABLE'};}
        }
        if(['record','screenshot'].includes(a))check(!this.tab(p.tab).blocked,'PRIVATE_PAGE');
        if(a==='restore')return this.restore();
        if(a==='spaces'||a==='control')return dashboard(p);
        if(a==='recent')return this.library.recent();
        if(a==='suggestHeight'){
            this.suggestHeight=Math.max(0,Math.min(192,Number(p.height)|0));
            this.layout();return true;
        }
        if(a==='siteCover'){
            check(p.bank===0||p.bank===1,'INVALID_GROUP');
            this.covers??=new (require('./site-covers').Covers)(this.library);
            return this.covers.get(p.bank,p.url,p.refresh===true);
        }
        if(a==='sites'){
            check(p.bank===0||p.bank===1,'INVALID_GROUP');
            if(p.url!==undefined){
                const previous=this.library.sites[p.bank].slice();
                this.library.editSite(p);
                try{this.library.save(this.status());}
                catch{this.library.sites[p.bank]=previous;throw Error('SAVE_FAILED');}
                this.covers??=new (require('./site-covers').Covers)(this.library);
                if(p.remove){try{this.covers.prune();}catch{this.notice='Cover cleanup failed';}}
                else this.covers.get(p.bank,this.library.sites[p.bank].at(-1).url,true).catch(()=>{});
            }
            return this.library.sites[p.bank];
        }
        if(a==='library')return {history:this.library.history,favorites:this.library.favorites};
        if(a==='clearHistory'){this.library.history=[];this.persist();return true;}
        if(a==='cover'){this.covered=!!p.value;this.layout();return true;}
        if(a==='navigate'){
            check(!this.closing,'BROWSER_CLOSED');
            const url=destination(p.url,this.library.engine);
            if(!p.tab)return {tab:await this.open(url)};
            const t=this.tab(p.tab);
            if(t.origins?.[0]!== (url.startsWith('http:')?new URL(url).origin:undefined))return {tab:await this.open(url)};
            try{await this.loadPage(t,url);}catch{throw Error('PAGE_UNAVAILABLE');}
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
