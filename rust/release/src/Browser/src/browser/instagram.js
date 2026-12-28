'use strict';
const {check,randomUUID}=require('./policy');
const {request}=require('./streams');
const {transfer}=require('./transfer');
const {run}=require('../studio-prototype/media');
const path=require('node:path'),fs=require('node:fs/promises');

// Called in the isolated renderer world. Instagram keeps adjacent slides mounted.
function currentInstagramPhoto(includeVideo=false){
    const modal=document.querySelector('[role="dialog"] article,dialog[open] article,[role="dialog"],dialog[open]');
    const root=modal||document.querySelector('main');
    if(!root)return null;
    let best=null,area=0;
    for(const n of root.querySelectorAll('img,video')){
        const box=n.getBoundingClientRect();
        const w=Math.min(innerWidth,box.right)-Math.max(0,box.left);
        const h=Math.min(innerHeight,box.bottom)-Math.max(0,box.top);
        if(w<120||h<120||w*h<=area||n.closest('[aria-hidden=true]'))continue;
        if(!n.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
        const x=Math.max(0,box.left)+w/2,y=Math.max(0,box.top)+h/2;
        const stack=document.elementsFromPoint(x,y);
        if(!stack.includes(n)&&!(getComputedStyle(n).pointerEvents==='none'&&stack.includes(n.parentElement)))continue;
        area=w*h;
        if(includeVideo&&n.tagName==='VIDEO'){
            best={video:true,src:n.poster||n.currentSrc};
            continue;
        }
        const src=n.currentSrc||n.src;
        best=n.tagName==='IMG'&&n.complete&&n.naturalWidth>=240&&/^https:\/\//.test(src)
             ?{src,width:n.naturalWidth,height:n.naturalHeight}:null;
    }
    return best;
}
// Isolated DOM world. Only parse inert JSON for the exact open post.
function media(code,visible){
    function find(data){
        const todo=[data];
        for(let i=0;todo.length&&i<70000;i++){
            const x=todo.pop();
            if(x.code===code&&(x.carousel_media?.length||x.media_type===1&&x.image_versions2||x.media_type===2&&x.video_versions))return x;
            for(const v of Object.values(x))if(v&&typeof v==='object')todo.push(v);
        }
    }
    let post,limit=16000000;
    for(const node of document.querySelectorAll('script[type="application/json"]')){
        const text=node.textContent;
        if((limit-=text.length)<0)break;
        if(!text.includes(code)||!text.includes('image_versions2'))continue;
        try{post=find(JSON.parse(text));if(post)break;}catch{}
    }
    if(!post)return null;
    const items=post.carousel_media||[post];
    if(!Array.isArray(items)||!items.length||items.length>20||
        post.carousel_media_count&&post.carousel_media_count!==items.length)return null;
    const valid=s=>{
        try{const u=new URL(s);return s.length<=8192&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
            /\.(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname)&&!u.hash;}catch{return false;}
    };
    const rows=items.map(x=>{
        const photos=(x.image_versions2?.candidates||[]).filter(c=>valid(c.url));
        if(x.media_type===1){
            const originals=photos.filter(c=>!/(?:^|_)(?:c\d+\.|[ps]\d+x\d+)/.test(new URL(c.url).searchParams.get('stp')||''));
            const best=(originals.length?originals:photos).sort((a,b)=>(b.width*b.height||0)-(a.width*a.height||0))[0];
            return best&&{kind:'image',url:best.url};
        }
        if(x.media_type!==2)return null;
        const xml=x.video_dash_manifest||'';
        if(/ContentProtection|<!DOCTYPE/i.test(xml)||xml.length>500000)return null;
        const doc=new DOMParser().parseFromString(xml,'application/xml');
        const choices=[...doc.querySelectorAll('Representation')].map(r=>({
            type:r.getAttribute('mimeType')||r.parentElement.getAttribute('mimeType'),
            url:r.querySelector('BaseURL')?.textContent,
            w:+r.getAttribute('width'),h:+r.getAttribute('height'),rate:+r.getAttribute('bandwidth')
        })).filter(r=>valid(r.url)).sort((a,b)=>b.w*b.h-a.w*a.h||b.rate-a.rate);
        const v=choices.find(r=>r.type==='video/mp4'&&r.w&&r.h);
        const a=choices.find(r=>r.type==='audio/mp4');
        const direct=(x.video_versions||[]).filter(r=>valid(r.url)).sort((a,b)=>(b.width*b.height||0)-(a.width*a.height||0))[0];
        const sound=x.has_audio===true||!!a;
        if(v&&(!sound||a)&&!(direct?.width*direct?.height>v.w*v.h))
            return {kind:'video',url:v.url,w:v.w,h:v.h,audio:a?.url,sound};
        return direct&&{kind:'video',url:direct.url,sound,w:direct.width||0,h:direct.height||0};
    });
    const raw=new URL(location.href).searchParams.get('img_index');
    let index=raw===null?1:Number(raw);
    // In a modal Instagram can advance without updating img_index.
    if(items.length>1){
        const active=visible(true);
        if(active){
            const matches=[];
            items.forEach((item,i)=>{
                if(item.media_type!==(active.video?2:1))return;
                const candidates=[...(item.image_versions2?.candidates||[]),...(item.video_versions||[])];
                if(valid(active.src)&&candidates.some(c=>valid(c.url)&&new URL(c.url).pathname===new URL(active.src).pathname))
                    matches.push(i+1);
            });
            if(matches.length===1)index=matches[0];
            else if(active.video){
                const videos=items.flatMap((x,i)=>x.media_type===2?[i+1]:[]);
                if(videos.length===1)index=videos[0];
            }
        }
    }
    if(!Number.isInteger(index)||index<1||index>rows.length)return null;
    return {rows,index};
}
async function inspect(t,code){
    const page=t.wc.getURL(),doc=t.documentId;
    const data=await t.wc.executeJavaScriptInIsolatedWorld(1010,[{code:'('+media.toString()+')('+JSON.stringify(code)+','+currentInstagramPhoto.toString()+')'}]);
    check(t.wc.getURL()===page&&doc===t.documentId,'PAGE_CHANGED');
    if(!data)return null;
    return {...data,code,page,doc};
}
function options(data){
    const row=data.rows[data.index-1],items=[];
    if(row)items.push({id:'ig-current',kind:'media',label:'Instagram · Current '+(row.kind==='image'?'photo':'video')+(data.rows.length>1?' '+data.index+'/'+data.rows.length:'')});
    if(data.rows.length>1&&data.rows.every(Boolean))items.push({id:'ig-all',kind:'media',label:'Instagram · All '+data.rows.length});
    return items;
}
async function enqueue(browser,t,ref,code){
    check(t.id===browser.selected&&t.igScan?.code===code&&t.igScan.doc===t.documentId&&(!t.blocked||t.mediaAccess),'SCAN_AGAIN');
    const data=await inspect(t,code);
    check(data&&t.id===browser.selected&&(!t.blocked||t.mediaAccess),'SCAN_AGAIN');
    const chosen=data.rows.map((row,i)=>({row,index:i+1})).filter(x=>ref==='ig-all'||x.index===data.index);
    check(chosen.length&&chosen.every(x=>x.row),'MEDIA_REQUIRED');
    const active=[...browser.jobs.values()].filter(j=>!j.finished);
    check(!active.some(j=>j.kind==='record')&&active.length+chosen.length<=48,'QUEUE_FULL');
    const batch=randomUUID();
    const jobs=chosen.map(({row,index})=>{
        const pick={batch,index,kind:row.kind,authenticated:false,instagram:code,label:'Instagram '+index};
        return browser.start(t,'download',600,row.url,null,null,pick,{ig:row});
    });
    return {jobId:jobs[0].jobId,jobs};
}
async function save(t,job,dir){
    const {url,audio}=job.ig,signal=job.abort.signal;
    let bytes=0;
    async function get(link,name){
        const u=new URL(link);
        check(u.protocol==='https:'&&!u.port&&/\.(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname),'ADDRESS_DENIED');
        const res=await request(t,link,signal,{},false);
        const type=res.headers.get('content-type')?.split(';')[0];
        check(['video/mp4','audio/mp4','application/octet-stream'].includes(type),'UNEXPECTED_MEDIA_TYPE');
        job.bytes=0;
        const file=await transfer(t,link,job,path.join(dir,name),res);
        bytes+=job.bytes;
        return file;
    }
    const video=await get(url,'video.mp4');
    if(!audio)return video;
    const sound=await get(audio,'audio.m4a');
    job.bytes=job.total=bytes;
    const target=path.join(dir,'merged.mp4');
    const disk=await fs.statfs(dir);
    check(disk.bavail*disk.bsize>bytes+512*1024**2,'LOW_DISK_SPACE');
    const input=file=>['-protocol_whitelist','file','-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2','-i',file];
    await run('ffmpeg',['-nostdin','-v','error',...input(video),...input(sound),'-map','0:v:0','-map','1:a:0','-c','copy',target],{signal,timeout:90000});
    return target;
}
module.exports={currentInstagramPhoto,inspect,options,enqueue,save};
