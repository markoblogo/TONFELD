const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { StudioSession } = require('../src/studio-prototype/session');

test('studio refuses sources outside a granted root, including symlinks', async (t) => {
    const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-studio-contract-'));
    t.after(() => fs.rm(temporary, { recursive: true, force: true }));
    const root = path.join(temporary, 'media');
    await fs.mkdir(root);
    const outside = path.join(temporary, 'private.mp4');
    await fs.writeFile(outside, 'private bytes');
    await fs.symlink(outside, path.join(root, 'escape.mp4'));
    const session = new StudioSession({ root, output: path.join(temporary, 'exports') });
    await assert.rejects(session.open(outside), { code: 'OUTSIDE_ROOT' });
    await assert.rejects(session.open(path.join(root, 'escape.mp4')), { code: 'OUTSIDE_ROOT' });
});

test('a failed decoder cannot leave a material eligible for export', async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-studio-decode-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const file = path.join(root, 'bad.mp4');
    await fs.writeFile(file, 'fixture');
    const session = new StudioSession({ root, output: path.join(root, 'exports'),
        inspectMedia: async () => ({ frames: [{ index: 0, pts: 0, time: 0, duration: 1 }], duration: 1 }),
        render: async () => { throw Object.assign(new Error('unsupported codec'), { code: 'DECODE_FAILED' }); }
    });
    await assert.rejects(session.open(file), { code: 'DECODE_FAILED' });
    assert.equal(session.state().material, null);
});

test('exact seek uses VFR presentation timestamps, confirms rendering and rejects stale revisions', async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-studio-seek-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const file = path.join(root, 'vfr.mp4');
    await fs.writeFile(file, 'fixture bytes');
    const frames = [0, 0.04, 0.12, 0.24].map((time, index) => ({ index, pts: index * 10, time, duration: 0.04 }));
    let displayed;
    const session = new StudioSession({ root, output: path.join(root, 'exports'),
        inspectMedia: async () => ({ frames, duration: 0.28, video: { index: 0 } }),
        render: async (request) => { displayed = request; return { actualTime: request.frame.time }; }
    });
    await session.open(file);
    await session.seek({ timeSec: 0.15, expectedRevision: session.revision });
    assert.equal(displayed.frame.index, 2);
    assert.equal(session.state().position.actualTime, 0.12);
    await assert.rejects(session.seek({ frameIndex: 0, expectedRevision: 0 }), { code: 'SESSION_CONFLICT' });
    await fs.writeFile(file, 'replaced bytes');
    await assert.rejects(session.seek({ frameIndex: 0, expectedRevision: session.revision }), { code: 'SOURCE_CHANGED' });
});
