const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { EmbeddedYtm, allowed, music } = require('../src/main/embedded_ytm');
function fixture() {
    const sent = [], loads = [], partitions = [];
    class Window extends EventEmitter {
        constructor(options) {
            super(); this.options = options; this.visible = false; this.destroyed = false;
            const contents = this.webContents = new EventEmitter(); contents.mainFrame = { url: 'https://music.youtube.com/' };
            contents.getURL = () => contents.mainFrame.url;
            contents.loadURL = async (url) => { loads.push(url); contents.mainFrame.url = url; };
            contents.setWindowOpenHandler = (handler) => { this.popup = handler; };
            contents.isLoading = () => false; contents.send = (name, value) => sent.push({ name, value });
        }
        isDestroyed() { return this.destroyed; }
        show() { this.visible = true; } hide() { this.visible = false; } focus() {} setTitle() {}
        destroy() { this.destroyed = true; }
    }
    const session = new EventEmitter(); session.setPermissionRequestHandler = (f) => { session.permission = f; }; session.setPermissionCheckHandler = (f) => { session.check = f; };
    const player = new EmbeddedYtm({ electron: { BrowserWindow: Window, session: { fromPartition: (name, options) => { partitions.push({ name, options }); return session; } } } });
    const event = () => ({ sender: player.window.webContents, senderFrame: player.window.webContents.mainFrame });
    return { player, sent, loads, partitions, session, event };
}
test('embedded browser is lazy, persistent and sandboxed; close hides and explicit shutdown destroys', () => {
    const f = fixture(); assert.equal(f.player.window, null);
    f.player.activate(); const w = f.player.window;
    f.player.activate(); assert.equal(f.loads.length, 1);
    assert.deepEqual(f.partitions, [{ name: 'persist:tonfeld-ytm', options: { cache: false } }]);
    assert.equal(w.options.webPreferences.sandbox, true); assert.equal(w.options.webPreferences.contextIsolation, true); assert.equal(w.options.webPreferences.nodeIntegration, false);
    assert.equal(f.session.check(), false);
    let prevented = false; w.emit('close', { preventDefault() { prevented = true; } });
    assert.equal(prevented, true); assert.equal(w.destroyed, false);
    f.player.close(); assert.equal(w.destroyed, true);
});
test('navigation allows music/account flow, rejects arbitrary origins, unsafe protocols and normal video pages', () => {
    for (const url of ['https://music.youtube.com/library', 'https://accounts.google.com/ServiceLogin', 'https://www.youtube.com/signin?action_handle_signin=true']) assert.equal(allowed(url), true, url);
    for (const url of ['file:///private/key', 'javascript:alert(1)', 'http://music.youtube.com/', 'https://music.youtube.com.evil.test/', 'https://music.youtube.com@evil.test/', 'https://x@music.youtube.com/', 'https://music.youtube.com:8443/', 'https://www.youtube.com/watch?v=other']) assert.equal(allowed(url), false, url);
    assert.equal(music('https://accounts.google.com/'), false);
    const f = fixture(); f.player.activate(); let prevented = false;
    f.player.window.webContents.emit('will-navigate', { preventDefault() { prevented = true; } }, 'file:///private/data'); assert.equal(prevented, true);
    assert.deepEqual(f.player.window.popup({ url: 'https://evil.test/' }), { action: 'deny' }); assert.equal(f.loads.length, 1);
});
test('only the internal music main frame can report bounded state and metadata', () => {
    const f = fixture(); f.player.activate(); const tracks = []; f.player.on('track', (t) => tracks.push(t));
    const payload = { type: 'track', title: 'a'.repeat(500), artist: 'Artist' };
    assert.equal(f.player.report({ ...f.event(), sender: {} }, payload), false);
    assert.equal(f.player.report({ ...f.event(), senderFrame: { url: 'https://music.youtube.com/' } }, payload), false);
    assert.equal(f.player.report(f.event(), payload), true); assert.equal(tracks[0].title.length, 300);
    const statuses = []; f.player.on('status', (value) => statuses.push(value));
    f.player.deactivate(); f.player.activate(); assert.equal(statuses.at(-1), 'Connected / internal YT Music');
    assert.equal(f.player.report(f.event(), { type: 'state', playing: true, positionSec: Infinity, durationSec: 20 }), false);
    f.player.window.webContents.mainFrame.url = 'https://accounts.google.com/';
    assert.equal(f.player.report(f.event(), payload), false);
});
test('source deactivation pauses audio and rejects stale recording chunks', () => {
    const f = fixture(); f.player.activate(); f.player.startCapture('a'.repeat(32));
    const value = { type: 'capture', action: 'chunk', session: 'a'.repeat(32), sequence: 0, data: new ArrayBuffer(16) };
    assert.equal(f.player.report(f.event(), value), true); assert.equal(f.player.report(f.event(), value), false);
    assert.equal(f.player.report(f.event(), { ...value, sequence: 1, data: new ArrayBuffer(7) }), false);
    f.player.deactivate(); assert.equal(f.player.command({ cmd: 'playPause' }), false);
    assert.equal(f.player.report(f.event(), { ...value, sequence: 2 }), false);
    assert.ok(f.sent.some((m) => m.name === 'ytm-internal-command' && m.value.cmd === 'pause'));
});
test('OPEN retries after a renderer crash without replacing the persistent session', () => {
    const f = fixture(); f.player.activate();
    f.player.window.webContents.emit('render-process-gone');
    assert.equal(f.player.failed, true); f.player.open(); assert.equal(f.loads.length, 2);
    assert.equal(f.partitions.length, 1);
});
test('full music-page navigation ends capture and rejects PCM from the old session', () => {
    const f = fixture(); f.player.activate(); f.player.startCapture('a'.repeat(32));
    let lost = false; f.player.on('lost', () => { lost = true; });
    f.player.window.webContents.emit('did-navigate', {}, 'https://music.youtube.com/library');
    assert.equal(lost, true); assert.equal(f.player.capture, '');
    assert.equal(f.player.report(f.event(), { type: 'capture', action: 'chunk', session: 'a'.repeat(32), sequence: 0, data: new ArrayBuffer(16) }), false);
});

test('STOP during pending audio-context resume releases capture without a late ready report', async () => {
    const vm = require('node:vm'), fs = require('node:fs');
    const ipc = new EventEmitter(), sent = []; ipc.send = (_name, value) => sent.push(value);
    let resumed, stopped = false, closed = false;
    const stream = { getAudioTracks: () => [{}], getTracks: () => [{ stop() { stopped = true; } }] };
    class Context {
        constructor() { this.sampleRate = 48000; }
        resume() { return new Promise((resolve) => { resumed = resolve; }); }
        async close() { closed = true; }
    }
    const context = vm.createContext({ require: () => ({ ipcRenderer: ipc }), AudioContext: Context,
        document: { querySelector: () => ({ paused: false, captureStream: () => stream }) }, window: { addEventListener() {} } });
    vm.runInContext(fs.readFileSync(require.resolve('../src/main/ytm_preload'), 'utf8'), context);
    const session = 'b'.repeat(32);
    ipc.emit('ytm-internal-command', {}, { cmd: 'record', session });
    ipc.emit('ytm-internal-capture', {}, { session, active: false }); resumed();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(stopped, true); assert.equal(closed, true); assert.equal(sent.length, 0);
});
