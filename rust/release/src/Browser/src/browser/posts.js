'use strict';
const tools=require('node:path').resolve(__dirname,'../../../bin');
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {check}=require('./policy');

// Music episode links use an MPED browse endpoint with the video ID as suffix.
function episode(raw){
    let u;try{u=new URL(raw);}catch{return null;}
    if(u.username||u.password)return null;
    if(u.origin==='https://podcast.ru'){
        const id=u.pathname.match(/^\/e\/([\w-]{1,64})\/?$/)?.[1];
        return id?{site:'Podcast.ru',id,url:u.origin+'/e/'+id}:null;
    }
    if(u.origin!=='https://music.youtube.com')return null;
    const id=u.pathname.match(/^\/podcast\/([\w-]{11})\/?$/)?.[1];
    return id?post('https://www.youtube.com/watch?v='+id):null;
}
// Parse public structured data only. Do not execute scripts or follow arbitrary media hosts.
function maveTrack(html,id,job){
    const record=html.match(/window\.__URQL_DATA__\s*=\s*(\{[^\r\n]*\});/);
    let matches=[];
    try{
        for(const row of Object.values(JSON.parse(record[1]))){
            if(typeof row?.data!=='string')continue;
            const item=JSON.parse(row.data)?.episode?.episode;
            if(item?.slug===id)matches.push(item);
        }
    }catch{throw Error('EPISODE_UNAVAILABLE');}
    check(matches.length===1,'EPISODE_UNAVAILABLE');
    const url=matches[0].trackUrl;
    check(typeof url==='string'&&/^https:\/\/(?:api|cdn)\.mave\.digital\/storage\/podcasts\/[a-f0-9-]{36}\/episodes\/[a-f0-9-]{36}\.mp3$/.test(url),'UNSUPPORTED_PODCAST_HOST');
    if(job)job.mediaTitle=matches[0].name;
    return url.replace('https://api.mave.digital/','https://cdn.mave.digital/');
}
async function fetchEpisode(tab,item,job,dir){
    const signal=job.abort.signal;
    const {request}=require('./streams');
    const page=await request(tab,item.url,AbortSignal.any([signal,AbortSignal.timeout(12000)]));
    let bytes=0;
    const chunks=[];
    for await(const part of page.body){
        bytes+=part.length;
        check(bytes<=2*1024**2,'SIZE_LIMIT');
        chunks.push(part);
    }
    const url=maveTrack(Buffer.concat(chunks).toString('utf8'),item.id,job);
    const response=await request(tab,url,signal);
    check(response.headers.get('content-type')?.split(';')[0]==='audio/mpeg','INVALID_PODCAST_AUDIO');
    const stem=path.join(dir,'podcast.'+item.id);
    const mp3=await require('./transfer').transfer(tab,url,job,stem+'.mp3',response);
    if(job.podcastFormat==='mp3')return mp3;
    check(job.podcastFormat==='m4a','INVALID_AUDIO_FORMAT');
    const disk=await fs.statfs(dir);
    const budget=Math.min(4*1024**3,disk.bavail*disk.bsize-768*1024**2);
    const {run,probe}=require('../studio-prototype/media');
    const seconds=Number((await probe(mp3,{signal,inputArgs:['-f','mp3']})).format.duration);
    check(seconds>0&&seconds*22000+1024**2<budget,'SIZE_LIMIT');
    const out=stem+'.m4a';
    await run('ffmpeg',['-nostdin','-v','error','-xerror','-n','-protocol_whitelist','file','-f','mp3','-i',mp3,
        '-map','0:a:0','-vn','-c:a','aac','-b:a','160k','-fs',String(budget),'-movflags','+faststart',out],{signal,timeout:600000});
    job.bytes=(await fs.stat(out)).size;
    job.total=job.bytes;
    job.expectedSeconds=seconds;
    return out;
}
function post(raw){
    let u;try{u=new URL(raw);}catch{return null;}
    if(u.protocol!=='https:'||u.port||u.username||u.password)return null;
    const host=u.hostname.replace(/^(www|m)\./,''),p=u.pathname;
    if(host==='youtube.com'||host==='youtu.be'){
        const id=host==='youtu.be'?p.slice(1):p==='/watch'?u.searchParams.get('v'):p.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1];
        if(id&&/^[\w-]{11}$/.test(id))return {site:'YouTube',id,url:'https://www.youtube.com/watch?v='+id};
    }
    if(host==='facebook.com'){
        const id=/^\/(watch\/?|video\.php)$/.test(p)?u.searchParams.get('v'):
            p.match(/^\/(?:reel|(?:[\w.-]+\/)?videos(?:\/[\w-]+)?)\/(\d{5,24})\/?$/)?.[1];
        if(id&&/^\d{5,24}$/.test(id))return {site:'Facebook',id,url:'https://www.facebook.com/watch/?v='+id};
    }
    if(host==='linkedin.com'){
        const id=p.match(/^\/posts\/[\w%-]+-(\d{10,24})-\w{4}\/?$/)?.[1]||
            p.match(/^\/feed\/update\/urn:li:activity:(\d{10,24})\/?$/)?.[1];
        if(id)return {site:'LinkedIn',id,url:'https://www.linkedin.com'+p};
    }
    if(host==='9gag.com'){
        const id=p.match(/^\/gag\/(\w{5,16})\/?$/)?.[1];
        if(id)return {site:'9GAG',id,url:'https://9gag.com/gag/'+id};
    }
    const rules=[
        ['tiktok.com','TikTok',/^\/@[\w.]+\/video\/(\d{10,24})\/?$/],
        ['instagram.com','Instagram',/^\/(?:[\w.]+\/)?(?:reel|reels|p|tv)\/([\w-]+)\/?$/],
        ['x.com','X',/^\/(?:\w+|i\/web)\/status\/(\d{5,24})(?:\/(?:photo|video)\/\d+)?\/?$/]
    ];
    for(const [domain,site,re] of rules){
        const m=p.match(re);
        if(m&&(host===domain||(domain==='x.com'&&host==='twitter.com')))return {site,id:m[1],url:'https://'+(site==='X'?'':'www.')+domain+(site==='X'?p.replace(/\/(photo|video)\/\d+\/?$/,''):p)};
    }
    return null;
}
function singleVideo(raw){
    const target=post(raw);
    if(!target)return null;
    const u=new URL(raw);
    if(target.site==='Instagram'&&u.searchParams.getAll('img_index').some(i=>i!=='1'))return null;
    if(target.site==='X'&&(/\/photo\//.test(u.pathname)||/\/video\/(?!1\/?$)/.test(u.pathname)))return null;
    return target;
}
const progressLine=/^TF:(\d+):(\d+|NA)$/;
function extract(args,signal,timeout=40000,job){
    return new Promise((resolve,reject)=>{
        const child=execFile(path.join(tools,'yt-dlp'),[
            '--ignore-config','--no-plugin-dirs','--no-cache-dir','--no-playlist','--playlist-end','1',
            '--no-progress','--socket-timeout','10','--retries','1','--extractor-retries','1','--fragment-retries','1',
            '--ffmpeg-location',tools,'--js-runtimes','node:'+path.join(tools,'node'),...args
        ],{env:{PATH:tools+':/usr/bin:/bin',HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,LANG:'en_US.UTF-8'},
            signal,timeout,maxBuffer:8*1024**2},(err,out,stderr)=>{
            if(!err)return resolve(job?out.split(/\r?\n/).filter(line=>!progressLine.test(line)).join('\n').trim():out.trim());
            reject(Error(err.code==='ENOENT'?'INSTALL_YT_DLP':/login|required to sign in|sign in|private|not available|forbidden|429/i.test(stderr)?'ACCESS_REQUIRED':'EXTRACTION_FAILED'));
        });
        if(job){
            const lines=require('node:readline').createInterface({input:child.stdout,crlfDelay:Infinity});
            lines.on('line',line=>{
                const m=progressLine.exec(line);
                if(!m)return;
                const bytes=Number(m[1]),total=Number(m[2]);
                if(Number.isSafeInteger(bytes)&&bytes>=job.bytes){
                    job.bytes=bytes;
                    job.total=Number.isSafeInteger(total)&&total>=bytes?total:undefined;
                }
            });
        }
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
function verifyPost(target,data){
    const actual=post(data.webpage_url);
    check(actual?.site===target.site&&actual.id===target.id,'POST_MISMATCH');
    if(['YouTube','TikTok'].includes(target.site))check(typeof data.id==='string'&&data.id===target.id,'POST_MISMATCH');
    check(!data.is_live&&!data.has_drm,'PROTECTED_OR_LIVE');
    check(['public','unlisted',undefined,null].includes(data.availability),'ACCESS_REQUIRED');
}
// yt-dlp returns formats in ascending preference order. Pin one video stream
// across both passes so a platform upscale cannot replace a source rendition.
function youtubeRendition(formats){
    const candidates=(formats||[]).filter(f=>!f.has_drm&&f.vcodec&&f.vcodec!=='none'&&
        Number.isSafeInteger(f.height)&&f.height>0&&/^[a-zA-Z0-9_-]+$/.test(f.format_id||'')&&
        !/-sr$/i.test(f.format_id)&&!/upscal|super[ -]?resolution/i.test(f.format_note||''));
    check(candidates.length,'NO_NATIVE_RENDITION');
    const top=candidates.reduce((a,b)=>a.height>b.height?a:b);
    return {selector:top.format_id+(top.acodec==='none'?'+ba':''),height:top.height};
}
// X publishes a progressive MP4 alongside fragmented streams. Keep the highest resolution.
function xRendition(formats=[]){
    const video=formats.filter(f=>f.height>0&&f.vcodec!=='none'&&!f.has_drm);
    const height=Math.max(0,...video.map(f=>f.height));
    const direct=video.filter(f=>f.height===height&&f.ext==='mp4'&&f.protocol==='https'&&
        f.acodec!=='none'&&/^http-\d+$/.test(f.format_id)).at(-1);
    return direct?{selector:direct.format_id,height}:null;
}
async function fetchPost(raw,dir,job){
    const target=post(raw);check(target,'POST_REQUIRED');
    const lang=job.language,format=job.podcastFormat;
    if(format!==undefined)check(job.desktop&&target.site==='YouTube'&&!lang&&['mp3','m4a'].includes(format),'INVALID_AUDIO_FORMAT');
    if(lang)check(/^[A-Za-z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/.test(lang),'INVALID_LANGUAGE');
    const free=await fs.statfs(dir);
    const max=Math.min(4*1024**3,Math.floor((free.bavail*free.bsize-768*1024**2)/3));
    check(max>64*1024**2,'LOW_DISK_SPACE');
    const strict=['YouTube','TikTok'].includes(target.site);
    const before=JSON.parse(await extract(['--skip-download','--dump-json','--',target.url],job.abort.signal));
    verifyPost(target,before);
    if(format)job.mediaTitle=before.title;
    const x=job.desktop&&!lang&&target.site==='X'?xRendition(before.formats):null;
    const best=x||(!format&&job.desktop&&!lang&&target.site==='YouTube'?youtubeRendition(before.formats):null);
    const stem=strict?'original.'+target.id:'original';
    const flags=format?['--format','ba[ext=m4a]/ba','--extract-audio','--audio-format',format,
        '--audio-quality','160K','--no-keep-video']:lang?['--skip-download','--write-subs','--write-auto-subs','--sub-langs',lang,'--sub-format','vtt','--convert-subs','vtt']:
        ['--format',job.desktop?(best?.selector||'bv*+ba/b'):'bv*[height<=1080]+ba/b[height<=1080]/b','--merge-output-format','mp4/mkv','--no-keep-video'];
    const evidence=await extract([...flags,...(x?['--progress','--newline','--progress-delta','0.4',
        '--progress-template','download:TF:%(progress.downloaded_bytes)s:%(progress.total_bytes)s']:[]),'--print','before_dl:%(.{id,webpage_url,is_live,has_drm,availability,height})j',
        ...(strict?['--match-filter','id = "'+target.id+'"']:[]),'--max-filesize',String(max),'--no-simulate','--no-overwrites',
        '--output',path.join(dir,strict?'original.%(id)s.%(ext)s':'original.%(ext)s'),'--',target.url],job.abort.signal,600000,x?job:null);
    check(evidence&&!evidence.includes('\n'),'POST_UNVERIFIED');
    const actual=JSON.parse(evidence);
    verifyPost(target,actual);
    if(x)check(actual.id===before.id,'POST_MISMATCH');
    if(best){
        check(actual.height===best.height,'QUALITY_CHANGED');
        job.expectedHeight=best.height;
    }
    const files=(await fs.readdir(dir)).filter(n=>lang?n===stem+'.'+lang+'.vtt':n.startsWith(stem+'.')&&/^original(?:\.[\w-]+)?\.(mp4|mkv|mov|webm|m4a|mp3)$/i.test(n));
    check(files.length===1,lang?'SUBTITLES_UNAVAILABLE':'NO_DOWNLOAD');
    if(format)check(files[0]===stem+'.'+format,'INVALID_PODCAST_AUDIO');
    const file=path.join(dir,files[0]);
    job.bytes=(await fs.stat(file)).size;
    check(job.bytes>0&&job.bytes<=max,'SIZE_LIMIT');
    if(lang)check(job.bytes<8*1024**2&&(await fs.readFile(file,'utf8')).startsWith('WEBVTT'),'INVALID_CAPTIONS');
    for(const n of await fs.readdir(dir))if(n!==files[0])await fs.unlink(path.join(dir,n));
    return file;
}
module.exports={xRendition,maveTrack,fetchEpisode,episode,youtubeRendition,singleVideo,verifyPost,post,search,metadata,fetchPost};
