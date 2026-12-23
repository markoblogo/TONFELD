'use strict';
const {app}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const role=require('./package.json').pairRole==='Browser'?'Browser':'Sources';
const qa=process.env.TF_R3K_QA==='1';
if(qa && process.env.TF_R6_SOFTWARE==='1')app.disableHardwareAcceleration();
const dir=path.join(qa && process.env.TF_R6_UI==='1' && process.env.TF_R3C_OUT || app.getPath('appData'),qa?(process.env.TF_R4_RESTORE?'TONFELD R6-D Restore QA':'TONFELD R6-D QA'):'TONFELD R6-D Preview',role);
fs.mkdirSync(dir,{recursive:true,mode:0o700});
for(const k of ['userData','sessionData'])app.setPath(k,dir);
app.setName('TONFELD R6-D '+role);
if(!process.argv.includes('--preview-test'))process.argv.push('--preview-test');
if(qa && !process.argv.includes('--source-studio')){
    app.commandLine.appendSwitch('mute-audio');
    const live=role==='Sources'&&process.argv.includes('--source-ytm')&&process.env.TF_R3K_PUBLIC==='1';
    if(!live)app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');
    app.on('browser-window-created',(_,win)=>{
        win.webContents.once('did-finish-load',()=>{
            console.log('READY',role);
            if(live){
                const origin=new URL(win.webContents.getURL()).origin;
                if(['https://consent.youtube.com','https://consent.google.com'].includes(origin)){
                    console.log('CONSENT REQUIRED');app.quit();
                }
                if(origin==='https://music.youtube.com'){
                    console.log('PUBLIC MUSIC READY');setTimeout(()=>app.quit(),250);
                }
                return;
            }
            if(role==='Browser')setImmediate(()=>require('./launch').activatePeer().then(()=>{console.log('RETURN');setImmediate(()=>app.quit())}).catch(()=>app.exit(3)));
            else setImmediate(()=>app.quit());
        });
    });
    setTimeout(()=>app.exit(2),6500).unref();
}
if(role==='Browser')require('./browser-host');
else if(process.argv.includes('--source-studio'))require('./fast.cjs');else require('./src/main/main');
