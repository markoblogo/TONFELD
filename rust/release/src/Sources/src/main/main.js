const { app, BrowserWindow, clipboard, ipcMain, Tray, Menu, nativeImage, screen, dialog, protocol, shell, powerMonitor } = require('electron');
const { createYtmLauncher } = require('./ytm_launcher');
const { EmbeddedYtm } = require('./embedded_ytm');
const { AppUpdates } = require('./app_updates');
const { UpdatesWindow } = require('./update_ui');
const { saveSettingsFile } = require('./settings_file');
const { locateMac } = require('./device_location');
const { pathToFileURL } = require('node:url');
const { LocalCollection } = require('./local_collection');
const { createLocalMediaHandler } = require('./local_media');
const { LocalPlayer } = require('./local_player');
const { FileMedia, FileOpenQueue, pathsFromArguments, extensions: mediaExtensions } = require('./file_media');
const { fitToWorkArea } = require('./player_window_layout');
const { LocalPlaylists } = require('./local_playlists');
const { RadioLibrary } = require('./radio_library');
const { RadioPlayer } = require('./radio_player');
const { RadioRecorder } = require('./radio_recorder');
const { RecordingSession } = require('./recording_session');
const { createRadioMediaHandler } = require('./radio_network');
const buildInfo = require('../../package.json');
const pairedPlayer=buildInfo.pairRole==='PLAYER';
const pairTest=pairedPlayer&&process.argv.includes('--preview-test');
if (buildInfo.studioPreview) app.setPath('userData', app.getPath('userData'));
require('./brand_identity').configureBrandIdentity(app);
const { studioScheme, markRegistered } = require('../studio/scheme');

protocol.registerSchemesAsPrivileged([{ scheme: 'ytmamp-media', privileges: {
    standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true
} }, studioScheme]);
markRegistered();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');
const { URL } = require('url');
const { createBridgeServer, sanitizeTrackMessage, validateMessage } = require('./ws_bridge');
const { createEventBus } = require('./event_bus');
const { createPluginRuntime } = require('./plugin_runtime');
const { configurePlayerCastBridge, playerGetState, playerAction } = require('./playerCastBridge');
const {
    assertSafeIntegrationConfig,
    getCastCorsHeaders,
    isAuthorizedRequest,
    parseOriginAllowlist
} = require('./integration_security');
const { createObsOverlayService } = require('../integrations/obs');
const { createLastFmScrobbler, DEFAULT_TRACK_THRESHOLD_SEC, DEFAULT_MIN_TRACK_DURATION_SEC } = require('../integrations/lastfm');
const {
    INTEGRATION_API_VERSION,
    getRequestedIntegrationApiVersion,
    isSupportedIntegrationApiVersion,
    validateCanonicalPayload,
    validateIntegrationEventEnvelope
} = require('./integration_api_contract');

let mainWindow;
let studioController, studioOpening, studioClosing = false;
let playbackPlaces;
let fileMedia, nativeMedia, mediaVideoVisible = false, mediaRendererReady = false;
let compactPlayerBounds = null;
let timeEditorFocused = false;
const fileOpenQueue = new FileOpenQueue({ onError: (error) => {
    console.error('[Open file]', error.code || error.message);
    mainWindow?.webContents.send('source-notice', 'Could not open file: ' + error.message);
    studioController?.window.webContents.send('source-notice', 'Could not open file: ' + error.message);
} });
function enqueueMediaFiles(files) { try { fileOpenQueue.add(files); } catch (error) { fileOpenQueue.onError(error); } }
app.on('open-file', (event, file) => { event.preventDefault(); enqueueMediaFiles([file]); });
const primaryInstance = !app.requestSingleInstanceLock || app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();
const {reviewArgs}=require('../studio/delivery');
const startupReview=reviewArgs(process.argv);
let reviewReady=false, reviewChain=Promise.resolve();
const earlyReviews=[];
function receiveReview(request) {
    if(!reviewReady){earlyReviews.push(request);return;}
    reviewChain=reviewChain.then(async()=>{
        const controller=await openStudio();
        const wc=controller.window.webContents;
        wc.send('studio:browser',false);
        wc.send('source-notice','Opening Framewright delivery…');
        try {
            await require('../studio/delivery_workspace').openDelivery(controller.workspace,request);
            wc.send('source-notice','Framewright delivery ready');
        } catch(err) {wc.send('source-notice','FW: '+(err.code||err.message));}
    }).catch(err=>{console.error('[FW review]',err);showPlayerWindow();});
}
app.on('second-instance', (_event, argv) => { const request=reviewArgs(argv);if(request)return receiveReview(request);const files = pathsFromArguments(argv); if (files.length) enqueueMediaFiles(files); else showPlayerWindow(); });
if (primaryInstance && !startupReview) {
    const startupFiles = pathsFromArguments(process.argv);
    if (startupFiles.length) enqueueMediaFiles(startupFiles);
}
async function chooseMediaFile() {
    const result = await dialog.showOpenDialog(mainWindow, { title: 'Open audio, video or GIF', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Media files', extensions: mediaExtensions }] });
    if (!result.canceled) enqueueMediaFiles(result.filePaths);
}
function localTransport() { return fileMedia?.active ? fileMedia.player : localPlayer; }
let pipRestore = null, videoPinned = false, fullscreenRestore = null;
function reportVideoWindow() {
    mainWindow.webContents.send('video-window-state', {
        pip: !!pipRestore, pinned: videoPinned, fullscreen: mainWindow.isFullScreen()
    });
}
function restoreVideoBounds(bounds) {
    const area = screen.getDisplayMatching(bounds).workArea;
    mainWindow.setMinimumSize(Math.min(480, area.width), Math.min(360, area.height));
    mainWindow.setBounds(fitToWorkArea(bounds, area));
    mainWindow.setAlwaysOnTop(videoPinned);
}
function togglePip(ratio) {
    const win = mainWindow;
    if (pipRestore) {
        const bounds = pipRestore;
        win.setVisibleOnAllWorkspaces(false, {visibleOnFullScreen:false, skipTransformProcessType:true});
        win.setMaximizable(true);
        win.setFullScreenable(true);
        restoreVideoBounds(bounds);
        pipRestore = null;
    } else {
        if (win.isFullScreen() || fullscreenRestore || !Number.isFinite(ratio) || ratio <= 0) return;
        pipRestore = win.getBounds();
        const area = screen.getDisplayMatching(pipRestore).workArea;
        ratio = Math.min(3, Math.max(0.5, ratio));
        const width = Math.min(384, Math.round(420 * ratio));
        const height = Math.round(width / ratio);
        win.setMinimumSize(200, 112);
        win.setFullScreenable(false);
        win.setMaximizable(false);
        win.setBounds(fitToWorkArea({width, height, x:area.x+area.width-width-16, y:area.y+area.height-height-16}, area));
        win.setAlwaysOnTop(true, 'floating');
        win.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen:true, skipTransformProcessType:true});
    }
    reportVideoWindow();
}
function changeVideoFullscreen(full) {
    if (pipRestore) return togglePip();
    if (full && !fullscreenRestore) fullscreenRestore = mainWindow.getBounds();
    const change = () => {
        if (mainWindow?.isFullScreen() === full) nativeMedia?.endTransition();
        else mainWindow?.setFullScreen(full);
    };
    if (nativeMedia?.gpu) nativeMedia.beginTransition(change);
    else change();
}

function updateVideoScheduling(){
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const active = mediaVideoVisible && !studioVisible && mainWindow.isVisible() &&
        !mainWindow.isMinimized?.() && fileMedia?.active && fileMedia.player.state.playing;
    const contents = mainWindow.webContents;
    if (contents.backgroundThrottling === !!active) contents.setBackgroundThrottling(!active);
}
function setMediaVideo(visible) {
    if (!visible && pipRestore) togglePip();
    if (!visible && mainWindow?.isFullScreen?.()) mainWindow.setFullScreen(false);
    const changed = mediaVideoVisible !== visible; mediaVideoVisible = visible;
    if (changed) updateVideoScheduling();
    if (changed) applyPlayerLayout();
}
async function preparePlayerSource() {
    if (recordingSession?.request || radioRecorder?.recording || radioRecorder?.pending) throw new Error('Save or discard the current recording before opening a file.');
    const workspace = studioController?.workspace;
    if (workspace?.position?.mode === 'continuous-preview') await workspace.transport({ action: 'pause', expectedRevision: workspace.revision });
    reader?.hide(); studioRequested = false; studioController?.window.hide();
    setPlaybackSource('local'); localPlayer.pause(); fileMedia.player.volume = localPlayer.volume;
    vinylVisible = false; libraryVisible = false;
    mainWindow.webContents.send('vinyl-visible', false);
    mainWindow.webContents.send('source-change', 'local');
    showPlayerWindow(); mainWindow.focus();
}
async function openMediaFiles(files) {
    return mediaQueue.run(()=>mediaQueue.open(files,preparePlayerSource));
}
function openStream(item) {
    return mediaQueue.run(async()=>{
        if (!require('./native_media').NativeMedia.available()) throw Error('Native playback is required for streams.');
        await preparePlayerSource();
        fileMedia.install([item],item);
        publishLocalLists();
    });
}
let tray;
let bridge;
let isQuitting = false;
let pluginRuntime;
let lastfmScrobbler;
let activeSource = 'local';
let ytmStatus = 'Need YTM Tab';
let embeddedYtm;
let appUpdates, updatesWindow;
let reader;
function showReader() {
    if(pairedPlayer && studioVisible && !studioClosing && !studioController?.workspace?.busy){
        studioRequested=false;studioController.window.hide();
    }
    if (!mainWindow || studioVisible || studioRequested || mainWindow.isFullScreen() || pipRestore) {
        mainWindow?.webContents.send('source-change',activeSource);
        return;
    }
    try {
        if (!reader || reader.destroyed) reader=require('../reader/controller').createReader(mainWindow,()=>{
            applyPlayerLayout();
            mainWindow.webContents.send('source-change',activeSource);
            nativeMedia?.render();
        });
        reader.show();
    } catch (error) { dialog.showErrorBox('READER',error.message); }
}
let studioVisible = false;
let studioRequested = false;
function showPlayerMode(source = activeSource) {
        if(source==='local' && process.argv.includes('--source-studio')){app.quit();return;}
    reader?.hide();
    studioRequested = false;
    studioController?.window.hide();
    if (['local', 'radio', 'ytm'].includes(source)) setPlaybackSource(source);
    mainWindow?.webContents.send('source-change', activeSource);
    showPlayerWindow();
}
async function openStudio() {
    reader?.hide();
    if (pipRestore) togglePip();
    studioRequested = true;
    if (studioOpening) return studioOpening.then((controller) => { if (studioRequested) controller.window.show(); return controller; });
    if (studioController?.isClosing()) {
        const previous = studioController;
        await previous.close();
        if (studioController === previous) studioController = null;
        return openStudio();
    }
    if (studioController && !studioController.window.isDestroyed()) {
        studioController.window.show(); studioController.window.focus(); return studioController;
    }
    studioOpening = require('../studio/window').createStudioWindow({
        hostWindow: mainWindow,
        beforeLinkedPlay:()=>{
            if(activeSource!=='local') throw Error('Switch to LOCAL before reviewing this PLAYER session.');
            localTransport().pause();
            return {volume:localTransport().volume,muted:localControls.muted,output:settings.audioProfile?.output};
        },
        onStudio: () => { quickTools.resetPreview(); studioVisible = true; updateApplicationMenu(); updateVideoScheduling(); updateRemote(); updateTrayMenu(); },
        onPlayer: () => { studioVisible = false; updateApplicationMenu(); updateVideoScheduling(); updateRemote(); applyPlayerLayout(); nativeMedia?.render(); mainWindow?.webContents.send('source-change', activeSource); updateTrayMenu(); },
        navigate: (mode) => { if (!['local', 'radio', 'ytm'].includes(mode)) throw new Error('INVALID_WORKSPACE'); showPlayerMode(mode); },
        root: process.env.TONFELD_STUDIO_ROOT || undefined,
        initialProject: (() => { const i = process.argv.indexOf('--framewright-project'); return i >= 0 ? process.argv[i + 1] : undefined; })(),
        onClosed: () => { if (studioController?.window.isDestroyed()) studioController = null; }
    }).then((controller) => { studioController = controller; if (studioRequested) controller.window.show(); return controller; }).finally(() => { studioOpening = null; });
    return studioOpening;
}
const quickTools=new (require('./quick_tools').QuickTools)({
    changed:()=>{if(mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('range-changed');},
    source:()=>activeSource==='local' && !studioVisible && !linking ? {player:localTransport(),native:activeEngine()} : {},
    store:()=>{
        if(studioOpening || studioClosing || studioController?.isClosing()) throw Error('STUDIO is busy. Try again.');
        return {workspace:studioController?.workspace,directory:path.join(app.getPath('userData'),'studio')};
    },
    notice:message=>mainWindow?.webContents.send('source-notice',message),
    prompt:time=>mainWindow.webContents.send('quick-note',time),
    choose:async(title,defaultPath,ext)=>{
        const result=await dialog.showSaveDialog(mainWindow,{title,defaultPath,message:'Choose a new file name. Existing files are protected.',
            filters:[{name:ext.toUpperCase(),extensions:[ext]}]});
        return result.canceled?null:result.filePath;
    }
});
function showQuickTools() {
    if(mainWindow && !studioVisible && activeSource==='local')
        Menu.buildFromTemplate(quickTools.menu()).popup({window:mainWindow});
}
let linking=false;
async function continueInStudio() {
    if(linking || studioVisible || activeSource!=='local') throw Error('Select a local file in PLAYER first.');
    const api=require('../studio/player_link');
    const transport=localTransport(), native=activeEngine();
    const link=api.snapshot(transport,native,()=>activeSource==='local' && localTransport()===transport && activeEngine()===native);
    link.muted=localControls.muted;
    linking=true;
    try {
        transport.pause();
        const controller=await openStudio();
        controller.window.webContents.send('studio:player-enter');
        const guard=link.guard;
        link.guard=()=>{ guard(); if(!controller.window.active || transport.state.playing) throw Error('PLAYER changed during transfer.'); };
        await api.fromPlayer(controller.workspace,link);
        link.guard=guard;
        controller.window.once('hide',()=>{
            try { api.returnPosition(controller.workspace,link); }
            catch { mainWindow?.webContents.send('source-notice','Source changed. PLAYER position was not updated.'); }
        });
        return controller;
    } finally { linking=false; }
}
function requestContinue() {
    continueInStudio().catch(error=>{
        const target=studioVisible ? studioController?.window : mainWindow;
        target?.webContents.send('source-notice',error.code || error.message);
    });
}
function showBrowser() {
    if(pairedPlayer)return require('../../launch').activatePeer();
    openStudio().then(c=>{ if(studioRequested)c.window.webContents.send('studio:browser',true); })
        .catch(error=>dialog.showErrorBox('BROWSER',error.message));
}
function showStudio() { openStudio().then(c=>c.window.webContents.send('studio:browser',false)).catch((error) => { console.error('[STUDIO]', error); dialog.showErrorBox('STUDIO', error.message); }); }
// Main-process entry point shared by the app menu and native qualification harness.
module.exports = { openStudio, continueInStudio, getFileMedia: () => fileMedia, getNativeMedia: () => nativeMedia };
const internalYtm = () => settings.ytmMode !== 'companion';
const ytmSnapshot = { track: null, state: null };
let folderScan;
let libraryVisible = false;
let vinylVisible = false;
let localLists, mediaQueue, remotePlayback;
function updateRemote() {
    try { remotePlayback?.update(); }
    catch (error) { console.warn('Mac playback controls unavailable',error.message); }
}
let hiddenByUser = false;
let collection;
let collectionReady;
let choosingFolder = false;
let radioLibrary;
let radioPlayer;
let radioRecorder;
let recordingSession;
let microphonePermissionUntil = 0;
let lastRecordingStatus = 0;
let captureClient = null;
let radioSaving = false;
let radioQuitAccepted = false;
let radioQuitPrompt = false;
let radioActionBusy = false;
let radioLocationPermissionUntil = 0;
const launchYtm = createYtmLauncher({ openExternal: (url) => shell.openExternal(url) });
const localPlayer = new LocalPlayer();
const { LocalControls } = require('./local_controls');
const localControls = new LocalControls();
const audioSettings = require('./audio_profile');
let libraryAudio;
const rack=require('./audio_rack');
let rackVisible=false,outputChoices=rack.outputs([]),rackNotice='',lastDeviceScan=0;
const activeEngine=()=>fileMedia?.active?nativeMedia:libraryAudio?.engine;
function rackState(){
    return rack.snapshot(settings.audioProfile,outputChoices,rackVisible,rackNotice);
}
function publishRack(){
    if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('audio-rack-state',rackState());
}
function refreshOutputs(){
    if(Date.now()-lastDeviceScan<350)return;
    lastDeviceScan=Date.now();
    let rows;
    try{rows=rack.scan(activeEngine());}catch{rows=null;}
    if(!rows){rackNotice='Output list unavailable';return;}
    const next=rack.outputs(rows);
    const changed=JSON.stringify([...next])!==JSON.stringify([...outputChoices]);
    outputChoices=next;
    const chosen=rackState().output;
    if(!next.has(chosen)){
        if(activeSource==='local')localTransport().pause();
        rackNotice='Device disconnected · paused';
        changeAudio({output:'auto'});
    }else if(changed&&rackVisible)publishRack();
}
function showRack(visible){
    rackVisible=visible&&activeSource==='local'&&!studioVisible;
    if(rackVisible)refreshOutputs();
    if(!mediaVideoVisible)applyPlayerLayout();
    publishRack();
}
function startRack(){
    if(settings.audioProfile?.output&&settings.audioProfile.output!=='auto')refreshOutputs();
    let hadSignal=false;
    const levels=setInterval(()=>{
        const n=activeEngine();
        const active=activeSource==='local'&&!studioVisible&&mainWindow?.isVisible()&&
            !mainWindow.isMinimized?.()&&n?.loaded&&n.player&&n.state.playing;
        if(!active&&!hadSignal)return;
        let peaks=null;
        if(active){
            try{peaks=n.player.audioPeaks();}catch{peaks=null;}
        }
        hadSignal=!!active;
        if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('audio-peaks',peaks);
    },50);
    const devices=setInterval(()=>{
        if(activeEngine()?.player&&((rackVisible&&mainWindow?.isVisible())||settings.audioProfile?.output!=='auto'))refreshOutputs();
    },3000);
    levels.unref();devices.unref();
    app.once('will-quit',()=>{clearInterval(levels);clearInterval(devices);});
}

const sleepTimer = new audioSettings.SleepTimer(() => {
    if(activeSource==='local')localTransport().pause();
}, updateApplicationMenu);
function changeAudio(patch){
    const profile=audioSettings.normalize({...settings.audioProfile,...patch});
    try{
        if(!Object.hasOwn(patch,'minutes')){
            if(fileMedia?.active)nativeMedia?.applyProfile(profile);
            else if(activeSource==='local')libraryAudio?.applyProfile(profile,localControls);
            if(libraryAudio){
                libraryAudio.profile=profile;
                if(activeSource!=='local'||fileMedia?.active)libraryAudio.engine?.applyProfile(profile);
            }
        }
        settings.audioProfile=profile;
        saveSettings();
    }catch(error){
        rackNotice='Cannot apply audio settings';
        mainWindow?.webContents.send('source-notice',rackNotice);
    }
    updateApplicationMenu();
    if(rackVisible)publishRack();
}
const pluginRuntimeStatusQueue = [];
const pluginRuntimeUiQueue = [];
const playerStateBus = createEventBus({ dedupeWindowMs: 350 });
const playerState = {
    track: null,
    state: null,
    lastTs: 0
};
const stateEventDedupWindowMs = 350;
const localTrustEnabled = ['1', 'true', 'yes', 'on'].includes((process.env.LOCAL_TRUST || '').toLowerCase());
const envBridgeToken = (process.env.BRIDGE_TOKEN || '').trim();
const integrationEnvToken = (process.env.INTEGRATION_TOKEN || '').trim();
const INTEGRATION_HOST = process.env.INTEGRATION_HOST || '127.0.0.1';
const INTEGRATION_PORT = Number(process.env.INTEGRATION_PORT) || 18880;
const CAST_ORIGIN_ALLOWLIST = parseOriginAllowlist(process.env.CAST_ORIGIN_ALLOWLIST || '');
const integrationNetworkPolicy = assertSafeIntegrationConfig({
    host: INTEGRATION_HOST,
    token: integrationEnvToken
});
const OBS_ORIGIN_ALLOWLIST = parseEnvOriginList(process.env.OBS_ORIGIN_ALLOWLIST || '');
const LASTFM_ENABLED = ['1', 'true', 'yes', 'on'].includes((process.env.LASTFM_ENABLED || '').toLowerCase());
const LASTFM_TRACK_THRESHOLD_SEC = Number.parseInt(process.env.LASTFM_TRACK_THRESHOLD_SEC || '', 10) || DEFAULT_TRACK_THRESHOLD_SEC;
const LASTFM_MIN_TRACK_DURATION_SEC = Number.parseInt(process.env.LASTFM_MIN_TRACK_DURATION_SEC || '', 10) || DEFAULT_MIN_TRACK_DURATION_SEC;
const RATE_LIMIT_WINDOW_MS = 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_SSE_CLIENTS = 25;
let integrationServer;
const integrationSseClients = new Set();
const integrationRateBuckets = new Map();
let appStatus = 'LOCAL';
const obsOverlay = createObsOverlayService({
    allowlist: OBS_ORIGIN_ALLOWLIST,
    logger: {
        debug: (...args) => console.debug('[OBS]', ...args),
        warn: (...args) => console.warn('[OBS]', ...args),
        error: (...args) => console.error('[OBS]', ...args),
        info: (...args) => console.info('[OBS]', ...args)
    }
});

function parseEnvOriginList(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function notifyPlayerEvent(eventType, payload) {
    if (eventType === 'track') {
        playerState.track = payload;
        playerState.lastTs = Date.now();
    }
    if (eventType === 'state') {
        playerState.state = payload;
        playerState.lastTs = Date.now();
    }
}

function publishPlayerEvent(eventType, payload, options = {}) {
    const published = playerStateBus.emit(eventType, payload, options);
    if (!published) return;
    notifyPlayerEvent(eventType, payload);
}

function publishTrack(message) {
    publishPlayerEvent('track', sanitizeTrackMessage(message), {
        dedupeMs: stateEventDedupWindowMs
    });
}

function publishState(state) {
    const payload = {
        ...state,
        positionSec: Number.isFinite(state.positionSec) ? state.positionSec : 0,
        durationSec: Number.isFinite(state.durationSec) ? state.durationSec : 0,
        playing: typeof state.playing === 'boolean' ? state.playing : false
    };

    publishPlayerEvent('state', payload, {
        dedupeMs: stateEventDedupWindowMs
    });
}

playerStateBus.on('track', (payload) => {
    if (mainWindow) {
        mainWindow.webContents.send('track-update', payload);
    }
    broadcastIntegrationEvent('track', payload);
    if (lastfmScrobbler) {
        lastfmScrobbler.handleTrack(payload);
    }
});

playerStateBus.on('state', (payload) => {
    updateRemote();
    if (mainWindow) {
        mainWindow.webContents.send('state-update', payload);
    }
    broadcastIntegrationEvent('state', payload);
    if (lastfmScrobbler) {
        lastfmScrobbler.handleState(payload);
    }
});

function parseEnvInt(value, fallback) {
    const parsed = Number.parseInt(value || '', 10);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function setupLastFmScrobbling() {
    const apiKey = (process.env.LASTFM_API_KEY || '').trim();
    const apiSecret = (process.env.LASTFM_API_SECRET || '').trim();
    const sessionKey = (process.env.LASTFM_SESSION_KEY || '').trim();

    if (!LASTFM_ENABLED && !(apiKey && apiSecret && sessionKey)) {
        console.log('[LastFM] Disabled (missing env config)');
        return;
    }

    const queueStoragePath = path.join(app.getPath('userData'), 'lastfm-scrobble-queue.json');
    lastfmScrobbler = createLastFmScrobbler({
        enabled: true,
        apiKey,
        apiSecret,
        sessionKey,
        thresholdSec: parseEnvInt(process.env.LASTFM_TRACK_THRESHOLD_SEC, LASTFM_TRACK_THRESHOLD_SEC),
        minDurationSec: parseEnvInt(process.env.LASTFM_MIN_TRACK_DURATION_SEC, LASTFM_MIN_TRACK_DURATION_SEC),
        processIntervalMs: parseEnvInt(process.env.LASTFM_PROCESS_INTERVAL_MS, 1500),
        baseRetryMs: parseEnvInt(process.env.LASTFM_RETRY_BASE_MS, 5000),
        maxRetryMs: parseEnvInt(process.env.LASTFM_RETRY_MAX_MS, 120000),
        queueStoragePath,
        logger: {
            debug: (...args) => console.debug('[LastFM]', ...args),
            info: (...args) => console.info('[LastFM]', ...args),
            warn: (...args) => console.warn('[LastFM]', ...args),
            error: (...args) => console.error('[LastFM]', ...args)
        }
    });

    if (lastfmScrobbler) {
        lastfmScrobbler.start();
        console.log('[LastFM] Scrobbling enabled');
    }
}

function parseRemoteIp(req) {
    const raw = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
    if (raw === '::1') return '127.0.0.1';
    return raw.startsWith('::ffff:') ? raw.replace('::ffff:', '') : raw;
}

function normalizeIp(ip) {
    if (!ip) return '';
    const trimmed = String(ip).trim();
    if (trimmed === '::1') return '127.0.0.1';
    return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

function isLocalRequest(req) {
    const ip = parseRemoteIp(req);
    return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
}

function isPrivateIpv4(ip) {
    const parts = ip.split('.');
    if (parts.length !== 4) return false;
    const octets = parts.map((part) => Number.parseInt(part, 10));
    if (octets.some((value) => !Number.isFinite(value) || value < 0 || value > 255)) return false;

    const [first, second] = octets;
    return first === 10
        || first === 127
        || (first === 172 && second >= 16 && second <= 31)
        || (first === 192 && second === 168)
        || (first === 169 && second === 254);
}

function isPrivateIpv6(ip) {
    return /^::1$/.test(ip) ||
        /^fd[0-9a-f]{2}:/i.test(ip) ||
        /^fe80:/i.test(ip);
}

function isLanRequest(req) {
    const ip = normalizeIp(parseRemoteIp(req));
    return ip === '127.0.0.1' || isPrivateIpv4(ip) || isPrivateIpv6(ip);
}

function isCastApiPath(pathname = '') {
    return pathname === '/api/cast/status' || pathname === '/api/cast/cmd';
}

function formatCastResponse(res, statusCode, payload, req, extraHeaders = {}) {
    const origin = req && req.headers && req.headers.origin;
    const corsHeaders = getCastCorsHeaders(origin, CAST_ORIGIN_ALLOWLIST) || {};
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-ytmamp-api-version': String(INTEGRATION_API_VERSION),
        ...corsHeaders,
        ...extraHeaders,
        'content-length': Buffer.byteLength(body)
    });
    res.end(body);
}

function sendCastNoTrack(res, req) {
    return formatCastResponse(res, 200, {
        ok: false,
        state: 'stopped',
        source: 'ytmamp',
        error: 'no_active_track'
    }, req);
}

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', (chunk) => {
            body += chunk.toString('utf8');
            if (body.length > 4096) {
                req.removeAllListeners('data');
                req.removeAllListeners('end');
                reject(new Error('payload_too_large'));
            }
        });

        req.on('end', () => {
            if (!body) return resolve({});
            try {
                resolve(JSON.parse(body));
            } catch (error) {
                reject(error);
            }
        });

        req.on('error', reject);
    });
}

function getRateBucket(ip) {
    const now = Date.now();
    const bucket = integrationRateBuckets.get(ip) || { count: 0, start: now };
    if (now - bucket.start >= RATE_LIMIT_WINDOW_MS) {
        bucket.count = 0;
        bucket.start = now;
    }
    bucket.count++;
    integrationRateBuckets.set(ip, bucket);
    return bucket;
}

function getRetryAfterMs(bucket) {
    const elapsed = Date.now() - bucket.start;
    return Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - elapsed) / 1000));
}

function createCanonicalPayload() {
    return {
        v: INTEGRATION_API_VERSION,
        status: appStatus,
        track: playerState.track,
        state: playerState.state,
        updatedAt: playerState.lastTs || 0,
        windowVisible: !!(mainWindow && mainWindow.isVisible())
    };
}

function formatJsonResponse(res, statusCode, payload) {
    if (!validateCanonicalPayload(payload)) {
        res.writeHead(500, {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store'
        });
        res.end(JSON.stringify({
            v: INTEGRATION_API_VERSION,
            error: 'INVALID_CANONICAL_PAYLOAD'
        }));
        return false;
    }

    const json = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-ytmamp-api-version': String(INTEGRATION_API_VERSION),
        'content-length': Buffer.byteLength(json)
    });
    res.end(json);
    return true;
}

function broadcastIntegrationEvent(name, payload) {
    if (!integrationSseClients.size) return;
    const bodyPayload = {
        type: name,
        v: INTEGRATION_API_VERSION,
        payload
    };
    if (!validateIntegrationEventEnvelope(bodyPayload)) {
        return;
    }
    const body = JSON.stringify(bodyPayload);
    const chunk = `event: ${name}\ndata: ${body}\n\n`;
    integrationSseClients.forEach((client) => {
        try {
            client.write(chunk);
        } catch (error) {
            integrationSseClients.delete(client);
        }
    });
}

function setupIntegrationServer() {
    integrationServer = http.createServer((req, res) => {
        const integrationBaseHeaders = {
            'x-ytmamp-api-version': String(INTEGRATION_API_VERSION)
        };
        const obsPayloadHeaders = {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            ...integrationBaseHeaders
        };
        (async () => {
            if (!req.url) {
                res.writeHead(400, integrationBaseHeaders);
                res.end('bad request');
                return;
            }

            const parsedUrl = new URL(req.url, `http://${INTEGRATION_HOST}:${INTEGRATION_PORT}`);
            const query = parsedUrl.searchParams;
            const isCastApi = isCastApiPath(parsedUrl.pathname);

            if (isCastApi) {
                if (!isLanRequest(req)) {
                    res.writeHead(403, {
                        ...integrationBaseHeaders,
                        'content-type': 'text/plain; charset=utf-8'
                    });
                    res.end('forbidden');
                    return;
                }

                const castCorsHeaders = getCastCorsHeaders(req.headers.origin, CAST_ORIGIN_ALLOWLIST);
                if (castCorsHeaders === null) {
                    res.writeHead(403, {
                        ...integrationBaseHeaders,
                        'content-type': 'text/plain; charset=utf-8'
                    });
                    res.end('forbidden origin');
                    return;
                }

                if (req.method === 'OPTIONS') {
                    res.writeHead(204, {
                        ...integrationBaseHeaders,
                        ...castCorsHeaders,
                        'access-control-max-age': '300'
                    });
                    res.end();
                    return;
                }
            } else {
                if (!isLocalRequest(req)) {
                    res.writeHead(403, {
                        ...integrationBaseHeaders,
                        'content-type': 'text/plain; charset=utf-8'
                    });
                    res.end('forbidden');
                    return;
                }
            }

            const token = query.get('token');
            const apiVersion = getRequestedIntegrationApiVersion(query, req.headers);

            if (!isSupportedIntegrationApiVersion(apiVersion)) {
                res.writeHead(400, {
                    ...integrationBaseHeaders,
                    'content-type': 'application/json; charset=utf-8',
                    'cache-control': 'no-store'
                });
                res.end(JSON.stringify({
                    v: INTEGRATION_API_VERSION,
                    error: 'UNSUPPORTED_API_VERSION',
                    requested: apiVersion,
                    supported: [INTEGRATION_API_VERSION]
                }));
                return;
            }

            if (!isAuthorizedRequest(req, token, integrationEnvToken)) {
                res.writeHead(401, {
                    ...integrationBaseHeaders,
                    'www-authenticate': 'Bearer realm="ytmamp-local"',
                    'content-type': 'text/plain; charset=utf-8'
                });
                res.end('unauthorized');
                return;
            }

            const bucket = getRateBucket(parseRemoteIp(req));
            if (bucket.count > RATE_LIMIT_MAX_REQUESTS) {
                res.writeHead(429, {
                    ...integrationBaseHeaders,
                    'retry-after': String(getRetryAfterMs(bucket)),
                    'content-type': 'text/plain; charset=utf-8'
                });
                res.end('rate limit exceeded');
                return;
            }

            if (req.method === 'GET' && parsedUrl.pathname === '/status') {
                const payload = {
                    ...createCanonicalPayload()
                };
                if (formatJsonResponse(res, 200, payload) === false) return;
                return;
            }

            if (req.method === 'GET' && parsedUrl.pathname === '/current-track') {
                if (!playerState.track) {
                    res.writeHead(204, {
                        ...integrationBaseHeaders,
                        'cache-control': 'no-store'
                    });
                    res.end();
                    return;
                }

                const payload = {
                    ...createCanonicalPayload(),
                    track: playerState.track
                };
                if (formatJsonResponse(res, 200, payload) === false) return;
                return;
            }

            if (req.method === 'GET' && parsedUrl.pathname === '/api/cast/status') {
                const state = await playerGetState();
                if (!state) {
                    sendCastNoTrack(res, req);
                    return;
                }

                formatCastResponse(res, 200, {
                    ok: true,
                    state: state.state || 'stopped',
                    source: 'ytmamp',
                    track: state.track || {
                        title: '',
                        artist: '',
                        album: '',
                        track_id: '',
                        duration_ms: 0,
                        position_ms: 0
                    },
                    time: state.time || Date.now()
                }, req);
                return;
            }

            if (req.method === 'POST' && parsedUrl.pathname === '/api/cast/cmd') {
                let payload;
                try {
                    payload = await readJsonBody(req);
                } catch (error) {
                    formatCastResponse(res, 400, {
                        ok: false,
                        state: 'error',
                        source: 'ytmamp',
                        error: error.message === 'payload_too_large' ? 'payload_too_large' : 'invalid_json'
                    }, req);
                    return;
                }
                const action = String(payload && payload.action ? payload.action : '').trim().toLowerCase();
                const allowed = new Set(['play', 'pause', 'toggle', 'stop', 'next', 'prev']);
                if (!allowed.has(action)) {
                    formatCastResponse(res, 400, {
                        ok: false,
                        state: 'error',
                        source: 'ytmamp',
                        error: 'invalid_action'
                    }, req);
                    return;
                }

                const actionResult = await playerAction(action);
                if (!actionResult?.ok) {
                    if (actionResult?.error === 'no_active_track') {
                        sendCastNoTrack(res, req);
                    } else {
                        formatCastResponse(res, 200, {
                            ok: false,
                            state: 'error',
                            source: 'ytmamp',
                            error: actionResult?.error || 'action_failed'
                        }, req);
                    }
                    return;
                }

                const state = await playerGetState();
                if (!state) {
                    sendCastNoTrack(res, req);
                    return;
                }

                formatCastResponse(res, 200, {
                    ok: true,
                    state: state.state || 'stopped',
                    source: 'ytmamp',
                    track: state.track || {
                        title: '',
                        artist: '',
                        album: '',
                        track_id: '',
                        duration_ms: 0,
                        position_ms: 0
                    },
                    time: state.time || Date.now()
                }, req);
                return;
            }

            const obsOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
            const isObsRequest = parsedUrl.pathname === '/obs';

            if (isObsRequest && req.method === 'OPTIONS') {
                if (!obsOverlay.isOriginAllowed(obsOrigin)) {
                    res.writeHead(403, {
                        ...integrationBaseHeaders,
                        'content-type': 'text/plain; charset=utf-8'
                    });
                    res.end('forbidden');
                    return;
                }

                const preflightHeaders = obsOverlay.getCorsHeaders(obsOrigin);
                res.writeHead(204, {
                    ...integrationBaseHeaders,
                    'access-control-allow-methods': 'GET, OPTIONS',
                    'access-control-allow-headers': 'Authorization, X-TONFELD-Token, Content-Type',
                    'access-control-max-age': '300',
                    ...preflightHeaders
                });
                res.end();
                return;
            }

            if (isObsRequest && req.method === 'GET') {
                if (!obsOverlay.isOriginAllowed(obsOrigin)) {
                    res.writeHead(403, {
                        ...integrationBaseHeaders,
                        'content-type': 'text/plain; charset=utf-8'
                    });
                    res.end('forbidden');
                    return;
                }

                const payload = obsOverlay.buildPayload({
                    track: playerState.track,
                    state: playerState.state
                });
                if (!payload || !obsOverlay.isValidPayload(payload)) {
                    res.writeHead(204, {
                        ...integrationBaseHeaders,
                        'cache-control': 'no-store'
                    });
                    res.end();
                    return;
                }

                const headers = {
                    ...obsPayloadHeaders,
                    ...obsOverlay.getCorsHeaders(obsOrigin)
                };
                const responseBody = JSON.stringify(payload);
                res.writeHead(200, {
                    ...headers,
                    'content-length': Buffer.byteLength(responseBody)
                });
                res.end(responseBody);
                return;
            }

            if (parsedUrl.pathname === '/events' && req.method === 'GET') {
                if (integrationSseClients.size >= MAX_SSE_CLIENTS) {
                    res.writeHead(429, {
                        ...integrationBaseHeaders,
                        'content-type': 'text/plain; charset=utf-8',
                        'retry-after': '1'
                    });
                    res.end('too many SSE clients');
                    return;
                }

                res.writeHead(200, {
                    ...integrationBaseHeaders,
                    'content-type': 'text/event-stream; charset=utf-8',
                    'cache-control': 'no-store',
                    connection: 'keep-alive',
                    'x-accel-buffering': 'no'
                });
                res.write(': connected\n\n');
                const snapshotPayload = {
                    type: 'snapshot',
                    v: INTEGRATION_API_VERSION,
                    payload: createCanonicalPayload()
                };
                if (!validateIntegrationEventEnvelope(snapshotPayload)) {
                    res.writeHead(500, {
                        ...integrationBaseHeaders,
                        'content-type': 'application/json; charset=utf-8',
                        'cache-control': 'no-store'
                    });
                    res.end(JSON.stringify({
                        v: INTEGRATION_API_VERSION,
                        error: 'INVALID_CANONICAL_PAYLOAD'
                    }));
                    return;
                }
                const payload = JSON.stringify(snapshotPayload);
                res.write(`event: snapshot\ndata: ${payload}\n\n`);
                const heartbeat = setInterval(() => {
                    try {
                        res.write(': heartbeat\n\n');
                    } catch (error) {
                        clearInterval(heartbeat);
                    }
                }, 10000);
                const cleanup = () => {
                    clearInterval(heartbeat);
                    integrationSseClients.delete(res);
                };
                req.on('close', cleanup);
                req.on('aborted', cleanup);
                integrationSseClients.add(res);
                return;
            }

            res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('not found');
        })().catch((error) => {
            console.error('[LocalAPI] request error:', error.message);
            res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('internal error');
        });
    });

    integrationServer.on('error', (error) => {
        console.error('[LocalAPI] server error:', error.message);
    });

    integrationServer.listen(INTEGRATION_PORT, INTEGRATION_HOST, () => {
        console.log(`[LocalAPI] listening on http://${INTEGRATION_HOST}:${INTEGRATION_PORT}`);
        console.log(`[LocalAPI] LAN access: ${integrationNetworkPolicy.lanEnabled ? 'enabled with token auth' : 'disabled'}`);
        console.log('[LocalAPI] endpoints: /status, /current-track, /events, /obs, /api/cast/status, /api/cast/cmd');
    });
}

// --- Settings Persistence ---
const settingsPath = path.join(app.getPath('userData'), 'settings.json');
let settings = {
    startAtLogin: false,
    autoShowOnPlay: true,
    windowBounds: null,
    bridgeAuthToken: '',
    localFolder: '',
    localTrackId: '',
    localVolume: 0.5,
    playerScale: 100,
    radioVolume: 0.5,
    ytmMode: 'embedded',
    checkForUpdates: true,
    updateLastChecked: 0
};

function loadSettings() {
    try {
        if (fs.existsSync(settingsPath)) {
            const data = fs.readFileSync(settingsPath, 'utf8');
            settings = { ...settings, ...JSON.parse(data) };
            settings.startAtLogin = typeof settings.startAtLogin === 'boolean' ? settings.startAtLogin : !!settings.startAtLogin;
            settings.autoShowOnPlay = typeof settings.autoShowOnPlay === 'boolean' ? settings.autoShowOnPlay : true;
            settings.bridgeAuthToken = (typeof settings.bridgeAuthToken === 'string' && settings.bridgeAuthToken.length <= 512) ? settings.bridgeAuthToken : '';
            settings.playerScale = [75, 100, 125, 150].includes(settings.playerScale) ? settings.playerScale : 100;
            settings.ytmMode = settings.ytmMode === 'companion' ? 'companion' : 'embedded';
            settings.checkForUpdates = settings.checkForUpdates !== false;
            settings.updateLastChecked = Number.isFinite(settings.updateLastChecked) && settings.updateLastChecked >= 0 ? settings.updateLastChecked : 0;
            if (settings.windowBounds && (typeof settings.windowBounds.x !== 'number' || typeof settings.windowBounds.y !== 'number')) {
                settings.windowBounds = null;
            }
        }
    } catch (e) {
        console.error('[Main] Failed to load settings:', e);
        settings = { ...settings };
    }
}

function saveSettings() {
    try {
        saveSettingsFile(settingsPath, settings);
    } catch (e) {
        console.error('[Main] Failed to save settings:', e);
    }
}

function quoteDesktopExec(value) {
    return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function applyLinuxAutostart() {
    const autostartDir = path.join(app.getPath('home'), '.config', 'autostart');
    const desktopFile = path.join(autostartDir, 'ytmamp.desktop');

    try {
        if (!settings.startAtLogin) {
            if (fs.existsSync(desktopFile)) fs.unlinkSync(desktopFile);
            console.log('[Main] Linux autostart disabled');
            return;
        }

        fs.mkdirSync(autostartDir, { recursive: true });
        fs.writeFileSync(desktopFile, [
            '[Desktop Entry]',
            'Type=Application',
            'Version=1.0',
            'Name=TONFELD',
            'Comment=Start TONFELD at login',
            `Exec=${quoteDesktopExec(app.getPath('exe'))}`,
            'Terminal=false',
            'X-GNOME-Autostart-enabled=true',
            ''
        ].join('\n'));
        console.log('[Main] Linux autostart enabled');
    } catch (e) {
        console.error('[Main] Failed to apply Linux autostart:', e);
    }
}

function applyAutostart({ startup = false } = {}) {
    if(pairTest)return true;
    // Alternate profiles must not change the installed app's system login item.
    if (startup && process.argv.some(arg => arg === '--user-data-dir' || arg.startsWith('--user-data-dir='))) return true;
    try {
        if (process.platform === 'darwin' || process.platform === 'win32') {
            app.setLoginItemSettings({
                openAtLogin: settings.startAtLogin,
                openAsHidden: false,
                path: app.getPath('exe')
            });
            console.log(`[Main] Autostart set to: ${settings.startAtLogin}`);
            return true;
        }
        if (process.platform === 'linux') {
            applyLinuxAutostart();
            return true;
        }
    } catch (e) {
        console.error('[Main] Failed to apply autostart:', e);
    }

    return false;
}

function broadcastSettings() {
    if (!bridge) return;
    bridge.broadcast({ type: 'settings', v: 1, settings });
}

function broadcastVisibility() {
    const visible = !!mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized?.();
    if (mainWindow) mainWindow.webContents.send('window-visibility', visible);
    if (!bridge || !mainWindow) return;
    bridge.broadcast({
        type: 'app',
        v: 1,
        windowVisible: visible
    });
}

function boundsAreVisible(bounds) {
    if (!bounds || typeof bounds.x !== 'number' || typeof bounds.y !== 'number') return false;
    const displays = screen.getAllDisplays();
    return displays.some((display) => {
        const area = display.workArea;
        return bounds.x >= area.x - 40 &&
            bounds.y >= area.y - 40 &&
            bounds.x <= area.x + area.width - 80 &&
            bounds.y <= area.y + area.height - 40;
    });
}

function saveWindowBounds() {
    if(reader?.active)return;
    if (!mainWindow || studioVisible || mediaVideoVisible) return;
    const bounds = mainWindow.getBounds();
    settings.windowBounds = { x: bounds.x, y: bounds.y };
    saveSettings();
}

function sanitizeToken(value) {
    return typeof value === 'string' ? value.trim().slice(0, 512) : '';
}

function getPluginDirectories() {
    const candidates = [
        path.join(app.getPath('userData'), 'plugins'),
        path.join(app.getAppPath(), 'plugins')
    ];
    return Array.from(new Set(candidates));
}

function emitPluginStatus(status) {
    if (!mainWindow) return;
    mainWindow.webContents.send('plugin-status', status);
}

function queuePluginStatus(status) {
    if (!mainWindow) {
        pluginRuntimeStatusQueue.push(status);
        return;
    }
    emitPluginStatus(status);
}

function emitPluginUi(status) {
    if (!mainWindow) return;
    mainWindow.webContents.send('plugin-ui', status);
}

function queuePluginUi(status) {
    if (!mainWindow) {
        pluginRuntimeUiQueue.push(status);
        return;
    }
    emitPluginUi(status);
}

function flushPluginUiQueue() {
    while (pluginRuntimeUiQueue.length) {
        emitPluginUi(pluginRuntimeUiQueue.shift());
    }
}

function flushPluginStatusQueue() {
    while (pluginRuntimeStatusQueue.length) {
        emitPluginStatus(pluginRuntimeStatusQueue.shift());
    }
}

function setupPlugins() {
    pluginRuntime = createPluginRuntime({
        eventBus: playerStateBus,
        searchDirectories: getPluginDirectories(),
        logger: {
            info: (...args) => console.log('[Plugins]', ...args),
            warn: (...args) => console.warn('[Plugins]', ...args),
            error: (...args) => console.error('[Plugins]', ...args),
            debug: (...args) => console.debug('[Plugins]', ...args)
        },
        onPluginStatus: (status) => {
            queuePluginStatus(status);
            if (status.status === 'failed') {
                console.error(`[Plugins] ${status.name}: ${status.reason || 'failed'}`);
            } else {
                console.log(`[Plugins] ${status.name}: ${status.status}`);
            }
        },
        onPluginUI: (status) => {
            queuePluginUi(status);
            if (status.type === 'panel.mount') {
                if (status.status === 'blocked' || status.status === 'error') {
                    console.warn(`[PluginsUI] ${status.plugin}: ${status.reason || status.error || 'panel mount blocked'}`);
                } else {
                    console.log(`[PluginsUI] panel.mount -> ${status.plugin}#${status.panelId}`);
                }
            }
        }
    });

    pluginRuntime.init();
}

function getExpectedAuthToken() {
    if (envBridgeToken) return envBridgeToken;
    if (settings.bridgeAuthToken) return settings.bridgeAuthToken;
    const generated = crypto.randomBytes(24).toString('hex');
    settings.bridgeAuthToken = generated;
    saveSettings();
    return generated;
}

function playerSizeItems() {
    return [75, 100, 125, 150].map((percent) => ({
        id: 'player-size-' + percent, label: percent + '%', type: 'radio', checked: settings.playerScale === percent,
        click: () => setPlayerSize(percent)
    }));
}

function applyPlayerLayout() {
    if(reader?.active)return;
    if (pipRestore) return;
    if (!mainWindow || studioVisible || mainWindow.isFullScreen()) return;
    const original = !mediaVideoVisible && compactPlayerBounds ? compactPlayerBounds : mainWindow.getBounds();
    const area = screen.getDisplayMatching(original).workArea;
    if (mediaVideoVisible) {
        compactPlayerBounds ||= mainWindow.getBounds();
        mainWindow.webContents.setZoomFactor(1); mainWindow.setAlwaysOnTop(videoPinned);
        mainWindow.setResizable(true); mainWindow.setMaximizable(true); mainWindow.setFullScreenable(true);
        mainWindow.setMinimumSize(Math.min(480, area.width), Math.min(360, area.height));
        mainWindow.setContentSize(Math.min(800, area.width), Math.min(566, area.height));
        mainWindow.setBounds(fitToWorkArea(mainWindow.getBounds(), area));
        return;
    }
    mainWindow.setMinimumSize(0, 0); mainWindow.setResizable(false); mainWindow.setMaximizable(false);
    mainWindow.setFullScreenable(false); mainWindow.setAlwaysOnTop(true);
    const scale = settings.playerScale / 100;
    mainWindow.webContents.setZoomFactor(scale);
    mainWindow.setContentSize(
        Math.min(area.width, Math.round((libraryVisible ? 700 : vinylVisible ? 560 : 360) * scale)),
        Math.min(area.height, Math.round(((libraryVisible ? (vinylVisible ? 780 : 560) : vinylVisible ? 446 : 116) + (rackVisible ? 202 : 0)) * scale))
    );
    mainWindow.setBounds(fitToWorkArea({ ...mainWindow.getBounds(), x: original.x, y: original.y }, area));
    compactPlayerBounds = null;
}

function fitPlayerToDisplay() {
    if(reader?.active)return;
    if (!mainWindow || studioVisible || mainWindow.isFullScreen()) return;
    const bounds = mainWindow.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    if (mediaVideoVisible && !pipRestore) mainWindow.setMinimumSize(Math.min(480, area.width), Math.min(360, area.height));
    mainWindow.setBounds(fitToWorkArea(bounds, area));
}

function setPlayerSize(percent) {
    if (![75, 100, 125, 150].includes(percent)) return;
    settings.playerScale = percent;
    saveSettings(); applyPlayerLayout(); updateTrayMenu(); updateApplicationMenu();
}

function updateApplicationMenu() {
    const step = (direction) => {
        const sizes = [75, 100, 125, 150];
        setPlayerSize(sizes[Math.max(0, Math.min(sizes.length - 1, sizes.indexOf(settings.playerScale) + direction))]);
    };
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
        { label: 'File', submenu: [{ label: 'Open File…', accelerator: 'CommandOrControl+O', click: () => chooseMediaFile().catch((error) => fileOpenQueue.onError(error)) },
            ...require('./player_file_menu').sourceMenu({dialog,clipboard,owner:()=>mainWindow,
                queue:()=>mediaQueue,openStream,engine:()=>activeSource==='local'?activeEngine():null,
                openList:paths=>mediaQueue.run(()=>mediaQueue.open(paths,preparePlayerSource,true))}),
            { role: 'close' }] }, { role: 'editMenu' },
        {label:'Audio',submenu:[
            {label:'Equalizer & Output',accelerator:'CommandOrControl+Shift+E',enabled:activeSource==='local'&&!studioVisible,click:()=>showRack(!rackVisible)},
            ...audioSettings.audioMenu(settings.audioProfile,changeAudio,sleepTimer,updateApplicationMenu).submenu
        ]},
        { label: 'Workspace', submenu: [
            { label: 'Local music', click: () => showPlayerMode('local') },
            { label: 'Radio', click: () => showPlayerMode('radio') },
            { label: 'YouTube Music', click: () => showPlayerMode('ytm') },
            { type: 'separator' }, {label:'Quick Tools…',accelerator:'CommandOrControl+Alt+T',enabled:!studioVisible && activeSource==='local',click:showQuickTools},
            { label: 'Continue in STUDIO', accelerator:'CommandOrControl+Alt+S', enabled: !studioVisible && activeSource==='local', click:requestContinue },
            { label: 'BROWSER', accelerator:'CommandOrControl+Shift+B', click: showBrowser },
            { label: 'READER', accelerator:'CommandOrControl+Shift+R', click: showReader },
            { label: 'STUDIO', accelerator: 'CommandOrControl+Shift+S', click: showStudio }
        ] },
        { label: 'View', submenu: [
            { label: 'Player size', submenu: playerSizeItems() },
            { label: 'Smaller', accelerator: 'CommandOrControl+-', click: () => step(-1) },
            { label: 'Larger', accelerator: 'CommandOrControl+=', click: () => step(1) },
            { label: 'Actual size', accelerator: 'CommandOrControl+0', click: () => setPlayerSize(100) },
            { type: 'separator' }, { role: 'toggleDevTools' }
        ] },
        { role: 'windowMenu' },
        { label: 'Help', submenu: [buildInfo.studioPreview ? { label: 'STUDIO preview — local build', enabled: false } : { label: 'Check for updates...', click: () => updatesWindow?.open() }] }
    ]));
}

function createWindow() {
    libraryVisible = false;
    const savedBounds = boundsAreVisible(settings.windowBounds) ? settings.windowBounds : {};
    mainWindow = new BrowserWindow({
        x: savedBounds.x,
        y: savedBounds.y,
        width: Math.round(360 * settings.playerScale / 100),
        height: Math.round(116 * settings.playerScale / 100),
        useContentSize: true,
        frame: false,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        alwaysOnTop: true,
        backgroundColor: '#000000',
        show: false,
        webPreferences: {
            zoomFactor: settings.playerScale / 100,
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
        },
    });

    applyPlayerLayout();
    const diagnostics = new (require('./startup_diagnostics').StartupDiagnostics)({ directory: app.getPath('userData'), version: app.getVersion() });
    const contents = mainWindow.webContents;
    const pageState = () => ({ loading: contents.isLoading(), page: !contents.getURL() ? 'blank' : contents.getURL().startsWith('file://') ? 'local' : 'other' });
    diagnostics.record('startup');
    for (const [event, label] of [['did-start-loading','load-start'],['dom-ready','dom-ready'],['did-finish-load','load-finish']]) contents.on(event, () => diagnostics.record(label, pageState()));
    contents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => { if (isMainFrame) diagnostics.record('load-failure', { ...pageState(), errorCode: code }); });
    contents.on('render-process-gone', (_event, details) => diagnostics.record('renderer-gone', { reason: details.reason, exitCode: details.exitCode }));
    const onChildGone = (_event, details) => diagnostics.record('child-gone', { reason: details.reason, exitCode: details.exitCode, service: /network/i.test(details.name || details.serviceName || '') ? 'network' : 'other' });
    app.on('child-process-gone', onChildGone);
    const loadTimer = setTimeout(() => { if (!contents.isDestroyed() && (contents.isLoading() || !contents.getURL())) diagnostics.record('load-pending', pageState()); }, 15000); loadTimer.unref();
    contents.once('destroyed', () => { clearTimeout(loadTimer); app.removeListener('child-process-gone', onChildGone); });
    timeEditorFocused = false;
    mainWindow.webContents.on('before-input-event', (event, input) => {
        if (input.type === 'keyDown' && input.key === 'Escape' && !timeEditorFocused && !input.isComposing && !studioVisible && (pipRestore || mainWindow.isFullScreen())) {
            event.preventDefault();
            changeVideoFullscreen(false);
        }
    });
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => {
        const trusted = contents === mainWindow.webContents && details.isMainFrame && details.requestingUrl === pathToFileURL(path.join(__dirname, '../renderer/index.html')).href;
        callback(trusted && (permission === 'geolocation' && Date.now() < radioLocationPermissionUntil || permission === 'media' && activeSource === 'local' && Date.now() < microphonePermissionUntil && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio'));
    });
    mainWindow.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) =>
        contents === mainWindow.webContents && (permission === 'geolocation' && Date.now() < radioLocationPermissionUntil || permission === 'media' && details?.mediaType === 'audio' && activeSource === 'local' && Date.now() < microphonePermissionUntil));
    mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
    mainWindow.webContents.on('context-menu', () => {
        Menu.buildFromTemplate([{ label: 'Player size', submenu: playerSizeItems() }]).popup({ window: mainWindow });
    });
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html')).catch(() => diagnostics.record('load-rejected', { page: 'blank' }));

    mainWindow.webContents.on('did-finish-load', () => {
        if(process.argv.includes('--source-studio')){
            if(process.env.TF_R3K_QA){
                setTimeout(()=>app.exit(3),process.env.TF_R4_RESTORE?12000:5000).unref();
                openStudio().then(c=>{
                    if(!c.workspace.record || !c.window.webContents)throw Error('Missing workspace');
                    if(process.env.TF_R4_RESTORE && (!c.workspace.material || c.workspace.engine.sourceError))throw Error('Missing media');console.log('STUDIO READY',c.workspace.store.data.sessions.length);
                    setTimeout(()=>showPlayerMode('local'),350);
                }).catch(e=>{console.error(e.message);app.exit(2)});
            }else showStudio();
            return;
        }
        const mode=process.argv.includes('--source-ytm')?'ytm':'radio';
        setPlaybackSource(mode);
        if(mode==='ytm')openYtmIfNeeded(true);
        else if (quickMood && !quickStarted && tray) {
            quickStarted = true;
            hiddenByUser = true;
            quickRadio.tune(quickMood);
        }
        if(process.env.TF_R3K_QA)console.log('SOURCE',activeSource,Boolean(radioRecorder),Boolean(embeddedYtm));
        mainWindow.webContents.send('ytm-mode', settings.ytmMode);
        mainWindow.webContents.send('source-change', activeSource);
        mainWindow.webContents.send('local-catalog', localPlayer.catalog());
        publishLocalLists();
        mainWindow.webContents.send('vinyl-visible', vinylVisible);
        radioPlayer?.publish();
        radioRecorder?.publish();
        if (folderScan) sendFolderNotice('Reading music folders and tags...', true);
        if (activeSource === 'local' && !fileMedia?.active) {
            // Restoring a window never starts audio by itself.
            localPlayer.select(localPlayer.index, false);
            mainWindow.webContents.send('status-change', 'LOCAL');
        }
    });

    mainWindow.once('ready-to-show', () => {
        if(!startupReview && (!quickMood || !tray)) mainWindow.show();
        broadcastVisibility();
        if (pluginRuntime) {
            pluginRuntime.getStatusSnapshot().forEach((status) => {
                emitPluginStatus({
                    ...status,
                    status: status.status || 'active'
                });
            });
        }
        flushPluginStatusQueue();
        flushPluginUiQueue();
    });

    for (const event of ['show','hide','minimize','restore']) mainWindow.on(event, updateVideoScheduling);
    mainWindow.on('show', () => {
        nativeMedia?.render();
        embeddedYtm?.setVisualizerVisible(true);
        broadcastVisibility();
    });

    for (const event of ['enter-full-screen', 'leave-full-screen']) {
        mainWindow.on(event, () => {
            reportVideoWindow();
            if (nativeMedia?.transition) mainWindow.webContents.send('direct-media-resized', nativeMedia.transition.token);
        });
    }
    mainWindow.on('leave-full-screen', () => {
        if (fullscreenRestore && mediaVideoVisible && !studioVisible) restoreVideoBounds(fullscreenRestore);
        else applyPlayerLayout();
        fullscreenRestore = null;
        nativeMedia?.render();
    });
    mainWindow.on('hide', () => {
        embeddedYtm?.setVisualizerVisible(false);
        broadcastVisibility();
    });
    mainWindow.on('minimize', () => { embeddedYtm?.setVisualizerVisible(false); broadcastVisibility(); });
    mainWindow.on('restore', () => { nativeMedia?.render(); embeddedYtm?.setVisualizerVisible(mainWindow.isVisible()); broadcastVisibility(); });

    mainWindow.on('moved', saveWindowBounds);
    mainWindow.on('move', saveWindowBounds);

    mainWindow.on('close', (event) => {
        saveWindowBounds();
        if (!isQuitting) {
            event.preventDefault();
            hidePlayerWindow();
        }
    });
}

const quickMood = process.argv.includes('--source-radio') &&
    require('./radio_menu').moods.find(name => process.argv.includes('--quick-radio=' + name));
let quickRadio, quickStarted = false;
function updateTrayMenu() {
    if (!tray || tray.isDestroyed()) return;
    if (activeSource === 'radio' && quickRadio && !studioVisible) {
        tray.setContextMenu(Menu.buildFromTemplate(quickRadio.template()));
        return;
    }
    const contextMenu = Menu.buildFromTemplate([
        { label: 'TONFELD', enabled: false },
        { label: appUpdates?.release ? 'Update available: ' + appUpdates.release.latest : 'Check for updates...', click: () => updatesWindow?.open() },
        { type: 'separator' },
        { label: 'Show/Hide', click: () => toggleWindow() },
        { label: 'Player size', submenu: playerSizeItems() },
        { label: 'Add music folders...', click: () => chooseMusicFolder() },
        { label: 'Refresh music library', click: () => changeCollection() },
        { label: 'Mode', submenu: [
            { label: 'Local files', type: 'radio', checked: !studioVisible && activeSource === 'local', click: () => showPlayerMode('local') },
            { label: 'YouTube Music', type: 'radio', checked: !studioVisible && activeSource === 'ytm', click: () => showPlayerMode('ytm') },
            { label: 'Radio', type: 'radio', checked: !studioVisible && activeSource === 'radio', click: () => showPlayerMode('radio') },
            { label: 'STUDIO', type: 'radio', checked: studioVisible, click: showStudio }
        ] },
        { label: 'YouTube Music connection', submenu: [
            { label: 'Internal player', type: 'radio', checked: internalYtm(), click: () => setYtmMode('embedded') },
            { label: 'Browser companion (compatibility)', type: 'radio', checked: !internalYtm(), click: () => setYtmMode('companion') },
            { label: 'Open YouTube Music', click: () => openYtmIfNeeded(true) },
            { label: 'Copy connection diagnostics', click: () => clipboard.writeText(JSON.stringify({ appVersion: app.getVersion(), electron: process.versions.electron, backend: settings.ytmMode, connection: embeddedYtm?.diagnostics() }, null, 2)) }
        ] },
        {
            label: 'Copy bridge token',
            click: () => clipboard.writeText(getExpectedAuthToken())
        },
        {
            label: 'Start at login',
            type: 'checkbox',
            checked: settings.startAtLogin,
            click: (item) => {
                settings.startAtLogin = item.checked;
                saveSettings();
                applyAutostart();
                updateTrayMenu();
            }
        },
        {
            label: 'Auto-show on play',
            type: 'checkbox',
            checked: settings.autoShowOnPlay,
            click: (item) => {
                settings.autoShowOnPlay = item.checked;
                saveSettings();
                updateTrayMenu();
            }
        },
        { type: 'separator' },
        {
            label: 'Quit', click: () => {
                isQuitting = true;
                app.quit();
            }
        }
    ]);
    tray.setContextMenu(contextMenu);
}

function createTray() {
    const iconPath = path.join(__dirname, '../../assets/' + (process.platform === 'darwin' ? 'trayTemplate.png' : 'icon.png'));
    let icon = nativeImage.createFromPath(iconPath);

    // On macOS, we can use template images for automatic theme support (light/dark menubar)
    if (process.platform === 'darwin') {
        icon.setTemplateImage(true);
    }

    tray = new Tray(icon);

    tray.setToolTip('TONFELD');
    updateTrayMenu();

    tray.on('click', () => {
        if (mainWindow && activeSource !== 'radio') toggleWindow();
    });
}

function hidePlayerWindow() { app.quit();return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    hiddenByUser = true;
    mainWindow.hide();
}

function showPlayerWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    hiddenByUser = false;
    if(mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
}

function toggleWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
        hidePlayerWindow();
    } else {
        showPlayerWindow();
    }
}

function setupWebSocket() {
    bridge = createBridgeServer({
        port: 18765,
        host: '127.0.0.1',
        allowUnauthenticated: localTrustEnabled,
        expectedAuthToken: localTrustEnabled ? '' : getExpectedAuthToken(),
        authTimeoutMs: 7000,
        onStatus: (status) => {
            if (status === 'listening') console.log('[WS] Server started on ws://127.0.0.1:18765');
            if (internalYtm()) return;
            if (status !== 'listening') ytmStatus = status;
            if (activeSource === 'ytm') appStatus = ytmStatus;
        },
        onDisconnect: (client) => {
            if (client === captureClient && recordingSession?.source === 'ytm' && (recordingSession.request || radioRecorder.recording)) {
                recordingSession.cancel('Browser disconnected; recording stopped.');
                saveRadioRecording().catch(() => radioRecorder.publish('Unsaved recording. Press SAVE.'));
            }
        },
        onConnection: (ws, req) => {
            const clientIp = req.socket.remoteAddress;
            console.log(`[WS] Client connected from ${clientIp}`);
            ws.send(JSON.stringify({ type: 'settings', v: 1, settings }));
            if (mainWindow) {
                ws.send(JSON.stringify({
                    type: 'app',
                    v: 1,
                    windowVisible: mainWindow.isVisible()
                }));
            }
        },
        onMessage: (message, ws) => {
            if (internalYtm() && !['ping', 'cmd'].includes(message.type)) return;
            if (message.type === 'ytm-record') {
                handleYtmRecording(message, ws);
            } else if (message.type === 'ping') {
                ws.send(JSON.stringify({ type: 'pong', v: 1 }));
            } else if (message.type === 'cmd' && message.cmd === 'showWindow') {
                if (mainWindow) {
                    showPlayerWindow();
                    mainWindow.setAlwaysOnTop(true);
                    mainWindow.focus();
                }
            } else if (message.type === 'cmd' && message.cmd === 'hideWindow') {
                hidePlayerWindow();
            } else if (message.type === 'event' && message.name === 'playingStarted' && activeSource === 'ytm') {
                console.log('[Main] Received playingStarted event');
                if (settings.autoShowOnPlay && !hiddenByUser && mainWindow && !mainWindow.isVisible()) {
                    console.log('[Main] Auto-showing window due to playback');
                    mainWindow.show();
                }
            } else if (message.type === 'set-setting') {
                settings[message.key] = message.value;
                saveSettings();
                console.log(`[Main] Setting updated: ${message.key} = ${message.value}`);
                broadcastSettings();
                updateTrayMenu();
            } else if (message.type === 'get-settings') {
                ws.send(JSON.stringify({ type: 'settings', v: 1, settings }));
            } else if (message.type === 'status') {
                ytmStatus = message.msg || ytmStatus;
                if (/OFFLINE|NEED|WAITING/i.test(ytmStatus)) {
                    ytmSnapshot.track = null;
                    ytmSnapshot.state = null;
                }
                if (activeSource === 'ytm') {
                    appStatus = ytmStatus;
                    if (!ytmSnapshot.track) publishPlayerEvent('track', null, { dedupeMs: 0 });
                    if (mainWindow) mainWindow.webContents.send('status-change', message.msg);
                }
            } else if (message.type === 'track') {
                ytmSnapshot.track = message;
                if (activeSource === 'ytm') publishTrack(message);
            } else if (message.type === 'volStatus') {
                if (activeSource === 'ytm' && mainWindow) mainWindow.webContents.send('vol-status', message.status);
            } else if (message.type === 'state') {
                ytmSnapshot.state = message;
                if (activeSource === 'ytm') publishState(message);
            } else if ((message.type === 'wave' || message.type === 'waveFallback')) {
                if (activeSource === 'ytm' && mainWindow) mainWindow.webContents.send('wave-update', message);
            }
        },
        onError: (error) => console.error('[WS] Error:', error.message)
    });
    if(!pairTest&&buildInfo.studioPreviewBlock!=='BROWSER')bridge.start();
}

function sendPlayerCommand(command) {
    if(linking || (studioVisible && studioController?.workspace.record.player)) return false;
    if (activeSource === 'local') return localTransport().command(command);
    if (activeSource === 'radio') return radioPlayer.command(command);
    if (internalYtm()) return !!embeddedYtm?.command(command);
    return !!(bridge && bridge.relayCommand(command));
}

function setPlaybackSource(source) {
    if(source==='local' && activeSource!=='local'){app.quit();return;}
    if (!['local', 'ytm', 'radio'].includes(source) || source === activeSource) return;
    quickTools.resetPreview();
    if (fileMedia?.active) { fileMedia.deactivate(); setMediaVideo(false); }
    if (recordingSession?.request || radioRecorder?.recording) { recordingSession.cancel(); saveRadioRecording().catch(() => radioRecorder.publish('Unsaved recording. Press SAVE to keep it.')); }
    microphonePermissionUntil = 0;
    if (activeSource === 'local') localPlayer.pause();
    else if (activeSource === 'radio') {
        radioPlayer.pause();
    } else if (internalYtm()) {
        embeddedYtm?.deactivate();
    } else if (ytmSnapshot.state?.playing && bridge) {
        bridge.relayCommand({ v: 1, type: 'cmd', cmd: 'pause', id: `source-${Date.now()}` });
    }
    if (activeSource === 'radio') quickRadio?.cancel();
    activeSource = source;
    updateApplicationMenu();
    if(source!=='local'&&rackVisible)showRack(false);
    updateRemote();
    if (source !== 'local' && vinylVisible) {
        vinylVisible = false; mainWindow?.webContents.send('vinyl-visible', false); applyPlayerLayout();
    }
    if (source === 'local') publishLocalLists();
    appStatus = source === 'local' ? 'LOCAL' : source === 'radio' ? 'RADIO' : ytmStatus;
    if (mainWindow) {
        mainWindow.webContents.send('ytm-mode', settings.ytmMode);
        mainWindow.webContents.send('source-change', source);
        mainWindow.webContents.send('status-change', appStatus);
        mainWindow.webContents.send('wave-update', { type: 'waveFallback', reason: 'Source changed' });
    }
    if (source === 'local') localPlayer.publish();
    else if (source === 'radio') radioPlayer.publish();
    else {
        publishPlayerEvent('track', ytmSnapshot.track ? sanitizeTrackMessage(ytmSnapshot.track) : null, { dedupeMs: 0 });
        publishState(ytmSnapshot.state || { playing: false });
        openYtmIfNeeded();
    }
    updateTrayMenu();
}

function openYtmIfNeeded(force = false) {
    if (internalYtm()) {
        embeddedYtm?.setVisualizerVisible(!!mainWindow?.isVisible());
        if (force && activeSource !== 'ytm') setPlaybackSource('ytm');
        if (force) embeddedYtm.open(); else embeddedYtm.activate();
        return;
    }
    const connected = /connected/i.test(ytmStatus) && !!ytmSnapshot.track;
    launchYtm({ connected, force }).catch((error) => mainWindow?.webContents.send('source-notice', error.message));
}

function setYtmMode(mode) {
    if (!['embedded', 'companion'].includes(mode) || mode === settings.ytmMode) return;
    if (recordingSession?.request || radioRecorder?.recording) { mainWindow?.webContents.send('source-notice', 'Stop recording before changing the YouTube connection.'); return; }
    embeddedYtm?.deactivate();
    if (!internalYtm()) bridge?.relayCommand({ v: 1, type: 'cmd', cmd: 'pause', id: 'backend-change' });
    settings.ytmMode = mode; saveSettings();
    mainWindow?.webContents.send('ytm-mode', mode);
    ytmSnapshot.track = null; ytmSnapshot.state = null; ytmStatus = 'WAITING / ' + (mode === 'embedded' ? 'internal YouTube Music' : 'browser companion');
    if (activeSource === 'ytm') { appStatus = ytmStatus; mainWindow?.webContents.send('status-change', appStatus); publishPlayerEvent('track', null, { dedupeMs: 0 }); publishState({ playing: false, positionSec: 0, durationSec: 0 }); openYtmIfNeeded(); }
    updateTrayMenu();
}

function sendFolderNotice(message, busy = false) {
    if (mainWindow) mainWindow.webContents.send('folder-notice', { message, busy });
}

async function ensureCollection() {
    collectionReady ||= collection.load(typeof settings.localFolder === 'string' ? settings.localFolder : '');
    await collectionReady;
}

async function changeCollection(folders = [], { restore = false, removeId = '' } = {}) {
    if (folderScan) return;
    const controller = new AbortController();
    folderScan = controller;
    sendFolderNotice('Reading music folders and tags...', true);
    try {
        await ensureCollection();
        const library = await collection.update({ folders, removeId, signal: controller.signal,
            onProgress: ({ processed, folder }) => sendFolderNotice('Reading tags: ' + processed + ' tracks, ' + folder, true) });
        controller.signal.throwIfAborted();
        if (folders.length && !restore) setPlaybackSource('local');
        localPlayer.setLibrary(library, settings.localTrackId, { preservePlayback: true });
        settings.localFolder = collection.roots[0]?.path || '';
        settings.localTrackId = localPlayer.current?.id || '';
        saveSettings();
        const offline = library.roots.filter((root) => root.status === 'offline').length;
        let message = library.tracks.length + ' tracks in ' + library.roots.length + ' folders.';
        if (offline) message += ' ' + offline + ' folders offline. Reconnect and refresh.';
        if (library.limited) message += ' Library limit reached.';
        if (library.skipped) message += ' ' + library.skipped + ' inaccessible entries skipped.';
        sendFolderNotice(message);
    } catch (error) {
        if (controller.signal.aborted) sendFolderNotice('Library update canceled.');
        else sendFolderNotice(error.code ? 'Cannot read the folder. Reconnect the drive and try again.' : error.message);
    } finally {
        if (folderScan === controller) folderScan = null;
    }
}

async function restoreLibrary() {
    try {
        await ensureCollection();
        localPlayer.setLibrary(collection.snapshot(), settings.localTrackId);
        await changeCollection([], { restore: true });
    } catch {
        sendFolderNotice('Cannot restore the library. Add your music folders again.');
    }
}

async function chooseMusicFolder() {
    if (choosingFolder || folderScan) return;
    choosingFolder = true;
    try {
        const result = await dialog.showOpenDialog(mainWindow, {
            title: 'Add music folders', properties: ['openDirectory', 'multiSelections'],
            ...(typeof settings.localFolder === 'string' && settings.localFolder ? { defaultPath: settings.localFolder } : {})
        });
        if (!result.canceled && result.filePaths.length) await changeCollection(result.filePaths);
    } finally {
        choosingFolder = false;
    }
}

function setupLocalPlayback() {
    if (internalYtm()) ytmStatus = 'WAITING / internal YouTube Music';
    embeddedYtm = new EmbeddedYtm({ electron: require('electron') });
    embeddedYtm.on('status', (status) => { if (!internalYtm()) return; ytmStatus = status; if (activeSource === 'ytm') { appStatus = status; mainWindow?.webContents.send('status-change', status); } });
    embeddedYtm.on('notice', (message) => { if (internalYtm() && activeSource === 'ytm') mainWindow?.webContents.send('source-notice', message); });
    embeddedYtm.on('track', (track) => { if (internalYtm() && activeSource === 'ytm') { ytmSnapshot.track = track; publishTrack(track); } });
    embeddedYtm.on('state', (state) => { if (internalYtm() && activeSource === 'ytm') { ytmSnapshot.state = state; publishState(state); } });
    embeddedYtm.on('wave', (value) => { if (internalYtm() && activeSource === 'ytm' && mainWindow?.isVisible()) mainWindow.webContents.send('wave-update', value); });
    embeddedYtm.on('lost', (message) => { if (internalYtm()) {
        if (recordingSession?.source === 'ytm' && (recordingSession.request || radioRecorder?.recording)) { recordingSession.cancel(message); saveRadioRecording().catch(() => {}); }
        ytmSnapshot.track = null; ytmSnapshot.state = null; ytmStatus = 'WAITING / internal YouTube Music'; if (activeSource === 'ytm') { appStatus = ytmStatus; mainWindow?.webContents.send('status-change', appStatus); publishPlayerEvent('track', null, { dedupeMs: 0 }); publishState({ playing: false, positionSec: 0, durationSec: 0 }); mainWindow?.webContents.send('source-notice', message); }
    } });
    embeddedYtm.on('capture', (value) => {
        if (!internalYtm() || activeSource !== 'ytm' || value.session !== recordingSession?.session) return;
        try {
            if (value.action === 'ready') { recordingSession.begin('ytm', value.session); embeddedYtm.captureControl({ active: true, paused: false, session: value.session }); }
            else if (value.action === 'chunk') acceptRecordingChunk('ytm', value.session, value.data);
            else { recordingSession.cancel(value.action === 'error' ? String(value.message || 'This track cannot be recorded.').slice(0, 180) : 'YouTube audio capture ended.'); saveRadioRecording().catch(() => radioRecorder.publish('Unsaved recording. Press SAVE.')); }
        } catch (error) { recordingSession.cancel(error.message); }
    });
    collection = new LocalCollection({ directory: app.getPath('userData') });
    localLists = new LocalPlaylists({ directory: app.getPath('userData') });
    if (localLists.data.queue !== null) {
        localPlayer.queueIds = [...localLists.data.queue]; localPlayer.queueMode = 'custom';
    }
    radioLibrary = new RadioLibrary({ directory: app.getPath('userData') });
    radioPlayer = new RadioPlayer({ library: radioLibrary, volume: Number.isFinite(settings.radioVolume) ? Math.max(0, Math.min(1, settings.radioVolume)) : 0.5 });
    radioRecorder = new RadioRecorder({ directory: app.getPath('userData') });
    radioPlayer.on('audio', (command) => mainWindow?.webContents.send('radio-audio-command', command));
    radioPlayer.on('selection', (value) => mainWindow?.webContents.send('radio-selection', value));
    radioPlayer.on('track', (track) => { if (activeSource === 'radio') publishPlayerEvent('track', track, { dedupeMs: 0 }); });
    radioPlayer.on('state', (state) => { if (activeSource === 'radio') publishState(state); });
    radioPlayer.on('volume', (volume) => { settings.radioVolume = volume; saveSettings(); });
    recordingSession = new RecordingSession(radioRecorder);
    recordingSession.on('status', (state) => mainWindow?.webContents.send('radio-recording', state));
    recordingSession.on('control', (state) => { if (internalYtm()) { embeddedYtm.captureControl(state); if (!state.active) embeddedYtm.stopCapture(); } else if (captureClient?.readyState === 1) captureClient.send(JSON.stringify({ v: 1, type: 'capture-control', ...state })); });
    localPlayer.volume = Number.isFinite(settings.localVolume) ? Math.max(0, Math.min(1, settings.localVolume)) : 0.5;
    fileMedia = new FileMedia({ volume: localPlayer.volume });
    playbackPlaces = new (require('./playback_places').PlaybackPlaces)(app.getPath('userData'),
        message => mainWindow?.webContents.send('source-notice',message));
    playbackPlaces.attach(fileMedia.player);
    playbackPlaces.attach(localPlayer);
    if (process.platform==='darwin' && app.isPackaged) {
        try {
            const {binding}=require('./native_media');
            const {RemotePlayback}=require('./remote_playback');
            remotePlayback=new RemotePlayback(require(binding),()=>({
                player:studioVisible || isQuitting ? null : activeSource==='local' ? localTransport() :
                    activeSource==='radio' ? radioPlayer : null,
                source:activeSource, speed:activeSource==='local' ? localControls.speed : 1
            }));
        } catch (error) { console.warn('Mac playback controls unavailable',error.message); }
    }
    mediaQueue = new (require('./media_queue').MediaQueue)(localLists,localPlayer,fileMedia,publishLocalLists);
    localPlayer.advanceMixed = direction => {
        if (fileMedia.active || activeSource!=='local' || !mediaQueue.queue.some(id=>localLists.data.files[id])) return false;
        const queue=mediaQueue.queue;
        const index=queue.indexOf(localPlayer.current?.id);
        let at=direction==='prev' ? (index<=0 ? queue.length-1 : index-1) : (index+1)%queue.length;
        if (direction==='ended' && !localPlayer.repeat && !localPlayer.shuffle && at===0 && index>=0) return true;
        if (direction!=='prev' && localPlayer.shuffle && queue.length>1) at=(index+1+Math.floor(Math.random()*(queue.length-1)))%queue.length;
        mediaQueue.run(()=>localListAction('queue-play',{trackId:queue[at]})).catch(error=>fileMedia.emit('notice',error.message));
        return true;
    };
    fileMedia.on('audio', (command) => {
        if (!fileMedia.active) return;
        command = localControls.apply(command);
        if (command.action === 'unload') setMediaVideo(false);
        if (command.action === 'load') {
            if(nativeMedia?.chain?.adopt(command)){
                mainWindow.webContents.send('direct-media-command',{...command,backend:'mpv'});
                return;
            }
            setMediaVideo(command.mediaType === 'video'); nativeMedia?.close();
            const { NativeMedia } = require('./native_media');
            if (command.renderType !== 'gif' && NativeMedia.available()) {
                nativeMedia ||= new NativeMedia({
                    transport:fileMedia.player,
                    notice: text => mainWindow?.webContents.send('source-notice',text),
                    textures: require('electron').sharedTexture,
                    target: () => mainWindow.webContents.mainFrame,
                    send: (frame) => mainWindow?.webContents.send('direct-media-frame', frame),
                    report: (state) => { fileMedia.player.receive(state); if (state.error) mainWindow?.webContents.send('source-notice', state.error); },
                    view: setMediaVideo, visible: () => !!mainWindow?.isVisible() && !studioVisible
                });
                mainWindow.webContents.send('direct-media-command', { ...command, backend: 'mpv' });
                nativeMedia.profile=settings.audioProfile;
                try { nativeMedia.load(fileMedia.records.get(command.id), command); }
                catch (error) { nativeMedia.close();
                    if (fileMedia.records.get(command.id)?.stream) {
                        mainWindow.webContents.send('source-notice','Cannot open network stream.');
                        return;
                    }
                    mainWindow.webContents.send('direct-media-command', { ...command, backend: 'electron' }); mainWindow.webContents.send('source-notice', 'Native backend unavailable; trying built-in playback.'); }
                return;
            }
        } else if (nativeMedia?.player) {
            nativeMedia.command(command);
            if (command.action !== 'unload') return;
        }
        mainWindow?.webContents.send('direct-media-command', { ...command, backend: 'electron' });
    });
    fileMedia.on('notice', message => mainWindow?.webContents.send('source-notice', message));
    const fileHealthTimer = setInterval(() => { if (fileMedia?.active) fileMedia.checkCurrent().catch(() => {}); }, 2000); fileHealthTimer.unref();
    fileMedia.on('selection', (selection) => { if (fileMedia.active && activeSource === 'local') mainWindow?.webContents.send('local-selection', {...selection,id:fileMedia.player.current?.key || selection.id}); });
    fileMedia.on('track', (track) => { if (fileMedia.active && activeSource === 'local') publishPlayerEvent('track', track, { dedupeMs: 0 }); });
    let wasPlaying = false;
    fileMedia.on('state', state => {
        if (state.playing !== wasPlaying) {
            wasPlaying = state.playing;
            updateVideoScheduling();
        }
        if (fileMedia.active && activeSource === 'local') publishState(state);
    });
    fileMedia.on('volume', (volume) => { localPlayer.volume = volume; settings.localVolume = volume; saveSettings(); });
    const localMedia = createLocalMediaHandler((id, kind) => {
        if (kind === 'art') return collection.artwork(id);
        const item = localPlayer.library.tracks.find((track) => track.id === id && track.available !== false);
        return item ? { ...item, root: item.root || localPlayer.library.root } : null;
    });
    const radioMedia = createRadioMediaHandler((id) => radioLibrary.stations.get(id));
    protocol.handle('ytmamp-media', (request) => request.url.startsWith('ytmamp-media://file/') ? fileMedia.handle(request) : /^ytmamp-media:\/\/radio(?:-art|-check)?\//.test(request.url) ? radioMedia(request) : localMedia(request));
    libraryAudio = new (require('./library_audio').LibraryAudio)(localPlayer,
        command => mainWindow?.webContents.send('local-audio-command', command),
        message => mainWindow?.webContents.send('source-notice', message));
    libraryAudio.profile=settings.audioProfile;
    app.once('will-quit', () => { sleepTimer.cancel();libraryAudio.close(); });
    for(const player of [localPlayer,fileMedia.player]){
        player.on('audio',command=>{
            if(['load','unload'].includes(command.action) && player===localTransport()) {
                quickTools.resetPreview();
                quickTools.host.changed();
            }
            if(quickTools.loop.player===player && (command.action==='stop' ||
                (command.action==='seek' && player.previewRange && (command.positionSec<player.previewRange.startSec || command.positionSec>=player.previewRange.endSec)))) {
                quickTools.loop.stop();
                quickTools.host.changed();
            }
        });
        const sync=()=>{
            const engine=player===localPlayer?libraryAudio.engine:nativeMedia;
            if(engine?.chain&&!engine.chain.switching)engine.chain.sync();
        };
        player.on('queue',sync);
        player.on('selection',sync);
    }
    localPlayer.on('audio', command => {
        if (!fileMedia?.active) libraryAudio.dispatch(localControls.apply(command));
    });
    localPlayer.on('catalog', (catalog) => mainWindow?.webContents.send('local-catalog', catalog));
    localPlayer.on('queue', (ids) => {
        try { if (!localLists.warning && !fileMedia?.active && (localPlayer.queueMode==='custom' || localPlayer.current) && JSON.stringify(ids) !== JSON.stringify(localLists.data.queue)) localLists.queue(ids, localPlayer.library.tracks); }
        catch { sendFolderNotice('Queue changed, but could not be saved. Check free disk space.'); }
        publishLocalLists();
    });
    localPlayer.on('selection', (selection) => {
        if (fileMedia?.active) return;
        mainWindow?.webContents.send('local-selection', selection);
        if (selection.id && settings.localTrackId !== selection.id) {
            settings.localTrackId = selection.id;
            saveSettings();
        }
    });
    localPlayer.on('track', (track) => {
        if (activeSource === 'local' && !fileMedia?.active) publishPlayerEvent('track', track, { dedupeMs: 0 });
    });
    localPlayer.on('state', (state) => { if (activeSource === 'local' && !fileMedia?.active) publishState(state); });
    localPlayer.on('volume', (volume) => { settings.localVolume = volume; saveSettings(); });
}

function isPlayerSender(event) {
    return !!mainWindow && event.sender === mainWindow.webContents &&
        event.senderFrame === mainWindow.webContents.mainFrame &&
        event.senderFrame?.url === pathToFileURL(path.join(__dirname, '../renderer/index.html')).href;
}

function publishLocalLists() {
    if (mediaQueue) mainWindow?.webContents.send('local-lists',mediaQueue.snapshot());
}

async function localListAction(action, input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid playlist request.');
    const ensureLocal=()=>{
        if (studioVisible || activeSource!=='local') throw Error('Select LOCAL to manage the queue.');
    };
    const catalog=mediaQueue.catalog();
    const known=new Set(catalog.map(t=>t.id));
    const {playlists,files,recent}=localLists.data;
    const queue=[...mediaQueue.queue];
    let id='';
    const commit=async (ids,extra=[],start=null)=>{
        if (extra.length || ids.some(key=>files[key]) || (fileMedia.active && start===null)) {
            await mediaQueue.install(ids,extra,start,ensureLocal);
        } else {
            if (start!==null) {
                const available=localPlayer.library.tracks.filter(t=>t.available!==false).map(t=>t.id);
                if (start ? !ids.includes(start) || !available.includes(start) : !ids.some(k=>available.includes(k)))
                    throw Error('No available track. Reconnect the drive and refresh.');
            }
            localLists.queue(ids,catalog);
            if (start!==null) { fileMedia.deactivate(); setMediaVideo(false); }
            localPlayer.setQueue(ids);
            if (start!==null) localPlayer.playQueueTrack(start);
        }
    };
    if (action==='create' && input.fromQueue && !localLists.data.queue) input={...input,queueSeed:queue};
    if (action==='snapshot') return {ok:true,...mediaQueue.snapshot()};
    if (action==='favorite') {
        if (!known.has(input.trackId) && !localLists.data.favorites.includes(input.trackId)) throw Error('Choose a known item.');
        localLists.favorite(input.trackId,catalog);
    } else if (action==='media-play') {
        if (!known.has(input.trackId)) throw Error('Choose a known item.');
        await commit([...new Set([...queue,input.trackId])],[],input.trackId);
    } else if (action==='catalog-remove') {
        localLists.save({...localLists.data,media:localLists.data.media.filter(id=>id!==input.trackId)},catalog);
    } else if (action==='pick-files' || action==='catalog-add') {
        const picked=await dialog.showOpenDialog(mainWindow,{title:'Add audio, video or GIF',properties:['openFile','multiSelections'],
            filters:[{name:'Media files',extensions:mediaExtensions}]});
        ensureLocal();
        if (!picked.canceled) {
            const rows=await mediaQueue.prepare(picked.filePaths);
            ensureLocal();
            const ids=rows.map(r=>r.id);
            if (action==='catalog-add') {
                const media=[...new Set([...localLists.data.media,...ids])];
                if (media.length>10000) throw Error('Media catalog full.');
                localLists.save({...localLists.data,media},mediaQueue.catalog(rows));
            } else if (input.id) localLists.edit('add',{id:input.id,ids},mediaQueue.catalog(rows));
            else await commit([...new Set([...queue,...ids])],rows);
        }
    } else if (['create','rename','delete','add','remove','move'].includes(action)) {
        id=localLists.edit(action,input,catalog);
    } else if (action==='playlist-play') {
        const p=playlists.find(row=>row.id===input.id);
        if (input.trackId && !p?.ids.includes(input.trackId)) throw Error('Choose a playlist item.');
        if (!p) throw Error('Choose a playlist.');
        await commit(p.ids,[],input.trackId || '');
    } else if (action==='recent-clear' || action==='recent-remove') {
        localLists.save({...localLists.data,recent:action==='recent-clear'?[]:recent.filter(k=>k!==input.trackId)},catalog);
    } else if (action==='recent-play') {
        if (!recent.includes(input.trackId)) throw Error('Choose a recent file.');
        await commit([...new Set([...queue,input.trackId])],[],input.trackId);
    } else if (action==='queue-play') {
        if (input.trackId && !queue.includes(input.trackId)) throw Error('Choose a queued file.');
        await commit(queue,[],input.trackId || '');
    } else {
        const at=queue.indexOf(input.trackId);
        if (action==='queue-add') {
            if (!Array.isArray(input.ids) || input.ids.length>10000 || input.ids.some(k=>!known.has(k))) throw Error('Choose known media.');
            queue.push(...input.ids);
        } else if (action==='queue-clear') queue.length=0;
        else if (action==='queue-remove' && at>=0) queue.splice(at,1);
        else if (action==='queue-move' && at>=0 && [-1,1].includes(input.direction) && queue[at+input.direction]) {
            const to=at+input.direction;
            [queue[at],queue[to]]=[queue[to],queue[at]];
        } else throw Error('Unknown queue action or unavailable item.');
        await commit([...new Set(queue)]);
    }
    publishLocalLists();
    return {ok:true,id,...mediaQueue.snapshot()};
}
async function saveRadioRecording() {
    if (radioSaving || !radioRecorder.pending) return;
    radioSaving = true;
    try {
        const pending = radioRecorder.pending;
        const date = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const result = await dialog.showSaveDialog(mainWindow, { title: 'Save recording', defaultPath: pending.name + ' ' + date + '.wav', filters: [{ name: 'WAV audio', extensions: ['wav'] }], properties: ['showOverwriteConfirmation'] });
        if (!result.canceled && result.filePath) await radioRecorder.save(result.filePath);
        else radioRecorder.publish('Recording kept. Press SAVE to keep it or discard it from the recording controls.');
    } finally { radioSaving = false; }
}

function recordingState() {
    return { ...radioRecorder.status(), source: recordingSession.source, session: recordingSession.session, waiting: !!recordingSession.request };
}
async function recordingAction(event, action, data = {}) {
    if (!isPlayerSender(event) || !data || typeof data !== 'object') return { error: 'Invalid recording request.' };
    try {
        if (action === 'snapshot') return recordingState();
        if (action === 'prepare') {
            if (activeSource !== 'local') throw new Error('Select LOCAL to record the microphone.');
            recordingSession.prepare('local', 'Microphone'); microphonePermissionUntil = Date.now() + 120000;
        } else if (action === 'start') {
            if (activeSource === 'local') {
                recordingSession.begin('local', data.session); microphonePermissionUntil = 0;
            } else if (activeSource === 'radio') {
                if (!radioPlayer.state.playing) throw new Error('Start radio playback before recording.');
                const id = recordingSession.prepare('radio', radioPlayer.current?.name); recordingSession.begin('radio', id);
            } else {
                if (!ytmSnapshot.track || internalYtm() && !ytmSnapshot.state?.playing || !internalYtm() && !bridge?.activeClient) throw new Error('Open YouTube Music and start a track before recording.');
                const session = recordingSession.prepare('ytm', ytmSnapshot.track.title || 'YouTube Music');
                if (internalYtm()) {
                    radioRecorder.publish('Preparing internal YouTube audio capture...');
                    if (!embeddedYtm.startCapture(session)) { recordingSession.cancel(); throw new Error('Open YouTube Music and retry recording.'); }
                } else { captureClient = bridge.activeClient; captureClient.send(JSON.stringify({ v: 1, type: 'capture-request', session })); }
            }
        } else if (action === 'pause') recordingSession.pause();
        else if (action === 'stop') { recordingSession.cancel(); microphonePermissionUntil = 0; await saveRadioRecording(); }
        else if (action === 'cancel') { if (data.session && data.session !== recordingSession.session) return recordingState(); recordingSession.cancel(); microphonePermissionUntil = 0; }
        else if (action === 'save') await saveRadioRecording();
        else if (action === 'discard' && !radioSaving) { recordingSession.cancel(); radioRecorder.discard(); }
        else throw new Error('Invalid recording action.');
        return recordingState();
    } catch (error) { return { error: String(error.message || 'Recording failed.').slice(0,200) }; }
}
function acceptRecordingChunk(source, session, data) {
    if (!recordingSession.chunk(source, session, data)) return;
    if (Date.now() - lastRecordingStatus >= 1000) { lastRecordingStatus = Date.now(); radioRecorder.publish(); }
}
function handleYtmRecording(message, client) {
    if (activeSource !== 'ytm' || recordingSession.source !== 'ytm' || message.session !== recordingSession.session) return;
    try {
        if (message.action === 'ready' && recordingSession.request && client === captureClient) {
            captureClient = client; captureClient.__recordSequence = -1;
            recordingSession.begin('ytm', message.session);
        } else if (message.action === 'chunk' && client === captureClient && message.sequence > client.__recordSequence) {
            client.__recordSequence = message.sequence;
            const bytes = Buffer.from(message.data, 'base64');
            acceptRecordingChunk('ytm', message.session, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
        } else if (['ended','error'].includes(message.action) && (client === captureClient || recordingSession.request)) {
            recordingSession.cancel(message.action === 'error' ? 'Browser capture failed. Open the extension on YouTube Music and retry.' : 'Browser capture ended.');
            saveRadioRecording().catch(() => radioRecorder.publish('Unsaved recording. Press SAVE.'));
        }
    } catch (error) { recordingSession.cancel(error.message); }
}

async function radioAction(event, action, data = {}) {
    if (!isPlayerSender(event) || typeof action !== 'string' || !data || typeof data !== 'object') return { error: 'Invalid radio request.' };
    try {
        if (action === 'snapshot') return radioLibrary.snapshot();
        if (action === 'place') {
            if (radioActionBusy) return {error:'Location lookup is already running.'};
            radioActionBusy=true;
            try { const result=await radioLibrary.choosePlace(data.id);radioPlayer.publish();return result; } finally { radioActionBusy=false; }
        }
        if (action === 'search') return await radioLibrary.search(data);
        if (action === 'stream-check') {
            if (activeSource !== 'radio' || typeof data.ok !== 'boolean' || !radioLibrary.stations.has(data.id)) return { error: 'Invalid station check.' };
            if (data.ok) radioLibrary.markSuccessful(data.id); else radioLibrary.markFailed(data.id);
            return { ok: true, alternate: data.ok ? null : radioLibrary.alternatives(data.id).map((station) => radioLibrary.public(station))[0] || null };
        }
        if (action === 'device-location') {
            if (process.platform !== 'darwin') { radioLocationPermissionUntil = Date.now() + 20000; return { browser: true }; }
            if (radioActionBusy) return { error: 'Finding the device location. Please wait.' };
            radioActionBusy = true;
            try {
                const location = await locateMac({ appPath: app.getAppPath(), packaged: app.isPackaged });
                const result = await radioLibrary.chooseLocation({ ...location, refresh: data.refresh === true }); radioPlayer.publish(); return result;
            } finally { radioActionBusy = false; }
        }
        if (action === 'location') {
            if (radioActionBusy) return { error: 'Location lookup is already running.' };
            radioActionBusy = true;
            try { const result = await radioLibrary.chooseLocation(data); radioPlayer.publish(); return result; } finally { radioActionBusy = false; }
        }
        if (action === 'custom') return { id: radioLibrary.addCustom(data) };
        if (action === 'favorite') { const favorite=radioLibrary.toggleFavorite(data.id); radioPlayer.publish(); return { ok: true, favorite }; }
        if (action === 'frequency') { radioLibrary.setFrequency(data.id, data.value); radioPlayer.publish(); return { ok: true }; }
        if (action === 'play' || action === 'tune') {
            if (activeSource !== 'radio') return { error: 'Select RADIO first.' };
            if (data.retry === true) radioLibrary.retryStation(data.id);
            if (action === 'tune' && !radioLibrary.local().some((station) => station.id === data.id)) return { error: 'Not a local FM station.' };
            if (!radioPlayer.select(data.id, { tuning: action === 'tune' })) return { error: 'This station has no supported direct stream. Choose another station.' };
            if (action === 'play') radioLibrary.browser.click(radioPlayer.current.uuid);
            return { ok: true };
        }
        if (action === 'record') return recordingAction(event, data.action, data);
        return { error: 'Unknown radio request.' };
    } catch (error) { return { error: String(error.message || 'Radio request failed.').slice(0, 200) }; }
}

function setupIpc() {
    ipcMain.on('file-media-drop', (event, files) => {
        const studio = studioController?.window.webContents;
        const trustedStudio = studio && event.sender === studio && event.senderFrame === studio.mainFrame && event.senderFrame?.url === 'tonfeld-studio://app/index.html';
        if (isPlayerSender(event) || trustedStudio) enqueueMediaFiles(files);
    });
    ipcMain.on('file-media-viewport', (event, data) => {
        if (isPlayerSender(event) && fileMedia?.active && data?.id === fileMedia.player.current?.id && data.revision === fileMedia.player.revision) nativeMedia?.setViewport(data);
    });
    ipcMain.on('file-media-frame-ready', (event, data) => { if (isPlayerSender(event)) nativeMedia?.acknowledge(data); });
    ipcMain.on('file-media-ready', (event) => { if (isPlayerSender(event) && !mediaRendererReady) { mediaRendererReady = true; fileOpenQueue.setReady(openMediaFiles);
            if(false)require('../../handoff').listen(async(file,meta,signal)=>{
                if(isQuitting || linking || studioClosing || studioController?.workspace?.busy)throw Error('BUSY');
                if(meta.to==='player'){
                    await openMediaFiles([file]);
                    if(fileMedia.player.current?.filePath!==file)throw Error('PLAYER_OPEN_FAILED');
                    return false;
                }
                const pane=await openStudio();
                const duplicate=await require('../../receive').review(pane.workspace,file,meta,signal,mainWindow);
                pane.window.webContents.send('studio:player-enter');
                return duplicate;
            }); } });
    ipcMain.on('file-media-view', (event, data) => {
        if (!isPlayerSender(event) || !fileMedia?.active || data?.id !== fileMedia.player.current?.id || data.revision !== fileMedia.player.revision) return;
        setMediaVideo(data.video === true);
    });
    ipcMain.on('file-media-resized', (event, token) => {
        if (isPlayerSender(event)) nativeMedia?.endTransition(token);
    });
    ipcMain.on('video-window', (event, ref) => {
        if (!isPlayerSender(event) || studioVisible || activeSource !== 'local' || !mediaVideoVisible ||
            !fileMedia?.active || !ref || ref.id !== fileMedia.player.current?.id ||
            ref.revision !== fileMedia.player.revision || mainWindow.isFullScreen() || fullscreenRestore) return;
        if (ref.action === 'pip') togglePip(ref.ratio);
        if (ref.action === 'pin' && !pipRestore) {
            videoPinned = !videoPinned;
            mainWindow.setAlwaysOnTop(videoPinned);
            reportVideoWindow();
        }
    });
    ipcMain.on('file-media-fullscreen', (event) => { if (isPlayerSender(event) && mediaVideoVisible) changeVideoFullscreen(!mainWindow.isFullScreen()); });
    ipcMain.on('open-ytm', (event) => { if (isPlayerSender(event)) openYtmIfNeeded(true); });
    ipcMain.handle('radio-action', radioAction);
    ipcMain.handle('record-action', recordingAction);
    ipcMain.on('radio-audio-report', (event, report) => { if (isPlayerSender(event) && activeSource === 'radio') radioPlayer.receive(report); });
    ipcMain.on('radio-record-chunk', (event, data) => {
        if (!isPlayerSender(event) || !data || data.source !== activeSource) return;
        acceptRecordingChunk(data.source, data.session, data.data);
    });
    ipcMain.on('player-time-focus', (event, focused) => {
        if (isPlayerSender(event)) timeEditorFocused = focused === true;
    });
    ipcMain.on('local-context-menu', (event, ref) => {
        if (!isPlayerSender(event) || studioVisible || activeSource !== 'local' || !ref) return;
        const player = localTransport(), item = player.current;
        if (!item || item.available === false || ref.id !== item.id || ref.revision !== player.revision) return;
        const video = !!fileMedia?.active && mediaVideoVisible;
        const gif = video && item.ext === 'gif';
        const current = () => mainWindow && !mainWindow.isDestroyed() && !studioVisible && activeSource === 'local' &&
            localTransport() === player && player.current === item && player.revision === ref.revision && item.available !== false;
        const chapters = fileMedia?.active && nativeMedia?.loaded && nativeMedia.id===item.id && nativeMedia.revision===ref.revision
            ? nativeMedia.player.chapters() : [];
        const places = playbackPlaces.menu(player,chapters,current,ref.place);
        if (ref.place === 'menu') {
            Menu.buildFromTemplate(places).popup({window:mainWindow});
            return;
        }
        if (ref.place) return;
        const tracks = [];
        if (fileMedia?.active && nativeMedia?.loaded && nativeMedia.id === item.id && nativeMedia.revision === ref.revision) {
            const session = nativeMedia.tracks, engine = nativeMedia.player;
            const valid = () => mainWindow && !mainWindow.isDestroyed() && !studioVisible && activeSource === 'local' &&
                fileMedia.active && player.current === item && player.revision === ref.revision &&
                nativeMedia?.loaded && nativeMedia.player === engine && nativeMedia.tracks === session;
            const run = fn => {
                if (!valid()) return;
                try { fn(); if(quickTools.mark)quickTools.current(); }
                catch { nativeMedia.notice('Track unavailable. Check the file or subtitle format (8 external tracks maximum).'); }
            };
            const open = async () => {
                if (!valid()) return;
                try {
                    const result = await dialog.showOpenDialog(mainWindow, {
                        title:'Open subtitles', properties:['openFile'],
                        filters:[{name:'UTF-8 subtitles',extensions:['srt','vtt']}]
                    });
                    if (result.canceled || !valid()) return;
                    const entry = await require('./media_tracks').readSubtitle(result.filePaths[0]);
                    run(()=>session.add(engine,entry));
                } catch {
                    if (valid()) nativeMedia.notice('Cannot read subtitles. Choose a UTF-8 SRT or WebVTT file up to 2 MiB.');
                }
            };
            run(()=>tracks.push(...session.menu(engine,video,run,open)));
        }
        if (ref.tracksOnly === true) {
            if (tracks.length) Menu.buildFromTemplate(tracks).popup({window:mainWindow});
            else mainWindow.webContents.send('source-notice','No tracks available yet.');
            return;
        }
        const {menuItems} = require('./player_menu');
        const items = menuItems({
            playing:player.state.playing, muted:localControls.muted, speed:localControls.speed,
            video, gif, pip:!!pipRestore, pinned:videoPinned, fullscreen:mainWindow.isFullScreen(),
            frames:video && (gif || (nativeMedia?.loaded && nativeMedia.width > 0))
        }, action => {
            if (!mainWindow || mainWindow.isDestroyed() || studioVisible || activeSource !== 'local' ||
                localTransport() !== player || player.current !== item || player.revision !== ref.revision) return;
            mainWindow.webContents.send('local-menu-action', {id:item.id,revision:player.revision,action});
        });
        items.push({label:'Quick Tools',submenu:quickTools.menu()});
        items.push({label:'Chapters & Bookmarks',submenu:places});
        if (tracks.length) items.push({type:'separator'},...tracks);
        Menu.buildFromTemplate(items).popup({window:mainWindow});
    });
    ipcMain.handle('local-transport', (event, request) => {
        if (!isPlayerSender(event) || studioVisible || activeSource !== 'local' || !request) return null;
        const nativeVideo = fileMedia?.active && nativeMedia?.loaded && nativeMedia.width > 0;
        return localControls.dispatch(localTransport(), request, nativeVideo);
    });
    ipcMain.on('send-command', (event, command) => {
        if (!isPlayerSender(event) || !validateMessage(command)) {
            console.warn('[Main] Dropping invalid renderer command');
            return;
        }
        if (sendPlayerCommand(command)) {
            console.log(`[Main] [ID:${command.id || 'N/A'}] Relaying CMD to WS: ${command.cmd}`);
        } else {
            console.warn(`[Main] [ID:${command.id || 'N/A'}] Drop: no active WS client`);
        }
    });

    ipcMain.handle('player-range',async(event,data)=>{
        if(!isPlayerSender(event) || studioVisible || activeSource!=='local')return null;
        try {return await quickTools.timeline(data);}
        catch {return null;}
    });
    ipcMain.on('quick-note',(event,text)=>{
        if(isPlayerSender(event) && quickTools.draft) {
            if(text===null) quickTools.draft=null;
            else quickTools.start('save-note',text);
        }
    });
    ipcMain.on('set-source', (event, source) => { if (!isPlayerSender(event)) return; if (source === 'browser') showBrowser(); else if (source === 'reader') showReader(); else if (source === 'tools') showQuickTools(); else if (source === 'continue') requestContinue(); else if (source === 'studio') showStudio(); else setPlaybackSource(source); });
    ipcMain.on('ytm-internal-report', (event, value) => embeddedYtm?.report(event, value));
    ipcMain.handle('local-list-action', (event, action, input) => {
        if (!isPlayerSender(event) || activeSource !== 'local' || typeof action !== 'string') return { error: 'Select LOCAL to manage playlists.' };
        if (studioVisible) return {error:'Select LOCAL to manage playlists.'};
        return mediaQueue.run(()=>{
            if (studioVisible || activeSource!=='local') throw Error('Select LOCAL to manage playlists.');
            return localListAction(action,input);
        }).catch(error=>({error:error.message}));
    });
    ipcMain.handle('audio-rack',(event,request)=>{
        if(!isPlayerSender(event)||activeSource!=='local'||studioVisible)return null;
        rackNotice='';
        if(request?.action==='visible'&&typeof request.value==='boolean')showRack(request.value);
        else if(request?.action==='refresh')refreshOutputs();
        else if(rackVisible){
            if(request?.action==='output')refreshOutputs();
            changeAudio(rack.patchFor(request,outputChoices));
        }else return null;
        return rackState();
    });
    ipcMain.on('set-vinyl-visible', (event, visible) => {
        if (!isPlayerSender(event) || typeof visible !== 'boolean') return;
        vinylVisible = visible && activeSource === 'local'; applyPlayerLayout();
        mainWindow.webContents.send('vinyl-visible', vinylVisible);
    });
    ipcMain.on('open-music-folder', (event) => { if (isPlayerSender(event)) chooseMusicFolder().catch(() => sendFolderNotice('Could not open the folder picker.')); });
    ipcMain.on('cancel-folder-scan', (event) => {
        if (isPlayerSender(event) && folderScan) folderScan.abort();
    });
    ipcMain.on('refresh-library', (event) => { if (isPlayerSender(event)) changeCollection(); });
    ipcMain.on('remove-library-folder', (event, id) => {
        if (isPlayerSender(event) && typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)) changeCollection([], { removeId: id });
    });
    ipcMain.on('play-local-album', (event, id) => {
        if (isPlayerSender(event) && activeSource === 'local' && typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)) { fileMedia?.deactivate(); setMediaVideo(false); localPlayer.playAlbum(id); }
    });
    ipcMain.on('select-local-track', (event, id, albumId) => {
        if (!isPlayerSender(event) || activeSource !== 'local' || typeof id !== 'string') return;
        fileMedia?.deactivate(); setMediaVideo(false);
        localPlayer.playTrack(id, typeof albumId === 'string' ? albumId : '');
    });
    ipcMain.on('local-audio-report', (event, report) => {
        if (!isPlayerSender(event) || activeSource !== 'local') return;
        if (!fileMedia.active && libraryAudio?.engine) return;
        localTransport().receive(report);
    });
    ipcMain.on('set-queue-visible', (event, visible) => {
        if (!isPlayerSender(event) || typeof visible !== 'boolean') return;
        libraryVisible = visible;
        applyPlayerLayout();
    });

    ipcMain.on('quit-app', (event) => {
        if (!isPlayerSender(event)) return;
        isQuitting = true;
        app.quit();
    });

    ipcMain.on('hide-window', (event) => {
        if (isPlayerSender(event)) hidePlayerWindow();
    });
}

app.whenReady().then(() => {
    if (!primaryInstance) return;
    loadSettings();
    settings.ytmMode='embedded';
    settings.audioProfile=audioSettings.normalize(settings.audioProfile);
    // Preview never changes login items.
    setupPlugins();
    setupLastFmScrobbling();
    setupLocalPlayback();
    startRack();
    appUpdates = new AppUpdates({ current: require('../../package.json').version, directory: path.join(app.getPath('userData'), 'updates'), portable: process.platform === 'linux' && !!process.env.APPIMAGE });
    updatesWindow = new UpdatesWindow({ electron: require('electron'), updater: appUpdates,
        isRecording: () => !!(recordingSession?.request || radioRecorder?.recording || radioRecorder?.pending),
        getAutomatic: () => settings.checkForUpdates, setAutomatic: (value) => { settings.checkForUpdates = value; saveSettings(); } });
    let updatePhase = '';
    appUpdates.on('status', (state) => {
        if (isQuitting) return;
        if (state.phase !== updatePhase) {
            if (updatePhase === 'checking' && ['available', 'current', 'unsupported'].includes(state.phase)) { settings.updateLastChecked = Date.now(); saveSettings(); }
            updatePhase = state.phase; updateTrayMenu();
        }
    });
    if (app.isPackaged && !pairTest && !buildInfo.studioPreview && settings.checkForUpdates && Date.now() - settings.updateLastChecked > 86400000) {
        const timer = setTimeout(() => { if (settings.checkForUpdates) appUpdates.check(); }, 15000); timer.unref?.();
    }
    createWindow();
    for (const event of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(event, fitPlayerToDisplay);
    quickRadio = require('./radio_menu').radioMenu({
        auraDirectory: path.join(app.getPath('appData'), 'AuraFi'),
        player: radioPlayer, library: radioLibrary, settings, save: saveSettings,
        active: () => activeSource === 'radio' && !isQuitting,
        refresh: updateTrayMenu, visible: () => mainWindow.isVisible(),
        hide: () => { hiddenByUser = true; mainWindow.hide(); },
        show: showPlayerWindow, exit: () => app.quit()
    });
    let quickState;
    const syncRadio = () => {
        const key = [radioPlayer.id, radioPlayer.wanted, radioPlayer.state.connecting,
            radioPlayer.volume, radioLibrary.isFavorite(radioPlayer.id)].join('/');
        if (key !== quickState && activeSource === 'radio') {
            quickState = key;
            updateTrayMenu();
        }
    };
    radioPlayer.on('state', syncRadio);
    radioPlayer.on('volume', syncRadio);
    mainWindow.on('show', () => { if (activeSource === 'radio') updateTrayMenu(); });
    powerMonitor.on('resume', quickRadio.check);
    app.once('will-quit', quickRadio.cancel);
    createTray();
    updateApplicationMenu();
    setupIpc();
    powerMonitor?.on('suspend', () => { if (activeSource === 'local') { if (fileMedia?.active) fileMedia.suspend(); else localPlayer.pause(); } });
    powerMonitor?.on('resume', () => { sleepTimer.check(); if (activeSource === 'radio') mainWindow?.webContents.send('radio-location-refresh'); if (fileMedia?.active) fileMedia.resume().catch(() => {}); });
    configurePlayerCastBridge({
        getPlayerSnapshot: () => ({
            track: playerState.track,
            state: playerState.state
        }),
        sendPlayerAction: (command) => {
            const sent = sendPlayerCommand({
                v: 1,
                type: 'cmd',
                id: `cast-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
                cmd: command
            });
            return sent ? { ok: true } : { ok: false, error: 'command_send_failed' };
        }
    });
    if(!pairTest)setupIntegrationServer();
    setupWebSocket();
    restoreLibrary();
    reviewReady=true;
    if(startupReview)receiveReview(startupReview);
    else if (process.argv.includes('--studio')) showStudio();
    earlyReviews.splice(0).forEach(receiveReview);

    app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
        else showPlayerWindow();
    });
});

app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', (event) => {
    if(quickTools.pending) {
        event.preventDefault();
        quickTools.start('cancel').then(()=>app.quit());
        return;
    }
    if (!radioQuitAccepted && (radioRecorder?.recording || radioRecorder?.pending)) {
        event.preventDefault();
        if (!radioQuitPrompt) {
            radioQuitPrompt = true;
            recordingSession.cancel();
            saveRadioRecording().then(() => {
                if (!radioRecorder.pending) { radioQuitAccepted = true; app.quit(); }
                else { isQuitting = false; showPlayerWindow(); }
            }).catch(() => { isQuitting = false; showPlayerWindow(); }).finally(() => { radioQuitPrompt = false; });
        }
        return;
    }
    isQuitting = true;
    if ((studioController || studioOpening) && !studioClosing) {
        event.preventDefault(); studioClosing = true;
        Promise.resolve(studioOpening || studioController).then((controller) => controller.close()).then(() => app.quit())
            .catch((error) => { studioClosing = false; isQuitting = false; dialog.showErrorBox('STUDIO could not save', error.message); });
        return;
    }
    quickTools.resetPreview();
    appUpdates?.cancel();
    remotePlayback?.release();
    playbackPlaces?.flush();
    nativeMedia?.close();
    embeddedYtm?.close();
    radioPlayer?.close();
    if (folderScan) folderScan.abort();
    collection?.close();
    if (lastfmScrobbler) {
        lastfmScrobbler.stop();
    }
    if (integrationServer) {
        for (const client of integrationSseClients) {
            try {
                client.end();
            } catch (error) {
                // ignore
            }
        }
        integrationSseClients.clear();
        integrationRateBuckets.clear();
        integrationServer.close();
        integrationServer = undefined;
    }
    if (bridge) bridge.stop();
    if (tray) tray.destroy();
    if (pluginRuntime) pluginRuntime.unload();
});
