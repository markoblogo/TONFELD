const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { StudioSession } = require('../src/studio-prototype/session');
const { createFixtures } = require('./studio-fixtures');
const { run, probe } = require('../src/studio-prototype/media');

test('real FFmpeg exports retain exact frame identity and a common video/audio timeline', { timeout: 600000 }, async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-studio-media-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const files = await createFixtures(root);
    for (const [name, file] of Object.entries(files)) {
        await t.test(name, async () => {
            const session = new StudioSession({ root, output: path.join(root, 'exports'),
                render: async (request) => ({ actualTime: request.frame.time }) });
            await session.open(file);
            await session.seek({ timeSec: 1.53, expectedRevision: session.revision });
            const selected = session.state().position.frameIndex;
            const { jobId } = session.beginExport({ startSec: 0, endSec: 2.03, expectedRevision: session.revision });
            const job = await session.waitForJob(jobId);
            assert.equal(job.phase, 'complete', JSON.stringify(job.error));
            const receipt = job.receipt;
            assert.equal(receipt.frame.index, selected);
            assert.equal(receipt.audio.sourcePresent, name !== 'silent');
            assert.ok(Math.abs(Number((await probe(path.join(job.directory, 'range.wav'))).format.duration) - receipt.range.duration) < 1 / 48000 + 1e-6);
            const hashArgs = ['-v', 'error', '-i'];
            const sourceHash = await run('ffmpeg', [...hashArgs, file, '-map', '0:v:0', '-vf', 'select=eq(n\\,' + selected + ')', '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'hash', '-hash', 'sha256', '-']);
            const outputHash = await run('ffmpeg', [...hashArgs, path.join(job.directory, 'frame.png'), '-pix_fmt', 'rgb24', '-f', 'hash', '-hash', 'sha256', '-']);
            assert.equal(sourceHash, outputHash, 'PNG pixels match exactly the selected source frame');
            const pcm = await run('ffmpeg', ['-v', 'error', '-i', path.join(job.directory, 'range.wav'), '-t', '0.10', '-af', 'astats=metadata=1:reset=0,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-', '-f', 'null', '-']);
            assert.match(pcm, /RMS_level=-inf/, 'range begins with the original silence / audio offset');
            const audible = await run('ffmpeg', ['-v', 'error', '-ss', '0.35', '-i', path.join(job.directory, 'range.wav'), '-t', '0.10',
                '-af', 'astats=metadata=1:reset=0,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-', '-f', 'null', '-']);
            if (name === 'silent') assert.match(audible, /RMS_level=-inf/);
            else {
                const level = Number(/RMS_level=([-\d.]+)/.exec(audible)?.[1]);
                assert.ok(Number.isFinite(level) && level > -40, 'the generated source tone is present after the preserved offset');
            }
        });
    }
});

test('cancellation stops a running FFmpeg process promptly', { timeout: 10000 }, async () => {
    const controller = new AbortController();
    const started = Date.now();
    const running = run('ffmpeg', ['-v', 'error', '-nostdin', '-re', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=30', '-t', '30', '-f', 'null', '-'],
        { signal: controller.signal });
    setTimeout(() => controller.abort(), 150);
    await assert.rejects(running, { code: 'CANCELLED' });
    assert.ok(Date.now() - started < 3000, 'cancel waits for child exit without finishing the media task');
});
