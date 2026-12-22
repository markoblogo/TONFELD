'use strict';
// Open STUDIO directly without initializing the second PLAYER, radio or YTM.
const {app,BrowserWindow,dialog}=require('electron');
const {createStudioWindow}=require('./src/studio/window');
const qa=process.env.TF_R3K_QA==='1';
const startupViews=new Set();
function keepAwake(_,view){
 if(!view.getBackgroundThrottling())return;
 view.setBackgroundThrottling(false);
 startupViews.add(view);
}
if(process.argv.includes('--player-link'))app.on('web-contents-created',keepAwake);
function endStartup(){
 app.off('web-contents-created',keepAwake);
 for(const view of startupViews)if(!view.isDestroyed())view.setBackgroundThrottling(true);
 startupViews.clear();
}
function trace(step){if(qa)console.error('STUDIO',step,Math.round(process.uptime()*1000));}
trace('entry');
let getPosition,host,opening,closing=false;
async function finish(mode='local'){
 if(closing)return;
 closing=true;
 try{
  const c=await opening;
  let pos;
  try {pos=getPosition?.()}catch{}
  await c.close();
  if(Number.isFinite(pos))require('node:fs').writeSync(1,'\nTF_SEEK='+pos+'\n');
  host.destroy();
  app.exit(mode==='radio'?41:mode==='ytm'?42:0);
 }catch(e){
  closing=false;
  host?.show();
  if(qa)app.exit(2);
  else dialog.showErrorBox('STUDIO could not close',e.message);
 }
}
const transfer=require('./transfer.cjs');
const req=JSON.parse(process.env.TF_R4D_REQUEST||'{}');
delete process.env.TF_R4D_REQUEST;
app.on('second-instance',(_,argv,cwd,data)=>transfer.handle(opening,data).catch(()=>{}));
if(!app.requestSingleInstanceLock(req))app.exit(1);
else {
 app.on('before-quit',e=>{if(opening){e.preventDefault();finish()}});
 app.on('activate',()=>host?.show());
 app.whenReady().then(async()=>{
  trace("app ready");
  host=new BrowserWindow({frame:false,show:false,width:1040,height:690,backgroundColor:'#171a1b',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  host.on('close',e=>{e.preventDefault();finish()});
  opening=createStudioWindow({hostWindow:host,onStudio:()=>{},onPlayer:()=>{},navigate:mode=>setImmediate(()=>finish(mode))});
  const c=await opening;
  trace('window ready');
  c.snapshot=()=>require('./view.cjs').snapshot(c);
  await transfer.handle(c,req);
  if(process.argv.includes('--player-link')){
   const raw=require('node:fs').readFileSync(0,'utf8');
   if(Buffer.byteLength(raw)>12582912)throw Error('INVALID_LINK');
   trace('link start');
   getPosition=await require('./link.cjs').apply(c.workspace,JSON.parse(raw));
   trace('link ready');
   if(qa&&process.env.TF_R6_UI==='1'){
    if(c.workspace.record.notes.at(-1)?.text!=='TF test note'&&!c.workspace.record.notes.some(n=>n.text==='TF test note'))throw Error('Missing note');
    if(!c.workspace.record.player.sub?.digest)throw Error('Missing external');
    await c.workspace.seek({timeSec:1.25,expectedRevision:c.workspace.revision});
    console.error('PASS STUDIO SEEK');
   }
   c.window.show();
   endStartup();
  }
  if(qa&&process.env.TF_R4D_VIEW==='1'){
   const fs=require('node:fs/promises'),path=require('node:path');
   const w=c.workspace;
   if(!w.material||path.dirname(w.material.file)!==transfer.inbox)throw Error('QA source required');
   const dir=await fs.mkdtemp(path.join(transfer.inbox,'view-'));
   for(const frameIndex of [98,115,128,150]){
    await w.seek({expectedRevision:w.revision,frameIndex});
    await new Promise(resolve=>setTimeout(resolve,130));
    await fs.writeFile(path.join(dir,frameIndex+'.png'),await c.snapshot(),{flag:'wx'});
   }
   console.log('VIEW READY',dir);
   await new Promise(resolve=>setTimeout(resolve,1500));
   console.log('VISIBILITY',host.isFocused(),host.isVisible(),host.isMinimized(),await c.window.webContents.executeJavaScript('document.visibilityState'));
   await require('node:assert/strict').rejects(c.snapshot(),/RESELECT_STUDIO/);
   host.hide();
   await require('node:assert/strict').rejects(c.snapshot(),/RESELECT_STUDIO/);
   console.log('PASS STUDIO snapshots and hidden view rejection',dir);
  }
  if(qa){
   if(!c.workspace.record||!c.window.webContents||!c.window.active)throw Error('Missing workspace');
   console.error('STUDIO READY',c.workspace.store.data.sessions.length);
   setImmediate(()=>finish());
  }
 }).catch(e=>{if(!qa)dialog.showErrorBox('STUDIO',e.message);console.error(e.message);app.exit(2)});
}
