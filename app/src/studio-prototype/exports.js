const fs = require('node:fs/promises');
const path = require('node:path');
const { run, probe } = require('./media');
const { digest, failure } = require('./session');

async function exportPacket(session, job, params, {inputArgs=[], destinationName=job.id}={}) {
    const material = session.material;
    const { frames, origin, video, audio, file } = material;
    const { startSec, endSec } = params;
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < frames[0].time ||
        endSec <= startSec || endSec > material.duration + 1e-8 || endSec - startSec > 30) throw failure('INVALID_RANGE');
    const startIndex = frames.findLastIndex((f) => f.time <= startSec + 1e-9);
    const endIndex = frames.findIndex((f) => f.time >= endSec - 1e-9);
    const start = frames[startIndex].time;
    const end = endIndex < 0 ? material.duration : frames[endIndex].time;
    const duration = end - start;
    if (duration > 30.001) throw failure('INVALID_RANGE', 'The frame-aligned range exceeds 30 seconds.');
    const frameIndex = session.position?.frameIndex ?? startIndex;
    const absoluteStart = start + origin, absoluteEnd = end + origin;
    const signal = job.controller.signal;
    const assertActive = () => { if (signal.aborted) throw failure('CANCELLED'); };
    await session.validateSource(true,signal);
    await fs.mkdir(session.output, { recursive: true, mode: 0o700 });
    const space = await fs.statfs(session.output);
    if (space.bavail * space.bsize < 512 * 1024 * 1024) throw failure('LOW_DISK_SPACE');
    const staging = await fs.mkdtemp(path.join(session.output, '.partial-'));
    const destination = path.join(session.output, destinationName);
    const common = ['-v', 'error', '-nostdin', '-n', '-protocol_whitelist', 'file,pipe,fd', '-copyts', ...inputArgs, '-i', file];
    const output = (name) => path.join(staging, name);
    const progress = (phase, fraction) => { job.phase = phase; job.progress = fraction; };
    try {
        progress('frame', 0.05);
        await run('ffmpeg', [...common, '-map', '0:' + video.index, '-vf', 'select=eq(n\\,' + frameIndex + ')',
            '-frames:v', '1', '-fps_mode', 'passthrough', output('frame.png')], { signal });
        const silence = ['-f', 'lavfi', '-t', String(duration), '-i', 'anullsrc=r=48000:cl=stereo'];
        const audioGraph = audio
            ? '[0:' + audio.index + ']atrim=start=' + absoluteStart + ':end=' + absoluteEnd + ',asetpts=PTS-' + absoluteStart + '/TB,aresample=48000:async=1:first_pts=0[a];[1:a][a]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,atrim=duration=' + duration + '[aout]'
            : '[1:a]atrim=duration=' + duration + '[aout]';
        progress('audio', 0.2);
        await run('ffmpeg', [...common, ...silence, '-filter_complex', audioGraph, '-map', '[aout]', '-c:a', 'pcm_s16le', output('range.wav')], { signal });
        progress('video', 0.4);
        const videoGraph = '[0:' + video.index + ']trim=start=' + absoluteStart + ':end=' + absoluteEnd + ',setpts=PTS-' + absoluteStart + '/TB[vout];' + audioGraph;
        await run('ffmpeg', [...common, ...silence, '-filter_complex', videoGraph, '-map', '[vout]', '-map', '[aout]',
            '-c:v', 'libx264', '-preset', 'fast', '-threads', '2', '-crf', '18', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough',
            '-c:a', 'aac', '-t', String(duration), '-fs', String(256 * 1024 * 1024), '-movflags', '+faststart', '-progress', 'pipe:1', output('range.mp4')],
        { signal, onProgress: (chunk) => {
            const match = /out_time_us=(\d+)/.exec(chunk);
            if (match) job.progress = Math.min(0.85, 0.4 + Number(match[1]) / 1e6 / duration * 0.45);
        } });
        progress('validating', 0.9);
        const outputs = [];
        for (const name of ['frame.png', 'range.wav', 'range.mp4']) {
            const metadata = await probe(output(name), { signal });
            await run('ffmpeg', ['-v', 'error', '-xerror', '-nostdin', '-i', output(name), '-f', 'null', '-'], { signal });
            outputs.push({ name, sha256: await digest(output(name)), bytes: (await fs.stat(output(name))).size,
                duration: Number(metadata.format.duration) || null,
                streams: metadata.streams.map((s) => ({ index: s.index, type: s.codec_type, codec: s.codec_name, startTime: Number(s.start_time) || 0 })) });
        }
        const wav = outputs.find((o) => o.name === 'range.wav');
        if (Math.abs(wav.duration - duration) > 1 / 48000 + 1e-6) throw failure('EXPORT_DURATION_MISMATCH');
        const counted = JSON.parse(await run('ffprobe', ['-v', 'error', '-threads', '2', '-select_streams', 'v:0', '-count_frames',
            '-show_entries', 'stream=nb_read_frames', '-of', 'json', output('range.mp4')], { signal }));
        const expectedFrames = (endIndex < 0 ? frames.length : endIndex) - startIndex;
        if (Number(counted.streams[0]?.nb_read_frames) !== expectedFrames) throw failure('EXPORT_FRAME_COUNT_MISMATCH');
        const versions = (await run('ffmpeg', ['-version'], { signal })).split('\n')[0];
        await session.validateSource(true,signal);
        assertActive();
        const receipt = { schema: 'tonfeld-studio-prototype/1', createdAt: new Date().toISOString(), sessionId: session.id,
            materialId: material.id, materialRevision: material.revision, source: { name: material.name, video, audio, timelineOrigin: origin },
            frame: { index: frameIndex, pts: frames[frameIndex].pts, time: frames[frameIndex].time },
            range: { requestedStart: startSec, requestedEnd: endSec, actualStart: start, actualEnd: end, duration,
                startFrame: startIndex, endFrameExclusive: endIndex < 0 ? frames.length : endIndex, endExclusive: true },
            audio: { sourcePresent: !!audio, syntheticSilence: !audio, sampleRate: 48000, analysis: 'not-performed', listening: 'not-performed' },
            tools: { ffmpeg: versions }, outputs, checks: { outputsDecoded: true, sourceRevisionChecked: true } };
        await fs.writeFile(output('receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 });
        assertActive();
        job.phase = 'committing';
        await fs.rename(staging, destination);
        return { directory: destination, receipt };
    } finally { await fs.rm(staging, { recursive: true, force: true }); }
}
module.exports = { exportPacket };
