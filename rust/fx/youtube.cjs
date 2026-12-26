'use strict';
const {app,BaseWindow,WebContentsView,session,Menu}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const qa=process.argv.includes('--qa-play');
const status=process.argv.includes('--qa-status');
const localCheck=process.argv.includes('--local-check');
const profile=(qa||localCheck||process.env.TF_ANONYMOUS)?fs.mkdtempSync('/private/tmp/tonfeld-yt-'):path.join(app.getPath('appData'),'TONFELD TV 046 RC','YouTube');
fs.mkdirSync(profile,{recursive:true,mode:0o700});
if(localCheck)app.once('quit',()=>fs.rmSync(profile,{recursive:true,force:true,maxRetries:1}));
app.setPath('userData',profile);
app.setPath('sessionData',profile);
if(!localCheck&&!app.requestSingleInstanceLock()){app.exit(0);}
let win;
app.on('second-instance',()=>{if(win){win.show();win.focus()}});
app.whenReady().then(async()=>{
 const ses=session.fromPartition(localCheck?'tv-local-check':'persist:tv-youtube');
 ses.setPermissionRequestHandler((w,p,done)=>done(false));
 ses.setPermissionCheckHandler(()=>false);
 ses.on('will-download',e=>e.preventDefault());
 process.env.TF_DEMO=path.join(__dirname,'demo.mp4');
 process.env.TF_FX_SHADER=path.join(__dirname,'effects.metal');
 if(qa||status)process.env.TF_START='1';
 const bridge=require('./tv.node');
 win=new BaseWindow({title:'TONFELD TV',width:812,height:572,titleBarStyle:'hidden',show:false,backgroundColor:'#292929'});
 const view=new WebContentsView({webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:!qa}});
 win.contentView.addChildView(view);
 const wc=view.webContents;
 const layout=()=>{const [w,h]=win.getContentSize();view.setBounds({x:6,y:34,width:w-12,height:h-122})};
 layout();win.on('resize',layout);
 bridge(win.getNativeWindowHandle());
 if(qa)win.showInactive();else if(!status)win.show();
 const allowed=url=>{try{const u=new URL(url);return u.protocol==='https:'&&['youtube.com','www.youtube.com','m.youtube.com','accounts.google.com','consent.google.com','consent.youtube.com','accounts.youtube.com','www.google.com'].includes(u.hostname)}catch{return false}};
 wc.setWindowOpenHandler(({url})=>{if(allowed(url))wc.loadURL(url).catch(()=>{});return {action:'deny'}});
 for(const name of ['will-navigate','will-redirect'])wc.on(name,(e,url,...args)=>{
   if(name==='will-redirect'&&args[1]===false)return;
   if(!allowed(url))e.preventDefault();
 });
 let closing=false;
 win.on('close',e=>{
    if(closing)return;
    e.preventDefault();closing=true;clearInterval(timer);win.hide();wc.close();bridge(null);
    ses.flushStorageData();ses.cookies.flushStore().finally(()=>app.quit());
 });
 if(qa||status){wc.setAudioMuted(true);setTimeout(()=>app.exit(8),9500).unref()}
 const home='https://www.youtube.com/';
 Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'TONFELD TV',submenu:[
    {label:'На главную YouTube',accelerator:'CmdOrCtrl+Shift+H',click:()=>{if(active)wc.loadURL(home).catch(()=>{})}},
    {label:'Open Network Stream in PLAYER…',accelerator:'CmdOrCtrl+Shift+U',visible:fs.existsSync(path.join(__dirname,'../Browser/network.cjs'))&&require('../Browser/network.cjs').available(),click:()=>require('../Browser/network.cjs').menu(active?wc:null)},
    {role:'reload'},{role:'close'}]},{role:'editMenu'},{role:'viewMenu'}]));
 const url=qa?'https://www.youtube.com/watch?v=aqz-KE-bpKQ':home;
 async function load(){
 try{await wc.loadURL(url)}catch(e){
    if(e.code!=='ERR_ABORTED')throw e;
    await new Promise(r=>setTimeout(r,500));
    if(!wc.isLoading()&&(!wc.getURL()||wc.getURL()==='about:blank'))await wc.loadURL(url);
 }
 }
 let active=false,mask=-1,style;
 function filter(){
   if(!active||!wc.getURL().startsWith(home))return;
   if(style)wc.removeInsertedCSS(style).catch(()=>{});
   const f=['none','sepia(.32) contrast(1.09) saturate(.82)','contrast(1.16) saturate(1.18)','sepia(.24) contrast(1.2)'][mask];
   if(mask)wc.insertCSS('video{filter:'+f+' !important}').then(k=>style=k).catch(()=>{});
 }
 wc.on('did-finish-load',filter);
 function sync(){
   const state=bridge(),on=state%100===1,fx=Math.floor(state/100)%10,cmd=Math.floor(state/1000);
   if(active!==on){
     active=on;view.setVisible(on);wc.setAudioMuted(!on||qa||status);
     if(on)mask=fx; if(on)return load().catch(e=>console.warn('Channel unavailable',e.code));
     wc.loadURL('about:blank').catch(()=>{});
   }
   if(!on)return;
   if(cmd===32&&wc.navigationHistory.canGoBack())wc.navigationHistory.goBack();
   if(cmd===33)wc.reload();
   if(mask!==fx){mask=fx;filter()}
 }
 view.setVisible(false);
 const timer=setInterval(sync,75);
 await sync();
 if(process.argv.includes('--local-check')){
   await new Promise(r=>setTimeout(r,1400));
   if(bridge()%100!==5||view.getVisible?.()===true)app.exit(9);
   console.log('PASS TV local host');win.close();return;
 }
 if(!qa&&!status)return;
 await new Promise(r=>setTimeout(r,3000));
 if(new URL(wc.getURL()).hostname!=='www.youtube.com'){console.log('UNKNOWN');win.close();return}
 console.log(await wc.executeJavaScript(qa?
    `(async()=>{const v=document.querySelector('video');if(!v)return 'NO_VIDEO';v.muted=true;const start=v.currentTime;let n=0;const cb=()=>{if(++n<60)v.requestVideoFrameCallback(cb)};v.requestVideoFrameCallback(cb);if(v.paused)v.play().catch(()=>{});await new Promise(r=>setTimeout(r,1800));return [n,v.videoWidth,v.videoHeight,Math.round((v.currentTime-start)*1000),v.paused,v.readyState]})()`:
    `document.querySelector('#avatar-btn img')?.getClientRects().length?'avatar':document.querySelector('ytd-masthead a[href*=signin]')?.getClientRects().length?'sign-in':'unknown'`));
 win.close();
}).catch(e=>{console.error('YouTube unavailable',e.code,e.name,e.stack?.split('\n')[1]);app.exit(1)});
