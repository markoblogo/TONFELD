'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {session,BrowserWindow,WebContentsView}=require('electron');
const {address,check,publicSource,secure,randomUUID}=require('./policy');
const {post,fetchPost}=require('./posts');
const {capture}=require('./record');
const {probe}=require('../studio-prototype/media');
const {digest}=require('../studio-prototype/session');

function snapshot(prefix) {
    const items=[],nodes=new Map();
    const add=(node,url,kind,label)=>{
        if(items.length>=120)return;
        const id=prefix+'-'+items.length;
        nodes.set(id,{node,url});
        items.push({id,kind,label:String(label||kind).replace(/\s+/g,' ').slice(0,100)});
    };
    for(const node of [...document.querySelectorAll('audio,video'),...document.querySelectorAll('a[href],track[src]')]){
        const url=node.currentSrc||node.src||node.href||node.querySelector('source[src]')?.src;
        if(!url || !/^https?:/.test(url))continue;
        const ext=new URL(url).pathname.split('.').pop().toLowerCase();
        if(node.tagName==='A' && !node.hasAttribute('download') && !/^(mp4|m4v|mov|webm|mkv|mp3|wav|aac|ogg|flac|m4a|vtt|srt|png|jpg|jpeg|webp|gif|avif)$/.test(ext))continue;
        add(node,url,'media',node.innerText||node.getAttribute('aria-label')||node.tagName+' · '+ext.slice(0,8));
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
        if(n.tagName==='IMG'&&row.url!==n.currentSrc&&row.url!==n.src&&!row.url.startsWith('https://pbs.twimg.com/media/'))throw Error('STALE_REFERENCE');
        return row.url;
    }
    if(action==='click'){n.click();return true;}
    if(!(n instanceof HTMLMediaElement))throw Error('NOT_MEDIA');
    if(action==='play')await n.play();
    if(action==='pause')n.pause();
    if(action==='seek'){if(!Number.isFinite(time)||time<0)throw Error('INVALID_TIME');n.currentTime=time;
        for(let i=0;i<80&&n.seeking;i++)await new Promise(r=>setTimeout(r,50));
        if(n.seeking||Math.abs(n.currentTime-time)>0.5)throw Error('SEEK_UNAVAILABLE');
    }
    return {time:n.currentTime,paused:n.paused};
}
const isolated=(wc,fn,...args)=>wc.executeJavaScriptInIsolatedWorld(1010,[{code:'('+fn.toString()+')(...'+JSON.stringify(args)+')'}],true);

async function download(tab,url,job,dir){
    const signal=job.abort.signal;
    address(url,tab.origins);
    const response=await tab.wc.session.fetch(url,{redirect:'error',signal,credentials:tab.origins?'omit':'same-origin'});
    check(response.status===200 && response.body,'DOWNLOAD_UNAVAILABLE');
    const ext=path.extname(new URL(url).pathname).toLowerCase();
    const type=response.headers.get('content-type')?.split(';')[0]||'';
    const suffix=({'image/png':'.png','image/jpeg':'.jpg','image/gif':'.gif','image/webp':'.webp','image/avif':'.avif','audio/flac':'.flac','audio/x-wav':'.wav','video/mp4':'.mp4','video/webm':'.webm','audio/mpeg':'.mp3','audio/wav':'.wav','audio/mp4':'.m4a','audio/ogg':'.ogg'})[type]||ext;
    check(/^\.(mp4|m4v|mov|webm|mkv|mp3|wav|aac|ogg|flac|m4a|vtt|srt|png|jpg|jpeg|webp|gif|avif)$/.test(suffix)
        && !/html|javascript|xml/.test(type),'UNSUPPORTED_DOWNLOAD');
    const target=path.join(dir,'original'+suffix);
    const file=await fs.open(target,'wx',0o600);
    const disk=await fs.statfs(dir);
    const budget=Math.min(4*1024**3,disk.bavail*disk.bsize-512*1024**2);
    job.total=Number(response.headers.get('content-length'))||null;
    try{
        check(!job.total || job.total<=budget,'SIZE_LIMIT');
        for await(const part of response.body){
            signal.throwIfAborted();job.bytes+=part.length;
            check(job.bytes<=budget,'SIZE_LIMIT');await file.writeFile(part);
        }
        check(job.bytes>0 && (!job.total || response.headers.get('content-encoding') || job.total===job.bytes),'SHORT_DOWNLOAD');
    }finally{await file.close();}
    return target;
}
class Browser {
    constructor({host,output,origins}){
        this.host=host;this.output=output;this.origins=origins;
        this.tabs=new Map();this.jobs=new Map();this.visible=false;
        this.sessions=new Map();
    }
    tab(id=this.selected){const t=this.tabs.get(id);check(t && !t.wc.isDestroyed(),'UNKNOWN_TAB');return t;}
    layout(){
        if(!this.host || this.host.isDestroyed())return;
        const [width,height]=this.host.getContentSize();
        for(const t of this.tabs.values()){
            const show=this.visible && this.selected===t.id;
            t.view.setBounds({x:4,y:94,width:Math.max(1,width-8),height:Math.max(1,height-122)});
            t.view.setVisible(show);
            t.wc.setAudioMuted(!show);
        }
    }
    async open(raw,publicPage=false){
        check(this.tabs.size<8,'TAB_LIMIT');
        const u=address(raw,publicPage?null:this.origins);
        if(publicPage)check(u.protocol==='https:','PUBLIC_HTTPS_ONLY');
        const id=randomUUID(),agent=!this.host;
        const origins=publicPage?null:agent?this.origins:u.protocol==='http:'?[u.origin]:null;
        const partition=agent?'agent-'+id:origins?'local-'+id:'persist:tonfeld-browser';
        const ses=session.fromPartition(partition);
        if(!this.sessions.has(partition)){
            secure(ses,origins,agent);this.sessions.set(partition,ses);
        }
        const preferences={session:ses,sandbox:true,nodeIntegration:false,contextIsolation:true,
            backgroundThrottling:false,webSecurity:true,webviewTag:false,disableDialogs:true,
            autoplayPolicy:agent?'no-user-gesture-required':'document-user-activation-required'};
        const view=agent?new BrowserWindow({width:1280,height:720,show:false,frame:false,webPreferences:preferences}):
            new WebContentsView({webPreferences:preferences});
        const wc=view.webContents;
        wc.setAudioMuted(true);
        wc.setWindowOpenHandler(()=>({action:'deny'}));
        wc.on('will-attach-webview',e=>e.preventDefault());
        wc.on('will-navigate',(e,url)=>{try{address(url,origins);}catch{e.preventDefault();}});
        wc.on('will-prevent-unload',e=>e.preventDefault());
        const tab={id,wc,view,origins,partition,wcSession:ses};
        wc.on('did-start-navigation',(_e,_url,inPlace,main)=>{
            if(main && !inPlace){
                tab.items=null;
                for(const j of this.jobs.values())if(j.tab===id && j.kind==='record' && j.phase==='recording')j.stop=true;
            }
        });
        this.tabs.set(id,tab);this.selected=id;
        if(this.host)this.host.contentView.addChildView(view);
        this.layout();
        try{await wc.loadURL(u.href);}
        catch{this.remove(id);throw Error('PAGE_UNAVAILABLE');}
        return id;
    }
    remove(id){
        const t=this.tabs.get(id);if(!t)return;
        for(const j of this.jobs.values())if(j.tab===id && j.kind==='record' && !j.finished)j.abort.abort();
        this.tabs.delete(id);
        if(this.host && !this.host.isDestroyed())this.host.contentView.removeChildView(t.view);
        if(!t.wc.isDestroyed()){if(this.host)t.wc.close();else t.view.destroy();}
        if(!t.partition.startsWith('persist:')){
            this.sessions.delete(t.partition);t.wcSession.clearStorageData().catch(()=>{});
        }
        if(this.selected===id)this.selected=[...this.tabs.keys()].at(-1);
        this.layout();
    }
    status(){
        return {selected:this.selected,tabs:[...this.tabs.values()].map(({wc,id})=>({id,title:wc.getTitle().slice(0,100),
            url:this.host?wc.getURL():publicSource(wc.getURL()),loading:wc.isLoading()})),
            jobs:[...this.jobs.values()].map(({id,tab,kind,phase,bytes,total,started,result,error})=>
                ({id,tab,kind,phase,bytes,total,elapsed:started?Math.floor((Date.now()-started)/1000):0,result,error}))};
    }
    start(tab,kind,seconds,url,language){
        check(![...this.jobs.values()].some(j=>!j.finished),'BROWSER_BUSY');
        check(Number.isInteger(seconds) && seconds>0 && seconds<=600,'DURATION_LIMIT');
        if(this.jobs.size>=20)this.jobs.delete(this.jobs.keys().next().value);
        const job={id:randomUUID(),tab:tab.id,kind,seconds,language,bytes:0,phase:kind==='record'?'starting':'downloading',abort:new AbortController()};
        this.jobs.set(job.id,job);
        job.done=this.save(tab,job,url).then(result=>{job.result=result;job.phase='complete';}).catch(e=>{
            job.phase=job.abort.signal.aborted?'cancelled':'failed';
            job.error=/^[A-Z_]+$/.test(e.message)?e.message:'BROWSER_JOB_FAILED';
        }).finally(()=>{job.finished=true;});
        return {jobId:job.id};
    }
    async save(tab,job,url){
        const source=publicSource(url||tab.wc.getURL());
        const publication=post(url||tab.wc.getURL());
        await fs.mkdir(this.output,{recursive:true,mode:0o700});
        check(await fs.realpath(this.output)===this.output,'INVALID_OUTPUT');
        const disk=await fs.statfs(this.output);
        check(disk.bavail*disk.bsize>1024**3,'LOW_DISK_SPACE');
        const dir=await fs.mkdtemp(path.join(this.output,'.partial-'));
        const destination=path.join(this.output,job.kind+'-'+job.id);
        const signal=job.abort.signal;
        try{
            const file=job.kind==='record'?await capture(tab.wc,job,dir):['post','subtitles'].includes(job.kind)?await fetchPost(url,dir,job):await download(tab,url,job,dir);
            const meta=/\.(srt|vtt)$/.test(file)?null:await probe(file,{signal,inputArgs:['-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,wav,mp3,flac,aac,image2,png_pipe,jpeg_pipe,webp_pipe,gif']});
            const tracks=meta?.streams.map(s=>({type:s.codec_type,codec:s.codec_name,width:s.width,height:s.height,sampleRate:s.sample_rate}))||[];
            if(job.kind==='record')check(tracks.some(t=>t.type==='audio') && tracks.some(t=>t.type==='video'),'NO_TAB_AUDIO_VIDEO');
            const receipt={publication:publication||undefined,schema:'tonfeld-browser/1',source,kind:job.kind,name:path.basename(file),createdAt:new Date().toISOString(),
                duration:Number(meta?.format.duration)||null,tracks,sha256:await digest(file,{signal}),bytes:(await fs.stat(file)).size};
            await fs.writeFile(path.join(dir,'source.json'),JSON.stringify(receipt,null,2),{mode:0o600});
            signal.throwIfAborted();await fs.rename(dir,destination);
            return {...receipt,file:path.join(destination,receipt.name)};
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    }
    async command(p){
        const a=p.action;
        if(a==='status')return this.status();
        if(a==='captions'){
            const pub=post(p.url);check(pub&&['YouTube','TikTok'].includes(pub.site)&&p.language,'POST_AND_LANGUAGE_REQUIRED');
            return this.start({id:null},'subtitles',600,pub.url,p.language);
        }
        if(a==='open'||a==='openPublic')return {tab:await this.open(p.url,p.action==='openPublic')};
        if(['stop','cancel'].includes(a)){
            const job=this.jobs.get(p.jobId);
            check(job && !job.finished,'UNKNOWN_JOB');
            if(a==='cancel')job.abort.abort();else {check(job.kind==='record','NOT_RECORDING');job.stop=true;}
            return {jobId:job.id};
        }
        const t=this.tab(p.tab),wc=t.wc;
        if(a==='select'){this.selected=t.id;this.layout();return true;}
        if(a==='close'){this.remove(t.id);return true;}
        if(a==='back'||a==='forward'){wc.navigationHistory[a==='back'?'goBack':'goForward']();return true;}
        if(a==='reload'){wc.reload();return true;}
        if(a==='snapshot'){
            const current=wc.getURL();
            const info=await isolated(wc,snapshot,randomUUID());
            check(current===wc.getURL(),'PAGE_CHANGED');
            t.scanned=current;
            const pub=post(current);
            if(pub)info.items.unshift({id:'publication',kind:'media',label:pub.site+' · Video'});
            return info;
        }
        if(a==='subtitles'||a==='download'&&p.ref==='publication'){
            check(t.scanned===wc.getURL(),'SCAN_AGAIN');
            const pub=post(t.scanned);check(pub,'POST_REQUIRED');
            if(a==='subtitles')check(p.language,'LANGUAGE_REQUIRED');
            return this.start(t,a==='subtitles'?'subtitles':'post',600,pub.url,a==='subtitles'?p.language:null);
        }
        if(a==='screenshot')return (await wc.capturePage()).resize({width:960}).toPNG().toString('base64');
        if(a==='record')return this.start(t,'record',p.seconds??600);
        if(a==='download'){
            check(t.scanned===wc.getURL(),'SCAN_AGAIN');
            const url=await isolated(wc,interact,p.ref,'url');check(url,'MEDIA_REQUIRED');
            return this.start(t,'download',600,url);
        }
        check(['click','play','pause','seek'].includes(a),'UNKNOWN_ACTION');
        return isolated(wc,interact,p.ref,a,p.time);
    }
    async close(){
        for(const job of this.jobs.values())if(!job.finished){if(job.phase==='recording')job.stop=true;else if(job.phase!=='finalizing')job.abort.abort();}
        await Promise.allSettled([...this.jobs.values()].map(j=>j.done));
        for(const id of this.tabs.keys())this.remove(id);
    }
}
module.exports={Browser};

