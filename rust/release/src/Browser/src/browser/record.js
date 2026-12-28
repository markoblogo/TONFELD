'use strict';
const {BrowserWindow,powerMonitor,globalShortcut}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const {check,randomUUID}=require('./policy');
const {elapsed,mux,journal}=require('./take');
const delay=n=>new Promise(r=>setTimeout(r,n));

// Only the local, isolated recorder can request this preselected source.
async function startStream(c,surface){
    const stream=await navigator.mediaDevices.getDisplayMedia({video:{width:{max:c.width},height:{max:c.height},frameRate:{max:c.fps}},audio:c.audio});
    const v=stream.getVideoTracks()[0],a=stream.getAudioTracks()[0];
    if(!v||(!surface&&v.getSettings().displaySurface!=='browser')||(c.audio&&!a))throw Error('SOURCE_TRACK_UNAVAILABLE');
    // A live DesktopCapturer track can exist without ever delivering a frame.
    // Wait for decoded pixels before requesting audio or starting either recorder.
    let video;
    if(surface||c.pointer||c.crop||c.masks.length||c.probe){
        video=document.createElement('video');
        video.muted=true;video.srcObject=new MediaStream([v]);
        let timer;
        try{
            await Promise.race([
                new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('NO_WINDOW_FRAME')),5000);}),
                video.play()
            ]);
            if(!video.videoWidth||!video.videoHeight||video.readyState<2)throw Error('NO_WINDOW_FRAME');
        }catch{return {failure:'NO_WINDOW_FRAME'};}
        finally{clearTimeout(timer);}
    }
    if(c.probe)window.sample=()=>{
        if(v.readyState!=='live'||video.readyState<2)throw Error('SOURCE_LOST');
        const image=document.createElement('canvas');
        image.width=320;image.height=Math.round(320*video.videoHeight/video.videoWidth);
        image.getContext('2d').drawImage(video,0,0,image.width,image.height);
        return image.toDataURL('image/png').split(',')[1];
    };
    const mic=c.mic?await navigator.mediaDevices.getUserMedia({video:false,audio:true}):null;
    const context=new AudioContext();
    await context.resume();
    function meter(track){
        if(!track)return ()=>null;
        const analyser=context.createAnalyser();
        analyser.fftSize=1024;
        context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
        const samples=new Float32Array(analyser.fftSize);
        return ()=>{
            analyser.getFloatTimeDomainData(samples);
            return Math.round(100*Math.min(1,Math.max(...samples.map(Math.abs))));
        };
    }
    const levels=[meter(a),meter(mic?.getAudioTracks()[0])];
    const maxima=[0,0];
    const sample=setInterval(()=>{
        for(let i=0;i<levels.length;i++)maxima[i]=Math.max(maxima[i],levels[i]()||0);
    },50);
    let track=v,paint;
    // Normalise Mac window frames to a stable, even-sized VP8 input.
    if(surface==='window'||c.pointer||c.crop||c.masks.length){
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
        const [x,y,w,h]=c.crop||[0,0,1,1];
        const scale=Math.min(1,c.width/video.videoWidth,c.height/video.videoHeight);
        canvas.width=Math.max(2,2*Math.floor(scale*w*video.videoWidth/2));
        canvas.height=Math.max(2,2*Math.floor(scale*h*video.videoHeight/2));
        let point,click;
        if(c.pointer)window.pointer=p=>{
            point=p;
            if(p?.[2])click={p,time:performance.now()};
        };
        function ring(p,r,color,fill){
            if(!p||p[0]<x||p[0]>=x+w||p[1]<y||p[1]>=y+h)return;
            if(c.masks.some(([l,t,a,b])=>p[0]>=l&&p[0]<=l+a&&p[1]>=t&&p[1]<=t+b))return;
            ctx.beginPath();ctx.arc((p[0]-x)*canvas.width/w,(p[1]-y)*canvas.height/h,r,0,Math.PI*2);
            if(fill){ctx.fillStyle=fill;ctx.fill();}
            ctx.strokeStyle=color;ctx.lineWidth=3;ctx.stroke();
        }
        function draw(){
            const W=video.videoWidth,H=video.videoHeight;
            ctx.drawImage(video,x*W,y*H,w*W,h*H,0,0,canvas.width,canvas.height);
            ring(point,16,'#ffe17b','rgba(255,199,46,.24)');
            if(click){
                const age=performance.now()-click.time;
                if(age<430)ring(click.p,17+age/15,'#ff7651');
                else click=null;
            }
            ctx.fillStyle='black';
            for(const [left,top,width,height] of c.masks){
                ctx.fillRect(Math.floor((left-x)/w*canvas.width)-1,Math.floor((top-y)/h*canvas.height)-1,
                    Math.ceil(width/w*canvas.width)+2,Math.ceil(height/h*canvas.height)+2);
            }
        }
        track=canvas.captureStream(c.fps).getVideoTracks()[0];
        draw();paint=setInterval(draw,1000/c.fps);
    }
    const main=new MediaStream([track,...(a&&c.audio?[a]:[])]);
    const recorders=[new MediaRecorder(main,{mimeType:c.audio?'video/webm;codecs=vp8,opus':'video/webm;codecs=vp8',
        videoBitsPerSecond:c.height>1080?24000000:c.fps>30?12000000:6000000})];
    if(mic)recorders.push(new MediaRecorder(mic,{mimeType:'audio/webm;codecs=opus'}));
    let error=false,buffered=0;
    const parts=recorders.map(()=>[]);
    for(const [i,r] of recorders.entries()){
        r.onerror=()=>{error=true;};
        r.ondataavailable=e=>{
            buffered+=e.data.size;
            if(buffered>64*1024*1024){error=true;return;}
            if(e.data.size)parts[i].push(e.data);
        };
        r.start(1000);
    }
    let remaining=c.limitMs,armedAt=performance.now(),timer,stopping;
    let activeMs;
    const finish=()=>{if(stopping)return stopping;activeMs=c.limitMs-remaining+(timer?performance.now()-armedAt:0);return stopping=Promise.all(recorders.map(r=>r.state==='inactive'?null:new Promise(resolve=>{r.onstop=resolve;r.stop()})))};
    const arm=()=>{armedAt=performance.now();timer=setTimeout(finish,remaining)};
    arm();
    window.drain=async op=>{
        if(stopping)op='stop';
        const ended=v.readyState==='ended'||a?.readyState==='ended'||mic?.getAudioTracks()[0]?.readyState==='ended';
        if(op==='stop'||ended){
            clearTimeout(timer);await finish();
            clearInterval(paint);clearInterval(sample);
            for(const s of [stream,mic,main])s?.getTracks().forEach(t=>t.stop());
        }else if(op==='pauseRecord'||op==='resumeRecord'){
            if(op==='pauseRecord'){clearTimeout(timer);timer=null;remaining=Math.max(0,remaining-performance.now()+armedAt)}
            else arm();
            for(const r of recorders)op==='pauseRecord'?r.pause():r.resume();
        }else if(recorders.some(r=>r.state==='inactive'))error=true;
        if(error)throw Error('RECORDING_INTERRUPTED');
        const chunks=parts.map(list=>new Blob(list.splice(0)));
        buffered=0;
        return {frames:video?.getVideoPlaybackQuality().totalVideoFrames,chunks:await Promise.all(chunks.map(b=>b.arrayBuffer())),levels:levels.map((fn,i)=>{const value=fn();const peak=Math.max(maxima[i],value||0);maxima[i]=0;return value===null?null:peak}),ended:!!ended||op==="stop",activeMs:op==="stop"?activeMs:undefined};
    };
    const {width,height,frameRate}=track.getSettings();
    return {width,height,frameRate};
}
function watchVideo(now){
    let lastInput=now,lastOutput=now,frames=0,bytes=0;
    return (at,state,paused,final)=>{
        bytes+=state.chunks[0].byteLength;
        if(paused||state.frames>frames)lastInput=at;
        if(paused||state.chunks[0].byteLength)lastOutput=at;
        frames=state.frames;
        if(at-lastInput>6000)return 'VIDEO_INPUT_STALLED';
        if(at-lastOutput>6000||(final&&!bytes))return 'VIDEO_OUTPUT_STALLED';
    };
}
async function capture(source,job,dir){
    const config=job.config,signal=job.abort.signal;
    async function protect(){
        if(job.surface||job.desktop||source.isDestroyed())return;
        const safe=await source.executeJavaScriptInIsolatedWorld(1014,[{code:`!(!!document.activeElement?.matches('input[type=password],input[autocomplete~="one-time-code" i],input[autocomplete~="new-password" i],input[name="otp" i]'))`}]).catch(()=>false);
        if(!safe){job.abort.abort();throw Error('PRIVATE_PAGE');}
    }
    const frame=job.surface?null:source.mainFrame;
    const recorder=new BrowserWindow({show:false,frame:false,focusable:false,webPreferences:{
        partition:'recorder-'+randomUUID(),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    const wc=recorder.webContents,files=[];
    const key='CommandOrControl+Shift+.';
    const stop=()=>{job.stop=true;};
    let granted=false,shortcut=false,removeIndicator,removePanel,pointer;
    if(config.mic)wc.session.setPermissionRequestHandler((sender,permission,done,details)=>{
        done(sender===wc&&(permission==='display-capture'||(permission==='media'&&details.mediaTypes?.every(type=>type==='audio'))));
    });
    wc.session.setDisplayMediaRequestHandler((req,cb)=>{
        if(granted||req.frame!==wc.mainFrame||signal.aborted||(!job.surface&&(source.isDestroyed()||source.mainFrame!==frame)))return cb({});
        granted=true;
        const spec={video:job.macSource||frame,enableLocalEcho:config.monitor};
        if(!job.surface&&(job.macSource||config.mic&&!job.desktop))return cb({});
        if(config.audio)spec.audio=job.surface?'loopback':frame;
        cb(spec);
    });
    powerMonitor.on('suspend',stop);
    try{
        if(job.desktop){
            removeIndicator=require('./desktop-takes').indicator(job);
            shortcut=globalShortcut.register(key,stop);job.shortcut=shortcut;
            if(job.surface)check(shortcut,'STOP_SHORTCUT_UNAVAILABLE');
        }
        for(const name of ['capture.partial.webm',...(config.mic?['microphone.partial.webm']:[])])
            files.push(await fs.open(path.join(dir,name),'wx',0o600));
        await wc.loadFile(path.join(__dirname,'recorder.html'));
        await journal(dir,job);
        for(let i=config.countdown;i>0;i--){
            job.remaining=i;
            await delay(1000);signal.throwIfAborted();check(!job.stop,'STOPPED_BEFORE_START');
        }
        job.remaining=0;await protect();
        signal.throwIfAborted();check(!job.stop,'STOPPED_BEFORE_START');
        let deadline;
        try{
            const start=wc.executeJavaScript('('+startStream.toString()+')('+JSON.stringify({...config,limitMs:job.seconds*1000})+','+JSON.stringify(job.surface||null)+')',true);
            job.actual=await Promise.race([start,new Promise((_,reject)=>{
                deadline=setTimeout(()=>reject(Error('RECORD_START_TIMEOUT')),job.desktop?15000:7000);
            })]);
        }catch(e){throw Error(e.message==='RECORD_START_TIMEOUT'?e.message:'CAPTURE_PERMISSION_OR_TRACK_UNAVAILABLE')}
        finally{clearTimeout(deadline)}
        check(!job.actual.failure,job.actual.failure);
        signal.throwIfAborted();check(!job.stop,'STOPPED_BEFORE_START');
        if(config.pointer){
            pointer=require('./pointer').follow(source,job,wc);
            if(!job.desktop)job.highlight=pointer.publish;
        }
        if(config.probe)job.preview=()=>wc.executeJavaScript('window.sample()');
        const watch=watchVideo(performance.now());
        removePanel=require('./panel-recording').announce(stop);
        job.phase='recording';job.started=Date.now();job.origin=performance.now();
        let checkpoint=0,marked=0;
        while(true){
            await delay(Math.max(5,Math.min(200,job.seconds*1000-elapsed(job))));signal.throwIfAborted();
            pointer?.check();
            const final=job.stop||elapsed(job)>=job.seconds*1000||(!job.surface&&(source.isDestroyed()||frame!==source.mainFrame));
            if(!job.stop)await protect();
            const op=final?'stop':job.transition||'read';
            const state=await wc.executeJavaScript('window.drain('+JSON.stringify(op)+')');
            if(Number.isFinite(state.activeMs))job.stopMs=Math.round(state.activeMs);
            const problem=job.surface&&watch(performance.now(),state,job.phase==='paused',final||state.ended);
            if(op==='pauseRecord'){job.pauseAt=performance.now();job.phase='paused';job.transition=null;}
            if(op==='resumeRecord'){job.pausedMs=(job.pausedMs||0)+performance.now()-job.pauseAt;job.pauseAt=null;job.phase='recording';job.transition=null;}
            job.levels=job.phase==='paused'?state.levels.map(v=>v===null?null:0):state.levels;
            job.peaks=job.levels.map((v,i)=>v===null?null:Math.max(job.peaks?.[i]||0,v));
            job.peak=Math.max(job.peak||0,job.levels[0]||0);
            for(const [i,data] of state.chunks.entries()){
                const chunk=Buffer.from(data);
                if(!chunk.length)continue;
                signal.throwIfAborted();
                job.bytes+=chunk.length;
                check(job.bytes<=8*1024**3,'SIZE_LIMIT');
                await files[i].writeFile(chunk);
            }
            if(problem)throw Error(problem);
            if(final||state.ended||job.markers.length!==marked||op!=='read'||performance.now()-checkpoint>1000){
                marked=job.markers.length;
                const disk=await fs.statfs(dir);
                check(disk.bavail*disk.bsize>job.bytes+512*1024**2,'LOW_DISK_SPACE');
                for(const f of files)await f.sync();
                await journal(dir,job);checkpoint=performance.now();
            }
            if(final||state.ended)break;
        }
    }finally{
        powerMonitor.removeListener('suspend',stop);
        delete job.preview;delete job.highlight;pointer?.stop();
        removePanel?.();
        removeIndicator?.();
        if(shortcut)globalShortcut.unregister(key);
        if(!recorder.isDestroyed())recorder.destroy();
        await Promise.all(files.map(f=>f.close()));
        delete job.macSource;
    }
    job.durationMs=job.stopMs??elapsed(job);job.phase='finalizing';
    return mux(dir,config,signal);
}
module.exports={capture,watchVideo};
