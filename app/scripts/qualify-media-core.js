// Qualify the actually shipped Electron demux/decoder path; no owner profile or associations.
const {app,BrowserWindow,protocol}=require('electron');
const fs=require('node:fs/promises'),p=require('node:path'),{pathToFileURL}=require('node:url');
const {run}=require('../src/studio-prototype/media');
const root=p.resolve(__dirname,'../../.tmp/media-core');
app.setPath('userData',p.join(root,'profile'));app.commandLine.appendSwitch('mute-audio');
protocol.registerSchemesAsPrivileged([{scheme:'tonfeld-core-test',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
const report={schema:'tonfeld-media-core-qualification/1',result:'pending',electron:process.versions.electron,chromium:process.versions.chrome,fixtures:[],nativeAlternatives:{libmpv:'installed; separate native qualification',libVLC:'installed; alternate candidate only'}};
let window;
app.whenReady().then(async()=>{
 await fs.mkdir(root,{recursive:true});
 const cases=[['wav',null],['mp3','libmp3lame'],['flac','flac'],['m4a','aac'],['ogg','vorbis'],['opus','libopus'],['aiff','pcm_s16be']];
 for(const [ext,codec]of cases){const name='audio.'+ext;await run('ffmpeg',['-v','error','-nostdin','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-ac','2',...(codec?['-c:a',codec]:[]),'-strict','-2',p.join(root,name)]);report.fixtures.push({name,kind:'audio'});}
 for(const [name,codec,pix]of [['h264.mp4','libx264','yuv420p'],['h264.mov','libx264','yuv420p'],['h264.mkv','libx264','yuv420p'],['vp9.webm','libvpx-vp9','yuv420p'],['hevc.mp4','libx265','yuv420p'],['mpeg4.avi','mpeg4','yuv420p']]){
  await run('ffmpeg',['-v','error','-nostdin','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=2','-f','lavfi','-i','sine=frequency=330:sample_rate=48000:duration=2','-map','0:v','-map','1:a','-c:v',codec,'-threads','2','-pix_fmt',pix,'-c:a',name.endsWith('webm')?'libopus':'aac',...(codec==='libx265'?['-x265-params','pools=1:frame-threads=1','-tag:v','hvc1']:[]),p.join(root,name)]);report.fixtures.push({name,kind:'video'});
 }
 await run('ffmpeg',['-v','error','-nostdin','-y','-f','lavfi','-i','testsrc2=size=160x90:rate=10:duration=2',p.join(root,'animation.gif')]);
 protocol.handle('tonfeld-core-test',async req=>{const url=new URL(req.url);if(url.pathname==='/index.html')return new Response('<!doctype html><video id="media"></video>',{headers:{'content-type':'text/html'}});const name=decodeURIComponent(url.pathname.slice(1));if(!report.fixtures.some(f=>f.name===name)&&name!=='animation.gif')return new Response(null,{status:404});return require('electron').net.fetch(pathToFileURL(p.join(root,name)).href);});
 window=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,autoplayPolicy:'no-user-gesture-required'}});
 await window.loadURL('tonfeld-core-test://app/index.html');
 for(const item of report.fixtures){item.observed=await window.webContents.executeJavaScript(`(async()=>{const v=document.getElementById('media');v.pause();v.removeAttribute('src');v.load();const t=performance.now();return await new Promise(resolve=>{let done=false;const finish=r=>{if(done)return;done=true;clearTimeout(timer);v.pause();v.onloadedmetadata=v.onerror=v.ontimeupdate=null;resolve({...r,elapsedMs:performance.now()-t})};const timer=setTimeout(()=>finish({supported:false,error:'timeout'}),10000);v.onerror=()=>finish({supported:false,error:v.error?.message,code:v.error?.code});v.onloadedmetadata=async()=>{try{await v.play();v.currentTime=1;v.ontimeupdate=()=>{if(v.currentTime>=1.05)finish({supported:true,duration:v.duration,width:v.videoWidth,height:v.videoHeight,position:v.currentTime,decoded:v.getVideoPlaybackQuality().totalVideoFrames})}}catch(e){finish({supported:false,error:e.message})}};v.src=${JSON.stringify('tonfeld-core-test://app/'+item.name)}})})()`);console.log(item.name,JSON.stringify(item.observed));}
 report.gif=await window.webContents.executeJavaScript(`(async()=>{const bytes=await(await fetch('/animation.gif')).arrayBuffer();const d=new ImageDecoder({data:bytes,type:'image/gif',preferAnimation:true});await d.tracks.ready;const f=await d.decode({frameIndex:0});const result={supported:true,frameCount:d.tracks.selectedTrack.frameCount,firstFrameDurationUs:f.image.duration,width:f.image.displayWidth,height:f.image.displayHeight};f.image.close();d.close();return result})()`);
 report.result='pass';
}).catch(e=>{report.result='fail';report.error=e.stack;console.error(e)}).finally(async()=>{await fs.writeFile(p.join(root,'qualification.json'),JSON.stringify(report,null,2));window?.destroy();app.exit(report.result==='pass'?0:1)});
