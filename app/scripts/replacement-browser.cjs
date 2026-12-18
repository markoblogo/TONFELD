// 0.41.10 QA. Use the paired Browser in a fresh profile, no account, downloads or consent clicks.
const {app,BrowserWindow}=require('electron'),fs=require('fs'),p=require('path');
const root=fs.mkdtempSync(p.join(require('os').tmpdir(),'tf-web-'));
for(const k of ['userData','sessionData'])app.setPath(k,root);
app.setActivationPolicy('prohibited');
app.commandLine.appendSwitch('mute-audio');
const base=p.resolve(process.argv[2],'Contents/Resources/app.asar');
for (const name of ['ffmpeg','ffprobe']) process.env['TONFELD_'+name.toUpperCase()]=p.join(p.dirname(base),'media/bin',name);
const mod=name=>require(p.join(base,name));
const test=async()=>{
 const host=new BrowserWindow({show:false,width:1050,height:700});
 const Desktop=mod('stability').guarded(mod('src/browser/downloads').downloadable(mod('src/browser/personal').personal(mod('src/browser/desktop').Desktop)));
 const file=p.join(root,'library.json'),d=new Desktop({host,file,output:root,shortcut:()=>{}});
 d.opened=true;
 const load=d.loadPage.bind(d);d.loadPage=async(t,u)=>{try{return await load(t,u);}catch(e){console.log("load failed",e.code,e.message.slice(0,85));throw e;}};
 app.on('web-contents-created',(_e,c)=>c.on('did-fail-load',(_,code,reason,url,main)=>{if(main)console.log(code,reason,new URL(url).hostname)}));
 const {Library}=mod('src/browser/library');
 const watch='https://www.youtube.com/watch?v=YEk6wQTMyag';
 const timer='https://www.youtube.com/watch?v='+(process.argv.includes('--short-timer')?'0bAQ_QiY9nU':'anIVhJkHsac');
 for(const url of process.argv.includes('--short-timer')?[timer]:['https://youtube.com/',watch,timer]){
  try{
   const {tab}=await d.command({action:'navigate',url});
   const wc=d.tab(tab).wc;
   await new Promise(r=>setTimeout(r,1450));
   console.log(JSON.stringify(await wc.executeJavaScript(`({
    host:location.hostname,path:location.pathname,search:!!document.querySelector('input[name=search_query]'),
    consent:!!document.querySelector('ytd-consent-bump-v2-lightbox,yt-consent-bump-v2-lightbox'),
    site:!!document.querySelector('ytd-app'),player:!!document.querySelector('#movie_player'),
    error:!!document.querySelector('.ytp-error-content'), video:!!document.querySelector('video'),
    controls:!!document.querySelector('.ytp-play-button'), fullscreen:!!document.querySelector('.ytp-fullscreen-button'),
    signIn:!!document.querySelector('a[href*="accounts.google.com"]')
   })`)));
   if(url===timer){
     d.visible=true;d.layout();wc.setAudioMuted(true);
     // No consent or sign-in actions. Only start the silent test timer if available.
     console.log('timer',await wc.executeJavaScript(`(async()=>{
        for(let n=0;n<12&&!document.title.toLowerCase().includes('timer');n++)await new Promise(r=>setTimeout(r,200));
        const v=document.querySelector('video'), player=document.querySelector('#movie_player');
        if(!v||!player)return 'no player';
        if(player.classList.contains('ad-showing'))return 'ad showing';
        if(!document.title.toLowerCase().includes('timer'))return 'timer identity unverified';
        const start=v.currentTime,before=v.getVideoPlaybackQuality().totalVideoFrames;
        v.muted=true;
        const result=await Promise.race([v.play().then(()=>true).catch(e=>e.name),new Promise(r=>setTimeout(()=>r('timeout'),3500))]);
        await new Promise(r=>setTimeout(r,1100));
        v.pause();
        return {result,advance:v.currentTime-start,frames:v.getVideoPlaybackQuality().totalVideoFrames-before,
          width:v.videoWidth,height:v.videoHeight,paused:v.paused,error:v.error?.code||null,ad:player.classList.contains('ad-showing')};
     })()`,true));
   }
   if(wc.getURL()===url && url===watch){
     await d.command({action:'star',tab});
     console.log('bookmark from disk',new Library(file).favorites.some(x=>x.url===url));
   }
  }catch(e){console.log('unavailable',e.message.slice(0,110));}
 }
 const isolated=new Library(p.join(root,'test.json'));
 isolated.star(watch,'Demo');isolated.save({tabs:[{id:1,url:watch}],selected:1});
 const read=new Library(isolated.file);
 console.log('offline bookmark and tab restore',read.favorites[0]?.url===watch,read.restore.includes(watch));
 await d.close();host.destroy();
};
setTimeout(()=>app.exit(2),27000).unref();
app.whenReady().then(test).then(()=>app.exit(0)).catch(e=>{console.error(e.stack.slice(0,480));app.exit(1)});
