// L-08: open only a generated data-only profile; compare retained records and originals.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const WebSocket = require('ws');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const dataFiles = ['local-library-v1.json', 'local-playlists-v1.json', 'radio-library-v1.json', 'radio-places-v1.json', 'studio/library.json'];
let child, exited, socket, root;
const report = { schema: 'tonfeld-profile-preservation/1', result: 'pending', runs: [] };
async function qualify() {
    const bundle = process.env.TONFELD_PRESERVATION_APP;
    const source = process.env.TONFELD_PRESERVATION_SOURCE;
    const baselineFile = process.env.TONFELD_PRESERVATION_BASELINE;
    const version = process.env.TONFELD_PRESERVATION_VERSION || '0.18.2';
    for (const [name, value] of Object.entries({ bundle, source, baselineFile })) assert.ok(value && path.isAbsolute(value), name + ' must be explicit and absolute');
    const binary = await fs.realpath(path.join(bundle, 'Contents/MacOS', path.basename(bundle) === 'TONFELD.app' ? 'TONFELD' : 'TONFELD STUDIO Preview'));
    const baseline = JSON.parse(await fs.readFile(baselineFile, 'utf8'));
    async function originals(label) {
        const rows = [];
        for (const item of baseline) {
            const actual = digest(await fs.readFile(item.path));
            assert.equal(actual, item.sha256, 'Original changed: ' + item.path);
            rows.push({ path: item.path, sha256: actual, unchanged: true });
        }
        return { label, count: rows.length, files: rows };
    }
    report.originalsBefore = await originals('before launch');
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-preservation-'));
    const profile = path.join(root, 'profile');
    await fs.mkdir(path.join(profile, 'studio'), { recursive: true });
    const copied = {};
    for (const name of dataFiles) {
        const raw = await fs.readFile(path.join(source, name));
        copied[name] = JSON.parse(raw);
        await fs.writeFile(path.join(profile, name), raw, { mode: 0o600 });
    }
    const settings = JSON.parse(await fs.readFile(path.join(source, 'settings.json'), 'utf8'));
    delete settings.bridgeAuthToken;
    settings.startAtLogin = false; settings.checkForUpdates = false;
    await fs.writeFile(path.join(profile, 'settings.json'), JSON.stringify(settings), { mode: 0o600 });
    let next = 0;
    const pending = new Map();
    async function evaluate(expression) {
        const id = ++next;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => { pending.delete(id); reject(Error('Inspector timeout')); }, 15000);
            pending.set(id, { resolve, reject, timer });
            socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
        });
    }
    async function wait(fn, label, timeout = 120000) {
        const until = Date.now() + timeout;
        while (Date.now() < until) {
            if (child.exitCode !== null) throw Error('App exited before ' + label);
            try { if (await fn()) return; } catch (error) { if (error.name === 'AssertionError') throw error; }
            await delay(75);
        }
        throw Error('Timed out: ' + label);
    }
    async function request(route, data) {
        const c = JSON.parse(await fs.readFile(path.join(profile, 'studio/connection.json'), 'utf8'));
        const response = await fetch(c.url + route, { method: data ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + c.token }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(120000) });
        const body = await response.json(); assert.ok(response.ok, JSON.stringify(body)); return body;
    }
    async function stored() {
        const lib = JSON.parse(await fs.readFile(path.join(profile, 'studio/library.json'), 'utf8'));
        assert.deepEqual(lib.sessions, copied['studio/library.json'].sessions, 'Every stored session field retained');
        for (const name of dataFiles.filter(n => n !== 'studio/library.json')) assert.deepEqual(JSON.parse(await fs.readFile(path.join(profile, name), 'utf8')), copied[name], name);
    }
    async function start() {
        let inspector = '', output = '';
        child = spawn(binary, ['--inspect=0', '--user-data-dir=' + profile, '--studio'], { env: { ...process.env, INTEGRATION_PORT: '0', BRIDGE_TOKEN: 'isolated-preservation-test', LASTFM_ENABLED: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] });
        exited = once(child, 'exit');
        for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output = (output + data).slice(-20000); inspector ||= /Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/.exec(output)?.[1]; });
        await wait(() => !!inspector, 'private inspector');
        socket = new WebSocket(inspector); await once(socket, 'open');
        socket.on('message', raw => { const m = JSON.parse(raw), p = pending.get(m.id); if (!p) return; pending.delete(m.id); clearTimeout(p.timer); if (m.error || m.result?.exceptionDetails) p.reject(Error('Inspector evaluation failed')); else p.resolve(m.result?.result?.value); });
        await wait(() => evaluate("Boolean(process.mainModule?.exports?.getFileMedia) && process.mainModule.require('electron').app.isReady()"), 'main module ready');
        const identity = await evaluate("(()=>{const e=process.mainModule.require('electron');return {version:e.app.getVersion(),pid:process.pid,profile:e.app.getPath('userData'),executable:process.execPath,argv:process.argv}})()");
        assert.equal(identity.version, version);
        assert.equal(await fs.realpath(identity.profile), await fs.realpath(profile));
        assert.equal(await fs.realpath(identity.executable), binary);
        assert.ok(identity.argv.includes('--user-data-dir=' + profile));
        report.runs.push({ identity, ordinaryQuit: false });
        await wait(async () => (await request('/status')).state.ready, 'STUDIO ready');
    }
    async function quit() {
        await evaluate("setImmediate(()=>process.mainModule.require('electron').app.quit());true");
        socket.close();
        let timer;
        try {
            const [code, signal] = await Promise.race([exited, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Ordinary Quit timed out')), 15000); })]);
            assert.equal(code, 0); assert.equal(signal, null);
            Object.assign(report.runs.at(-1), { ordinaryQuit: true, exitCode: code });
        } finally { clearTimeout(timer); }
    }
    await start();
    const checked = [];
    for (const old of copied['studio/library.json'].sessions) {
        const s = await request('/sessions/select', { id: old.id, expectedRevision: (await request('/status')).state.revision });
        assert.equal(s.sessionId, old.id);
        assert.deepEqual(s.notes.map(({ stale, ...note }) => note), old.notes.map(({ stale, ...note }) => note));
        await stored(); checked.push({ id: old.id, notes: old.notes.length, allStoredFieldsEqual: true });
    }
    await quit(); await stored();
    await start(); await stored();
    const restored = (await request('/status')).state;
    assert.equal(restored.sessionId, checked.at(-1).id);
    await quit(); await stored();
    report.originalsAfter = await originals('after both ordinary Quits');
    Object.assign(report, { result: 'pass', checkedAt: new Date().toISOString(), candidate: version, root, sessions: checked.length, notes: checked.reduce((n, r) => n + r.notes, 0), checked, wholeStoredSessionRecords: 'deepEqual including source/versions/binding/history/comparison/pins', collectionsAndQueues: 'deepEqual', cookiesAndPartitions: 'not copied', sourceProfile: source, authentication: 'source bridge token removed from copy; new test token generated', historicalUnknown: 'not reconstructed; previous out-of-inventory development profile remains outside this verified inventory' });
}
qualify().catch(error => { report.result = 'fail'; report.error = error.message; process.exitCode = 1; }).finally(async () => {
    if (socket?.readyState === WebSocket.OPEN) socket.close();
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await exited; }
    const output = process.env.TONFELD_PRESERVATION_RESULT || path.resolve(__dirname, '../../.tmp/profile-preservation/qualification.json');
    await fs.mkdir(path.dirname(output), { recursive: true }); await fs.writeFile(output, JSON.stringify(report, null, 2));
    console.log('PROFILE_PRESERVATION', report.result.toUpperCase(), report.sessions || 0, 'sessions;', report.notes || 0, 'notes;', report.error || 'originals unchanged');
});
