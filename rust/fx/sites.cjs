'use strict';
// Anonymous, muted, ephemeral capability checks. No login, capture or frame retrieval.
const {app,BrowserWindow,session}=require('electron');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.commandLine.appendSwitch('mute-audio');
app.setActivationPolicy('prohibited');
const urls=['https://www.youtube.com/watch?v=aqz-KE-bpKQ','https://www.netflix.com/watch/80057281','https://rezka-ua.tv/'];
async function probe(url,i){
 const host=new URL(url).hostname;
 const ses=session.fromPartition('probe-'+i,{cache:false});
 ses.setPermissionRequestHandler((wc,p,cb)=>cb(false));
 ses.setPermissionCheckHandler(()=>false);
 ses.on('will-download',e=>e.preventDefault());
 const w=new BrowserWindow({show:false,webPreferences:{session:ses,sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
 const wc=w.webContents;wc.setAudioMuted(true);
 wc.setWindowOpenHandler(()=>({action:'deny'}));
 const log={host};
 wc.on('did-navigate',(_,url,status)=>{log.status=status;log.final=new URL(url).hostname});
 wc.on('did-fail-load',(_,code,msg,failedURL,main)=>{if(main)log.error=msg});
 const filter=()=>wc.executeJavaScript(`(async()=>{
    const v=document.querySelector('video');
    if(!v||v.mediaKeys)return null;
    const old=v.style.filter;
    let frames=0;
    try{
      v.style.filter='sepia(0.55) contrast(1.1)';
      const css=getComputedStyle(v).filter;
      await new Promise(resolve=>{
        const tick=()=>{if(++frames>=3)resolve();else v.requestVideoFrameCallback(tick)};
        v.requestVideoFrameCallback(tick);setTimeout(resolve,950);
      });
      return {css,frames,connected:v.isConnected};
    }finally{v.style.filter=old}
  })()`);
 const inspect=async()=>wc.executeJavaScript(`(async()=>{
  const text=document.body?.innerText||'';
  const video=document.querySelector('video');
  const media=video&&{ready:video.readyState,w:video.videoWidth,h:video.videoHeight,encrypted:!!video.mediaKeys,frames:video.getVideoPlaybackQuality().totalVideoFrames};
  let widevine;
  if(location.hostname.endsWith('netflix.com')){
    try{await navigator.requestMediaKeySystemAccess('com.widevine.alpha',[{initDataTypes:['cenc'],videoCapabilities:[{contentType:'video/mp4; codecs="avc1.42E01E"'}]}]);widevine=true}catch(e){widevine=e.name}
  }
  return {page:location.hostname,length:text.length,consent:location.hostname.startsWith('consent.'),login:location.pathname.includes('login'),videos:document.querySelectorAll('video').length,iframes:document.querySelectorAll("iframe").length,media,widevine,css:CSS.supports('filter','sepia(0.5)')};
 })()`);
 try{
   await Promise.race([wc.loadURL(url),wait(5800)]);
   await wait(850);
   if(host==='rezka-ua.tv'){
     const card=await wc.executeJavaScript(`Array.from(document.links).find(a=>a.origin===location.origin&&a.pathname.startsWith('/films/')&&a.pathname.endsWith('.html'))?.href`);
     if(card && new URL(card).origin===new URL(url).origin){await wc.loadURL(card);log.card=true;await wait(450)}
   }
   log.first=await inspect();log.fx=await filter();log.last=await inspect();
 }catch(e){log.error??=e.code||e.name;}
 finally{w.destroy();console.log(JSON.stringify(log));}
}
app.whenReady().then(async()=>{
 const limit=setTimeout(()=>app.exit(2),10500);
 await Promise.all(urls.map(probe));clearTimeout(limit);app.exit(0);
});
