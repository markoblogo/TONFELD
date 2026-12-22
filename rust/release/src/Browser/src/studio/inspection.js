const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { failure, digest } = require('../studio-prototype/session');
const { run, probe } = require('../studio-prototype/media');

const SCHEMA = 'tonfeld-inspection/1';
function selection(material, times, subject) {
    if (!Array.isArray(times) || times.length < 1 || times.length > 48 ||
        times.some((t) => !Number.isFinite(t) || t < Math.max(0, material.frames[0].time) || t >= material.duration)) throw failure('INVALID_INSPECTION_TIMES');
    const timesSec = times.map((t) => Object.is(t, -0) ? 0 : t);
    const id = createHash('sha256').update(JSON.stringify({ schema: SCHEMA, materialId: material.id,
        sha256: material.revision, subject: subject || null, timesSec })).digest('hex');
    const requests = timesSec.map((requestedTimeSec, requestIndex) => {
        // Same containing-frame tolerance as the qualified exact-still operation.
        const frame = material.frames.findLast((f) => f.time <= requestedTimeSec + 1e-9);
        return { requestIndex, subject: subject || null, materialRevision: material.revision, requestedTimeSec, frameIndex: frame.index, sourcePts: frame.pts,
            timeBase: material.video.timeBase, normalizedTimeSec: frame.time,
            file: 'frame-' + String(frame.index).padStart(6, '0') + '.png',
            sheet: 'sheet-' + String(Math.floor(requestIndex / 16) + 1).padStart(2, '0') + '.png', cell: requestIndex % 16 };
    });
    return { id, timesSec, requests };
}
async function regular(root, name) {
    if (!/^(frame-\d{6}|sheet-0[1-3])\.png$/.test(name) && name !== 'manifest.json') throw failure('INVALID_OUTPUT');
    const file = path.join(root, name);
    const stat = await fs.lstat(file);
    if (!stat.isFile() || await fs.realpath(file) !== file) throw failure('INVALID_OUTPUT', 'Symlinked inspection output refused.');
    return file;
}
async function verifyInspection(directory, expected) {
    if (await fs.realpath(directory) !== directory || !(await fs.lstat(directory)).isDirectory()) throw failure('INVALID_OUTPUT');
    const manifestFile = await regular(directory, 'manifest.json');
    if ((await fs.stat(manifestFile)).size > 1024 * 1024) throw failure('INVALID_OUTPUT');
    const raw = await fs.readFile(manifestFile, 'utf8'), manifest = JSON.parse(raw);
    if (JSON.stringify(manifest) !== JSON.stringify(expected) || manifest.schema !== SCHEMA ||
        manifest.coverage !== 'sampled-frames' || manifest.continuousViewing !== false || manifest.audioObserved !== false ||
        !Array.isArray(manifest.files) || manifest.files.length > 51) throw failure('OUTPUT_CHANGED');
    for (const row of manifest.files) {
        const file = await regular(directory, row.path);
        if (row.role + '.png' !== row.path || await digest(file) !== row.sha256 || (await fs.stat(file)).size !== row.bytes) throw failure('OUTPUT_CHANGED');
    }
    return { manifest, manifestSha256: await digest(manifestFile) };
}
async function exportInspection(session, job, request, subject, { inputArgs = [], checkpoint } = {}) {
    const material = session.material, start = performance.now(), signal = job.controller.signal;
    const active = () => { if (signal.aborted) throw failure('CANCELLED'); };
    await session.validateSource(true, signal); active();
    await fs.mkdir(session.output, { recursive: true, mode: 0o700 });
    const outputRoot = await fs.realpath(session.output);
    const destination = path.join(outputRoot, 'inspection-' + request.id);
    try {
        const raw = await fs.readFile(await regular(destination, 'manifest.json'), 'utf8');
        const cached = JSON.parse(raw);
        const source = cached.source;
        if (cached.inspectionId !== request.id || source.sha256 !== material.revision || source.materialId !== material.id ||
            source.subject !== (subject || null) || source.file !== material.file || source.origin !== material.origin ||
            JSON.stringify(cached.timesSec) !== JSON.stringify(request.timesSec) || JSON.stringify(cached.requests) !== JSON.stringify(request.requests)) throw failure('OUTPUT_CHANGED');
        const verified = await verifyInspection(destination, cached);
        await session.validateSource(true, signal); active();
        return { kind: 'inspection', directory: destination, receipt: cached, manifestSha256: verified.manifestSha256,
            metrics: { elapsedMs: performance.now() - start, fileCount: cached.files.length + 1, bytes: cached.files.reduce((sum, f) => sum + f.bytes, Buffer.byteLength(raw)), reused: true } };
    } catch (error) { if (error.code !== 'ENOENT') throw error;
        // A missing file inside an existing completed root is corruption, not a cache miss.
        try { await fs.lstat(destination); throw failure('OUTPUT_CHANGED'); } catch (missing) { if (missing.code !== 'ENOENT') throw missing; }
    }
    const space = await fs.statfs(outputRoot);
    if (space.bavail * space.bsize < 512 * 1024 * 1024) throw failure('LOW_DISK_SPACE');
    const staging = await fs.mkdtemp(path.join(outputRoot, '.partial-inspection-'));
    try {
        const unique = [...new Map(request.requests.map((r) => [r.frameIndex, r])).values()].sort((a, b) => a.frameIndex - b.frameIndex);
        job.phase = 'frames'; job.progress = 0.05;
        if (checkpoint) await checkpoint();
        const select = unique.map((r) => 'eq(n\\,' + r.frameIndex + ')').join('+');
        await run('ffmpeg', ['-v', 'error', '-nostdin', '-n', '-protocol_whitelist', 'file,pipe,fd', '-copyts', ...inputArgs, '-i', material.file,
            '-map', '0:' + material.video.index, '-vf', 'select=' + select, '-frames:v', String(unique.length),
            '-fps_mode', 'passthrough', '-threads', '2', path.join(staging, 'decoded-%03d.png')], { signal, timeout: 300000 });
        for (let i = 0; i < unique.length; i++) await fs.rename(path.join(staging, 'decoded-' + String(i + 1).padStart(3, '0') + '.png'), path.join(staging, unique[i].file));
        const manifest = { schema: SCHEMA, inspectionId: request.id,
            source: { subject: subject || null, materialId: material.id, sha256: material.revision, file: material.file,
                name: material.name, origin: material.origin, duration: material.duration, video: material.video },
            timesSec: request.timesSec, requests: request.requests, files: [],
            coverage: 'sampled-frames', continuousViewing: false, audioObserved: false };
        const plan = path.join(staging, 'plan.json'); await fs.writeFile(plan, JSON.stringify(manifest), { mode: 0o600 });
        job.phase = 'sheets'; job.progress = 0.65;
        const nativeHelper=process.platform==='darwin'&&require('../main/media_runtime').contactSheets();
        const helper = path.join(__dirname, 'inspection_sheets.py').replace(/([/\\])app\.asar([/\\])/, '$1app.asar.unpacked$2');
        if(nativeHelper&&!process.env.TONFELD_INSPECTION_PYTHON)await run(nativeHelper,[plan],{signal});
        else await run(process.env.TONFELD_INSPECTION_PYTHON || path.resolve(__dirname,'../../../python/bin/python3'), [helper, plan], { signal });
        await fs.unlink(plan);
        job.phase = 'validating'; job.progress = 0.85;
        const names = [...unique.map((r) => r.file), ...new Set(request.requests.map((r) => r.sheet))];
        for (const name of names) {
            if (checkpoint) await checkpoint();
            active(); const file = await regular(staging, name), metadata = await probe(file, { signal });
            const image = metadata.streams[0];
            if (image.codec_name !== 'png' || name.startsWith('frame-') && (image.width !== material.video.width || image.height !== material.video.height)) throw failure('INSPECTION_GEOMETRY_MISMATCH');
            await run('ffmpeg', ['-v', 'error', '-xerror', '-nostdin', '-i', file, '-f', 'null', '-'], { signal });
            await fs.chmod(file, 0o600);
            manifest.files.push({ role: name.slice(0, -4), path: name, width: image.width, height: image.height,
                sha256: await digest(file), bytes: (await fs.stat(file)).size });
        }
        const raw = JSON.stringify(manifest, null, 2) + '\n';
        await fs.writeFile(path.join(staging, 'manifest.json'), raw, { mode: 0o600 });
        const verified = await verifyInspection(staging, manifest);
        await session.validateSource(true, signal); active();
        job.phase = 'committing'; await fs.rename(staging, destination);
        return { kind: 'inspection', directory: destination, receipt: manifest, manifestSha256: verified.manifestSha256,
            metrics: { elapsedMs: performance.now() - start, fileCount: names.length + 1,
                bytes: manifest.files.reduce((sum, f) => sum + f.bytes, Buffer.byteLength(raw)), reused: false } };
    } finally { await fs.rm(staging, { recursive: true, force: true }); }
}
module.exports = { selection, exportInspection, verifyInspection, SCHEMA };
