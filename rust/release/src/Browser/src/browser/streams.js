'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {address,check}=require('./policy');

function hls(text){
    const lines=text.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    check(lines[0]==='#EXTM3U','INVALID_PLAYLIST');
    check(!lines.some(x=>/^#EXT-X-(SESSION-KEY|KEY|BYTERANGE|DISCONTINUITY|GAP|I-FRAMES|PART|SKIP|DEFINE)/.test(x)),'PROTECTED_OR_UNSUPPORTED');
    const attr=(s,k)=>s.match(new RegExp('(?:[:,])'+k+'="([^"]+)"'))?.[1];
    const variants=[],parts=[];
    for(let i=1;i<lines.length;i++){
        const s=lines[i];
        if(s.startsWith('#EXT-X-STREAM-INF:')){
            const audio=attr(s,'AUDIO');
            const alt=audio&&lines.filter(l=>l.startsWith('#EXT-X-MEDIA:')&&l.includes('TYPE=AUDIO')&&attr(l,'GROUP-ID')===audio&&attr(l,'URI'));
            const next=lines[++i];
            check(next&&!next.startsWith('#'),'INVALID_PLAYLIST');
            for(const a of alt?.length?alt:[null]){
                variants.push({label:'HLS · '+(s.match(/RESOLUTION=(\d+x\d+)/)?.[1]||'Video')+' '+(a&&attr(a,'LANGUAGE')||''),lists:[next,...(a?[attr(a,'URI')]:[])]});
                check(variants.length<=64,'TOO_MANY_VARIANTS');
            }
        }else if(s.startsWith('#EXT-X-MAP:')){
            check(!parts.length&&attr(s,'URI')&&!s.includes('BYTERANGE'),'UNSUPPORTED_MAP');
            parts.push(attr(s,'URI'));
        }else if(!s.startsWith('#'))parts.push(s);
    }
    if(variants.length)return variants;
    check(lines.includes('#EXT-X-ENDLIST')&&parts.length&&parts.length<=4096,'LIVE_OR_UNSUPPORTED');
    return [{label:'HLS · VOD',tracks:[parts]}];
}
// Runs in a separate isolated world. Only explicit static DASH SegmentList files.
function dash(text){
    const fail=()=>{throw Error('UNSUPPORTED_DASH');};
    if(/<!|ContentProtection|encrypted|SegmentTemplate|SegmentBase|:href|mediaRange|indexRange|\brange=/i.test(text))fail();
    const doc=new DOMParser().parseFromString(text,'application/xml');
    const all=(n,k)=>Array.from(n.children).filter(x=>x.localName===k);
    const root=doc.documentElement;
    if(root.localName!=='MPD'||(root.getAttribute('type')||'static')!=='static'||all(root,'Period').length!==1)fail();
    const [period]=all(root,'Period'),video=[],audio=[];
    for(const group of all(period,'AdaptationSet'))for(const r of all(group,'Representation')){
        const list=all(r,'SegmentList')[0]||all(group,'SegmentList')[0];
        if(!list)fail();
        let base='';
        for(const n of [root,period,group,r]){
            const b=all(n,'BaseURL')[0]?.textContent.trim();
            if(b){if(!b.endsWith('/'))fail();base=/^(https?:|\/)/.test(b)?b:base+b;}
        }
        const parts=[...all(list,'Initialization').map(x=>x.getAttribute('sourceURL')),...all(list,'SegmentURL').map(x=>x.getAttribute('media'))];
        if(!parts.length||parts.length>4096||parts.some(x=>!x))fail();
        const kind=r.getAttribute('mimeType')||group.getAttribute('mimeType')||group.getAttribute('contentType')||'';
        const dest=kind.startsWith('audio')?audio:kind.startsWith('video')?video:fail();
        dest.push({label:r.getAttribute('height')?r.getAttribute('height')+'p':group.getAttribute('lang')||kind,parts:parts.map(x=>/^(https?:|\/)/.test(x)?x:base+x)});
    }
    if((video.length||1)*(audio.length||1)>32||!video.length&&!audio.length)fail();
    return (video.length?video:[null]).flatMap(v=>(audio.length?audio:[null]).map(a=>{
        const tracks=[v,a].filter(Boolean);
        return {label:'DASH · '+tracks.map(t=>t.label).join(' · '),tracks:tracks.map(t=>t.parts)};
    }));
}
async function request(t,url,signal,headers={},authenticated=false){
    const u=address(url,t.origins);
    check(u.protocol==='https:'||t.origins?.includes(u.origin),'ORIGIN_NOT_ALLOWED');
    check((!t.blocked||t.mediaAccess)&&!t.wc.isDestroyed(),'PRIVATE_PAGE');
    if(authenticated)check(!t.origins&&u.protocol==='https:'&&u.origin===new URL(t.wc.getURL()).origin,'SESSION_ORIGIN_CHANGED');
    const res=await t.wc.session.fetch(url,{headers,signal,redirect:'error',credentials:authenticated?'include':'omit',cache:'no-store'});
    check(![401,403].includes(res.status),'ACCESS_REQUIRED');
    check(res.body&&res.status===(headers.Range?206:200),'DOWNLOAD_UNAVAILABLE');
    return res;
}
function sessionFor(t,url,origin){
    return !!origin && new URL(url).origin===origin;
}
async function playlist(t,url,signal,origin){

    const res=await request(t,url,signal,{},sessionFor(t,url,origin));
    const chunks=[];let size=0;
    for await(const part of res.body){
        size+=part.length;check(size<=1024*1024,'PLAYLIST_LIMIT');chunks.push(part);
    }
    const text=Buffer.concat(chunks).toString('utf8');
    if(text.trimStart().startsWith('#EXTM3U'))return hls(text);
    try{return await t.wc.executeJavaScriptInIsolatedWorld(1011,[{code:'('+dash.toString()+')('+JSON.stringify(text)+')'}]);}
    catch{throw Error('PROTECTED_OR_UNSUPPORTED_DASH');}
}
async function assemble(t,url,variant,dir,job){
    const signal=job.abort.signal;
    const origin=job.desktop&&t.mediaAccess&&!t.origins&&url.startsWith('https:')&&new URL(url).origin===new URL(t.wc.getURL()).origin?new URL(url).origin:null;
    const disk=await fs.statfs(dir);
    const limit=Math.min(4*1024**3,(disk.bavail*disk.bsize-512*1024**2)/2);
    const args=['-nostdin','-v','error'],files=[];
    const tracks=variant.tracks?.map(parts=>({base:url,parts}))||[];
    for(const link of variant.lists||[]){
        const base=new URL(link,url).href;
        const [v]=await playlist(t,base,signal,origin);
        check(v.tracks?.length===1,'NESTED_PLAYLIST');
        tracks.push({base,parts:v.tracks[0]});
    }
    check(tracks.length>0&&tracks.length<=2,'UNSUPPORTED_TRACKS');
    for(const {base,parts} of tracks){
        const name=path.join(dir,'track-'+files.length);
        files.push(name);
        const file=await require('./native.cjs').writer(name,limit-job.bytes,job);
        try{
            for(const part of parts){
                signal.throwIfAborted();
                const href=new URL(part,base).href;
                const res=await request(t,href,signal,{},sessionFor(t,href,origin));
                let bytes=0;
                for await(const chunk of res.body){
                    bytes+=chunk.length;job.bytes+=chunk.length;
                    check(job.bytes<=limit,'SIZE_LIMIT');await file.append(chunk);
                }
                check(bytes>0,'EMPTY_SEGMENT');
            }
            await file.sync();
            signal.throwIfAborted();
        }finally{await file.close();}
        args.push('-protocol_whitelist','file','-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,mpegts,aac,webm,matroska','-i',name);
    }
    const target=path.join(dir,'remux.mkv');
    if(files.length===2)args.push('-map','0:v:0','-map','1:a:0');
    await require('../studio-prototype/media').run('ffmpeg',[...args,'-c','copy',target],{signal,timeout:300000});
    for(const file of files)await fs.unlink(file);
    return target;
}
module.exports={request,hls,dash,playlist,assemble};
