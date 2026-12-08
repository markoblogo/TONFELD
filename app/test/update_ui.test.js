const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const { UpdatesWindow } = require('../src/main/update_ui');
function fixture() {
    const calls = [], handlers = new Map(), state = { recording: false, response: 1, openError: '', automatic: true };
    class Window extends EventEmitter {
        constructor(options) { super(); this.options = options; const session = new EventEmitter(); session.setPermissionCheckHandler = (fn) => { session.check = fn; }; session.setPermissionRequestHandler = () => {};
            this.webContents = new EventEmitter(); Object.assign(this.webContents, { mainFrame: {}, session, send() {}, setWindowOpenHandler() {} }); }
        isDestroyed() { return false; } show() {} focus() {} loadFile(file) { this.webContents.mainFrame.url = pathToFileURL(file).href; }
    }
    const updater = new EventEmitter(); Object.assign(updater, { state: { phase: 'ready' }, platform: 'darwin', portable: false, snapshot: () => ({ phase: 'ready', current: '0.11.3' }),
        verifiedFile: async () => { calls.push('verify'); return '/verified/TONFELD-0.12.0-mac.dmg'; }, check() {}, cancel() { calls.push('cancel'); }, download() { calls.push('download'); } });
    const electron = { BrowserWindow: Window, ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, app: { quit() { calls.push('quit'); } },
        shell: { openPath: async () => { calls.push('open'); return state.openError; }, showItemInFolder() { calls.push('reveal'); }, openExternal: async () => { calls.push('releases'); } },
        dialog: { showMessageBox: async () => ({ response: state.response }) } };
    const ui = new UpdatesWindow({ electron, updater, isRecording: () => state.recording, getAutomatic: () => state.automatic, setAutomatic: (value) => { state.automatic = value; } }); ui.open();
    const event = { sender: ui.window.webContents, senderFrame: ui.window.webContents.mainFrame };
    return { ui, updater, event, calls, state };
}
test('update UI is isolated and only its owned file main frame can request actions', async () => {
    const f = fixture(); assert.equal(f.ui.window.options.webPreferences.sandbox, true); assert.equal(f.ui.window.options.webPreferences.contextIsolation, true);
    assert.equal(f.ui.window.webContents.session.check(), false);
    assert.ok((await f.ui.action({ ...f.event, senderFrame: { url: f.event.senderFrame.url } }, 'download')).error); assert.deepEqual(f.calls, []);
});
test('recording and installer cancellation prevent launch/quit', async () => {
    const f = fixture(); f.state.recording = true; assert.ok((await f.ui.action(f.event, 'install')).error); assert.deepEqual(f.calls, []);
    f.state.recording = false; await f.ui.action(f.event, 'install'); assert.deepEqual(f.calls, ['verify']);
});
test('installer is reverified after confirmation and the app quits only after a successful system handoff', async () => {
    const f = fixture(); f.state.response = 0; await f.ui.action(f.event, 'install'); assert.deepEqual(f.calls, ['verify', 'verify', 'open', 'quit']);
    const bad = fixture(); bad.state.response = 0; bad.state.openError = 'failure'; assert.ok((await bad.ui.action(bad.event, 'install')).error); assert.equal(bad.calls.includes('quit'), false);
});
test('portable Linux package is revealed, never executed automatically', async () => {
    const f = fixture(); f.updater.platform = 'linux'; f.updater.portable = true; await f.ui.action(f.event, 'install'); assert.deepEqual(f.calls, ['verify', 'reveal']);
});
test('installer confirmation blocks concurrent check/download/install and rechecks recording', async () => {
    const f = fixture(); let answer;
    f.ui.electron.dialog.showMessageBox = () => new Promise((resolve) => { answer = resolve; });
    const pending = f.ui.action(f.event, 'install');
    await new Promise((resolve) => setImmediate(resolve)); assert.equal(typeof answer, 'function');
    for (const action of ['check', 'download', 'install']) assert.ok((await f.ui.action(f.event, action)).error);
    f.state.recording = true; answer({ response: 0 }); assert.ok((await pending).error);
    assert.deepEqual(f.calls, ['verify']); assert.equal(f.ui.installing, false);
});
test('recording started during the final asynchronous file hash blocks installer handoff', async () => {
    const f = fixture(); f.state.response = 0; let hashes = 0;
    const verify = f.updater.verifiedFile;
    f.updater.verifiedFile = async () => { const file = await verify(); if (++hashes === 2) f.state.recording = true; return file; };
    assert.ok((await f.ui.action(f.event, 'install')).error); assert.deepEqual(f.calls, ['verify', 'verify']);
});
