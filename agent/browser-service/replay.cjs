'use strict';
const fs=require('node:fs/promises');
const http=require('node:http');
const {randomUUID}=require('node:crypto');
const {check}=require('../../app/src/browser/policy');
const {digest}=require('../../app/src/studio-prototype/session');

// Only a completed download from this process can become a local replay.
async function replay(browser,jobId){
    const job=browser.jobs.get(jobId);
    check(job?.phase==='complete'&&['post','download'].includes(job.kind),'DOWNLOAD_REQUIRED');
    const {file,sha256,bytes,tracks}=job.result;
    const type={mp4:'video/mp4',webm:'video/webm',mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',ogg:'audio/ogg'}[file.split('.').pop()];
    check(type&&tracks.length&&browser.tabs.size<8,'REPLAY_UNAVAILABLE');
    check(await fs.realpath(file)===file&&await digest(file)===sha256,'SOURCE_CHANGED');
    const handle=await fs.open(file,'r');
    const token='/'+randomUUID();
    let origin,closed=false;
    const server=http.createServer((r,res)=>{
        if(!origin||'http://'+r.headers.host!==origin||!['GET','HEAD'].includes(r.method)||![token,token+'/media'].includes(r.url)){
            res.writeHead(404);res.end();return;
        }
        res.setHeader('Cache-Control','no-store');
        res.setHeader('Referrer-Policy','no-referrer');
        res.setHeader('X-Content-Type-Options','nosniff');
        if(r.url===token){
            res.setHeader('Content-Security-Policy',"default-src 'none'; media-src 'self'; frame-ancestors 'none'");
            res.setHeader('Content-Type','text/html');
            res.end('<title>Local replay</title><video width="1200" height="675" controls preload="auto" src="'+token+'/media"></video>');
            return;
        }
        const range=r.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
        const start=range?Number(range[1]):0,end=range?.[2]?Math.min(bytes-1,Number(range[2])):bytes-1;
        if(start>end||(r.headers.range&&!range)){res.writeHead(416);res.end();return;}
        if(range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+bytes);
        res.writeHead(range?206:200,{'Content-Type':type,'Content-Length':end-start+1,'Accept-Ranges':'bytes'});
        if(r.method==='HEAD'){res.end();return;}
        const stream=handle.createReadStream({start,end,autoClose:false});
        stream.on('error',()=>res.destroy());res.once('close',()=>stream.unpipe(res));stream.pipe(res);
    });
    function close(){
        if(closed)return;closed=true;server.close();server.closeAllConnections();handle.close().catch(()=>{});
    }
    try{
        await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
        origin='http://127.0.0.1:'+server.address().port;
        const scope=Object.create(browser);
        scope.origins=[origin];
        const id=await scope.open(origin+token);
        browser.selected=id;
        const t=browser.tab(id);
        t.wc.once('destroyed',close);
        return {tab:id,kind:'localReplay',sha256,publicPlayback:'UNKNOWN'};
    }catch(e){close();throw e;}
}
module.exports={replay};
