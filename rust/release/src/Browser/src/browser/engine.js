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

const {currentInstagramPhoto}=require('./instagram');
function instagram(url){
    if(!/^https:\/\//i.test(url))return false;
    const u=new URL(url);
    return u.protocol==='https:'&&['instagram.com','www.instagram.com'].includes(u.hostname);
}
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
        if(node.tagName==='A' && !(desktop&&/^(mpd|m3u8)$/.test(ext)) && (!node.hasAttribute('download')||desktop) && !/^(mp4|m4v|mov|webm|mkv|mp3|wav|aac|ogg|flac|m4a|vtt|srt|png|jpg|jpeg|webp|gif|avif)$/.test(ext))continue;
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
    if(desktop)for(const n of document.querySelectorAll('video source[src],link[itemprop="contentUrl"]')){
        const src=n.src||n.href;
        if(/\.(mp4|webm|mpd|m3u8)([?#]|$)/i.test(src))asset(n,src,'Video · '+new URL(src).hostname);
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
    const info={title:document.title.slice(0,150),items};
    if(desktop&&/^(www\.)?yaplakal\.(com|ru)$/.test(location.hostname)){
        const ids=new Set();
        for(const node of document.querySelectorAll('div[rel="yapfiles"],iframe[src]')){
            let code=node.id.match(/^yfp-\d+-([a-zA-Z0-9_-]+)$/)?.[1];
            if(!code&&node.src?.startsWith('https://api.yapfiles.ru/get_player/'))code=new URL(node.src).searchParams.get('v');
            if(code&&/^[a-zA-Z0-9_-]{6,80}$/.test(code))ids.add(code);
            if(ids.size>=12)break;
        }
        info.yap=[...ids];
    }
    return info;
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
    // A personal direct save can use the site's own session. Gallery choices remain explicit.
    const signedIn=job.pick?job.pick.authenticated:!!(job.desktop&&job.kind==='download'&&tab.mediaAccess&&
        !tab.origins&&url.startsWith('https:')&&new URL(url).origin===new URL(tab.wc.getURL()).origin);
    job.authenticated=!!signedIn;
    let response=tab.responses?await require('./streams').request(tab,url,signal,{},signedIn):await tab.wc.session.fetch(url,{redirect:'error',signal,credentials:tab.origins?'omit':'same-origin'});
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
            const inset=this.suggestHeight||0;
            t.view.setBounds({x:4,y:94+inset,width:Math.max(1,width-8),height:Math.max(1,height-122-inset)});
            t.view.setVisible(show);
            t.wc.setAudioMuted((!show&&!t.background)||!!t.muted);
        }
    }
    async open(raw,publicPage=false,background=false){
        check(this.tabs.size<8,'TAB_LIMIT');
        const u=address(raw,publicPage?null:this.origins);
        if(publicPage)check(u.protocol==='https:','PUBLIC_HTTPS_ONLY');
        const id=randomUUID(),agent=!this.host;
        const origins=publicPage?null:agent?this.origins:u.protocol==='http:'?[u.origin]:null;
        const partition=agent&&this.space&&!this.replaying
            ? 'agent-'+this.space+(publicPage?'-public':'-restricted')
            :agent?'agent-'+id:origins?'local-'+id:'persist:tonfeld-browser';
        const ses=session.fromPartition(partition);
        if(!this.sessions.has(partition)){
            secure(ses,origins,agent,null,this.acceptDownload?.bind(this));this.sessions.set(partition,ses);
        }
        const preferences={session:ses,sandbox:true,nodeIntegration:false,contextIsolation:true,
            backgroundThrottling:true,webSecurity:true,webviewTag:false,disableDialogs:true,
            autoplayPolicy:agent?'no-user-gesture-required':'document-user-activation-required'};
        if(!agent && this.loginPreload){
            preferences.preload=origins?path.join(__dirname,'media-preload.js'):this.loginPreload;
            preferences.additionalArguments=['--tonfeld-desktop-media'];
        }
        const view=agent?new BrowserWindow({width:1280,height:720,show:false,frame:false,webPreferences:preferences}):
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
        this.tabs.set(id,tab);if(!background||!this.selected)this.selected=id;
        if(this.host)this.host.contentView.addChildView(view);
        this.layout();
        try{await this.loadPage(tab,u.href);check(this.tabs.has(id),'TAB_CLOSED');}
        catch{this.remove(id);throw Error('PAGE_UNAVAILABLE');}
        return id;
    }
    remove(id){
        const t=this.tabs.get(id);if(!t)return;
        for(const j of this.jobs.values())if(j.tab===id&&j.kind==='record'&&!j.finished)j.stop=true;
        this.tabs.delete(id);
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
                return {started:j.started,documentId:j.documentId,peaks:j.peaks,meters:kind==='record'?require('./screencast').live(j):undefined,replaces:j.replaces,resumed:j.resumed,recoverable:j.recoverable,id,tab,kind,phase,bytes,total,pick,result,error,levels,markers,remaining,actual,shortcut,elapsedMs,elapsed:Math.floor(elapsedMs/1000)};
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
        const job={started:Date.now(),documentId:tab.documentId,...record,pick,desktop:!!this.host||!!record?.surface,id:randomUUID(),tab:tab.id,kind,seconds,language,bytes:0,phase:kind==='record'?'starting':'downloading',abort:new AbortController()};
        this.jobs.set(job.id,job);
        const page=tab.wc?.getURL(),documentId=tab.documentId;
        if(pending.length||(kind!=='record'&&this.downloads?.held))job.phase='queued';
        job.variant=variant;job.transferToken=token;
        job.done=Promise.resolve(pending.at(-1)?.done).then(async()=>{
            if(job.kind!=='record')await this.downloads?.wait(job.abort.signal);
            job.abort.signal.throwIfAborted();
            if((this.host||pick)&&tab.wc)check((!tab.blocked||job.kind!=='record'&&tab.mediaAccess)&&!tab.wc.isDestroyed()&&page===tab.wc.getURL()&&(job.kind==='record'||documentId===tab.documentId),'PAGE_CHANGED');
            if(job.phase==='queued')job.phase='downloading';
            return this.save(tab,job,url);
        }).then(result=>{job.result=result;job.phase='complete';}).catch(e=>{
            job.phase=job.abort.signal.aborted?'cancelled':'failed';
            if(e.code==='TOOL_FAILED'&&e.message.includes('Format not on whitelist'))e=Error('UNSUPPORTED_MEDIA_FORMAT');
            if(job.podcastFormat&&e.message==='ACCESS_REQUIRED')e=Error('EPISODE_UNAVAILABLE');
            job.error=job.phase==='cancelled'?undefined:/^[A-Z_]+$/.test(e.message)?e.message:'BROWSER_JOB_FAILED';
        }).finally(()=>{delete job.transferToken;delete job.oldTransfer;delete job.view;delete job.variant;delete job.ig;job.finished=true;});
        return {jobId:job.id};
    }
    async save(tab,job,url){
        const source=job.surface?'mac-'+job.surface:publicSource(url||tab.wc.getURL());
        const assetJob=['audio','preview','image'].includes(job.kind);
        const podcast=job.podcastFormat&&require('./posts').episode(url);
        const publication=podcast|| (job.surface?null:assetJob?require('./post-assets').assetPage(url):post(url||tab.wc.getURL()));
        const picker=job.kind==='record'?null:this.downloads;
        const root=picker?await picker.target():this.output;
        if(!picker?.custom)await fs.mkdir(root,{recursive:true,mode:0o700});
        check(await fs.realpath(root)===root,'INVALID_OUTPUT');
        const disk=await fs.statfs(root);
        check(disk.bavail*disk.bsize>1024**3,'LOW_DISK_SPACE');
        const dir=await fs.mkdtemp(path.join(root,'.partial-'));
        const tx=await require('./native.cjs').pin(dir);
        const destination=path.join(root,job.kind+'-'+job.id);
        const signal=job.abort.signal;
        let preserve=false;
        try{
            if(job.yap)url=await require('./discovery').yapFile(tab,job.yap,AbortSignal.any([signal,AbortSignal.timeout(10000)]));
            if(assetJob)url=await require('./post-assets').publicAsset(tab,publication,job);
            const file=job.ig?.kind==='video'?await require('./instagram').save(tab,job,dir):podcast?await require('./posts').fetchEpisode(tab,podcast,job,dir):job.variant?await require('./streams').assemble(tab,url,job.variant,dir,job):job.kind==='record'?await capture(tab.wc,job,dir):['post','subtitles'].includes(job.kind)?await fetchPost(url,dir,job):await download(tab,url,job,dir);
            const jpeg=/\.jpe?g$/i.test(file)&&['download','image','preview'].includes(job.kind);
            const checks=await Promise.allSettled([
                /\.(srt|vtt)$/.test(file)?null:probe(file,{signal,inputArgs:[...(job.podcastFormat==='m4a'?['-show_chapters']:[]),'-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,wav,mp3,flac,aac,image2,png_pipe,jpeg_pipe,webp_pipe,gif'+(jpeg?',jpeg_mpf':'')]}),digest(file,{signal}),fs.stat(file)
            ]);
            for(const result of checks)if(result.status==='rejected')throw result.reason;
            const [meta,checksum,stat]=checks.map(r=>r.value);
            if(/\.(srt|vtt)$/i.test(file)){
                check(job.bytes<=8*1024**2,'CAPTION_LIMIT');
                const text=await fs.readFile(file,'utf8');
                check(/^\uFEFF?(WEBVTT|\s*\d+\s+\d+:\d+:\d+[,.]\d+ -->)/.test(text),'INVALID_CAPTIONS');
            }
            const streams=job.podcastFormat?podcastStreams(meta,job):meta?.streams;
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
            if(job.expectedHeight)check(tracks.some(t=>t.type==='video'&&t.height===job.expectedHeight)&&tracks.some(t=>t.type==='audio'),'QUALITY_CHANGED');
            if(job.pick){
                const k=job.pick.kind;
                check(tracks.some(t=>t.type===(k==='image'?'video':k)),'INVALID_MEDIA');
                if(k==='image')check(tracks.length===1&&['mjpeg','png','gif','webp','av1'].includes(tracks[0].codec),'INVALID_IMAGE');
            }
            const recording=job.kind==='record'?{source:job.surface||'tab',config:job.config,actual:job.actual,peak:job.peak,peaks:job.peaks,markers:job.markers,activeMs:job.durationMs}:undefined;
            const receipt={recording,gallery:job.pick,publication:publication||undefined,schema:'tonfeld-browser/1',source,kind:job.kind,name:path.basename(file),createdAt:new Date().toISOString(),
                duration:Number(meta?.format.duration)||null,tracks,sha256:checksum,bytes:stat.size};
            const retire=async()=>{
                if(job.oldTransfer)await require('./transfer').discard(job.oldTransfer).catch(()=>{});
            };
            if(['download','preview','image','audio','post'].includes(job.kind)){
                const prior=await require('./retained').retained(root,receipt,signal);
                if(prior){await retire();return prior;}
            }
            signal.throwIfAborted();
            if(picker&&this.host){
                const result=await require('./flat').publish(picker,root,file,receipt,url,job.id,signal,tx,job);
                await retire();
                return result;
            }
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
        if(a==='pendingTakes')return (await take.scan(this.output)).map(x=>({id:x.data.id,bytes:x.bytes,source:x.data.source,markers:x.data.markers?.length||0}));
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
            // Electron waits for subresources before running the isolated DOM scan.
            // A desktop Media click can already use validated, document-bound embeds.
            const early=t.embeds?.length||singleVideo(current)||[...t.responses?.values()||[]].some(x=>x.manifest||/^(Video · |video\/)/.test(x.label));
            const info=this.host&&early&&wc.isLoading()
                ?{items:[],yap:t.embeds?.slice(),title:wc.getTitle().slice(0,150)}
                :await isolated(wc,snapshot,randomUUID(),!!t.responses);
            check(current===wc.getURL()&&doc===t.documentId,'PAGE_CHANGED');
            if(t.responses){check(!t.blocked||t.mediaAccess,'TAB_NOT_READY');require('./discovery').options(t,info);}
            t.scanned=current;
            const pub=singleVideo(current);
            if(t.responses){
                const asset=require('./post-assets').assetPage(current);
                if(asset?.site==='X')info.items.unshift({id:'public-image',kind:'media',label:'X · Full size photo'});
                if(asset&&asset.site!=='Suno')info.items.unshift({id:'public-asset',kind:'media',label:asset.site+' · Social preview'});
            }
            if(this.host&&t.responses&&require('./posts').episode(current))
                info.items.unshift({id:'episode-audio',kind:'media',label:'Podcast · Audio (MP3 / M4A)'});
            if(pub)info.items.unshift({id:'publication',kind:'media',label:pub.site+' · Video'});
            if(this.host&&t.responses&&!wc.isLoading()&&instagram(current)){
                const item=post(current);
                t.igScan=null;
                if(item?.site==='Instagram'){
                    const ig=require('./instagram');
                    const data=await ig.inspect(t,item.id);
                    if(data&&ig.options(data).length){
                        t.igScan={code:item.id,doc:data.doc};
                        info.items=ig.options(data).concat(info.items.filter(x=>!['publication','public-asset'].includes(x.id)));
                        return info;
                    }
                }
                const photo=await isolated(wc,currentInstagramPhoto);
                check(current===wc.getURL()&&doc===t.documentId,'PAGE_CHANGED');
                if(photo)info.items.unshift({id:'instagram-current',kind:'media',label:'Instagram · Current photo'});
            }
            return info;
        }
        if(a==='subtitles'||a==='download'&&p.ref==='publication'){
            check(t.scanned===wc.getURL(),'SCAN_AGAIN');
            const pub=singleVideo(t.scanned);check(pub,'POST_REQUIRED');
            if(a==='subtitles')check(p.language,'LANGUAGE_REQUIRED');
            return this.start(t,a==='subtitles'?'subtitles':'post',600,pub.url,a==='subtitles'?p.language:null);
        }
        if(a==='screenshot')return (await wc.capturePage()).resize({width:960}).toPNG().toString('base64');
        if(a==='record'){
            const config=take.settings(p,!!this.host);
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
                    check(!t.view.isVisible()&&![...this.jobs.values()].some(j=>!j.finished),'BROWSER_BUSY');
                    t.view.setContentSize(config.width,config.height);
                }
            }
            return this.start(t,'record',p.seconds??600,null,null,null,null,{config,markers:[],view:config.pointer?t.view:null});
        }
        if(a==='download'){
            if(this.host&&t.responses&&['ig-current','ig-all'].includes(p.ref)){
                const item=post(wc.getURL());
                check(item?.site==='Instagram','SCAN_AGAIN');
                return require('./instagram').enqueue(this,t,p.ref,item.id);
            }
            if(this.host&&t.responses&&p.ref==='instagram-current'){
                const page=wc.getURL(),doc=t.documentId;
                check(instagram(page)&&(!t.blocked||t.mediaAccess),'SCAN_AGAIN');
                const photo=await isolated(wc,currentInstagramPhoto);
                check(photo&&doc===t.documentId&&page===wc.getURL(),'SCAN_AGAIN');
                return this.start(t,'download',600,photo.src);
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
function podcastStreams(meta,job){
    // ffprobe exposes ID3 APIC and MP4 cover art as attached video streams.
    // FFmpeg writes a QuickTime text data track for chapter titles in M4A.
    const all=meta?.streams||[];
    const chapterTrack=job.podcastFormat==='m4a'&&Array.isArray(meta?.chapters)&&meta.chapters.length>0&&
        all.filter(s=>s.codec_type==='data').length===1
        ?all.find(s=>s.codec_type==='data'&&s.codec_name==='bin_data'&&s.codec_tag_string==='text'):null;
    const streams=all.filter(s=>s!==chapterTrack&&!(s.codec_type==='video'&&
        s.disposition?.attached_pic===1&&['mjpeg','png','webp'].includes(s.codec_name)));
    check(streams.length===1&&streams[0].codec_type==='audio','PODCAST_TRACKS');
    check(streams[0].codec_name===(job.podcastFormat==='mp3'?'mp3':'aac'),'PODCAST_CODEC');
    const duration=Number(meta.format?.duration);
    check(Number.isFinite(duration)&&duration>0,'PODCAST_DURATION');
    if(job.expectedSeconds)check(Math.abs(duration-job.expectedSeconds)<0.25,'PODCAST_LENGTH_CHANGED');
    return streams;
}
module.exports={Browser,podcastStreams};
