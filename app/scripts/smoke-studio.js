// Real Electron + WebCodecs + FFmpeg on generated media, in an isolated profile.
const { app } = require('electron');
// Let assertions and evidence finish after the test closes its last window.
app.on('window-all-closed', () => {});
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createFixtures } = require('./studio-fixtures');
const { createPrototype } = require('../src/studio-prototype/main');
const directory = path.resolve(__dirname, '../../.tmp/studio-qualification');
app.setPath('userData', path.join(directory, 'profile'));
app.commandLine.appendSwitch('mute-audio');
let prototype;
const report = { startedAt: new Date().toISOString(), host: { platform: process.platform, arch: process.arch, cpu: os.cpus()[0].model,
    totalMemoryGiB: os.totalmem() / 1024 ** 3, electron: process.versions.electron, chromium: process.versions.chrome },
    cases: [], memorySamplesMiB: [], ownerListening: 'not-performed', audioAnalysis: 'not-performed' };
const deadline = setTimeout(() => { console.error('STUDIO_DESKTOP_SMOKE timed out'); app.exit(1); }, 240000);

async function request(route, data, { authorized = true, origin } = {}) {
    const response = await fetch(prototype.connection.url + route, {
        method: data ? 'POST' : 'GET',
        headers: { ...(authorized ? { Authorization: 'Bearer ' + prototype.connection.token } : {}), ...(origin ? { Origin: origin } : {}) },
        body: data ? JSON.stringify(data) : undefined
    });
    const body = await response.json();
    return { status: response.status, body };
}
async function waitJob(id) {
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
        const { body } = await request('/status');
        const job = body.state.job;
        if (job?.id === id && ['complete', 'failed', 'cancelled'].includes(job.phase)) return job;
        await new Promise((resolve) => setTimeout(resolve, 60));
    }
    throw new Error('Export timed out');
}
function memory() {
    report.memorySamplesMiB.push(app.getAppMetrics().reduce((sum, p) => sum + p.memory.workingSetSize, 0) / 1024);
}
async function waitFor(expression, label) {
    const until = Date.now() + 10000;
    while (Date.now() < until) {
        if (await prototype.window.webContents.executeJavaScript(expression)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Timed out: ' + label + '; ' + await prototype.window.webContents.executeJavaScript(
        'JSON.stringify({status:document.getElementById("status").textContent,videoError:document.getElementById("preview").error?.message,ready:document.getElementById("preview").readyState})'));
}
app.whenReady().then(async () => {
    await fs.mkdir(directory, { recursive: true });
    const root = path.join(directory, 'media');
    const files = await createFixtures(root);
    prototype = await createPrototype({ root, output: path.join(directory, 'exports'), profile: app.getPath('userData'), show: true });
    prototype.window.webContents.on('console-message', (_event, level, message) => { if (level >= 2) console.error('RENDERER:', message); });
    assert.equal((await request('/status', null, { authorized: false })).status, 401);
    assert.equal((await request('/status', null, { origin: 'https://example.com' })).status, 403);
    assert.equal((await request('/open', { path: __filename })).body.error, 'OUTSIDE_ROOT');
    for (const [name, file] of Object.entries(files)) {
        const started = Date.now();
        let response = await request('/open', { path: file });
        assert.equal(response.status, 200, JSON.stringify(response.body));
        let state = response.body;
        for (const index of [1, 29, 30, state.material.frameCount - 1]) {
            response = await request('/seek', { frameIndex: index, expectedRevision: state.revision });
            assert.equal(response.status, 200, JSON.stringify(response.body));
            state = response.body;
            assert.equal(state.position.frameIndex, index);
            assert.equal(state.position.mode, 'confirmed-still');
            assert.ok(Number.isFinite(state.position.decoderTime));
        }
        response = await request('/seek', { timeSec: 1.53, expectedRevision: state.revision });
        assert.equal(response.status, 200, JSON.stringify(response.body));
        state = response.body;
        assert.ok(state.position.actualTime <= 1.53);
        assert.equal((await request('/seek', { frameIndex: 0, expectedRevision: 0 })).body.error, 'SESSION_CONFLICT');
        const { body: accepted } = await request('/export', { startSec: 0, endSec: 2.03, expectedRevision: state.revision });
        assert.ok(accepted.jobId, JSON.stringify(accepted));
        const job = await waitJob(accepted.jobId);
        assert.equal(job.phase, 'complete', JSON.stringify(job.error));
        const canvasPng = await prototype.window.webContents.executeJavaScript('document.getElementById("frame").toDataURL("image/png")');
        await fs.writeFile(path.join(directory, name + '-decoded.png'), Buffer.from(canvasPng.split(',')[1], 'base64'));
        const { run } = require('../src/studio-prototype/media');
        const comparison = path.join(directory, name + '-ssim.txt');
        await run('ffmpeg', ['-v', 'error', '-i', path.join(directory, name + '-decoded.png'), '-i', path.join(job.directory, 'frame.png'),
            '-filter_complex', '[0:v][1:v]ssim=stats_file=' + comparison, '-f', 'null', '-']);
        const ssim = Number(/All:([\d.]+)/.exec(await fs.readFile(comparison, 'utf8'))[1]);
        const rgb = (file) => execFileSync(require('../src/studio-prototype/media').tools.ffmpeg,
            ['-v', 'error', '-i', file, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 8 * 1024 * 1024 });
        const decoded = rgb(path.join(directory, name + '-decoded.png')), exported = rgb(path.join(job.directory, 'frame.png'));
        assert.equal(decoded.length, exported.length);
        let totalError = 0, channelsOver16 = 0;
        for (let i = 0; i < decoded.length; i++) { const delta = Math.abs(decoded[i] - exported[i]); totalError += delta; if (delta > 16) channelsOver16++; }
        const meanChannelError = totalError / decoded.length, largeErrorFraction = channelsOver16 / decoded.length;
        if (name === 'untagged') assert.equal(state.material.video.colorAssessment, 'unknown-preview-color');
        else {
            assert.equal(state.material.video.colorAssessment, 'tagged-sdr');
            assert.ok(meanChannelError <= 3 && largeErrorFraction <= 0.03,
                'WebCodecs/FFmpeg RGB deviation: mean=' + meanChannelError + ', fraction over 16=' + largeErrorFraction);
        }
        memory();
        report.cases.push({ name, dimensions: state.material.video, frames: state.material.frameCount, position: state.position,
            exportDirectory: job.directory, receipt: job.receipt, frameSsim: ssim, meanChannelError, largeErrorFraction,
            colorQualified: name !== 'untagged', elapsedMs: Date.now() - started, result: 'pass' });
        console.log('STUDIO case PASS:', name, 'SSIM', ssim);
    }
    let { body: opened } = await request('/open', { path: files.vfr });
    const cancelled = await request('/export', { startSec: 0, endSec: 3, expectedRevision: opened.revision });
    assert.equal((await request('/seek', { frameIndex: 0, expectedRevision: opened.revision })).body.error, 'BUSY');
    await request('/cancel', { jobId: cancelled.body.jobId });
    assert.equal((await waitJob(cancelled.body.jobId)).phase, 'cancelled');
    const entries = await fs.readdir(path.join(directory, 'exports'));
    assert.ok(!entries.some((name) => name.startsWith('.partial-')));
    const missing = files.vfr + '.disconnected';
    await fs.rename(files.vfr, missing);
    assert.equal((await request('/seek', { frameIndex: 0, expectedRevision: opened.revision })).body.error, 'SOURCE_UNAVAILABLE');
    await fs.rename(missing, files.vfr);
    opened = (await request('/open', { path: files.vfr })).body;
    await fs.appendFile(files.vfr, Buffer.from([0]));
    assert.equal((await request('/seek', { frameIndex: 0, expectedRevision: opened.revision })).body.error, 'SOURCE_CHANGED');
    await fs.truncate(files.vfr, (await fs.stat(files.vfr)).size - 1);
    await request('/open', { path: files.vfr });
    await waitFor('!document.getElementById("play").disabled', 'preview control ready');
    await prototype.window.webContents.executeJavaScript('document.getElementById("play").click()', true);
    await waitFor('document.getElementById("preview").currentTime > 0.1 && !document.getElementById("preview").paused', 'browser video advancing');
    await prototype.window.webContents.executeJavaScript('document.getElementById("pause").click()', true);
    await waitFor('document.getElementById("mode").textContent === "CONFIRMED STILL"', 'pause and exact presentation');
    assert.equal((await request('/status')).body.state.position.mode, 'confirmed-still');
    await fs.writeFile(path.join(directory, 'studio-prototype.png'), (await prototype.window.webContents.capturePage()).toPNG());
    report.checks = { authenticatedLoopback: 'pass', browserOriginsDenied: 'pass', permittedRoots: 'pass', sessionConflicts: 'pass',
        cancelAndPartialCleanup: 'pass', missingDrive: 'pass', changedSource: 'pass', browserPreview: 'pass', nativeFramePresentation: 'pass' };
    report.sampledElectronWorkingSetMaxMiB = Math.max(...report.memorySamplesMiB);
    const active = await request('/export', { startSec: 0, endSec: 3, expectedRevision: prototype.session.revision });
    assert.ok(active.body.jobId);
    await prototype.close();
    assert.ok(prototype.window.isDestroyed());
    assert.equal((await prototype.session.waitForJob(active.body.jobId)).phase, 'cancelled');
    report.checks.closeCancelsLiveStandaloneExport = 'pass';
    report.result = 'pass';
}).catch((error) => { report.result = 'fail'; report.error = error.stack; console.error(error); }).finally(async () => {
    clearTimeout(deadline);
    report.finishedAt = new Date().toISOString();
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'qualification.json'), JSON.stringify(report, null, 2));
    await prototype?.close();
    console.log('STUDIO_DESKTOP_SMOKE ' + report.result.toUpperCase());
    app.exit(report.result === 'pass' ? 0 : 1);
});
