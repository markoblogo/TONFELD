const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('updatesAPI', {
    action: (action, value) => ipcRenderer.invoke('updates-action', action, value),
    onStatus: (callback) => ipcRenderer.on('updates-status', (_event, value) => callback(value))
});
