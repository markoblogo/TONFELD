// Actual integrated .app across a process restart. Only generated media/private projects.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const WebSocket = require('ws');
const { run } = require('../src/studio-prototype/media');
const { cli, python } = require('../src/studio/framewright');
const bundle = process.env.TONFELD_QUALIFICATION_APP ? path.resolve(process.env.TONFELD_QUALIFICATION_APP) : path.resolve(__dirname, '../studio-preview-dist/mac-arm64/TONFELD STUDIO Preview 0.20.0.app');
const executable = path.join(bundle, 'Contents/MacOS', path.basename(bundle, '.app'));
const directory = process.env.TONFELD_STUDIO_QUALIFICATION_DIR || path.resolve(__dirname, '../../.tmp/studio-preview-qualification');
let child, exited, inspector, errors = '';
const starts = [];
const inspectionOnly = process.argv.includes('--inspection-only');

async function qualify() {
    await fs.mkdir(directory, { recursive: true });
    const root = await fs.mkdtemp(path.join(directory, 'run-'));
    const profile = path.join(root, 'profile'), media = path.join(root, 'media');
    await fs.mkdir(profile); await fs.mkdir(media);
    await fs.writeFile(path.join(profile, 'settings.json'), JSON.stringify({ startAtLogin: false, checkForUpdates: false }));
    const source = path.join(media, 'film.mp4'), project = path.join(root, 'project.json');
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=32',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', '-g', '90', '-bf', '2',
        '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709', source]);
    await run(python, [cli, 'create', project, '--goal', 'Packaged STUDIO process recovery', '--note', 'Disposable qualification']);
    await run(python, [cli, 'asset', project, 'film', '--kind', 'video-export']);
    await run(python, [cli, 'retain', project, 'film', source]);
    async function connection() { return JSON.parse(await fs.readFile(path.join(profile, 'studio/connection.json'), 'utf8')); }
    async function request(route, data) {
        const c = await connection();
        const response = await fetch(c.url + route, { method: data ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + c.token },
            body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(120000) });
        const body = await response.json(); assert.ok(response.status < 400, JSON.stringify(body)); return body;
    }
    async function waitFor(predicate, label) {
        const until = Date.now() + 45000;
        while (Date.now() < until) {
            try { if (await predicate()) return; } catch { /* Startup/recovery. */ }
            if (child.exitCode !== null) throw new Error('Packaged app exited: ' + errors);
            await new Promise((resolve) => setTimeout(resolve, 75));
        }
        throw new Error('Timed out: ' + label + '; ' + errors);
    }
    async function start() {
        const startedAt = new Date().toISOString(), clock = performance.now();
        errors = ''; inspector = null;
        child = spawn(executable,
            ['--inspect=0', '--user-data-dir=' + profile, '--studio', '--framewright-project', project],
            { env: { ...process.env, TONFELD_STUDIO_ROOT: media, INTEGRATION_PORT: '24978', BRIDGE_TOKEN: 'isolated-packaged-studio',
                LASTFM_ENABLED: 'false', ELECTRON_ENABLE_LOGGING: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
        exited = once(child, 'exit');
        for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => {
            errors = (errors + data).slice(-8192);
            inspector ||= /Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/.exec(errors)?.[1];
        });
        await waitFor(async () => (await request('/status')).state.ready, 'packaged STUDIO ready');
        starts.push({ startedAt, readyAt: new Date().toISOString(), elapsedMs: performance.now() - clock });
    }
    // Invoke the unmodified application's ordinary Quit path, not a process signal.
    // Inspector is an ephemeral loopback-only test launch option, never packaged configuration.
    async function quit() {
        await waitFor(() => !!inspector, 'test inspector');
        const socket = new WebSocket(inspector);
        await new Promise((resolve, reject) => {
            const timer = setTimeout(() => { socket.terminate(); reject(new Error('Quit command timed out')); }, 10000);
            socket.once('error', (error) => { clearTimeout(timer); reject(error); });
            socket.once('open', () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
                expression: "setImmediate(() => process.mainModule.require('electron').app.quit()); true"
            } })));
            socket.on('message', (raw) => {
                const message = JSON.parse(raw);
                if (message.id !== 1) return;
                clearTimeout(timer);
                if (message.error || message.result?.exceptionDetails) reject(new Error(JSON.stringify(message)));
                else resolve();
            });
        });
        const disconnected = once(socket, 'close'); socket.close(); await disconnected;
        let timer;
        try {
            const [code, signal] = await Promise.race([exited, new Promise((_resolve, reject) => {
                timer = setTimeout(() => reject(new Error('Ordinary Quit did not exit: ' + errors)), 15000);
            })]);
            assert.equal(code, 0); assert.equal(signal, null);
        } finally { clearTimeout(timer); }
    }
    async function stop() {
        if (!child || child.exitCode !== null) return;
        child.kill('SIGKILL'); await exited;
    }
    try {
        await start();
        let s = await request('/framewright/import', { subject: 'output:film', expectedRevision: (await request('/status')).state.revision });
        s = await request('/seek', { timeSec: 1.53, expectedRevision: s.revision });
        s = await request('/notes/add', { text: 'Retained across process restart', category: 'picture', expectedRevision: s.revision });
        s = await request('/range', { startSec: 0.8, endSec: 2.03, expectedRevision: s.revision });
        const firstId = s.sessionId, noteId = s.notes[0].id;
        const accepted = await request('/export', { expectedRevision: s.revision });
        await waitFor(async () => ['complete', 'failed'].includes((await request('/status')).state.job?.phase), 'packaged export');
        s = (await request('/status')).state;
        assert.equal(s.job.id, accepted.jobId); assert.equal(s.job.phase, 'complete', JSON.stringify(s.job.error));
        const exchange = await request('/framewright/export', { expectedRevision: s.revision });
        assert.equal(exchange.artifactIds.length, 5);
        await quit();
        await start();
        s = (await request('/status')).state;
        assert.equal(s.sessionId, firstId); assert.equal(s.notes[0].id, noteId);
        assert.equal(s.position.mode, 'confirmed-still');
        assert.deepEqual(s.range, { startSec: 0.8, endSec: 2.03 });
        assert.equal(s.binding.subject, 'output:film'); assert.equal(s.job.phase, 'complete');
        const retry = await request('/framewright/export', { expectedRevision: s.revision });
        assert.equal(retry.unchanged, true);
        let interrupted = { jobId: null };
        if (!inspectionOnly) {
        interrupted = await request('/export', { startSec: 0, endSec: 29, expectedRevision: s.revision });
        await waitFor(async () => ['frame', 'audio', 'video'].includes((await request('/status')).state.job?.phase), 'in-flight export');
        await stop();
        await start();
        s = (await request('/status')).state;
        assert.equal(s.job.id, interrupted.jobId); assert.equal(s.job.phase, 'interrupted');
        assert.equal(s.job.directory, undefined);
        assert.equal(s.notes[0].id, noteId);
        await quit();
        await start();
        s = (await request('/status')).state;
        assert.equal(s.job.id, interrupted.jobId); assert.equal(s.job.phase, 'interrupted');
        assert.equal(s.sessionId, firstId); assert.equal(s.notes[0].id, noteId);
        assert.equal(s.position.mode, 'confirmed-still'); assert.equal(s.binding.subject, 'output:film');
        await quit();
        await start();
        s = (await request('/status')).state;
        const cancelled = await request('/export', { startSec: 0, endSec: 29, expectedRevision: s.revision });
        await request('/cancel', { jobId: cancelled.jobId });
        await waitFor(async () => (await request('/status')).state.job?.phase === 'cancelled', 'cancelled export');
        await quit();
        await start();
        s = (await request('/status')).state;
        assert.equal(s.job.phase, 'cancelled'); assert.equal(s.notes[0].id, noteId);
        await request('/export', { startSec: 0.8, endSec: 2.03, expectedRevision: s.revision });
        await waitFor(async () => ['complete', 'failed'].includes((await request('/status')).state.job?.phase), 'successful export after recovery');
        s = (await request('/status')).state;
        assert.equal(s.job.phase, 'complete', JSON.stringify(s.job.error));
        assert.equal(s.job.receipt.materialRevision, s.material.revision);
        const recoveredExchange = await request('/framewright/export', { expectedRevision: s.revision });
        assert.equal(recoveredExchange.artifactIds.length, 5);
        const beforeRetry = await fs.readFile(project, 'utf8');
        assert.equal((await request('/framewright/export', { expectedRevision: s.revision })).unchanged, true);
        assert.equal(await fs.readFile(project, 'utf8'), beforeRetry);
        const outputDirectory = s.job.directory;
        await quit();
        await fs.unlink(path.join(outputDirectory, 'frame.png')); // Generated output only.
        await start();
        s = (await request('/status')).state;
        assert.equal(s.job.phase, 'unavailable'); assert.equal(s.notes[0].id, noteId);
        await quit();
        await start();
        s = (await request('/status')).state;
        assert.equal(s.job.phase, 'unavailable'); assert.equal(s.binding.subject, 'output:film');
        await quit();
        } else { await quit(); }
        const sourceB = path.join(media, 'film-b.mp4');
        await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', source, '-vf', 'fps=24', '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2',
            '-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709', sourceB]);
        await run(python, [cli, 'asset', project, 'film-b', '--kind', 'video-export']);
        await run(python, [cli, 'retain', project, 'film-b', sourceB]);
        await start();
        s = await request('/comparison/create', { aSubject: 'output:film', bSubject: 'output:film-b', expectedRevision: (await request('/status')).state.revision });
        s = await request('/comparison/mapping', { mode: 'same-edit', offsetSec: 0.25, expectedRevision: s.revision });
        s = await request('/comparison/note', { id: noteId, expectedRevision: s.revision });
        assert.equal(s.comparison.activeSide, 'B'); assert.equal(s.position.frameIndex, 42);
        s = await request('/comparison/verify', { noteId, actor: 'Packaged qualification', result: 'unclear', comment: 'Generated fixture, no creative acceptance', expectedRevision: s.revision });
        const checkId = s.comparison.verifications[0].id, pairId = s.comparison.id;
        assert.equal(s.comparison.verifications[0].frames.A.frameIndex, 45);
        const abExchange = await request('/framewright/export', { expectedRevision: s.revision });
        assert.equal(abExchange.artifactIds.length, 4);
        const abPacket = JSON.parse(await fs.readFile(abExchange.packetPath, 'utf8'));
        assert.equal(abPacket.schema, 'tonfeld-review/2');
        await quit(); await start();
        s = (await request('/status')).state;
        assert.equal(s.comparison.id, pairId); assert.equal(s.comparison.activeSide, 'B');
        assert.equal(s.comparison.verifications[0].id, checkId); assert.equal(s.notes[0].id, noteId);
        assert.equal(s.position.frameIndex, 42); assert.equal(s.position.mode, 'confirmed-still');
        const beforeABRetry = await fs.readFile(project, 'utf8');
        assert.equal((await request('/framewright/export', { expectedRevision: s.revision })).unchanged, true);
        assert.equal(await fs.readFile(project, 'utf8'), beforeABRetry);
        const inspection = await require('./studio-inspection-scenario')({ request, waitFor, start, quit, stop });
        await quit();
        await fs.access(path.join(bundle, 'Contents/Resources/app.asar.unpacked/src/studio/framewright_bridge.py'));
        const checkpoint = JSON.parse(await fs.readFile(project, 'utf8'));
        assert.equal(checkpoint.journal.length, inspectionOnly ? 3 : 4, 'v1 export(s), one v2 check and one inspection, no duplicate retries');
        assert.ok(checkpoint.journal.every((entry) => entry.kind === 'technical' && entry.result === 'pending'));
        await fs.writeFile(path.join(directory, 'qualification.json'), JSON.stringify({
            result: 'pass', checkedAt: new Date().toISOString(), signature: 'ad-hoc; not notarized',
            checks: inspectionOnly ? ['actual integrated app startup', 'exact range export + review/1', 'ordinary Quit/restart + note/source restore',
                'A/B with offset and independent FPS', 'review/2 exchange + repeat after restart', 'inspection lifecycle/exchange (see inspection)'] : ['actual integrated app startup', 'bundled Mediabunny decode', 'unpacked Python Framewright adapter',
                'five-artifact source-pinned exchange', 'process-restart restore', 'idempotent exchange after restart',
                'interrupted export recovery', 'dead-writer lock recovery', 'notes preserved',
                'ordinary Quit exits after complete/interrupted/cancelled/unavailable',
                'repeated normal restart after interrupted', 'successful export/exchange after recovery', 'A/B across FPS with offset', 'real A/B evidence capture',
                'review/2 exchange and deduplication after restart', 'persisted pair/side/decision and ordinary Quit'],
            starts, inspection, sessionId: firstId, noteId, resumedFrame: s.position, interruptedJob: interrupted.jobId,
            ownerProfile: 'not-accessed', project: 'generated private fixture', observation: 'technical/pending'
        }, null, 2));
        console.log('STUDIO_PREVIEW_PACKAGED PASS');
    } finally { await stop(); }
}
qualify().catch(async (error) => { console.error(error); process.exitCode = 1; });
