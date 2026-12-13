const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    onStatusChange: (callback) => ipcRenderer.on('status-change', (event, value) => callback(value)),
    onTrackUpdate: (callback) => ipcRenderer.on('track-update', (event, value) => callback(value)),
    onPluginStatus: (callback) => ipcRenderer.on('plugin-status', (event, value) => callback(value)),
    onPluginUI: (callback) => ipcRenderer.on('plugin-ui', (event, value) => callback(value)),
    onWaveUpdate: (callback) => ipcRenderer.on('wave-update', (event, value) => callback(value)),
    onVolStatus: (callback) => ipcRenderer.on('vol-status', (event, value) => callback(value)),
    onStateUpdate: (callback) => ipcRenderer.on('state-update', (event, value) => callback(value)),
    sendCommand: (command) => ipcRenderer.send('send-command', command),
    onSourceChange: (callback) => ipcRenderer.on('source-change', (_event, value) => callback(value)),
    onYtmMode: (callback) => ipcRenderer.on('ytm-mode', (_event, value) => callback(value)),
    audioRack: request => ipcRenderer.invoke('audio-rack',request),
    onAudioRack: callback => ipcRenderer.on('audio-rack-state',(_event,data)=>callback(data)),
    onAudioPeaks: callback => ipcRenderer.on('audio-peaks',(_event,data)=>callback(data)),
    localMenu: ref => ipcRenderer.send('local-context-menu', ref),
    onLocalMenu: fn => ipcRenderer.on('local-menu-action', (_event, data) => fn(data)),
    localTransport: request => ipcRenderer.invoke('local-transport', request),
    onLocalAudioCommand: (callback) => ipcRenderer.on('local-audio-command', (_event, value) => callback(value)),
    onDirectMediaCommand: (callback) => ipcRenderer.on('direct-media-command', (_event, value) => callback(value)),
    mediaViewport: (data) => ipcRenderer.send('file-media-viewport', data),
    mediaReady: () => ipcRenderer.send('file-media-ready'),
    reportMediaView: (data) => ipcRenderer.send('file-media-view', data),
    videoWindow: ref => ipcRenderer.send('video-window', ref),
    onVideoWindow: fn => ipcRenderer.on('video-window-state', (_event, data) => fn(data)),
    toggleMediaFullscreen: () => ipcRenderer.send('file-media-fullscreen'),
    onLocalCatalog: (callback) => ipcRenderer.on('local-catalog', (_event, value) => callback(value)),
    onLocalSelection: (callback) => ipcRenderer.on('local-selection', (_event, value) => callback(value)),
    onFolderNotice: (callback) => ipcRenderer.on('folder-notice', (_event, value) => callback(value)),
    playerRange: data=>ipcRenderer.invoke('player-range',data),
    onRangeChanged: callback=>ipcRenderer.on('range-changed',()=>callback()),
    onQuickNote: callback=>ipcRenderer.on('quick-note',(_event,time)=>callback(time)),
    submitQuickNote: text=>ipcRenderer.send('quick-note',text),
    setSource: (source) => ipcRenderer.send('set-source', source),
    openYtm: () => ipcRenderer.send('open-ytm'),
    onSourceNotice: (callback) => ipcRenderer.on('source-notice', (_event, value) => callback(value)),
    openMusicFolder: () => ipcRenderer.send('open-music-folder'),
    cancelFolderScan: () => ipcRenderer.send('cancel-folder-scan'),
    selectLocalTrack: (id, albumId) => ipcRenderer.send('select-local-track', id, albumId),
    playLocalAlbum: (id) => ipcRenderer.send('play-local-album', id),
    refreshLibrary: () => ipcRenderer.send('refresh-library'),
    removeLibraryFolder: (id) => ipcRenderer.send('remove-library-folder', id),
    reportLocalAudio: (report) => ipcRenderer.send('local-audio-report', report),
    setQueueVisible: (visible) => ipcRenderer.send('set-queue-visible', visible),
    localLists: (action, data) => ipcRenderer.invoke('local-list-action', action, data),
    onLocalLists: (callback) => ipcRenderer.on('local-lists', (_event, value) => callback(value)),
    setVinylVisible: (visible) => ipcRenderer.send('set-vinyl-visible', visible),
    onVinylVisible: (callback) => ipcRenderer.on('vinyl-visible', (_event, value) => callback(value)),
    onWindowVisibility: (callback) => ipcRenderer.on('window-visibility', (_event, value) => callback(value)),
    record: (action, data) => ipcRenderer.invoke('record-action', action, data),
    radio: (action, data) => ipcRenderer.invoke('radio-action', action, data),
    onRadioAudioCommand: (callback) => ipcRenderer.on('radio-audio-command', (_event, value) => callback(value)),
    onRadioSelection: (callback) => ipcRenderer.on('radio-selection', (_event, value) => callback(value)),
    onRadioLocationRefresh: (callback) => ipcRenderer.on('radio-location-refresh', () => callback()),
    onRadioRecording: (callback) => ipcRenderer.on('radio-recording', (_event, value) => callback(value)),
    reportRadioAudio: (report) => ipcRenderer.send('radio-audio-report', report),
    recordRadioChunk: (data) => ipcRenderer.send('radio-record-chunk', data),
    quitApp: () => ipcRenderer.send('quit-app'),
    hideWindow: () => ipcRenderer.send('hide-window')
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


// Draw in the isolated world so the full RGBA buffer never crosses contextBridge.
// The renderer still owns layout, transport and GIF playback.
let nativeSource = null;
ipcRenderer.on('direct-media-command', (_event, command) => {
    if (command.action === 'load') {
        nativeSource = command.backend === 'mpv' ? { id: command.id, revision: command.revision } : null;
    } else if (command.action === 'unload' && nativeSource?.revision === command.revision) {
        nativeSource = null;
    }
});
ipcRenderer.on('direct-media-frame', (_event, frame) => {
    const { id, revision, sequence, width, height, rgba } = frame;
    try {
        if (!nativeSource || nativeSource.id !== id || nativeSource.revision !== revision) return;
        if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
            width > 16384 || height > 16384 || width * height > 67108864 ||
            !ArrayBuffer.isView(rgba) || rgba.byteLength !== width * height * 4) return;
        const canvas = document.getElementById('gif-media');
        if (!canvas) return;
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        nativeSource.software = true;
        const pixels = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
        canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
        canvas.dataset.mediaFrames = String(Number(canvas.dataset.mediaFrames || 0) + 1);
    } finally {
        ipcRenderer.send('file-media-frame-ready', { id, revision, sequence });
    }
});

// Keep native handles inside the isolated world. A successful transfer does
// not imply a successful draw, so explicitly confirm the latter.
require('electron').sharedTexture?.setSharedTextureReceiver(async ({ importedSharedTexture: texture }, tag) => {
    let frame, drawn = false;
    try {
        if (!nativeSource || nativeSource.software || nativeSource.id !== tag.id ||
            nativeSource.revision !== tag.revision) return;
        frame = texture.getVideoFrame();
        const canvas = document.getElementById('gif-media');
        const ctx = canvas.getContext('2d');
        if (!ctx || ctx.isContextLost() || frame.displayWidth !== tag.width || frame.displayHeight !== tag.height) return;
        if (canvas.width !== tag.width || canvas.height !== tag.height) {
            canvas.width = tag.width;
            canvas.height = tag.height;
        }
        ctx.save();
        try {
            ctx.setTransform(1, 0, 0, -1, 0, canvas.height);
            ctx.drawImage(frame, 0, 0);
        } finally { ctx.restore(); }
        canvas.dataset.mediaFrames = String(Number(canvas.dataset.mediaFrames || 0) + 1);
        drawn = true;
    } catch { /* Main switches to software on a negative acknowledgement. */ }
    finally {
        try { frame?.close(); } finally { texture.release(); }
        ipcRenderer.send('file-media-frame-ready', { ...tag, drawn });
    }
});

ipcRenderer.on('direct-media-resized', (_event, token) => {
    requestAnimationFrame(() => requestAnimationFrame(() => ipcRenderer.send('file-media-resized', token)));
});

// Escape first cancels time entry, even in native fullscreen.
for (const name of ['focusin','focusout']) {
    window.addEventListener(name, e => {
        if (e.target?.id === 'time-input') ipcRenderer.send('player-time-focus', name === 'focusin');
    }, true);
}
