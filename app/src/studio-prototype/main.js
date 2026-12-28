const { app, BrowserWindow, protocol, ipcMain, dialog, shell } = require('electron');
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { randomBytes, randomUUID } = require('node:crypto');
const { StudioSession, failure } = require('./session');
const { createApi } = require('./api');
const { parseRange } = require('../main/local_media');

const SCHEME = 'tonfeld-studio';
const ENTRY = SCHEME + '://app/index.html';
require('../studio/scheme').registerStandalone(protocol);

async function createPrototype({ root, output, profile = app.getPath('userData'), show = true, port = 0,
    sessionFactory, handleCommand, handleRequest, apiName, capabilities, windowFactory, partition = 'tonfeld-studio-prototype', title = 'TONFELD · STUDIO prototype' } = {}) {
    await fs.mkdir(profile, { recursive: true, mode: 0o700 });
    await fs.chmod(profile, 0o700);
    output ||= path.join(profile, 'exports');
    let audio,video,photo;
    let session, ready, closed = false, closePromise;
    const rendererReady = new Promise((resolve) => { ready = resolve; });
    const pending = new Map();
    const window = (windowFactory || ((options) => new BrowserWindow(options)))({ width: 1080, height: 860, minWidth: 860, minHeight: 680, show,
        title, backgroundColor: '#171a1b',
        webPreferences: { partition, autoplayPolicy: 'no-user-gesture-required', preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true } });
    const trusted = (event) => event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url === ENTRY;
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    let micUntil=0;
    const mayRecord=(wc,permission)=>permission==='media'&&wc===window.webContents&&
        wc.getURL()===ENTRY&&Date.now()<micUntil;
    window.webContents.session.setPermissionRequestHandler((wc,permission,callback,details)=>{
        const ok=mayRecord(wc,permission)&&details.isMainFrame&&details.requestingUrl===ENTRY&&
            details.mediaTypes?.length===1&&details.mediaTypes[0]==='audio';
        if(ok)micUntil=0;
        callback(ok);
    });
    window.webContents.session.setPermissionCheckHandler((wc,permission,origin,details)=>
        mayRecord(wc,permission)&&details?.mediaType==='audio');
    const render = async (request) => {
        let readyTimer;
        try {
            await Promise.race([rendererReady, new Promise((_resolve, reject) => {
                readyTimer = setTimeout(() => reject(failure('RENDERER_NOT_READY')), 30000);
            })]);
        } finally { clearTimeout(readyTimer); }
        const operationId = randomUUID();
        // Exact-frame acknowledgements must finish even when STUDIO is obscured.
        // Restore the idle policy as soon as this bounded operation settles.
        const throttling = window.webContents.getBackgroundThrottling();
        window.webContents.setBackgroundThrottling(false);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => { pending.delete(operationId); reject(failure('RENDER_TIMEOUT')); }, 90000);
            pending.set(operationId, { resolve, reject, timer });
            if (request.clear) { window.webContents.send('studio:frame', { operationId, clear: true }); return; }
            if (request.control) { window.webContents.send('studio:frame', { operationId, control: request.control }); return; }
            const m = request.material;
            window.webContents.send('studio:frame', { operationId, image: !!request.image, load: !!request.load, frame: request.frame,
                material: { id: m.id, revision: m.revision, name:m.name, image:m.image, frames: request.load ? m.frames : undefined, origin: m.origin,
                    video: m.video, url: SCHEME + '://app/media/' + m.id } });
        }).finally(() => { if (!window.isDestroyed()) window.webContents.setBackgroundThrottling(throttling); });
    };
    const makeSession = (folder) => { session = new StudioSession({ root: folder, output, render }); };
    if (sessionFactory) {
        try { session = await sessionFactory(render, () => render({ clear: true })); }
        catch (error) { window.destroy(); throw error; }
    }
    if (root && !sessionFactory) { root = await fs.realpath(root); makeSession(root); }
    const onResult = (event, result) => {
        if (!trusted(event) || !result || typeof result.operationId !== 'string') return;
        const operation = pending.get(result.operationId);
        if (!operation) return;
        clearTimeout(operation.timer); pending.delete(result.operationId);
        if (result.error) operation.reject(failure('DECODE_FAILED', String(result.error).slice(0, 1000)));
        else operation.resolve(result);
    };
    ipcMain.on('studio:frame-result', onResult);
    ipcMain.handle('studio:command', async (event, action, data = {}) => {
        if (!trusted(event)) throw failure('UNTRUSTED_SENDER');
        if(action==='photo-ready')return !!sessionFactory&&require('node:fs').existsSync(path.join(__dirname,'tonfeld-photo'));
        if(action==='photo-edit'&&sessionFactory&&session?.state()?.studio){
            photo??=require('./photo_session.cjs').createPhoto({dialog,shell,root:path.join(profile,'PhotoBatch')});
            return photo.command(data);
        }
        if(action==='video-ready')return !!sessionFactory&&require('node:fs').existsSync(path.join(__dirname,'tonfeld-video'));
        if(action==='video-edit'&&sessionFactory&&session?.state()?.studio){
            video??=require('./video_projects.cjs').store({root:path.join(profile,'VideoProjects'),pick:async missing=>{
                const result=await dialog.showOpenDialog({title:missing?'Locate '+missing:'Import video',properties:['openFile'],filters:[{name:'Video',extensions:['mp4','mov','m4v']}]});
                return result.canceled?null:result.filePaths[0];
            },tool:require('../main/media_runtime').mediaTool});
            if(data.op==='restore')return video({op:'restore',pickManifest:async()=>{
                const result=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Video project',extensions:['tfvideo']}]});
                return result.canceled?null:result.filePaths[0];
            }});
            if(data.op==='export'||data.op==='pack'){
                const result=await video({op:data.op,allowReview:data.allowReview===true,folder:async()=>{
                    const pick=await dialog.showOpenDialog({properties:['openDirectory','createDirectory']});
                    return pick.canceled?null:pick.filePaths[0];
                }});
                if(result&&!result.blocked)shell.showItemInFolder(result.output||result.directory);
                return result;
            }
            return video(data);
        }
        if (action === 'audio-project' && sessionFactory && session?.state()?.studio) {
            const api=require('./audio_store.cjs');
            audio??=api.store(path.join(profile,'AudioProjects'),require('../main/media_runtime').mediaTool('ffmpeg'));
            if(data.action==='cancel-preview')return audio.cancelPreview();
            if(data.action==='autosave')return audio.autosave(data.project,data.draft);
            if(data.action==='read')return audio.read(data.key,data.offset,data.count);
            return audio.exclusive(async()=>{
                switch(data.action){
                case 'add': {
                    const choice=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Audio',extensions:data.empty?[...api.extensions,'aup3']:api.extensions}]});
                    if(choice.canceled)return null;
                    const file=choice.filePaths[0];
                    return /[.]aup3$/i.test(file)?audio.importAup3(file):audio.add(file);
                }
                case 'mic-start': {
                    const ok=await audio.capture(data.action);
                    micUntil=Date.now()+30000;
                    return ok;
                }
                case 'mic-stop': case 'mic-discard': case 'mic-data':
                    micUntil=0;
                    return audio.capture(data.action,data.samples);
                case 'list': return audio.list();
                case 'open': return audio.open(data.id);
                case 'preview': return audio.preview(data.project);
                case 'save': return audio.save(data.project);
                case 'export': {
                    const choice=await dialog.showOpenDialog({properties:['openDirectory','createDirectory']});
                    if(choice.canceled)return null;
                    const result=await audio.render(data.project,data.format,choice.filePaths[0]);
                    shell.showItemInFolder(result.output);
                    return result;
                }
                default: throw failure('UNKNOWN_COMMAND');
                }
            });
        }
        if (action === 'ready') { ready(); return true; }
        if (action === 'state') return session?.state() || null;
        if (handleCommand) {
            const result = await handleCommand(action, data, { window, session });
            if (result?.handled) return result.value;
        }
        if (action === 'preview-state') {
            if (session?.reportPreview) { session.reportPreview(data); return true; }
            if (session?.material?.id === data.materialId && Number.isFinite(data.timeSec) && data.timeSec >= 0) {
                session.position = { mode: data.playing ? 'continuous-preview' : 'paused-preview', timeSec: data.timeSec };
            }
            return true;
        }
        if (action === 'choose') {
            if (session?.busy) throw failure('BUSY');
            if (!session) {
                const chosen = await dialog.showOpenDialog(window, { title: 'Allow a local media folder', properties: ['openDirectory'] });
                if (chosen.canceled) return null;
                root = await fs.realpath(chosen.filePaths[0]); makeSession(root);
            }
            const chosen = await dialog.showOpenDialog(window, { title: 'Open a video inside the allowed folder', defaultPath: root,
                properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm'] }] });
            return chosen.canceled ? null : session.open(chosen.filePaths[0]);
        }
        if (!session) throw failure('ROOT_REQUIRED');
        if (action === 'seek') return session.seek(data);
        if (action === 'export') return session.beginExport(data);
        if (action === 'cancel') return session.cancel(data.jobId);
        if (action === 'reveal' && session.job?.phase === 'complete') return shell.openPath(session.job.directory);
        throw failure('UNKNOWN_COMMAND');
    });
    const staticFiles = {
        '/player-controls.css': [path.join(__dirname, '../renderer/components/player-controls.css'), 'text/css'],
        '/wordmark.svg': [path.join(__dirname, '../renderer/assets/tonfeld-wordmark.svg'), 'image/svg+xml'],
        '/index.html': [path.join(__dirname, 'index.html'), 'text/html'],
        '/composition.mjs': [path.join(__dirname,'composition.mjs'),'text/javascript'],
        '/photo_editor.mjs': [path.join(__dirname,'photo_editor.mjs'),'text/javascript'],
        '/photo.css': [path.join(__dirname,'photo.css'),'text/css'],
        '/audio_editor.mjs': [path.join(__dirname, 'audio_editor.mjs'), 'text/javascript'],
        '/audio_capture.mjs': [path.join(__dirname, 'audio_capture.mjs'), 'text/javascript'],
        '/audio_spectrum.mjs': [path.join(__dirname, 'audio_spectrum.mjs'), 'text/javascript'],
        '/video_composition.mjs': [path.join(__dirname,'video_composition.mjs'),'text/javascript'],
        '/video_editor.mjs': [path.join(__dirname,'video_editor.mjs'),'text/javascript'],
        '/audio_pcm.mjs': [path.join(__dirname, 'audio_pcm.mjs'), 'text/javascript'],
        '/renderer.mjs': [path.join(__dirname, 'renderer.mjs'), 'text/javascript'],
        '/collection_renderer.mjs': [path.join(__dirname, 'collection_renderer.mjs'), 'text/javascript'],
        '/browser_renderer.mjs': [path.join(__dirname, 'browser_renderer.mjs'), 'text/javascript'],
        '/delivery_renderer.mjs': [path.join(__dirname, 'delivery_renderer.mjs'), 'text/javascript'],
        '/style.css': [path.join(__dirname, 'style.css'), 'text/css'],
        '/mediabunny.mjs': [path.join(__dirname, '../../node_modules/mediabunny/dist/bundles/mediabunny.mjs'), 'text/javascript']
    };
    const studioProtocol = window.webContents.session.protocol;
    studioProtocol.handle(SCHEME, async (request) => {
        let handle;
        try {
            const url = new URL(request.url);
            if (url.hostname !== 'app' || url.search || url.username || url.password || url.port) return new Response(null, { status: 404 });
            if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
            const preview=/^\/preview\/([a-f0-9-]{36})\.webm$/.exec(url.pathname);
            if(preview&&video&&request.method==='GET'){
                const id=preview[1];
                const stream=new ReadableStream({
                    async pull(controller){
                        const chunk=await video({op:'read-preview',id});
                        if(chunk)controller.enqueue(chunk);else controller.close();
                    },
                    cancel(){return video({op:'stop',id});}
                });
                return new Response(stream,{headers:{'content-type':'video/webm','cache-control':'no-store'}});
            }
            const staticFile = staticFiles[url.pathname];
            if (staticFile) return new Response(request.method === 'HEAD' ? null : await fs.readFile(staticFile[0]), { headers: {
                'content-type': staticFile[1], 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'",
                'x-content-type-options': 'nosniff'
            } });
            const source = session?.mediaSession || session, material = source?.material;
            if (!material || url.pathname !== '/media/' + material.id) return new Response(null, { status: 404 });
            await source.validateSource();
            handle = await fs.open(material.file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
            const stat = await handle.stat({ bigint: true });
            if ([stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':') !== material.signature) throw failure('SOURCE_CHANGED');
            const size = Number(stat.size);
            const range = parseRange(request.headers.get('range'), size);
            if (!range) { await handle.close(); return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size } }); }
            const headers = { 'content-type': material.mime || 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-store',
                'content-length': String(range.end - range.start + 1) };
            if (range.partial) headers['content-range'] = 'bytes ' + range.start + '-' + range.end + '/' + size;
            if (request.method === 'HEAD') { await handle.close(); return new Response(null, { status: range.partial ? 206 : 200, headers }); }
            const stream = handle.createReadStream({ start: range.start, end: range.end, autoClose: true });
            const abort = () => stream.destroy();
            request.signal.addEventListener('abort', abort, { once: true });
            stream.once('close', () => request.signal.removeEventListener('abort', abort));
            return new Response(Readable.toWeb(stream), { status: range.partial ? 206 : 200, headers });
        } catch { await handle?.close().catch(() => {}); return new Response(null, { status: 409 }); }
    });
    const token = randomBytes(32).toString('hex');
    const api = await createApi({ token, getSession: () => session, port, handleRequest, apiName, capabilities });
    const connection = { api: apiName || 'tonfeld-studio-prototype/1', url: 'http://127.0.0.1:' + api.port, token, root: root || null };
    const connectionFile = path.join(profile, 'connection.json');
    await fs.writeFile(connectionFile, JSON.stringify(connection, null, 2), { mode: 0o600 });
    await window.loadURL(ENTRY);
    async function performClose() {
        if (closed) return;
        // A durable workspace owns its live engine and saved job history.
        // Its close method cancels only the live job, then saves and unlocks.
        if (typeof session?.close === 'function') await session.close();
        else {
            if (session?.job && !['complete', 'failed', 'cancelled', 'committing'].includes(session.job.phase)) session.cancel(session.job.id);
            await session?.job?.done;
        }
        for (const operation of pending.values()) { clearTimeout(operation.timer); operation.reject(failure('WINDOW_CLOSED')); }
        pending.clear();
        await api.close();
        await fs.unlink(connectionFile).catch(() => {});
        await photo?.close();
        await audio?.close();
        await video?.close();
        ipcMain.removeHandler('studio:command'); ipcMain.removeListener('studio:frame-result', onResult);
        studioProtocol.unhandle(SCHEME);
        closed = true;
        if (!window.isDestroyed()) window.destroy();
    }
    async function close() {
        if (closed) return;
        closePromise ||= performClose().catch((error) => { closed = false; closePromise = null; throw error; });
        return closePromise;
    }
    return { window, connection, close, get session() { return session; } };
}

if (require.main === module) {
    const flag = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
    app.setName('TONFELD Studio Prototype');
    app.setPath('userData', flag('--profile') || path.join(app.getPath('appData'), 'TONFELD Studio Prototype'));
    let prototype, quitting = false;
    app.whenReady().then(async () => {
        prototype = await createPrototype({ root: flag('--root'), output: flag('--output') });
        console.log('STUDIO prototype ready. Private connection: ' + path.join(app.getPath('userData'), 'connection.json'));
        prototype.window.on('close', (event) => {
            if (quitting) return;
            event.preventDefault(); quitting = true; prototype.close().then(() => app.quit());
        });
    }).catch((error) => { console.error(error); app.exit(1); });
    app.on('before-quit', (event) => {
        if (prototype && !quitting) { event.preventDefault(); quitting = true; prototype.close().then(() => app.quit()); }
    });
    app.on('will-quit', () => require('./media').stopAll());
}
module.exports = { createPrototype };
