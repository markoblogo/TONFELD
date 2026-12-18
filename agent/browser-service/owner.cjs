'use strict';
// Manual utility only, outside MCP. Stop connected agents before changing a grant.
const fs=require('node:fs'),path=require('node:path');
const service=require('./index.cjs');
const action=process.argv[2],origin=process.argv[3];
const dir=service.profile(origin),base=path.resolve(__dirname,'../../..');
const marker=path.join(dir,'enabled'),data=path.join(dir,'data');
process.umask(0o077);
if(action==='disable'){
    service.verify(service.profiles);service.verify(dir);
    if(fs.existsSync(marker))fs.unlinkSync(marker);
}else{
    const approved=JSON.parse(fs.readFileSync(path.join(base,'browser-origins.json'),'utf8'));
    service.target(origin,approved);
    if(action==='enable'){
        service.verify(service.profiles);service.verify(dir);service.verify(data);
        if(!fs.existsSync(path.join(dir,'closed')))throw Error('OWNER_LOGIN_WINDOW_REQUIRED');
        fs.writeFileSync(marker,origin,{flag:'wx',mode:0o600});
    }else{
        if(action!=='login'||!process.versions.electron)throw Error('MANUAL_ELECTRON_LOGIN_REQUIRED');
        for(const folder of [service.profiles,dir,data]){
            fs.mkdirSync(folder,{recursive:true,mode:0o700});service.verify(folder);
        }
        if(fs.existsSync(marker))throw Error('DISABLE_BEFORE_LOGIN');
        const {app,BrowserWindow,session}=require('electron');
        app.setPath('userData',dir);
        app.whenReady().then(()=>{
            const ses=session.fromPath(data);
            ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
            ses.on('will-download',e=>e.preventDefault());
            const w=new BrowserWindow({title:'TONFELD · Owner sign-in',webPreferences:{
                session:ses,sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true}});
            w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
            w.on('closed',async()=>{
                await ses.cookies.flushStore();
                fs.writeFileSync(path.join(dir,'closed'),'owner window closed');
                app.quit();
            });
            w.loadURL(origin);
        });
    }
}
