const {app,BrowserWindow}=require('electron');
const path=require('path'),fs=require('fs');
const kit=path.join(__dirname,'kit'),profile=path.join(__dirname,'StudioProfile');
fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);app.setPath('sessionData',profile);
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');
const {createStudioWindow}=require(kit+'/Sources/src/studio/window');
let host;
app.whenReady().then(async()=>{
    host=new BrowserWindow({width:1120,height:760,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
    const c=await createStudioWindow({hostWindow:host,onStudio(){},onPlayer(){host.close()},navigate(){}});
    const wc=c.window.webContents;
    for(let i=0;i<30;i++){
        await new Promise(r=>setTimeout(r,100));
        if(await wc.executeJavaScript("['photo-edit','video-edit'].every(id=>document.getElementById(id)?.hidden===false)")){
            host.once('closed',()=>app.quit());
            if(process.env.TF046_CHECK){console.log('PASS Photo + Video');await c.close();app.exit(0);return}
            host.show();return;
        }
    }
    throw Error('STUDIO not ready');
}).catch(e=>{console.error(e);app.exit(1)});
