// Real installed Framewright library; a disposable private project, never owner projects.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { StudioWorkspace } = require('../src/studio/workspace');
const { run } = require('../src/studio-prototype/media');
const { cli, python } = require('../src/studio/framewright');

test('Framewright exchange is atomic, idempotent and bound to the exact retained source', async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-framewright-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const project = path.join(root, 'project.json'), film = path.join(root, 'film.mp4');
    await fs.writeFile(film, 'a retained source');
    const fw = (...args) => run(python, [cli, ...args]);
    await fw('create', project, '--goal', 'STUDIO disposable review test', '--note', 'Generated test fixture');
    await fw('asset', project, 'film', '--kind', 'video-export');
    await fw('retain', project, 'film', film);
    const studio = await StudioWorkspace.load({ directory: path.join(root, 'studio'), inspectMedia: async () => ({
        origin: 0, duration: 1, frames: [0, 0.1, 0.5].map((time, index) => ({ index, pts: index * 10, time, duration: 0.1 })),
        video: { index: 0, timeBase: '1/100' }
    }), render: async (request) => ({ actualTime: request.frame.time }) });
    t.after(() => studio.close());
    const view = await studio.bindFramewright(project);
    assert.equal(view.sources[0].subject, 'output:film');
    await studio.importFramewright({ subject: 'output:film', expectedRevision: studio.revision });
    await studio.addNote({ text: 'Review the caption at this point', expectedRevision: studio.revision });
    const first = await studio.exportFramewright({ expectedRevision: studio.revision });
    const second = await studio.exportFramewright({ expectedRevision: studio.revision });
    assert.equal(second.packetId, first.packetId);
    assert.equal(second.unchanged, true);
    let data = JSON.parse(await fs.readFile(project, 'utf8'));
    const row = data.journal.find((r) => r.subject === 'output:' + first.packetId);
    assert.equal(row.kind, 'technical'); assert.equal(row.result, 'pending');
    assert.equal(row.pins['output:film'].sha256, studio.material.revision);
    assert.equal(data.journal.length, 1, 'retry does not duplicate observations');
    assert.equal(Object.keys(data.artifacts).length, 2);
    const newFilm = path.join(root, 'new-film.mp4');
    await fs.writeFile(newFilm, 'changed source');
    await fw('retain', project, 'film', newFilm, '--replace');
    const before = await fs.readFile(project, 'utf8');
    await assert.rejects(studio.exportFramewright({ expectedRevision: studio.revision }), { code: 'FRAMEWRIGHT_SOURCE_CHANGED' });
    assert.equal(await fs.readFile(project, 'utf8'), before, 'failed exchange does not mutate the project');
    data = JSON.parse(before);
    assert.notEqual(row.pins['output:film'].sha256, data.artifacts.film.file.sha256);
    assert.ok(!data.journal.some((r) => r.result === 'accepted' || r.result === 'pass'));
});

test('review/2 pins both versions, retains explicit evidence, deduplicates and rejects either changed pin', async (t) => {
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-fw-ab-')));
    t.after(() => fs.rm(root, { force: true, recursive: true }));
    const project = path.join(root, 'project.json'), files = {};
    const fw = (...args) => run(python, [cli, ...args]);
    await fw('create', project, '--goal', 'A/B contract qualification', '--note', 'Disposable generated fixture');
    for (const side of ['A', 'B']) {
        files[side] = path.join(root, side + '.mp4'); await fs.writeFile(files[side], side + ' version');
        await fw('asset', project, side, '--kind', 'video-export'); await fw('retain', project, side, files[side]);
    }
    const w = await StudioWorkspace.load({ directory: path.join(root, 'studio'),
        inspectMedia: async () => ({ origin: 0, duration: 1, frames: [0, 0.1, 0.5].map((time, index) => ({ index, pts: index * 10, time, duration: 0.1 })), video: { index: 0, timeBase: '1/100' } }),
        render: async (request) => ({ actualTime: request.frame.time }),
        captureComparisonFrame: async (source, frame, output) => fs.writeFile(output, source.revision + ':' + frame.index) });
    t.after(() => w.close());
    await w.bindFramewright(project); await w.importFramewright({ subject: 'output:A', expectedRevision: w.revision });
    await w.addNote({ text: 'Original A question', expectedRevision: w.revision }); const noteId = w.record.notes[0].id;
    await w.configureComparison({ aSubject: 'output:A', bSubject: 'output:B', expectedRevision: w.revision });
    w.setComparisonMapping({ mode: 'same-edit', offsetSec: 0, expectedRevision: w.revision });
    await w.jumpComparisonNote({ id: noteId, expectedRevision: w.revision });
    await w.verifyComparisonNote({ noteId, actor: 'Qualification operator', result: 'unclear', comment: 'Contract fixture, not creative acceptance', expectedRevision: w.revision });
    const first = await w.exportFramewright({ expectedRevision: w.revision });
    assert.equal(first.artifactIds.length, 4);
    const packet = JSON.parse(await fs.readFile(first.packetPath, 'utf8'));
    assert.equal(packet.schema, 'tonfeld-review/2'); assert.equal(packet.comparison.verifications[0].noteId, noteId);
    let data = JSON.parse(await fs.readFile(project, 'utf8'));
    assert.equal(data.journal.length, 1); assert.equal(data.journal[0].result, 'pending');
    for (const side of ['A', 'B']) assert.equal(data.journal[0].pins['output:' + side].sha256, packet.comparison.pins[side].sha256);
    const beforeRetry = await fs.readFile(project, 'utf8');
    assert.equal((await w.exportFramewright({ expectedRevision: w.revision })).unchanged, true);
    assert.equal(await fs.readFile(project, 'utf8'), beforeRetry);
    // Change the INACTIVE A pin: validating only the active B source is insufficient.
    const other = path.join(root, 'other.mp4'); await fs.writeFile(other, 'a new unrelated version');
    await fw('retain', project, 'A', other, '--replace');
    const beforeRefusal = await fs.readFile(project, 'utf8');
    await assert.rejects(w.exportFramewright({ expectedRevision: w.revision }), { code: 'FRAMEWRIGHT_SOURCE_CHANGED' });
    assert.equal(await fs.readFile(project, 'utf8'), beforeRefusal);
    data = JSON.parse(beforeRefusal); assert.equal(data.journal.length, 1);
    assert.equal(w.record.notes[0].materialRevision, packet.comparison.pins.A.sha256);
});
