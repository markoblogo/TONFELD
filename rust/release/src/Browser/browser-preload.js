'use strict';
const {contextBridge,ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('studio', {
    command: (_, data) => ipcRenderer.invoke('preview:browser',data),
    onClosing: callback => ipcRenderer.once('preview:closing',()=>callback()),
    onBrowserKey: callback => ipcRenderer.on('preview:key',(_,key)=>callback(key)),
    player: () => ipcRenderer.invoke('preview:player')
});
