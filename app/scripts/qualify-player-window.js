// Actual packaged-app regression for FW-018-001. Only a disposable profile is opened.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const WebSocket = require('ws');
const bundle = path.resolve(__dirname, '../studio-preview-dist/mac-arm64/TONFELD STUDIO Preview.app');
const media = path.resolve(__dirname, '../../.tmp/media-core');
const output = process.env.TONFELD_WINDOW_RESULT || path.resolve(__dirname, '../../.tmp/player-window/qualification.json');
const matrix = process.argv.includes('--matrix');
const report = { schema: 'tonfeld-player-window/1', result: 'pending', matrix, checks: [], failures: [] };
const pending = new Map();
const pre = "const e=process.mainModule.require('electron'),w=e.BrowserWindow.getAllWindows()[0],m=process.mainModule.exports;";
let child, exited, socket, next = 0, inspector = '', log = '', root;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function evaluate(expression) {
    const id = ++next;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(Error('Inspector timeout')); }, 15000);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
}
async function wait(predicate, label) {
    const until = Date.now() + 30000;
    while (Date.now() < until) {
        if (child.exitCode !== null) throw Error('App exited before ' + label + ': ' + log.slice(-1000));
        if (await predicate()) return;
        await delay(50);
    }
    throw Error('Timed out: ' + label);
}
const state = () => evaluate(`(()=>{${pre}const f=m.getFileMedia();return {version:e.app.getVersion(),pid:process.pid,profile:e.app.getPath('userData'),title:f.player.current?.title,bounds:w.getBounds(),content:w.getContentBounds(),workArea:e.screen.getDisplayMatching(w.getBounds()).workArea,scaleFactor:e.screen.getDisplayMatching(w.getBounds()).scaleFactor,windows:e.BrowserWindow.getAllWindows().length,fullscreen:w.isFullScreen(),frames:m.getNativeMedia()?.frames,playing:f.player.state.playing,position:f.player.state.positionSec}})()`);
async function open(name) {
    await evaluate(`(()=>{${pre}e.app.emit('open-file',{preventDefault(){}},${JSON.stringify(path.join(media, name))});return true})()`);
    await wait(async () => { const s = await state(); return s.title === name && (name.endsWith('.mp3') ? s.bounds.height < 220 : s.bounds.height >= 300 && (name.endsWith('.gif') ? s.position > .05 : s.frames > 0)); }, 'open ' + name);
    await delay(80);
}
function inside(bounds, area) { return bounds.x >= area.x && bounds.y >= area.y && bounds.x + bounds.width <= area.x + area.width && bounds.y + bounds.height <= area.y + area.height; }
async function check(label, run) {
    try { await run(); report.checks.push({ label, result: 'pass' }); }
    catch (error) { report.checks.push({ label, result: 'fail', error: error.message }); report.failures.push(label + ': ' + error.message); }
}
(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-window-'));
    const profile = path.join(root, 'profile'); await fs.mkdir(profile);
    await fs.writeFile(path.join(profile, 'settings.json'), JSON.stringify({ startAtLogin: false, checkForUpdates: false, localVolume: 0 }));
    report.root = root;
    child = spawn(path.join(bundle, 'Contents/MacOS/TONFELD STUDIO Preview'), ['--inspect=0', '--user-data-dir=' + profile, path.join(media, 'audio.mp3')], { env: { ...process.env, INTEGRATION_PORT: '0', BRIDGE_TOKEN: 'window-regression-only', LASTFM_ENABLED: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] });
    exited = once(child, 'exit');
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log = (log + data).slice(-20000); inspector ||= /Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/.exec(log)?.[1]; });
    await wait(() => !!inspector, 'private inspector'); socket = new WebSocket(inspector); await once(socket, 'open');
    socket.on('message', raw => { const m = JSON.parse(raw), entry = pending.get(m.id); if (!entry) return; pending.delete(m.id); clearTimeout(entry.timer); if (m.error || m.result?.exceptionDetails) entry.reject(Error(JSON.stringify(m))); else entry.resolve(m.result?.result?.value); });
    await wait(() => evaluate('Boolean(process.mainModule?.exports?.getFileMedia)'), 'main module ready');
    await wait(async () => evaluate(`(()=>{${pre}return e.app.isReady()&&!!m.getFileMedia()&&!!w&&!w.webContents.isLoading()})()`), 'application ready');
    await wait(async () => (await state()).title === 'audio.mp3', 'audio ready');
    const initial = await state(); report.initial = initial;
    const cases = matrix ? [75, 100, 125, 150].flatMap(scale => ['fw-lower', 'bottom-right', 'top-left', 'top-right', 'bottom-left'].map(corner => ({ scale, corner }))) : [{ scale: 100, corner: 'fw-lower' }];
    report.runs = [];
    for (const item of cases) for (const file of ['h264.mp4', 'animation.gif']) {
        await open('audio.mp3');
        await evaluate(`(()=>{${pre}e.Menu.getApplicationMenu().getMenuItemById('player-size-${item.scale}').click();return true})()`);
        await evaluate(`(()=>{${pre}const b=w.getBounds(),a=e.screen.getDisplayMatching(b).workArea,c=${JSON.stringify(item.corner)};const right=c.endsWith('right'),bottom=c.startsWith('bottom');w.setPosition(c==='fw-lower'?Math.min(a.x+620,a.x+a.width-b.width):right?a.x+a.width-b.width:a.x,c==='fw-lower'?a.y+a.height-321:bottom?a.y+a.height-b.height:a.y);return true})()`);
        const before = await state(); assert.ok(inside(before.bounds, before.workArea), 'Valid compact test precondition');
        await open(file); const video = await state();
        const row = { ...item, file, before, video }; report.runs.push(row);
        await check(item.scale + '/' + item.corner + '/' + file + '/visible', async () => { assert.equal(video.windows, 1); assert.ok(inside(video.bounds, before.workArea), JSON.stringify({ bounds: video.bounds, area: before.workArea, overflowBottom: video.bounds.y + video.bounds.height - before.workArea.y - before.workArea.height })); });
        await open('audio.mp3'); row.after = await state();
        await check(item.scale + '/' + item.corner + '/' + file + '/restore', async () => assert.deepEqual(row.after.bounds, before.bounds));
    }
    if (matrix) {
        await open('h264.mp4');
        await evaluate(`(()=>{${pre}w.setFullScreen(true);return true})()`); await wait(async () => (await state()).fullscreen, 'fullscreen');
        await open('audio.mp3'); await wait(async () => !(await state()).fullscreen && (await state()).bounds.height < 220, 'audio exits fullscreen');
        await check('fullscreen return', async () => { const s = await state(); assert.ok(inside(s.bounds, s.workArea)); });
        await open('h264.mp4');
        // A smaller available work area on this same physical screen; OS settings are untouched.
        await evaluate(`(()=>{${pre}globalThis.originalMatching=e.screen.getDisplayMatching;const area=originalMatching(w.getBounds()).workArea;globalThis.smallArea={x:area.x,y:area.y,width:Math.min(640,area.width),height:Math.min(480,area.height)};e.screen.getDisplayMatching=(...a)=>({...originalMatching(...a),workArea:smallArea});e.screen.emit('display-metrics-changed',{},e.screen.getDisplayMatching(w.getBounds()),['workArea']);return true})()`);
        await delay(150); const small = await state(); report.smallArea = small;
        await check('changed smaller work area', async () => assert.ok(inside(small.bounds, small.workArea), JSON.stringify(small.bounds)));
        await evaluate(`(()=>{${pre}e.screen.getDisplayMatching=originalMatching;e.screen.emit('display-metrics-changed',{},e.screen.getDisplayMatching(w.getBounds()),['workArea']);return true})()`);
        await open('audio.mp3');
        await evaluate(`process.mainModule.exports.openStudio().then(()=>true)`);
        await evaluate(`(()=>{${pre}w.setBounds({width:800,height:560});return true})()`);
        const studio = await state(); report.studio = studio;
        await check('small STUDIO stays in one visible window', async () => { assert.equal(studio.windows, 1); assert.ok(inside(studio.bounds, studio.workArea)); });
        await evaluate(`(async()=>{${pre}const c=e.webContents.getAllWebContents().find(c=>!c.isDestroyed()&&c.getURL().startsWith('tonfeld-studio://'));return c.executeJavaScript('document.getElementById("workspace-select").value="local";document.getElementById("workspace-select").dispatchEvent(new Event("change"));true',true)})()`);
    }
    if (report.failures.length) throw Error(report.failures.join('\n'));
    report.result = 'pass';
})().catch(error => { report.result = 'fail'; report.error = error.stack; console.error(error.message); }).finally(async () => {
    if (socket?.readyState === WebSocket.OPEN) {
        try { await evaluate("setImmediate(()=>process.mainModule.require('electron').app.quit());true"); socket.close(); await Promise.race([exited, delay(15000).then(() => { throw Error('Ordinary Quit timed out'); })]); report.ordinaryQuit = true; }
        catch (error) { report.result = 'fail'; report.quitError = error.message; }
    }
    socket?.terminate(); for (const p of pending.values()) { clearTimeout(p.timer); p.reject(Error('Test finished')); } pending.clear();
    if (child && child.exitCode === null) { child.kill('SIGTERM'); report.forcedTestCleanup = true; report.result = 'fail'; }
    await fs.mkdir(path.dirname(output), { recursive: true }); await fs.writeFile(output, JSON.stringify(report, null, 2));
    console.log('PLAYER_WINDOW ' + report.result.toUpperCase()); process.exitCode = report.result === 'pass' ? 0 : 1;
});
