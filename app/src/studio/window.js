const { app, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createPrototype } = require('../studio-prototype/main');
const { StudioWorkspace } = require('./workspace');
const { failure } = require('../studio-prototype/session');

async function createStudioWindow({ directory = path.join(app.getPath('userData'), 'studio'), root, show = true, onClosed, initialProject, hostWindow, beforeLinkedPlay, onPlayer, onStudio, navigate } = {}) {
    let linked,workspace,browser,browserMode=false;
    const layoutBrowser=()=>{
        browser.visible=browserMode && controller.window.active;
        browser.layout();
    };
    const actions = {
        'session-new': (data) => workspace.createSession(data), 'session-select': (data) => workspace.selectSession(data),
        'session-rename': (data) => workspace.renameSession(data), 'range': (data) => workspace.setRange(data),
        'note-add': (data) => workspace.addNote(data), 'note-update': (data) => workspace.updateNote(data),
        'note-jump': (data) => workspace.jumpNote(data), 'framewright-status': () => workspace.framewrightStatus(),
        'framewright-import': (data) => workspace.importFramewright(data), 'framewright-export': (data) => workspace.exportFramewright(data),
        'transport': (data) => workspace.transport(data),
        'collection-filter': (data) => workspace.queryCollection(data), 'collection-labels': (data) => workspace.setCollectionLabels(data),
        'collection-open': (data) => workspace.openCollection(data), 'collection-mark': (data) => workspace.markCollection(data),
        'collection-add': (data) => workspace.addCollectionChoice(data), 'collection-remove': (data) => workspace.removeCollectionChoice(data),
        'collection-export': (data) => workspace.exportCollection(data), 'collection-inspect': (data) => workspace.inspectCollection(data),
        'collection-cancel': () => workspace.cancelCollectionScan(),
        'inspection': (data) => workspace.beginInspection(data), 'inspection-framewright': (data) => workspace.exchangeInspection(data),
        'comparison-create': (data) => workspace.configureComparison(data), 'comparison-mapping': (data) => workspace.setComparisonMapping(data),
        'comparison-switch': (data) => workspace.switchComparison(data), 'comparison-seek': (data) => workspace.seekComparison(data),
        'comparison-note': (data) => workspace.jumpComparisonNote(data), 'comparison-verify': (data) => workspace.verifyComparisonNote(data),
        'comparison-check': async (data) => { workspace.check(data.expectedRevision); await workspace.exclusive(() => workspace.checkComparisonSources()); return workspace.state(); }
    };
    const routes = { '/sessions/create': 'session-new', '/sessions/select': 'session-select', '/sessions/rename': 'session-rename',
        '/range': 'range', '/notes/add': 'note-add', '/notes/update': 'note-update', '/notes/jump': 'note-jump',
        '/framewright/import': 'framewright-import', '/framewright/export': 'framewright-export', '/transport': 'transport',
        '/collection/filter': 'collection-filter', '/collection/labels': 'collection-labels', '/collection/open': 'collection-open',
        '/collection/mark': 'collection-mark', '/collection/add': 'collection-add', '/collection/remove': 'collection-remove',
        '/collection/export': 'collection-export', '/collection/inspect': 'collection-inspect', '/collection/cancel': 'collection-cancel',
        '/inspection': 'inspection', '/inspection/framewright': 'inspection-framewright',
        '/comparison/create': 'comparison-create', '/comparison/mapping': 'comparison-mapping', '/comparison/switch': 'comparison-switch',
        '/comparison/seek': 'comparison-seek', '/comparison/note': 'comparison-note', '/comparison/verify': 'comparison-verify', '/comparison/check': 'comparison-check' };
    const controller = await createPrototype({ root, profile: directory, show, title: 'TONFELD · STUDIO',
        partition: 'persist:tonfeld-studio', apiName: 'tonfeld-studio/1',
        windowFactory: hostWindow ? (options) => new (require('./pane').StudioPane)(hostWindow, options, { onPlayer, onStudio }) : undefined,
        capabilities: ['sessions', 'version-bound-notes', 'exact-still', 'transport', 'range-export', 'cancel', 'framewright-exchange', 'comparison-pairs', 'manual-correspondence', 'operator-verification', 'tonfeld-review/2', 'inspection-pack/1', 'tonfeld-selections/1'],
        sessionFactory: async (render, clear) => {
            workspace = await StudioWorkspace.load({ directory, root,
                render: request=>{
                    if(request.control && workspace.record.player) return linked.control(request.control,request.control.action==='play'?beforeLinkedPlay?.():undefined);
                    linked?.stop();
                    return render(request);
                },
                clear:()=>{ linked?.stop(); return clear(); }, embedded: !!hostWindow }); workspace.initializing = true; return workspace;
        },
        handleRequest: async (method, route, data) => {
            if (workspace.initializing) throw failure('STUDIO_LOADING');
            if (method === 'GET' && route === '/sessions') return { handled: true, value: workspace.state().sessions };
            if (method === 'GET' && route === '/framewright/status') return { handled: true, value: await workspace.framewrightStatus() };
            if (method === 'POST' && route === '/open') {
                if (!Number.isSafeInteger(data.expectedRevision) || typeof data.path !== 'string' || data.path.length > 4096) throw failure('SESSION_CONFLICT');
                return { handled: true, value: await workspace.open(data.path, { expectedRevision: data.expectedRevision }) };
            }
            if (method === 'POST' && routes[route]) return { handled: true, status: route === '/inspection' ? 202 : 200, value: await actions[routes[route]](data) };
            return { handled: false };
        },
        handleCommand: async (action, data, { window }) => {
            if(action==='player-drawn') { linked?.native?.acknowledge(data); return {handled:true,value:true}; }
            if(action==='browser' && require('../../package.json').pairRole==='PLAYER'){
                if(data.action==='activate'){
                    await require('../../launch').activatePeer();
                    return {handled:true,value:true};
                }
                throw failure('BROWSER_SEPARATE');
            }
            if(action==='browser' && hostWindow){
                if(!browser){
                    const {Desktop}=require('../browser/desktop');
                    browser=new Desktop({host:hostWindow,
                        file:path.join(app.getPath('userData'),'browser-library.json'),
                        shortcut:key=>window.webContents.send('studio:browser-key',key),
                        output:path.join(app.getPath('downloads'),'TONFELD Browser')});
                    hostWindow.on('resize',layoutBrowser);
                    window.on('hide',layoutBrowser);
                    window.on('show',()=>{
                        for(const t of browser.tabs.values())hostWindow.contentView.addChildView(t.view);
                        layoutBrowser();
                    });
                }
                if(data.action==='visible'){
                    browserMode=data.show===true;
                    if(browserMode) linked?.stop();
                    if(window.active)hostWindow.setTitle(browserMode?'TONFELD · BROWSER':'TONFELD · STUDIO');
                    layoutBrowser();
                    return {handled:true,value:true};
                }
                if(data.action==='review-download'){
                    const result=browser.jobs.get(data.jobId)?.result||browser.historyFiles?.get(data.jobId);
                    if(!result||!/[.](mp4|mov|webm|mkv)$/i.test(result.file)||!result.tracks.some(t=>t.type==='video'))throw failure('VIDEO_REQUIRED');
                    const file=result.file,revision=workspace.revision;
                    if(await fs.realpath(file)!==file||path.dirname(path.dirname(file))!==browser.output||
                        await require('../studio-prototype/session').digest(file,{})!==result.sha256)throw failure('SOURCE_CHANGED');
                    await workspace.createSession({title:'Browser · '+result.name,expectedRevision:revision});
                    await workspace.grantRoot(path.dirname(file),workspace.revision);
                    await workspace.open(file,{expectedRevision:workspace.revision});
                    return {handled:true,value:true};
                }
                if(data.action==='show'){
                    const file=browser.jobs.get(data.jobId)?.result?.file||
                        (browser.historyFiles?.has(data.jobId)?(await require('../browser/history').verified(browser,data.jobId)).file:null);
                    if(file)shell.showItemInFolder(file);
                    return {handled:true,value:!!file};
                }
                return {handled:true,value:await browser.command(data)};
            }
            if (action === 'workspace' && navigate) { if (!['local','radio','ytm'].includes(data.mode)) throw failure('INVALID_WORKSPACE'); window.hide(); await navigate(data.mode); return { handled: true, value: true }; }
            if (action === 'app-hide' && hostWindow) { hostWindow.hide(); return { handled: true, value: true }; }
            if (action === 'app-quit' && hostWindow) { app.quit(); return { handled: true, value: true }; }
            if (action === 'app-maximize' && hostWindow) { if (hostWindow.isMaximized()) hostWindow.unmaximize(); else hostWindow.maximize(); return { handled: true, value: true }; }
            if (workspace.initializing && action === 'preview-state') return { handled: true, value: false };
            if (workspace.initializing) throw failure('STUDIO_LOADING');
            if (action.startsWith('delivery-')) return { handled: true, value: await require('./delivery_workspace').deliveryCommand(workspace,action,data,window.ownerWindow||window) };
            if (actions[action]) return { handled: true, value: await actions[action](data) };
            if (action === 'comparison-reveal') {
                const check = workspace.record.comparison?.verifications.find((v) => v.id === data.id);
                if (!check) throw failure('UNKNOWN_VERIFICATION');
                await workspace.comparisonEvidenceFiles(); await shell.showItemInFolder(check.files[0].path);
                return { handled: true, value: true };
            }
            if (action === 'collection-choose') {
                const revision=workspace.revision;
                const folder=await dialog.showOpenDialog(window.ownerWindow||window,{title:'Choose a collection folder',properties:['openDirectory']});
                if(folder.canceled)return {handled:true,value:null};
                return {handled:true,value:await workspace.chooseCollection(folder.filePaths[0],revision)};
            }
            if(action==='collection-reveal'){const file=await workspace.verifyCollectionExport();await shell.showItemInFolder(file);return {handled:true,value:true};}
            if (action === 'choose') {
                if(workspace.record.player) throw failure('NEW_SESSION_REQUIRED','Create a new session to open another file.');
                let revision = workspace.revision;
                if (!workspace.root || workspace.record.scope === 'file') {
                    const folder = await dialog.showOpenDialog(window.ownerWindow || window, { title: 'Allow a media folder for this review', properties: ['openDirectory'] });
                    if (folder.canceled) return { handled: true, value: null };
                    await workspace.grantRoot(folder.filePaths[0], revision); revision = workspace.revision;
                }
                const file = await dialog.showOpenDialog(window.ownerWindow || window, { title: 'Open review video', defaultPath: workspace.root,
                    properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm'] }] });
                return { handled: true, value: file.canceled ? null : await workspace.open(file.filePaths[0], { expectedRevision: revision }) };
            }
            if (action === 'framewright-choose') {
                const revision = workspace.revision;
                const file = await dialog.showOpenDialog(window.ownerWindow || window, { title: 'Choose an existing Framewright project.json',
                    properties: ['openFile'], filters: [{ name: 'Framewright project', extensions: ['json'] }] });
                return { handled: true, value: file.canceled ? null : await workspace.bindFramewright(file.filePaths[0], revision) };
            }
            if (action === 'reveal') { await workspace.verifyOutputs(); return { handled: false }; }
            return { handled: false };
        } });
    let closing = false, closePromise;
    linked=new (require('./player_preview').PlayerPreview)(workspace,controller.window);
    controller.window.on('hide',()=>linked.stop());
    const close = () => { linked.stop(); closing = true; closePromise ||= (async()=>{
        hostWindow?.removeListener('resize',layoutBrowser);
        await browser?.close();
        return controller.close();
    })(); return closePromise; };
    controller.window.on('close', (event) => {
        if (closing) return;
        event.preventDefault(); controller.window.hide();
        close().catch((error) => { closing = false; closePromise = null; controller.window.show(); dialog.showErrorBox('STUDIO could not close', error.message); });
    });
    controller.window.on('closed', () => onClosed?.());
    if (hostWindow && show) controller.window.show();
    try {
        await workspace.restore();
        if (initialProject && await fs.realpath(initialProject) !== workspace.record.binding?.project) await workspace.bindFramewright(initialProject);
    }
    catch (error) { await close(); throw error; }
    finally { workspace.initializing = false; }
    return { ...controller, workspace, linked, close, isClosing: () => closing };
}
module.exports = { createStudioWindow };
