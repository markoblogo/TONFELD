'use strict';
// Dedicated offline renderer. No Node bridge, network, account or PLAYER profile.
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path');
app.setActivationPolicy('prohibited');
app.commandLine.appendSwitch('mute-audio');
const [file,output,ext]=process.argv.slice(-3);
app.whenReady().then(async()=>{
    const w=new BrowserWindow({show:false,focusable:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
    w.webContents.session.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('file:')}));
    w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    await w.loadFile(path.join(__dirname,'photo_render.html'));
    const raw=fs.readFileSync(file,'utf8');
    const data=await w.webContents.executeJavaScript("import('./composition.mjs').then(m=>m.raster(JSON.parse("+JSON.stringify(raw)+"),"+JSON.stringify(ext)+"))");
    if(!data)throw Error('Empty output');
    fs.writeFileSync(output,Buffer.from(data,'base64'),{flag:'wx',mode:0o600,flush:true});
    app.exit(0);
}).catch(e=>{console.error(e.message.slice(0,180));app.exit(1);});
