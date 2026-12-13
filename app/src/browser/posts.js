'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {check}=require('./policy');

function post(raw){
    let u;try{u=new URL(raw);}catch{return null;}
    if(u.protocol!=='https:'||u.port||u.username||u.password)return null;
    const host=u.hostname.replace(/^(www|m)\./,''),p=u.pathname;
    if(host==='youtube.com'||host==='youtu.be'){
        const id=host==='youtu.be'?p.slice(1):p==='/watch'?u.searchParams.get('v'):p.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1];
        if(id&&/^[\w-]{11}$/.test(id))return {site:'YouTube',id,url:'https://www.youtube.com/watch?v='+id};
    }
    const rules=[
        ['tiktok.com','TikTok',/^\/@[\w.]+\/video\/(\d{10,24})\/?$/],
        ['instagram.com','Instagram',/^\/(?:reel|reels|p|tv)\/([\w-]+)\/?$/],
        ['x.com','X',/^\/(?:\w+|i\/web)\/status\/(\d{5,24})(?:\/(?:photo|video)\/\d+)?\/?$/]
    ];
    for(const [domain,site,re] of rules){
        const m=p.match(re);
        if(m&&(host===domain||(domain==='x.com'&&host==='twitter.com')))return {site,id:m[1],url:'https://'+(site==='X'?'':'www.')+domain+p.replace(/\/(photo|video)\/\d+\/?$/,'')};
    }
    return null;
}
function extract(args,signal,timeout=40000){
    return new Promise((resolve,reject)=>{
        const child=execFile('/opt/homebrew/bin/yt-dlp',[
            '--ignore-config','--no-plugin-dirs','--no-cache-dir','--no-playlist','--playlist-end','1',
            '--no-progress','--socket-timeout','10','--retries','1','--extractor-retries','1','--fragment-retries','1',
            '--ffmpeg-location','/opt/homebrew/bin','--js-runtimes','deno:/opt/homebrew/bin/deno',...args
        ],{env:{PATH:'/opt/homebrew/bin:/usr/bin:/bin',HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,LANG:'en_US.UTF-8'},
            signal,timeout,maxBuffer:8*1024**2},(err,out,stderr)=>{
            if(!err)return resolve(out.trim());
            reject(Error(err.code==='ENOENT'?'INSTALL_YT_DLP':/login|required to sign in|sign in|private|not available|forbidden|429/i.test(stderr)?'ACCESS_REQUIRED':'EXTRACTION_FAILED'));
        });
        child.stdin?.end();
    });
}
async function search(query,limit=6){
    check(typeof query==='string'&&query.trim()&&query.length<=180&&Number.isInteger(limit)&&limit>0&&limit<=12,'INVALID_SEARCH');
    const data=await extract(['--flat-playlist','--playlist-end',String(limit),'--dump-json','--','ytsearch'+limit+':'+query.trim()]);
    return data.split('\n').filter(Boolean).map(row=>JSON.parse(row)).filter(v=>/^[\w-]{11}$/.test(v.id)).map(v=>({
        title:v.title,author:v.channel||v.uploader,seconds:v.duration,url:'https://www.youtube.com/watch?v='+v.id
    })).slice(0,limit);
}
async function metadata(raw,expectedAuthor){
    const target=post(raw);
    check(target,'POST_REQUIRED');
    let data;
    try{
        const out=await extract(['--skip-download','--dump-json','--',target.url]);
        data=JSON.parse(out.split('\n')[0]);
    }catch(error){
        if(!['YouTube','TikTok'].includes(target.site))throw error;
        const endpoint=new URL('/oembed',target.url);
        endpoint.searchParams.set('url',target.url);endpoint.searchParams.set('format','json');
        const res=await fetch(endpoint,{redirect:'error',signal:AbortSignal.timeout(10000)});
        check(res.ok,'UNVERIFIED_POST');
        const obj=await res.json();
        return {...target,title:obj.title,author:obj.author_name,authorUrl:obj.author_url,evidence:'oEmbed',match:'UNVERIFIED',publicPlayer:'UNKNOWN'};
    }
    const actual=post(data.webpage_url);
    const idOK=target.site==='Instagram'?actual?.site===target.site&&actual.id===target.id:String(data.id)===target.id&&(!actual||actual.id===target.id);
    const author=target.site==='TikTok'?(data.uploader_url?.match(/\/@([\w.]+)/)?.[1]||data.uploader):data.uploader_id||data.channel_id;
    const comparable=expectedAuthor&&author;
    const normalize=s=>s.trim().replace(/^@/,'').toLowerCase();
    const match=!idOK?'MISMATCH':!comparable?'ID_ONLY':normalize(author)===normalize(expectedAuthor)?'ID_AND_AUTHOR':'AUTHOR_MISMATCH';
    return {...target,evidence:'yt-dlp',match,actualId:data.id,title:data.title,author:data.channel||data.uploader,handle:author,
        authorUrl:data.channel_url||data.uploader_url,seconds:data.duration,availability:data.availability||'UNKNOWN',
        date:data.upload_date,subtitles:Object.keys(data.subtitles||{}),automatic:Object.keys(data.automatic_captions||{}).slice(0,200)};
}
async function fetchPost(raw,dir,job){
    const target=post(raw);check(target,'POST_REQUIRED');
    const lang=job.language;
    if(lang)check(/^[A-Za-z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/.test(lang),'INVALID_LANGUAGE');
    const free=await fs.statfs(dir);
    const max=Math.min(4*1024**3,Math.floor((free.bavail*free.bsize-768*1024**2)/3));
    check(max>64*1024**2,'LOW_DISK_SPACE');
    const strict=['YouTube','TikTok'].includes(target.site);
    const stem=strict?'original.'+target.id:'original';
    const flags=lang?['--skip-download','--write-subs','--write-auto-subs','--sub-langs',lang,'--sub-format','vtt','--convert-subs','vtt']:
        ['--format','bv*[height<=1080]+ba/b[height<=1080]/b','--merge-output-format','mp4/mkv','--no-keep-video'];
    await extract([...flags,'--max-filesize',String(max),'--no-simulate','--no-overwrites',
        '--output',path.join(dir,strict?'original.%(id)s.%(ext)s':'original.%(ext)s'),'--',target.url],job.abort.signal,600000);
    const files=(await fs.readdir(dir)).filter(n=>lang?n===stem+'.'+lang+'.vtt':n.startsWith(stem+'.')&&/^original(?:\.[\w-]+)?\.(mp4|mkv|mov|webm|m4a|mp3)$/i.test(n));
    check(files.length===1,lang?'SUBTITLES_UNAVAILABLE':'NO_DOWNLOAD');
    const file=path.join(dir,files[0]);
    job.bytes=(await fs.stat(file)).size;
    check(job.bytes>0&&job.bytes<=max,'SIZE_LIMIT');
    if(lang)check(job.bytes<8*1024**2&&(await fs.readFile(file,'utf8')).startsWith('WEBVTT'),'INVALID_CAPTIONS');
    for(const n of await fs.readdir(dir))if(n!==files[0])await fs.unlink(path.join(dir,n));
    return file;
}
module.exports={post,search,metadata,fetchPost};
