// Real read-only source qualification; every project/profile/output is disposable.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { StudioWorkspace } = require('../src/studio/workspace');
const { run, inspectMedia } = require('../src/studio-prototype/media');
const { digest } = require('../src/studio-prototype/session');
const { cli, python, framewright } = require('../src/studio/framewright');
const root = path.resolve(__dirname, '../../.tmp/studio-inspection');
const sourcesRoot = process.env.TONFELD_INSPECTION_FIXTURES;
if (!sourcesRoot) throw Error('Set TONFELD_INSPECTION_FIXTURES to the test fixture folder with sources.json');
const report = { schema: 'tonfeld-inspection-qualification/1', startedAt: new Date().toISOString(), result: 'pending', checks: {}, packs: [], coverage: 'sampled-frames', continuousViewing: false, audioObserved: false };
let w;
async function exportTimes(timesSec) {
    const accepted = w.beginInspection({ expectedRevision: w.revision, expectedMaterialRevision: w.material.revision, timesSec });
    const job = await w.waitForJob(accepted.jobId);
    assert.equal(job.phase, 'complete', JSON.stringify(job.error));
    await w.verifyInspectionJob(); return job;
}
async function pixels(file, frameIndex) {
    const args = ['-v', 'error', '-nostdin', '-i', file, '-map', '0:v:0'];
    if (frameIndex !== undefined) args.push('-vf', 'select=eq(n\\,' + frameIndex + ')', '-frames:v', '1');
    return (await run('ffmpeg', [...args, '-pix_fmt', 'rgb24', '-f', 'hash', '-hash', 'sha256', '-'])).trim();
}
(async () => {
    await fs.mkdir(root, { recursive: true });
    const directory = await fs.mkdtemp(path.join(root, 'run-'));
    report.directory = directory;
    const project = path.join(directory, 'project.json');
    const fw = (...args) => run(python, [cli, ...args]);
    await fw('create', project, '--goal', 'FW-LOCAL-3 disposable developer qualification', '--note', 'No production or acceptance mutation');
    const sources = JSON.parse(await fs.readFile(path.join(sourcesRoot,'sources.json'),'utf8'));
    for (const [id, relative, sha] of sources) {
        const file = path.join(sourcesRoot, relative); assert.equal(await digest(file), sha);
        await fw('asset', project, id, '--kind', 'video-export'); await fw('retain', project, id, file);
    }
    const options = { directory: path.join(directory, 'profile'), render: async (r) => ({ actualTime: r.frame.time }) };
    w = await StudioWorkspace.load(options); await w.bindFramewright(project);
    let last;
    for (const [id, relative, sha] of sources) {
        await w.importFramewright({ subject: 'output:' + id, expectedRevision: w.revision });
        const times = id === 'portrait' ? [0, 0.1, 0.5, 1, 2] : [0, 30, 60, 112.7, 113, 113.5, 114, 114.5, 115, 115.5, 116];
        const job = await exportTimes(times), manifest = job.receipt;
        assert.equal(manifest.source.sha256, sha);
        const unique = [...new Map(manifest.requests.map((r) => [r.frameIndex, r])).values()];
        for (const row of unique) assert.equal(await pixels(path.join(job.directory, row.file)), await pixels(path.join(sourcesRoot, relative), row.frameIndex), id + ' frame ' + row.frameIndex);
        const first = await w.exchangeInspection({ expectedRevision: w.revision });
        const before = await fs.readFile(project, 'utf8');
        assert.equal((await w.exchangeInspection({ expectedRevision: w.revision })).unchanged, true);
        assert.equal(await fs.readFile(project, 'utf8'), before);
        const again = await exportTimes(times); assert.equal(again.directory, job.directory); assert.equal(again.manifestSha256, job.manifestSha256); assert.equal(again.metrics.reused, true);
        report.packs.push({ id, source: manifest.source, manifest: path.join(job.directory, 'manifest.json'), manifestSha256: job.manifestSha256, metrics: job.metrics, pixelComparisons: unique.length, artifactCount: first.artifactIds.length });
        last = job;
    }
    report.checks.realSourcesExactPng = true;
    // Ordinary close/reload retains inspection + notes and repeat identity.
    await w.addNote({ text: 'Qualification note; not a creative decision', expectedRevision: w.revision });
    const note = w.record.notes[0]; await w.close(); w = await StudioWorkspace.load(options); await w.restore();
    assert.equal(w.record.notes[0].id, note.id); assert.equal(w.record.job.manifestSha256, last.manifestSha256);
    assert.equal((await w.exchangeInspection({ expectedRevision: w.revision })).unchanged, true);
    report.checks.restoreAndExchange = true;
    // Exactly 48 requests, duplicate PNG reuse, three sheets, preserved request order.
    const full = await exportTimes(Array.from({ length: 48 }, (_, i) => (i % 8) * 0.1));
    assert.equal(full.receipt.requests.length, 48); assert.equal(full.receipt.files.filter((f) => f.role.startsWith('sheet-')).length, 3);
    assert.ok(full.receipt.files.filter((f) => f.role.startsWith('frame-')).length < 48);
    report.checks.max48AndDuplicates = true;
    for (const timesSec of [[], [w.material.duration], [-1], [1, null], Array(49).fill(0)]) assert.throws(() => w.beginInspection({ timesSec, expectedRevision: w.revision, expectedMaterialRevision: w.material.revision }), { code: 'INVALID_INSPECTION_TIMES' });
    assert.throws(() => w.beginInspection({ timesSec: [0], expectedRevision: w.revision - 1, expectedMaterialRevision: w.material.revision }), { code: 'SESSION_CONFLICT' });
    assert.throws(() => w.beginInspection({ timesSec: [0], expectedRevision: w.revision, expectedMaterialRevision: '0'.repeat(64) }), { code: 'SOURCE_CHANGED' });
    await assert.rejects(w.open(path.join(sourcesRoot, sources[0][1]), { expectedRevision: w.revision }), { code: 'OUTSIDE_ROOT' });
    const accepted = w.beginInspection({ timesSec: [0.023], expectedRevision: w.revision, expectedMaterialRevision: w.material.revision });
    w.cancel(accepted.jobId); assert.equal((await w.waitForJob(accepted.jobId)).phase, 'cancelled');
    await exportTimes([0.023]); report.checks.validationCancelThenSuccess = true;
    // Byte/symlink/traversal refusal, no partial FW mutation.
    const good = w.record.job, manifestFile = path.join(good.directory, 'manifest.json');
    const before = await fs.readFile(project, 'utf8'), raw = await fs.readFile(manifestFile), manifest = JSON.parse(raw);
    const image = path.join(good.directory, manifest.files[0].path), backup = image + '.original';
    await fs.rename(image, backup); await fs.symlink(backup, image);
    await assert.rejects(w.exchangeInspection({ expectedRevision: w.revision }));
    await assert.rejects(framewright('exchange', project, 'output:portrait', manifestFile));
    assert.equal(await fs.readFile(project, 'utf8'), before);
    await fs.unlink(image); await fs.rename(backup, image);
    manifest.files[0].path = '../outside.png'; await fs.writeFile(manifestFile, JSON.stringify(manifest));
    await assert.rejects(framewright('exchange', project, 'output:portrait', manifestFile));
    assert.equal(await fs.readFile(project, 'utf8'), before); await fs.writeFile(manifestFile, raw);
    await fs.appendFile(image, 'changed'); await assert.rejects(w.exchangeInspection({ expectedRevision: w.revision }));
    assert.equal(await fs.readFile(project, 'utf8'), before);
    report.checks.outputTamperSymlinkTraversalAtomicRefusal = true;
    await w.close(); w = null;
    // VFR with numbered original PNGs and a verified nonzero origin, no nominal-FPS inference.
    const fixture = path.join(directory, 'vfr'); await fs.mkdir(fixture);
    await run('/opt/homebrew/bin/python3', ['-c', `from PIL import Image,ImageDraw,ImageFont\nfrom pathlib import Path\nroot=Path(${JSON.stringify(fixture)})\nfor i in range(6):\n im=Image.new('RGB',(320,180),(i*37,35,90));ImageDraw.Draw(im).text((80,45),str(i),font=ImageFont.load_default(size=80),fill='white');im.save(root/f'{i:02}.png')`]);
    const file = path.join(fixture, 'numbered-origin.mp4');
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-n', '-framerate', '1000', '-i', path.join(fixture, '%02d.png'), '-vf', "setpts='if(eq(N,0),0,if(eq(N,1),100,if(eq(N,2),350,if(eq(N,3),700,if(eq(N,4),800,1100)))))'", '-enc_time_base', '1:1000', '-fps_mode', 'vfr', '-c:v', 'libx264', '-threads', '2', '-output_ts_offset', '2', file]);
    const media = await inspectMedia(file); assert.ok(media.origin > 1.9); assert.deepEqual(media.frames.map((f) => Number(f.time.toFixed(3))), [0, 0.1, 0.35, 0.7, 0.8, 1.1]);
    const fixtureOptions = { directory: path.join(directory, 'fixture-profile'), root: fixture, render: options.render };
    w = await StudioWorkspace.load(fixtureOptions); await w.open(file);
    const times = [0, 0.099, 0.1, 0.349, 0.35, 0.799, media.duration - 0.00001, 0.1];
    const job = await exportTimes(times); assert.deepEqual(job.receipt.requests.map((r) => r.frameIndex), [0, 0, 1, 1, 2, 3, 5, 1]);
    for (const row of job.receipt.requests) assert.equal(await pixels(path.join(job.directory, row.file)), await pixels(file, row.frameIndex));
    report.vfr = { file, sourceSha256: await digest(file), origin: media.origin, frames: media.frames, times, manifest: path.join(job.directory, 'manifest.json') };
    report.checks.vfrContainingNonzeroOriginLastFrame = true;
    const tamper = path.join(fixture, 'tamper-copy.mp4'); await fs.copyFile(file, tamper); await w.open(tamper);
    await fs.appendFile(tamper, 'changed-copy');
    const failed = w.beginInspection({ timesSec: [0], expectedRevision: w.revision, expectedMaterialRevision: w.material.revision });
    assert.equal((await w.waitForJob(failed.jobId)).phase, 'failed');
    assert.equal(w.job.error.code, 'SOURCE_CHANGED'); report.checks.changedSourceCopy = true;
    await fs.copyFile(file, tamper); await w.open(tamper);
    const validate = w.engine.validateSource.bind(w.engine); let validations = 0;
    w.engine.validateSource = async (full) => { if (++validations === 2) await fs.rename(tamper, tamper + '.offline'); return validate(full); };
    const missing = w.beginInspection({ timesSec: [0.35], expectedRevision: w.revision, expectedMaterialRevision: w.material.revision });
    assert.equal((await w.waitForJob(missing.jobId)).phase, 'failed');
    assert.equal(w.job.error.code, 'SOURCE_UNAVAILABLE'); assert.equal(w.job.directory, undefined);
    await fs.rename(tamper + '.offline', tamper); report.checks.sourceLostBeforePromotion = true;
    for (const [, relative, sha] of sources) assert.equal(await digest(path.join(sourcesRoot, relative)), sha);
    const data = JSON.parse(await fs.readFile(project, 'utf8'));
    assert.equal(data.journal.length, 3); assert.ok(data.journal.every((r) => r.kind === 'technical' && r.result === 'pending'));
    report.checks.mastersUnchangedNoCreativeListeningAcceptance = true;
    report.result = 'pass';
})().catch((error) => { report.result = 'fail'; report.error = error.stack; process.exitCode = 1; console.error(error); }).finally(async () => {
    await w?.close(); report.finishedAt = new Date().toISOString();
    await fs.writeFile(path.join(root, 'qualification.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ result: report.result, checks: report.checks, packs: report.packs.map((p) => ({ id: p.id, metrics: p.metrics, pixels: p.pixelComparisons })) }));
});
