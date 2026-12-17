const {app,ipcMain,dialog,powerMonitor}=require('electron');
const {StudioPane}=require('../studio/pane');
const {Shelf}=require('./shelf');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

function createReader(host,onPlayer) {
    const shelf=new Shelf(path.join(app.getPath('userData'),'reader.json'));
    const pane=new StudioPane(host,{title:'TONFELD · READER',minimum:[360,280],initial:[720,570],
        webPreferences:{partition:'reader',preload:path.join(__dirname,'preload.js'),
            contextIsolation:true,sandbox:true,nodeIntegration:false}
    },{onStudio(){},onPlayer});
    const wc=pane.webContents;
    const url=pathToFileURL(path.join(__dirname,'index.html')).href;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('will-navigate',e=>e.preventDefault());
    wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    wc.session.setPermissionCheckHandler(()=>false);
    const trusted=e=>e.sender===wc && e.senderFrame===wc.mainFrame && wc.getURL()===url;
    const send=name=>{if(!wc.isDestroyed())wc.send('reader-'+name);};
    let busy=false,timer;
    function flush(){
        clearTimeout(timer); timer=null;
        if(shelf.dirty)try{shelf.flush();}catch{send('error');}
    }
    function pause(){send('pause');flush();}
    function hide(){if(pane.active){pause();pane.hide();}}
    function handle(channel,run){
        ipcMain.handle(channel,async(e,arg)=>{
            if (!trusted(e)||!pane.active||busy) return {error:'Please try again.'};
            busy=true;
            try {flush();return await run(arg);}
            catch(error){return {error:error.code?'Source unavailable. Check the folder or drive.':error.message};}
            finally{busy=false;}
        });
    }
    handle('reader-list',async choose=>{
        if(choose!==true)return shelf.list();
        const res=await dialog.showOpenDialog(host,{title:'Choose reading folder',properties:['openDirectory']});
        if(res.canceled||!pane.active)return null;
        return shelf.list(res.filePaths[0]);
    });
    handle('reader-read',key=>shelf.read(key));
    function save(e,state){
        if(!trusted(e)||!state)return;
        shelf.save(state);
        if(!timer)timer=setTimeout(flush,500);
    }
    const close=e=>{if(trusted(e))hide();};
    ipcMain.on('reader-save',save);
    ipcMain.on('reader-close',close);
    for(const ev of ['hide','minimize','blur'])host.on(ev,pause);
    powerMonitor.on('suspend',pause);
    app.on('before-quit',flush);
    wc.on('render-process-gone',()=>pane.destroy());
    pane.once('closed',()=>{
        flush();
        ipcMain.removeHandler('reader-list');ipcMain.removeHandler('reader-read');
        ipcMain.off('reader-save',save);ipcMain.off('reader-close',close);
        for(const ev of ['hide','minimize','blur'])host.off(ev,pause);
        powerMonitor.off('suspend',pause);app.off('before-quit',flush);
    });
    const ready=pane.loadURL(url);
    return {get active(){return pane.active;},get destroyed(){return pane.isDestroyed();},
        hide,show(){if(pane.active)return pane.focus();pane.show();ready.then(()=>{if(pane.active)send('open');}).catch(()=>pane.destroy());}};
}
module.exports={createReader};
