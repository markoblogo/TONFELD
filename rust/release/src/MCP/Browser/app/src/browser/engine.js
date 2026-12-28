'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {session,BrowserWindow,WebContentsView}=require('electron');
const {address,check,publicSource,secure,randomUUID}=require('./policy');
const {post,fetchPost,singleVideo}=require('./posts');
const {capture}=require('./record');
const take=require('./take');
const {probe}=require('../studio-prototype/media');
const {digest}=require('../studio-prototype/session');

function snapshot(prefix,desktop) {
    const items=[],nodes=new Map();
    const add=(node,url,kind,label)=>{
        if(items.length>=120)return;
        const id=prefix+'-'+items.length;
        nodes.set(id,{node,url});
        items.push({id,kind,...(desktop&&url?{src:url}:{}),label:String(label||kind).replace(/\s+/g,' ').slice(0,100)});
    };
    for(const node of [...document.querySelectorAll('audio,video'),...document.querySelectorAll('a[href],track[src]')]){
        const url=node.currentSrc||node.src||node.href||node.querySelector('source[src]')?.src;
        if(!url || !/^https?:/.test(url))continue;
        const ext=new URL(url).pathname.split('.').pop().toLowerCase();
        if(node.tagName==='A' && !(desktop&&/^(mpd|m3u8)$/.test(ext)) && !node.hasAttribute('download') && !/^(mp4|m4v|mov|webm|mkv|mp3|wav|aac|ogg|flac|m4a|vtt|srt|png|jpg|jpeg|webp|gif|avif)$/.test(ext))continue;
        add(node,url,'media',[node.tagName,node.videoHeight?node.videoHeight+'p':'',node.srclang,ext.length<=6?ext:'',node.innerText||node.getAttribute('aria-label')].filter(Boolean).join(' · '));
    }
    const seen=new Set([...nodes.values()].map(row=>row.url));
    const asset=(node,url,label)=>{
        if(!url||seen.has(url)||!/^https?:/.test(url))return;
        seen.add(url);add(node,url,'media',label);
    };
    for(const n of document.querySelectorAll('meta[property="og:audio"],meta[property="og:audio:url"],meta[property="og:video:secure_url"],meta[property="og:video"]')){
        if(n.getAttribute('property').startsWith('og:audio')||/\.(mp3|wav|m4a|mp4|webm|mov)([?#]|$)/i.test(n.content))asset(n,n.content,'Post · '+n.getAttribute('property').slice(3));
    }
    const images=[...document.images].filter(n=>n.naturalWidth>=120&&n.naturalHeight>=80).sort((a,b)=>{
        const score=n=>n.naturalWidth*n.naturalHeight*(n.closest('article,main')?10:1)*(n.getBoundingClientRect().bottom>0&&n.getBoundingClientRect().top<innerHeight?4:1);
        return score(b)-score(a);
    });
    for(const n of images){
        let src=n.currentSrc||n.src;
        try{
            const u=new URL(src);
            if(u.hostname==='pbs.twimg.com'&&u.pathname.startsWith('/media/')){
                u.searchParams.set('name','orig');asset(n,u.href,'X · Full size');
            }
        }catch{}
        asset(n,src,'Image · '+n.naturalWidth+'×'+n.naturalHeight+' '+n.alt.slice(0,40));
    }
    for(const n of document.querySelectorAll('meta[property="og:image"],video[poster]'))asset(n,n.content||n.poster,'Cover / preview');
    for(const n of document.querySelectorAll('button,a[href],[role=button],video,audio')){
        if(n.getClientRects().length && !n.disabled)add(n,null,n.tagName.toLowerCase(),n.getAttribute('aria-label')||n.innerText);
    }
    globalThis.tfRefs=nodes;
    return {title:document.title.slice(0,150),items};
}
async function interact(id,action,time){
    const row=globalThis.tfRefs?.get(id);
    if(!row?.node.isConnected)throw Error('STALE_REFERENCE');
    const n=row.node;
    if(action==='url'){
        if(!row.url)throw Error('MEDIA_REQUIRED');
        if(n instanceof HTMLMediaElement&&row.url!==(n.currentSrc||n.src||n.querySelector('source[src]')?.src))throw Error('STALE_REFERENCE');
        if(n.tagName==='IMG'&&row.url!==n.currentSrc&&row.url!==n.src&&!row.url.startsWith('https://pbs.twimg.com/media/'))throw Error('STALE_REFERENCE');
        return row.url;
    }
    if(action==='click'){n.click();return true;}
    if(!(n instanceof HTMLMediaElement))throw Error('NOT_MEDIA');
    if(action==='play')await n.play();
    if(action==='pause')n.pause();
    if(action==='seek'){if(!Number.isFinite(time)||time<0)throw Error('INVALID_TIME');
        const src=n.currentSrc;
        if(row.url&&src&&row.url!==src)throw Error('STALE_REFERENCE');
        const pending=globalThis.tfPendingSeeks??=new WeakMap();
        pending.get(n)?.('STALE_REFERENCE');
        await new Promise((resolve,reject)=>{
            const finish=reason=>{
                clearTimeout(timer);
                for(const name of ['seeked','error','emptied'])n.removeEventListener(name,done);
                pending.delete(n);
                if(reason)reject(Error(reason));else resolve();
            };
            const done=e=>{
                if(!n.isConnected||n.currentSrc!==src)return finish('STALE_REFERENCE');
                if(e?.type==='seeked'&&n.seeking)return;
                finish(e?.type==='error'||e?.type==='emptied'||n.seeking||Math.abs(n.currentTime-time)>.5?'SEEK_UNAVAILABLE':null);
            };
            const timer=setTimeout(()=>finish('SEEK_UNAVAILABLE'),4000);
            pending.set(n,finish);
            for(const name of ['seeked','error','emptied'])n.addEventListener(name,done);
            try{n.currentTime=time;if(!n.seeking)done();}catch{finish('SEEK_UNAVAILABLE');}
        });
    }
    return {time:n.currentTime,paused:n.paused};
}
const isolated=(wc,fn,...args)=>wc.executeJavaScriptInIsolatedWorld(1010,[{code:'('+fn.toString()+')(...'+JSON.stringify(args)+')'}],true);

async function download(tab,url,job,dir){
    const signal=job.abort.signal;
    address(url,tab.origins);
    let response=tab.responses?await require('./streams').request(tab,url,signal,{},job.pick?.authenticated):await tab.wc.session.fetch(url,{redirect:'error',signal,credentials:tab.origins?'omit':'same-origin'});
    check(response.status===200 && response.body,'DOWNLOAD_UNAVAILABLE');
    const ext=path.extname(new URL(url).pathname).toLowerCase();
    const type=response.headers.get('content-type')?.split(';')[0]||'';
    const suffix=({'image/png':'.png','image/jpeg':'.jpg','image/gif':'.gif','image/webp':'.webp','image/avif':'.avif','audio/flac':'.flac','audio/x-wav':'.wav','video/mp4':'.mp4','video/webm':'.webm','audio/mpeg':'.mp3','audio/wav':'.wav','audio/mp4':'.m4a','audio/ogg':'.ogg'})[type]||ext;
    check(/^\.(mp4|m4v|mov|webm|mkv|mp3|wav|aac|ogg|flac|m4a|vtt|srt|png|jpg|jpeg|webp|gif|avif)$/.test(suffix)
        && !/html|javascript|xml/.test(type),'UNSUPPORTED_DOWNLOAD');
    if(['image','preview'].includes(job.kind))check(/^image\//.test(type),'NOT_IMAGE');
    if(job.kind==='audio')check(/^audio\//.test(type),'NOT_AUDIO');
    if(job.pick)check(type.startsWith(job.pick.kind+'/')||type==='application/octet-stream','UNEXPECTED_MEDIA_TYPE');
    const target=path.join(dir,job.pick?'item-'+String(job.pick.index).padStart(2,'0')+suffix:(job.kind==='preview'?'preview':'original')+suffix);

    return require('./transfer').transfer(tab,url,job,target,response);
}
// Shared by anonymous workspaces within a single worker process.
const agentTabs=new Set();
function wake(tab){
    const {wc,view}=tab;
    if(tab.releasePaint)throw Error('BROWSER_BUSY');
    const hidden=!view.isVisible();
    function restore(){
        if(tab.releasePaint!==release)return;
        delete tab.releasePaint;
        if(!wc.isDestroyed())wc.setBackgroundThrottling(true);
        if(hidden&&!view.isDestroyed()){
            view.removeListener('hide',restore);
            view.setFocusable(true);
            view.setIgnoreMouseEvents(false);
            view.setOpacity(1);
        }
    }
    function release(){
        if(tab.releasePaint!==release)return;
        if(hidden&&!view.isDestroyed())view.hide();
        restore();
    }
    tab.releasePaint=release;
    try{
        wc.setBackgroundThrottling(false);
        if(hidden){
            view.setOpacity(0);
            view.setIgnoreMouseEvents(true);
            view.setFocusable(false);
            view.once('hide',restore);
            view.showInactive();
        }
        return release;
    }catch(error){release();throw error}
}
class Browser {
    constructor({host,output,origins,space}){
        this.space=space;
        this.host=host;this.output=output;this.origins=origins;
        this.tabs=new Map();this.jobs=new Map();this.visible=false;
        this.sessions=new Map();
    }
    tab(id=this.selected){const t=this.tabs.get(id);check(t && !t.wc.isDestroyed(),'UNKNOWN_TAB');return t;}
    layout(){
        if(!this.host || this.host.isDestroyed())return;
        const [width,height]=this.host.getContentSize();
        for(const t of this.tabs.values()){
            const show=this.visible && !this.covered && this.selected===t.id;
            t.view.setBounds({x:4,y:94,width:Math.max(1,width-8),height:Math.max(1,height-122)});
            t.view.setVisible(show);
            t.wc.setAudioMuted(!show||!!t.muted);
        }
    }
    async open(raw,publicPage=false){
        check(this.tabs.size<8 && (this.host||agentTabs.size<8),'TAB_LIMIT');
        const u=address(raw,publicPage?null:this.origins);
        if(publicPage)check(u.protocol==='https:','PUBLIC_HTTPS_ONLY');
        const id=randomUUID(),agent=!this.host;
        const origins=publicPage?null:agent?this.origins:u.protocol==='http:'?[u.origin]:null;
        const partition=agent&&this.space&&!this.replaying
            ? 'agent-'+this.space+(publicPage?'-public':'-restricted')
            :agent?'agent-'+id:origins?'local-'+id:'persist:tonfeld-browser';
        const ses=session.fromPartition(partition);
        if(!this.sessions.has(partition)){
            secure(ses,origins,agent);this.sessions.set(partition,ses);
        }
        const preferences={session:ses,sandbox:true,nodeIntegration:false,contextIsolation:true,
            backgroundThrottling:false,webSecurity:true,webviewTag:false,disableDialogs:true,
            autoplayPolicy:agent?'no-user-gesture-required':'document-user-activation-required'};
        if(agent)preferences.backgroundThrottling=true;
        if(!agent && this.loginPreload){
            preferences.preload=origins?path.join(__dirname,'media-preload.js'):this.loginPreload;
            preferences.additionalArguments=['--tonfeld-desktop-media'];
        }
        const view=agent?new BrowserWindow({width:1280,height:720,show:false,paintWhenInitiallyHidden:false,frame:false,webPreferences:preferences}):
            new WebContentsView({webPreferences:preferences});
        const wc=view.webContents;
        wc.setAudioMuted(true);
        wc.setWindowOpenHandler(()=>({action:'deny'}));
        wc.on('will-attach-webview',e=>e.preventDefault());
        wc.on('will-navigate',(e,url)=>{try{address(url,origins);}catch{e.preventDefault();}});
        wc.on('will-prevent-unload',e=>e.preventDefault());
        const tab={id,wc,view,origins,partition,wcSession:ses};
        if(agent&&this.space){
            view.on('close',event=>{
                if(this.tabs.has(id)){event.preventDefault();view.hide();}
            });
        }
        if(agent&&!this.replaying)require('./discovery').observe(this,tab);
        this.prepare?.(tab);
        wc.on('did-start-navigation',(_e,_url,inPlace,main)=>{
            if(main && !inPlace){
                tab.items=null;
                for(const j of this.jobs.values())if(j.tab===id&&j.kind==='record'&&!j.finished)j.stop=true;
            }
        });
        this.tabs.set(id,tab);this.selected=id;
        if(this.host)this.host.contentView.addChildView(view);
        this.layout();
        if(agent){
            agentTabs.add(tab);
            const retire=()=>this.remove(id);
            wc.once('render-process-gone',retire);
            wc.once('destroyed',retire);
            wc.on('unresponsive',()=>{
                if(!tab.hung)tab.hung=setTimeout(retire,4000);
            });
            wc.on('responsive',()=>{clearTimeout(tab.hung);tab.hung=null});
        }
        let deadline;
        try{
            if(agent)await Promise.race([wc.loadURL(u.href),new Promise((_,reject)=>{
                deadline=setTimeout(()=>reject(Error('NAVIGATION_TIMEOUT')),15000);
            })]);
            else await wc.loadURL(u.href);
            check(this.tabs.has(id),'TAB_CLOSED');}
        catch(error){
            this.remove(id);
            throw Error(error.message==='NAVIGATION_TIMEOUT'?'NAVIGATION_TIMEOUT':'PAGE_UNAVAILABLE');
        }finally{clearTimeout(deadline)}
        return id;
    }
    remove(id){
        const t=this.tabs.get(id);if(!t)return;
        for(const j of this.jobs.values())if(j.tab===id&&j.kind==='record'&&!j.finished)j.stop=true;
        t.releaseCanvas?.();clearTimeout(t.hung);agentTabs.delete(t);this.tabs.delete(id);
        if(this.host && !this.host.isDestroyed())this.host.contentView.removeChildView(t.view);
        if(!t.wc.isDestroyed()){if(this.host)t.wc.close();else t.view.destroy();}
        if(!t.partition.startsWith('persist:') && ![...this.tabs.values()].some(other=>other.partition===t.partition)){
            this.sessions.delete(t.partition);t.wcSession.clearStorageData().catch(()=>{});
        }
        if(this.selected===id)this.selected=[...this.tabs.keys()].at(-1);
        this.layout();
    }
    status(){
        return {selected:this.selected,tabs:[...this.tabs.values()].map(({wc,id})=>({id,title:wc.getTitle().slice(0,100),
            url:this.host?wc.getURL():publicSource(wc.getURL()),loading:wc.isLoading()})),
            jobs:[...this.jobs.values()].map(j=>{
                const {id,tab,kind,phase,bytes,total,pick,result,error,levels,markers,remaining,actual,shortcut}=j;
                const elapsedMs=j.durationMs??take.elapsed(j);
                return {replaces:j.replaces,resumed:j.resumed,recoverable:j.recoverable,id,tab,kind,phase,bytes,total,pick,result,error,levels,markers,remaining,actual:j.encoded??actual,shortcut,elapsedMs,elapsed:Math.floor(elapsedMs/1000)};
            })};
    }
    start(tab,kind,seconds,url,language,variant,pick,record){
        const pending=[...this.jobs.values()].filter(j=>!j.finished);
        const token=kind==='download'&&!variant&&JSON.stringify([tab.id,tab.documentId,url,pick?.index,pick?.kind,pick?.authenticated]);
        const same=token&&pending.find(j=>j.transferToken===token);
        if(same)return {jobId:same.id};
        check(!pending.length||(kind!=='record'&&pending.every(j=>j.kind!=='record')),'BROWSER_BUSY');
        check(pending.length<(pick?48:10),'QUEUE_FULL');
        check(Number.isInteger(seconds) && seconds>0 && seconds<=(kind==='record'?3600:600),'DURATION_LIMIT');
        if(this.jobs.size>=160)this.jobs.delete([...this.jobs.values()].find(j=>j.finished)?.id);
        const job={...record,pick,desktop:!!this.host||!!record?.surface,id:randomUUID(),tab:tab.id,kind,seconds,language,bytes:0,phase:kind==='record'?'starting':'downloading',abort:new AbortController()};
        this.jobs.set(job.id,job);
        const page=tab.wc?.getURL(),documentId=tab.documentId;
        if(pending.length)job.phase='queued';
        job.variant=variant;job.transferToken=token;
        job.done=Promise.resolve(pending.at(-1)?.done).then(()=>{
            job.abort.signal.throwIfAborted();
            if((this.host||pick)&&tab.wc)check((!tab.blocked||job.kind!=='record'&&tab.mediaAccess)&&!tab.wc.isDestroyed()&&page===tab.wc.getURL()&&(job.kind==='record'||documentId===tab.documentId),'PAGE_CHANGED');
            if(job.phase==='queued')job.phase='downloading';
            if(!this.host && kind==='record' && tab.wc && !tab.wc.isDestroyed()){
                // A bound game already owns a hidden, non-focusable running surface.
                if(tab.canvas?.sleep&&tab.canvas.sleep===tab.releasePaint){
                    job.releasePaint=tab.canvas.sleep;
                    delete tab.canvas.sleep;
                }else job.releasePaint=wake(tab);
            }
            return this.save(tab,job,url);
        }).then(result=>{job.result=result;job.phase='complete';}).catch(e=>{
            job.phase=job.abort.signal.aborted?'cancelled':'failed';
            job.error=job.phase==='cancelled'?undefined:/^[A-Z_]+$/.test(e.message)?e.message:'BROWSER_JOB_FAILED';
         }).finally(()=>{
            if(job.releasePaint&&job.releasePaint===tab.releasePaint&&tab.canvas){
                tab.canvas.sleep=job.releasePaint;
            }else job.releasePaint?.();
            delete job.releasePaint;
            delete job.transferToken;delete job.oldTransfer;delete job.view;delete job.variant;delete job.ig;job.finished=true;});
        return {jobId:job.id};
    }
    async save(tab,job,url){
        const source=job.surface?'mac-'+job.surface:publicSource(url||tab.wc.getURL());
        const assetJob=['audio','preview','image'].includes(job.kind);
        const publication=job.surface?null:assetJob?require('./post-assets').assetPage(url):post(url||tab.wc.getURL());
        await fs.mkdir(this.output,{recursive:true,mode:0o700});
        check(await fs.realpath(this.output)===this.output,'INVALID_OUTPUT');
        const disk=await fs.statfs(this.output);
        check(disk.bavail*disk.bsize>1024**3,'LOW_DISK_SPACE');
        const dir=await fs.mkdtemp(path.join(this.output,'.partial-'));
        const tx=await require('./native.cjs').pin(dir);
        const destination=path.join(this.output,job.kind+'-'+job.id);
        const signal=job.abort.signal;
        let preserve=false;
        try{
            if(assetJob)url=await require('./post-assets').publicAsset(tab,publication,job);
            const file=job.ig?.kind==='video'?await require('./instagram').save(tab,job,dir):job.variant?await require('./streams').assemble(tab,url,job.variant,dir,job):job.kind==='record'?await capture(tab.wc,job,dir):['post','subtitles'].includes(job.kind)?await fetchPost(url,dir,job):await download(tab,url,job,dir);
            const jpeg=/\.jpe?g$/i.test(file)&&['download','image','preview'].includes(job.kind);
            const ready=job.inspection;delete job.inspection;
            const checks=await Promise.allSettled([
                /\.(srt|vtt)$/.test(file)?null:ready?.meta??probe(file,{signal,inputArgs:['-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,wav,mp3,flac,aac,image2,png_pipe,jpeg_pipe,webp_pipe,gif'+(jpeg?',jpeg_mpf':'')]}),ready?.sha??digest(file,{signal}),fs.stat(file)
            ]);
            for(const result of checks)if(result.status==='rejected')throw result.reason;
            const [meta,checksum,stat]=checks.map(r=>r.value);
            if(/\.(srt|vtt)$/i.test(file)){
                check(job.bytes<=8*1024**2,'CAPTION_LIMIT');
                const text=await fs.readFile(file,'utf8');
                check(/^\uFEFF?(WEBVTT|\s*\d+\s+\d+:\d+:\d+[,.]\d+ -->)/.test(text),'INVALID_CAPTIONS');
            }
            const streams=meta?.streams;
            if(jpeg&&meta?.format.format_name==='jpeg_mpf'){
                // The first JPEG is the photograph. Other MPF entries may be gain maps.
                check(streams?.length&&streams.every(s=>s.codec_type==='video'&&s.codec_name==='mjpeg')
                    &&streams[0].width>0&&streams[0].height>0,'INVALID_IMAGE');
                streams.splice(1);
            }
            const tracks=streams?.map(s=>({type:s.codec_type,codec:s.codec_name,width:s.width,height:s.height,sampleRate:s.sample_rate}))||[];
            if(job.ig?.kind==='video'){
                const v=tracks.find(t=>t.type==='video');
                check(v&&v.width&&v.height&&Number(meta.format.duration)>0,'INVALID_MEDIA');
                if(job.ig.w)check(v.width===job.ig.w&&v.height===job.ig.h,'QUALITY_CHANGED');
                if(job.ig.sound)check(tracks.some(t=>t.type==='audio'),'AUDIO_MISSING');
            }
            if(job.kind==='record')check(tracks.filter(t=>t.type==='audio').length===Number(job.config.audio)+Number(job.config.mic)&&tracks.some(t=>t.type==='video'),'MISSING_CAPTURE_TRACK');
            if(job.kind==='record'&&job.config?.height===720)require('./hd720').verify(meta.streams);
            if(job.config?.fixed&&job.config.height!==720)check(tracks.some(t=>t.type==='video'&&t.width===1920&&t.height===1080),'QUALITY_CHANGED');
            if(job.expectedHeight)check(tracks.some(t=>t.type==='video'&&t.height===job.expectedHeight)&&tracks.some(t=>t.type==='audio'),'QUALITY_CHANGED');
            if(job.pick){
                const k=job.pick.kind;
                check(tracks.some(t=>t.type===(k==='image'?'video':k)),'INVALID_MEDIA');
                if(k==='image')check(tracks.length===1&&['mjpeg','png','gif','webp','av1'].includes(tracks[0].codec),'INVALID_IMAGE');
            }
            const recording=job.kind==='record'?{source:job.surface||'tab',config:job.config,actual:job.actual,peak:job.peak,markers:job.markers,activeMs:job.durationMs}:undefined;
            const receipt={recording,gallery:job.pick,publication:publication||undefined,schema:'tonfeld-browser/1',source,kind:job.kind,name:path.basename(file),createdAt:new Date().toISOString(),
                duration:Number(meta?.format.duration)||null,tracks,sha256:checksum,bytes:stat.size};
            if(recording&&!this.host){
                if(job.timeline)recording.sequence=job.timeline;
                recording.capture=job.actual;
                if(job.stopTiming)recording.stopTiming=job.stopTiming;
                const geometry=await require('./geometry').describe(file,meta.streams.find(s=>s.codec_type==='video'),job.config,job.viewport,signal,job.sampling,ready?.pts);
                Object.assign(recording,geometry);
                job.encoded=geometry.actual;
                if(geometry.encoded.width!==job.config.width||geometry.encoded.height!==job.config.height)recording.warning='SIZE_MISMATCH';
                if(job.timeline?.state==='complete'&&job.timeline.events.at(-1)?.endMs>geometry.cadence.lastMs){
                    job.timeline.state='interrupted';job.timeline.error='VIDEO_ENDED_EARLY';
                }
                if(!geometry.cadence.monotonic)recording.warning??='INVALID_TIMESTAMPS';
                if(geometry.sampling?.source.gapsOver50ms||geometry.cadence.maxGapMs>(job.timeline?50:100))recording.warning??='FRAME_GAP';
                if(job.timeline&&job.stopTiming){
                    recording.warning??=take.endWarning(job.stopTiming,geometry);
                    recording.warning??=job.timeline.warning;
                }
            }
            if(recording?.config.fixed){
                const warning=take.durationWarning(job.seconds,job.durationMs,receipt.duration,
                    meta.streams.find(s=>s.codec_type==='video'),job.config.videoDelayMs);
                if(warning)recording.warning=warning;
            }
            const retire=async()=>{
                if(job.oldTransfer)await require('./transfer').discard(job.oldTransfer).catch(()=>{});
            };
            if(['download','preview','image','audio','post'].includes(job.kind)){
                const prior=await require('./retained').retained(this.output,receipt,signal);
                if(prior){await retire();return prior;}
            }
            signal.throwIfAborted();
            await fs.writeFile(path.join(dir,'source.json'),JSON.stringify(receipt,null,2),{mode:0o600});
            signal.throwIfAborted();
            job.publishing=true;await require('./native.cjs').publish(tx,destination);
            await retire();
            if(recording)for(const name of ['capture.partial.webm','microphone.partial.webm','pending.json'])await fs.unlink(path.join(destination,name)).catch(()=>{});
            return {...receipt,file:path.join(destination,receipt.name)};
        }catch(e){
            if(job.kind==='record'&&(!signal.aborted||job.closing)&&job.bytes>0){
                preserve=true;
                await take.journal(dir,job,true).catch(()=>{});
            }
            throw e;
        }finally{if(!preserve&&!job.recoverable)await fs.rm(dir,{recursive:true,force:true});}
    }
    async command(p){
        const a=p.action;
        if(a==='status')return this.status();
        if(['pauseRecord','resumeRecord','mark'].includes(a))return take.control(this.jobs.get(p.jobId),a,p.label);
        if(a==='pendingTakes')return (await take.scan(this.output)).map(x=>({id:x.data.id,bytes:x.bytes}));
        if(a==='recoverTake'){
            check(![...this.jobs.values()].some(j=>!j.finished),'BROWSER_BUSY');
            const result=await take.recover(this.output,p.jobId);
            this.jobs.set(p.jobId,{id:p.jobId,kind:'record',phase:'complete',finished:true,result,bytes:result.bytes});
            return result;
        }
        if(a==='captions'){
            const pub=post(p.url);check(pub&&['YouTube','TikTok'].includes(pub.site)&&p.language,'POST_AND_LANGUAGE_REQUIRED');
            return this.start({id:null},'subtitles',600,pub.url,p.language);
        }
        if(a==='open'||a==='openPublic')return {tab:await this.open(p.url,p.action==='openPublic')};
        if(['stop','cancel'].includes(a)){
            const job=this.jobs.get(p.jobId);
            check(job && !job.finished,'UNKNOWN_JOB');
            if(a==='cancel'){check(!job.publishing,'ALREADY_COMMITTING');job.abort.abort();if(job.phase==='queued')job.phase='cancelled';}else {check(job.kind==='record','NOT_RECORDING');job.stop=true;}
            return {jobId:job.id};
        }
        const t=this.tab(p.tab),wc=t.wc;
        if(a==='select'){this.selected=t.id;this.layout();return true;}
        if(a==='close'){this.remove(t.id);return true;}
        if(a==='back'||a==='forward'){wc.navigationHistory[a==='back'?'goBack':'goForward']();return true;}
        if(a==='reload'){wc.reload();return true;}
        if(a==='snapshot'){
            const current=wc.getURL(),doc=t.documentId;
            const info=await isolated(wc,snapshot,randomUUID(),!!t.responses);
            check(current===wc.getURL()&&doc===t.documentId,'PAGE_CHANGED');
            if(t.responses){check(!t.blocked||t.mediaAccess,'TAB_NOT_READY');require('./discovery').options(t,info);}
            t.scanned=current;
            const pub=singleVideo(current);
            if(t.responses){
                const asset=require('./post-assets').assetPage(current);
                if(asset?.site==='X')info.items.unshift({id:'public-image',kind:'media',label:'X · Full size photo'});
                if(asset&&asset.site!=='Suno')info.items.unshift({id:'public-asset',kind:'media',label:asset.site+' · Social preview'});
            }
            t.igScan=null;
            const item=post(current);
            if(t.responses&&!t.blocked&&item?.site==='Instagram'){
                const ig=require('./instagram'),data=await ig.inspect(t,item.id);
                if(data&&ig.options(data).length){
                    t.igScan={code:item.id,doc:data.doc};
                    info.items=ig.options(data).concat(info.items.filter(x=>x.id!=='public-asset'));
                    return info;
                }
            }
            if(pub)info.items.unshift({id:'publication',kind:'media',label:pub.site+' · Video'});
            return info;
        }
        if(a==='subtitles'||a==='download'&&p.ref==='publication'){
            check(t.scanned===wc.getURL(),'SCAN_AGAIN');
            const pub=singleVideo(t.scanned);check(pub,'POST_REQUIRED');
            if(a==='subtitles')check(p.language,'LANGUAGE_REQUIRED');
            return this.start(t,a==='subtitles'?'subtitles':'post',600,pub.url,a==='subtitles'?p.language:null);
        }
        if(a==='screenshot'){
            const live=!this.host&&[...this.jobs.values()].find(j=>j.tab===t.id&&j.phase==='recording'&&j.preview);
            if(live)return live.preview();
            const release=this.host||t.releasePaint?null:wake(t);
            let timer;
            try{
                if(release)await new Promise(resolve=>setTimeout(resolve,200));
                const image=await Promise.race([wc.capturePage(),new Promise((_,reject)=>{
                    timer=setTimeout(()=>reject(Error('SCREENSHOT_TIMEOUT')),5000);
                })]);
                check(!image.isEmpty(),'NO_FRAME');
                return image.resize({width:960}).toPNG().toString('base64');
            }finally{clearTimeout(timer);release?.()}
        }
        if(a==='record'){
            const config=take.settings(p,!!this.host);
            // Only the bounded, silent sequence API (1–20 seconds) oversamples.
            if(!this.host&&t.sequence&&config.fixed&&!config.audio&&p.seconds<=20)config.captureFps=60;
            const canvasBound=!!t.canvas?.refs.size;
            const keepCanvas=canvasBound&&config.fixed&&t.canvas.sleep&&t.canvas.sleep===t.releasePaint;
            if(keepCanvas){
                check(!t.canvasBusy&&!t.canvas.down,'CANVAS_BUSY');
                t.canvas.refs.clear();
            }else if(!this.host)await t.releaseCanvas?.();
            if(!this.host&&p.highlight===true)config.pointer=true;
            check(!t.blocked&&!wc.isLoading()&&!wc.isDestroyed(),'TAB_NOT_READY');
            if(this.host)check(this.visible&&t.id===this.selected,'TAB_CHANGED');
            if(p.sourceId){
                const macSource=this.captureSources?.get(p.sourceId);
                check(this.host&&macSource&&this.sourcesUntil>Date.now(),'SELECT_SOURCE_AGAIN');
                this.captureSources=null;
                const surface=macSource.id.startsWith('screen:')?'screen':'window';
                return this.start({id:null},'record',p.seconds??600,null,null,null,null,{config,markers:[],macSource,surface});
            }
            if(!this.host){
                // A blocked sign-in helper frame does not make the entire video private.
                // Agent requests to Google Accounts remain denied by secure().
                check(!/^https:\/\/accounts\.google\./i.test(wc.getURL()),'PRIVATE_PAGE');
                if(p.quality){
                    check((keepCanvas||!t.view.isVisible())&&![...this.jobs.values()].some(j=>!j.finished),'BROWSER_BUSY');
                    // Preserve page layout for 720p. Resize the video, never the CSS viewport.
                    if(config.fixed&&config.height!==720){
                        // Use the display scale so the hidden 16:9 viewport fits on Retina Macs.
                        const display=require('electron').screen.getDisplayMatching(t.view.getBounds());
                        const units=Math.max(1,Math.floor(Math.min(canvasBound?80:120/display.scaleFactor,
                            display.workAreaSize.width/16,display.workAreaSize.height/9)));
                        t.view.setContentSize(units*16,units*9);
                    }else if(config.height!==720)t.view.setContentSize(config.width,config.height);
                }
            }
            return this.start(t,'record',p.seconds??600,null,null,null,null,{config,canvasBound,markers:[],view:config.pointer?t.view:null});
        }
        if(a==='download'){
            if(t.responses&&!t.blocked&&['ig-current','ig-all'].includes(p.ref)){
                const item=post(wc.getURL());
                check(item?.site==='Instagram'&&t.scanned===wc.getURL(),'SCAN_AGAIN');
                return require('./instagram').enqueue(this,t,p.ref,item.id);
            }
            if(t.responses&&['public-asset','public-image'].includes(p.ref)){
                check(t.scanned===wc.getURL(),'SCAN_AGAIN');
                return this.command({action:'save-link',url:t.scanned,full:p.ref==='public-image'});
            }
            if(t.options?.has(p.ref))return require('./discovery').resolve(this,t,p.ref);
            check(t.scanned===wc.getURL(),'SCAN_AGAIN');
            const url=await isolated(wc,interact,p.ref,'url');check(url,'MEDIA_REQUIRED');
            return this.start(t,'download',600,url);
        }
        check(['click','play','pause','seek'].includes(a),'UNKNOWN_ACTION');
        return isolated(wc,interact,p.ref,a,p.time);
    }
    async close(){
        for(const job of this.jobs.values())if(!job.finished){if(['recording','paused'].includes(job.phase))job.stop=true;else if(job.phase!=='finalizing'){job.closing=true;job.abort.abort();}}
        await Promise.allSettled([...this.jobs.values()].map(j=>j.done));
        for(const id of this.tabs.keys())this.remove(id);
    }
}
module.exports={Browser,wake};
