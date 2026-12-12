// Launch the actual packaged app, not the development Electron executable.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const bundle = path.resolve(__dirname, '../studio-dist/mac-arm64/TONFELD STUDIO Prototype.app');
const directory = path.resolve(__dirname, '../../.tmp/studio-qualification');
async function qualify() {
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-studio-packaged-'));
    const child = spawn(path.join(bundle, 'Contents/MacOS/TONFELD STUDIO Prototype'),
        ['--profile', profile, '--root', path.join(directory, 'media'), '--output', path.join(directory, 'packaged-exports')],
        { stdio: ['ignore', 'ignore', 'pipe'] });
    const exited = once(child, 'exit');
    let errors = '';
    child.stderr.on('data', (data) => { errors = (errors + data).slice(-4096); });
    let connection;
    try {
        const until = Date.now() + 30000;
        while (Date.now() < until && child.exitCode === null) {
            try { connection = JSON.parse(await fs.readFile(path.join(profile, 'connection.json'), 'utf8')); break; } catch { /* Startup. */ }
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.ok(connection, 'Packaged startup failed: ' + errors);
        const request = async (route, data) => {
            const response = await fetch(connection.url + route, { method: data ? 'POST' : 'GET',
                headers: { Authorization: 'Bearer ' + connection.token }, body: data ? JSON.stringify(data) : undefined });
            return { status: response.status, body: await response.json() };
        };
        const opened = await request('/open', { path: path.join(directory, 'media/vfr.mp4') });
        assert.equal(opened.status, 200, JSON.stringify(opened));
        const seek = await request('/seek', { timeSec: 1.53, expectedRevision: opened.body.revision });
        assert.equal(seek.status, 200, JSON.stringify(seek));
        assert.equal(seek.body.position.mode, 'confirmed-still');
        const accepted = await request('/export', { startSec: 0.1, endSec: 1.53, expectedRevision: seek.body.revision });
        let job;
        const untilExport = Date.now() + 60000;
        while (Date.now() < untilExport) {
            job = (await request('/status')).body.state.job;
            if (['complete', 'failed', 'cancelled'].includes(job?.phase)) break;
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.equal(job.id, accepted.body.jobId);
        assert.equal(job.phase, 'complete', JSON.stringify(job.error));
        await fs.access(path.join(bundle, 'Contents/Resources/licenses/mediabunny-1.66.7/LICENSE'));
        await fs.access(path.join(bundle, 'Contents/Resources/licenses/mediabunny-1.66.7/src/input.ts'));
        await fs.writeFile(path.join(directory, 'packaged-qualification.json'), JSON.stringify({
            result: 'pass', checkedAt: new Date().toISOString(), bundle, position: seek.body.position, receipt: job.receipt,
            checks: ['packaged startup', 'bundled Mediabunny decoding', 'confirmed seek', 'PNG/WAV/MP4 export', 'covered source and license supplied'],
            signature: 'ad-hoc; not notarized', separateProfile: true
        }, null, 2));
        console.log('STUDIO_PACKAGED_MAC PASS');
    } finally {
        if (child.exitCode === null) child.kill('SIGTERM');
        await exited;
        await fs.rm(profile, { recursive: true, force: true });
    }
}
qualify().catch((error) => { console.error(error); process.exitCode = 1; });
