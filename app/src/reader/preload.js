const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('reader',{
    list:()=>ipcRenderer.invoke('reader-list',false),
    choose:()=>ipcRenderer.invoke('reader-list',true),
    read:key=>ipcRenderer.invoke('reader-read',key),
    save:state=>ipcRenderer.send('reader-save',state),
    close:()=>ipcRenderer.send('reader-close'),
    onPause:fn=>ipcRenderer.on('reader-pause',()=>fn()),
    onOpen:fn=>ipcRenderer.on('reader-open',()=>fn()),
    onError:fn=>ipcRenderer.on('reader-error',()=>fn())
});
