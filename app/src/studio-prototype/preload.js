const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('studio', {
    command: (action, data) => ipcRenderer.invoke('studio:command', action, data),
    onSourceNotice: (callback) => ipcRenderer.on('source-notice', (_event, message) => callback(message)),
    onBrowser: fn=>ipcRenderer.on('studio:browser',(_e,show)=>fn(show)),
    onBrowserKey: fn=>ipcRenderer.on('studio:browser-key',(_e,key)=>fn(key)),
    onPlayerEnter: callback=>ipcRenderer.on('studio:player-enter',()=>callback()),
    onPlayerFrame: callback=>ipcRenderer.on('studio:player-frame',(_event,frame)=>callback(frame)),
    onFrame: (callback) => ipcRenderer.on('studio:frame', (_event, request) => callback(request)),
    frameResult: (result) => ipcRenderer.send('studio:frame-result', result)
});

// Resolve only OS-backed File objects in the isolated preload; expose no path API.
const { webUtils } = require('electron');
const fileDrag = event => Array.from(event.dataTransfer?.types || []).includes('Files');
const clearFileDrag = () => document.documentElement?.classList.remove('file-drop-ready');
window.addEventListener('dragover', event => {
    if (!fileDrag(event)) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'copy';
    document.documentElement.classList.add('file-drop-ready');
}, true);
window.addEventListener('dragleave', event => { if (!event.relatedTarget) clearFileDrag(); }, true);
window.addEventListener('blur', clearFileDrag);
window.addEventListener('drop', event => {
    clearFileDrag();
    if (!fileDrag(event)) { if (Array.from(event.dataTransfer?.types || []).includes('text/uri-list')) event.preventDefault(); return; }
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files || []);
    if (!files.length) return;
    if (files.length > 128) { ipcRenderer.send('file-media-drop', []); return; }
    try {
        const paths = files.map(file => webUtils.getPathForFile(file));
        if (paths.every(file => file && file.length <= 4096)) ipcRenderer.send('file-media-drop', paths);
    } catch { /* Synthetic Files never grant a local path. */ }
}, true);
