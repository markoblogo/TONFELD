const { app } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createPrototype } = require('../src/studio-prototype/main');
const { run } = require('../src/studio-prototype/media');
const directory = path.resolve(__dirname, '../../.tmp/studio-long');
app.setPath('userData', path.join(directory, 'profile'));
app.commandLine.appendSwitch('mute-audio');
let prototype;
const report = { sourceDurationSec: 1200, sourceDimensions: '320x180', result: 'pending' };
const timer = setTimeout(() => { console.error('Long-source qualification timed out'); app.exit(1); }, 180000);
app.whenReady().then(async () => {
    const root = path.join(directory, 'media');
    await fs.mkdir(root, { recursive: true });
    const file = path.join(root, 'twenty-minutes.mp4');
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=1200',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', '-g', '90', '-bf', '2',
        '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709', '-colorspace', 'bt709', file]);
    prototype = await createPrototype({ root, output: path.join(directory, 'exports'), profile: app.getPath('userData'), show: true });
    const request = async (route, data) => {
        const response = await fetch(prototype.connection.url + route, { method: data ? 'POST' : 'GET',
            headers: { Authorization: 'Bearer ' + prototype.connection.token }, body: data ? JSON.stringify(data) : undefined });
        return { status: response.status, body: await response.json() };
    };
    const started = Date.now();
    const { body: opened, status } = await request('/open', { path: file });
    assert.equal(status, 200, JSON.stringify(opened));
    assert.equal(opened.material.frameCount, 36000);
    report.openMs = Date.now() - started;
    const results = await Promise.all([100, 200, 300].map((frameIndex) => request('/seek', { frameIndex, expectedRevision: opened.revision })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
    let state = (await request('/status')).body.state;
    const seekStarted = Date.now();
    const last = await request('/seek', { frameIndex: 35999, expectedRevision: state.revision });
    assert.equal(last.status, 200, JSON.stringify(last));
    assert.ok(Math.abs(last.body.position.actualTime - 35999 / 30) < 1e-6);
    report.lastFrameSeekMs = Date.now() - seekStarted;
    report.position = last.body.position;
    report.sampledElectronWorkingSetMiB = app.getAppMetrics().reduce((sum, p) => sum + p.memory.workingSetSize, 0) / 1024;
    state = last.body;
    const { body: job } = await request('/export', { startSec: 1198.03, endSec: 1199.1, expectedRevision: state.revision });
    assert.ok(job.jobId);
    const result = await prototype.session.waitForJob(job.jobId);
    assert.equal(result.phase, 'complete', JSON.stringify(result.error));
    report.receipt = result.receipt;
    report.exportDirectory = result.directory;
    report.result = 'pass';
}).catch((error) => { report.result = 'fail'; report.error = error.stack; console.error(error); }).finally(async () => {
    clearTimeout(timer);
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'qualification.json'), JSON.stringify(report, null, 2));
    await prototype?.close();
    console.log('STUDIO_LONG_SOURCE ' + report.result.toUpperCase());
    app.exit(report.result === 'pass' ? 0 : 1);
});
