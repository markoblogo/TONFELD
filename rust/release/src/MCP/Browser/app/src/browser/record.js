'use strict';
const {BrowserWindow,powerMonitor,globalShortcut}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const {check,randomUUID}=require('./policy');
const {elapsed,mux,journal}=require('./take');
const delay=n=>new Promise(r=>setTimeout(r,n));

// Only the local, isolated recorder can request this preselected source.
async function startStream(c,surface,canvasPreview,limitMs){
    const rate=c.captureFps||c.fps;
    const stream=await navigator.mediaDevices.getDisplayMedia({video:{width:{max:c.width},height:{max:c.height},frameRate:{max:rate}},audio:c.audio});
    const v=stream.getVideoTracks()[0],a=stream.getAudioTracks()[0];
    if(!v||(!surface&&v.getSettings().displaySurface!=='browser')||(c.audio&&!a))throw Error('SOURCE_TRACK_UNAVAILABLE');
    if(c.fixed){
        // Ask Chromium to keep the compositor delivering video even while the page is idle.
        await v.applyConstraints({width:{max:c.width},height:{max:c.height},frameRate:{min:c.fps,ideal:rate,max:rate}});
    }
    // A live DesktopCapturer track can exist without ever delivering a frame.
    // Wait for decoded pixels before requesting audio or starting either recorder.
    let video;
    if(surface||c.fixed||c.pointer||c.crop||c.masks.length){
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
    if(c.fixed){
        // Wait for a stable source before opening the encoder. No pre-roll is exported.
        const ready=await new Promise(resolve=>{
            let previous=0,streak=0,token;
            const timer=setTimeout(()=>{video.cancelVideoFrameCallback(token);resolve(false)},2200);
            function tick(now,meta){
                const time=meta.mediaTime*1000;
                streak=previous&&time>previous&&time-previous<=50?streak+1:0;
                previous=time;
                if(streak>=(limitMs?24:6)){clearTimeout(timer);resolve(true)}
                else token=video.requestVideoFrameCallback(tick);
            }
            token=video.requestVideoFrameCallback(tick);
        });
        if(!ready)return {failure:'SOURCE_NOT_READY'};
    }
    if(c.fixed&&!limitMs&&!canvasPreview&&!c.pointer&&!c.crop&&!c.masks.length){
        video.pause();video.srcObject=null;video=null;
    }
    if(canvasPreview){
        // Reuse the already playing warm-up video for previews. Attaching a new
        // ImageCapture sink per request can interrupt the encoder's frame cadence.
        const preview=document.createElement('canvas');
        const ctx=preview.getContext('2d',{alpha:false});
        window.previewFrame=()=>{
            if(video.readyState<2||!video.videoWidth)throw Error('NO_FRAME');
            const height=Math.round(960*video.videoHeight/video.videoWidth);
            if(preview.width!==960||preview.height!==height){
                preview.width=960;preview.height=height;
            }
            ctx.drawImage(video,0,0,960,height);
            return preview.toDataURL('image/png').split(',')[1];
        };
    }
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
    // Keep VP8 encoding off the real-time path during concurrent FW renders.
    // Matroska keeps Opus and interrupted-take recovery compatible.
    const mimeType=(c.fixed?'video/x-matroska;codecs=avc1':'video/webm;codecs=vp8')+(c.audio?',opus':'');
    if(c.fixed&&!MediaRecorder.isTypeSupported(mimeType))return {failure:'FIXED_CAPTURE_CODEC_UNAVAILABLE'};
    const recorders=[new MediaRecorder(main,{mimeType,
        videoBitsPerSecond:c.captureFps===60?12000000:c.height>1080?24000000:c.fps>30?12000000:6000000})];
    if(mic)recorders.push(new MediaRecorder(mic,{mimeType:'audio/webm;codecs=opus'}));
    let error=false,buffered=0;
    const parts=recorders.map(()=>[]);
    const started=c.fixed?new Promise(resolve=>recorders[0].addEventListener('start',resolve,{once:true})):null;
    // Timed silent sequences cannot pause. Stop on the recorder's own clock,
    // independent of source IPC, disk checkpoints and the main polling loop.
    let deadline,stopPromise,stopAt,flushedAt;
    const finish=()=>{
        if(stopPromise)return stopPromise;
        clearTimeout(deadline);
        stopAt=performance.now();
        stopPromise=Promise.all(recorders.map(r=>r.state==='inactive'?null:new Promise(resolve=>{
            r.addEventListener('stop',resolve,{once:true});
            r.stop();
        }))).then(()=>{flushedAt=performance.now()});
        return stopPromise;
    };
    // A presentation already in flight when the encoder attaches is not
    // necessarily encoded. Attach just after a fresh compositor callback.
    if(limitMs)await new Promise(resolve=>video.requestVideoFrameCallback(resolve));
    const requestedAt=performance.now();
    let epoch=requestedAt,firstFrameAt,lastFrameAt,frameToken,startEventAt;
    // The encoder and the IPC loop may start at different times. Use a fresh
    // presentation, not an old preview or delivery of the first data chunk.
    let mediaOrigin,mediaElapsed=0,reason;
    const firstFrame=limitMs?new Promise(resolve=>{
        const observe=(now,meta)=>{
            if(stopPromise)return;
            if(meta.presentationTime>=requestedAt){
                lastFrameAt=meta.presentationTime;
                if(firstFrameAt===undefined){
                    firstFrameAt=lastFrameAt;mediaOrigin=meta.mediaTime;resolve(firstFrameAt);
                }
                mediaElapsed=(meta.mediaTime-mediaOrigin)*1000;
                // Wait for a real boundary frame on both clocks. A slow or
                // stalled source must still fail the original packet checks.
                if(lastFrameAt-firstFrameAt>=c.preRollMs+limitMs&&mediaElapsed>=c.preRollMs+limitMs){
                    reason='presentation';finish();return;
                }
            }
            frameToken=video.requestVideoFrameCallback(observe);
        };
        frameToken=video.requestVideoFrameCallback(observe);
    }):null;
    if(limitMs)recorders[0].addEventListener('start',()=>{startEventAt=performance.now()},{once:true});
    for(const [i,r] of recorders.entries()){
        r.onerror=()=>{error=true;};
        r.ondataavailable=e=>{
            buffered+=e.data.size;
            if(buffered>64*1024*1024){error=true;return;}
            if(e.data.size)parts[i].push(e.data);
        };
        r.start(1000);
    }
    if(limitMs){
        epoch=await firstFrame;
        deadline=setTimeout(()=>{reason='deadline';finish()},Math.max(0,epoch+c.preRollMs+limitMs+30-performance.now()));
    }
    if(started){
        await started;
        const remaining=limitMs?Math.max(0,epoch+c.preRollMs-performance.now()):c.preRollMs;
        await new Promise(resolve=>setTimeout(resolve,remaining));
    }
    window.drain=async op=>{
        const ended=v.readyState==='ended'||a?.readyState==='ended'||mic?.getAudioTracks()[0]?.readyState==='ended';
        const done=!!(stopPromise||ended||op==='stop');
        if(done){
            await finish();
            if(frameToken!==undefined)video.cancelVideoFrameCallback(frameToken);
            clearInterval(paint);
            for(const s of [stream,mic,main])s?.getTracks().forEach(t=>t.stop());
        }else if(op==='pauseRecord'||op==='resumeRecord'){
            for(const r of recorders)op==='pauseRecord'?r.pause():r.resume();
        }else if(recorders.some(r=>r.state==='inactive'))error=true;
        if(error)throw Error('RECORDING_INTERRUPTED');
        // Keep the last bounded fragment in the renderer until stop has flushed.
        const hold=limitMs&&!done&&epoch+c.preRollMs+limitMs-performance.now()<1100&&buffered<16*1024*1024;
        const chunks=parts.map(list=>new Blob(hold?[]:list.splice(0)));
        if(!hold)buffered=0;
        const stopTiming=limitMs&&done?{requestedMs:limitMs,stopMs:Math.round(stopAt-epoch-c.preRollMs),
            stopReason:reason||'explicit',lastMediaMs:Math.round(mediaElapsed-c.preRollMs),
            firstFrameDelayMs:Math.round(firstFrameAt-requestedAt),
            startEventDelayMs:Math.round(startEventAt-requestedAt),
            lastPresentationMs:Math.round(lastFrameAt-epoch-c.preRollMs),
            flushMs:Math.round(flushedAt-stopAt)}:undefined;
        return {frames:video?.getVideoPlaybackQuality().totalVideoFrames,chunks:await Promise.all(chunks.map(b=>b.arrayBuffer())),levels:levels.map(fn=>fn()),ended:done,stopTiming};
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
    let granted=false,shortcut=false,removeIndicator,pointer;
    if(config.mic)wc.session.setPermissionRequestHandler((sender,permission,done,details)=>{
        done(sender===wc&&(permission==='display-capture'||(permission==='media'&&details.mediaTypes?.every(type=>type==='audio'))));
    });
    wc.session.setDisplayMediaRequestHandler((req,cb)=>{
        if(granted||req.frame!==wc.mainFrame||signal.aborted||(!job.surface&&(source.isDestroyed()||source.mainFrame!==frame)))return cb({});
        granted=true;
        const spec={video:job.macSource||frame,enableLocalEcho:config.monitor};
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
        if(!job.desktop)job.viewport=await source.executeJavaScriptInIsolatedWorld(1014,[{code:'({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scrollX,scrollY})'}]);
        signal.throwIfAborted();check(!job.stop,'STOPPED_BEFORE_START');
        const limitMs=config.captureFps===60?job.seconds*1000:0;
        const canvasPreview=!!(job.canvasBound&&!job.desktop&&config.fixed&&!config.crop&&!config.masks.length);
        let deadline;
        try{
            const start=wc.executeJavaScript('('+startStream.toString()+')('+JSON.stringify(config)+','+JSON.stringify(job.surface||null)+','+JSON.stringify(canvasPreview)+','+limitMs+')',true);
            job.actual=job.desktop?await start:await Promise.race([start,new Promise((_,reject)=>{
                deadline=setTimeout(()=>reject(Error('RECORD_START_TIMEOUT')),7000);
            })]);
        }catch(e){throw Error(e.message==='RECORD_START_TIMEOUT'?e.message:'CAPTURE_PERMISSION_OR_TRACK_UNAVAILABLE')}
        finally{clearTimeout(deadline)}
        check(!job.actual.failure,job.actual.failure);
        signal.throwIfAborted();check(!job.stop,'STOPPED_BEFORE_START');
        if(config.pointer){
            pointer=require('./pointer').follow(source,job,wc);
            if(!job.desktop)job.highlight=pointer.publish;
        }
        const watch=watchVideo(performance.now());
        if(canvasPreview){
            job.preview=async()=>{
                let timer;
                try{
                    return await Promise.race([wc.executeJavaScript('window.previewFrame()'),new Promise((_,reject)=>{
                        timer=setTimeout(()=>reject(Error('PREVIEW_TIMEOUT')),1500);
                    })]);
                }finally{clearTimeout(timer)}
            };
        }
        job.phase='recording';job.started=Date.now();job.origin=performance.now();
        let checkpoint=config.fixed?performance.now():0;
        while(true){
            await delay(limitMs?Math.min(200,Math.max(10,limitMs+10-elapsed(job))):200);
            signal.throwIfAborted();
            pointer?.check();
            const final=job.stop||elapsed(job)>=job.seconds*1000+(limitMs?35:0)||(!job.surface&&(source.isDestroyed()||frame!==source.mainFrame));
            if(!job.stop)await protect();
            // Keep fragment copies away from target validation and key dispatch.
            // Privacy, cancellation and deadline checks still run on every poll.
            const last=job.timeline?.events.at(-1),now=elapsed(job);
            const preparing=job.nextKeyMs-now<=250&&now-job.nextKeyMs<=125;
            const holding=last?.action==='keyHold'&&last.endMs==null&&now-last.startMs<500;
            if(!final&&limitMs&&(preparing||holding))continue;
            const op=final?'stop':job.transition||'read';
            const state=await wc.executeJavaScript('window.drain('+JSON.stringify(op)+')');
            if(state.stopTiming)job.stopTiming=state.stopTiming;
            const problem=job.surface&&watch(performance.now(),state,job.phase==='paused',final||state.ended);
            if(op==='pauseRecord'){job.pauseAt=performance.now();job.phase='paused';job.transition=null;}
            if(op==='resumeRecord'){job.pausedMs=(job.pausedMs||0)+performance.now()-job.pauseAt;job.pauseAt=null;job.phase='recording';job.transition=null;}
            job.levels=job.phase==='paused'?[0,0]:state.levels;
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
            if(final||state.ended||performance.now()-checkpoint>2000){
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
        removeIndicator?.();
        if(shortcut)globalShortcut.unregister(key);
        if(!recorder.isDestroyed())recorder.destroy();
        await Promise.all(files.map(f=>f.close()));
        delete job.macSource;
    }
    job.durationMs=job.stopTiming?.stopMs??elapsed(job);job.phase='finalizing';
    return mux(dir,config,signal,job);
}
module.exports={capture,watchVideo};
