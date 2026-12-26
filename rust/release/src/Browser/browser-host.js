'use strict';
const {app,BrowserWindow,Menu,ipcMain,shell} = require('electron');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {activatePeer} = require('./launch');
const {guarded,navigationLimits}=require('./stability');
const qa=process.argv.includes('--preview-test');
// Explicit local QA only. No raw Electron errors, addresses, headers or bodies.
if(qa&&process.argv.includes('--diagnose-login')){
    const watched=new WeakSet();
    const log=(...values)=>console.log('TFQA',...values);
    app.on('web-contents-created',(_event,wc)=>{
        const ses=wc.session;
        if(!watched.has(ses)){
            watched.add(ses);
            ses.webRequest.onErrorOccurred(d=>{
                const kind=/^net::ERR_[A-Z0-9_]+$/.test(d.error)?d.error:'other';
                log('network',d.resourceType,d.method==='POST'?'post':'other',kind);
            });
        }
        wc.on('did-start-navigation',(_e,_url,inPlace,main)=>{if(main&&!inPlace)log('navigation')});
        wc.on('did-fail-load',(_e,code,_desc,_url,main)=>{if(main)log('failed',Number(code))});
        wc.on('did-finish-load',()=>log('loaded'));
        wc.on('console-message',event=>{if(event.level==='error')log('console-error')});
    });
}
const localHTML=require('./local-html');
localHTML.register(require('electron').protocol);
let arm;
const hostPath = path.join(__dirname,'panel','index.html');
let win, desktop, closing;
const acceptLinks=require('./external-links').externalLinks(app,require('./src/browser/policy').address,reveal);
function reveal() {
    if (!win || win.isDestroyed() || closing) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
}
function owner(event) {
    if (!win || win.isDestroyed() || event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== pathToFileURL(hostPath).href)
        throw Error('UNTRUSTED_FRAME');
}
async function command(event,data) {
    owner(event);
    if (closing) throw Error('CLOSING');
    switch (data.action) {
        case 'spaces': case 'control': return desktop.command(data);
        case 'visible': desktop.visible = !!data.show; desktop.layout(); return true;
        case 'navigate':
            if(localHTML.candidate(data.url))return {tab:await localHTML.openLocal(desktop,data.url)};
            return desktop.command(data);
        case 'restore':
            desktop.opened=true;
            acceptLinks(desktop.shortcut);
            return 0;
        case 'show': {
            const file=desktop.jobs.get(data.jobId)?.result?.file ||
                (desktop.historyFiles?.has(data.jobId) ? (await require('./src/browser/history').verified(desktop,data.jobId)).file : null);
            if(file) shell.showItemInFolder(file);
            return !!file;
        }
        case 'handoff': return require('./transfer.cjs').send(desktop,data);
        case 'quit': setImmediate(()=>app.quit());return true;
        case 'minimize': win.minimize();return true;
        case 'maximize': win.isMaximized()?win.unmaximize():win.maximize();return true;
        default: return desktop.command(data);
    }
}
function create() {
    win = new BrowserWindow({width:1120,height:740,minWidth:890,minHeight:520,
        frame:false, show:false,backgroundColor:'#111111',title:app.getName(),
        webPreferences:{preload:path.join(__dirname,'browser-preload.js'),sandbox:true,
            nodeIntegration:false,contextIsolation:true,webSecurity:true,webviewTag:false}});
    const wc=win.webContents;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('will-navigate',e=>e.preventDefault());
    wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    wc.session.setPermissionCheckHandler(()=>false);
    win.loadFile(hostPath);
const {personal,listen}=require('./src/browser/personal');
const {downloadable}=require('./src/browser/downloads');
const Desktop=guarded(downloadable(personal(require('./src/browser/desktop').Desktop)),navigationLimits(process.argv));
    desktop = new Desktop({host:win,file:path.join(app.getPath('userData'),'browser-library.json'),
        output:path.join(app.getPath(qa?'userData':'downloads'),app.getName()),
        shortcut:k=>{if(!wc.isDestroyed())wc.send('preview:key',k);}});
    listen(wc,desktop.shortcut,()=>!closing);
    arm=require('./host-support').supervise(win,desktop);
    ipcMain.handle('preview:browser', command);
    ipcMain.handle('preview:player',event=>{owner(event);return activatePeer();});
    win.on('resize',()=>desktop.layout());
    win.once('ready-to-show',reveal);
    win.on('close',e=>{if(closing!=='done'){e.preventDefault();if(!closing)app.quit();}});
    const network=require('./network.cjs');
    if(network.available())desktop.openNetwork=raw=>network.start(raw);
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        {label:'Browser',submenu:[{label:'PLAYER',accelerator:'Cmd+Shift+P',click:()=>activatePeer().catch(()=>desktop.notice="PLAYER unavailable")},{role:'hide'},{role:'quit'}]},
        {label:'File',submenu:[{label:'Open Network Stream in PLAYER…',accelerator:'CmdOrCtrl+Shift+U',
            visible:network.available(),click:()=>network.menu(desktop.tabs.get(desktop.selected)?.wc)},
            {label:'Open HTML…',accelerator:'CmdOrCtrl+O',click:async()=>{
            const result=await require('electron').dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'HTML',extensions:['html','htm']}]});
            if(!result.canceled&&result.filePaths.length)desktop.shortcut({externalUrl:result.filePaths[0]});
        }}]},
        {role:'editMenu'},{role:'windowMenu'}
    ]));

}
if (!app.requestSingleInstanceLock()) app.quit();
else {
    app.on('activate',reveal);
    app.on('second-instance',reveal);
    app.on('before-quit',e=>{
        if (!desktop || closing==='done') return;
        e.preventDefault();
        if (closing) return;
        closing='pending'; if(win && !win.isDestroyed())win.webContents.send('preview:closing');
        arm?.();
        desktop.finish().then(state=>{
            closing='done';
            if(state==='interrupted')app.exit(0);
            else app.quit();
        }).catch(()=>app.exit(1));
    });
    app.whenReady().then(create);
}
