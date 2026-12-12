const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { StudioWorkspace } = require('../src/studio/workspace');
const { mapTime, mapNote, validateMapping } = require('../src/studio/comparison');

const sources = { A: { startSec: 0, summary: { duration: 10 } }, B: { startSec: 0, summary: { duration: 12 } } };
test('A/B requires explicit correspondence and maps time with signed offset in both directions', () => {
    assert.equal(mapTime({ sources, mapping: { mode: 'unconfirmed' } }, 'A', 2).status, 'unconfirmed');
    const mapping = validateMapping({ mode: 'same-edit', offsetSec: 1.25 }, sources);
    assert.equal(mapTime({ sources, mapping }, 'A', 2).bTime, 3.25);
    assert.equal(mapTime({ sources, mapping }, 'B', 3.25).aTime, 2);
    assert.equal(mapTime({ sources, mapping }, 'B', 0).status, 'out-of-range');
});
test('changed edits map only explicitly matched segments and reject ambiguous matches', () => {
    const mapping = validateMapping({ mode: 'segments', segments: [{ aStart: 1, aEnd: 3, bStart: 4 }, { aStart: 5, aEnd: 7, bStart: 8 }] }, sources);
    assert.equal(mapTime({ sources, mapping }, 'A', 2).bTime, 5);
    assert.equal(mapTime({ sources, mapping }, 'B', 9).aTime, 6);
    assert.equal(mapTime({ sources, mapping }, 'A', 4).status, 'unmapped');
    assert.equal(mapTime({ sources, mapping }, 'A', 3).status, 'unmapped');
    assert.throws(() => mapNote({ sources, mapping }, { startSec: 2, endSec: 6 }), { code: 'AB_UNMAPPED' });
    assert.throws(() => validateMapping({ mode: 'segments', segments: [{ aStart: 0, aEnd: 4, bStart: 0 }, { aStart: 5, aEnd: 7, bStart: 2 }] }, sources), { code: 'AB_AMBIGUOUS_MAPPING' });
});

async function fixture(t) {
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-ab-')));
    t.after(() => fs.rm(root, { force: true, recursive: true }));
    const project = path.join(root, 'project.json'); await fs.writeFile(project, '{}');
    const files = {}, pins = {};
    for (const side of ['A', 'B']) {
        files[side] = path.join(root, side + '.mp4'); await fs.writeFile(files[side], side + ' version');
        pins['output:' + side] = { subject: 'output:' + side, name: side + '.mp4', file: files[side], sha256: createHash('sha256').update(side + ' version').digest('hex') };
    }
    const options = { root, directory: path.join(root, 'studio'),
        inspectMedia: async (file) => { const fps = file === files.A ? 30 : 24; return {
            origin: 0, duration: 8, frames: Array.from({ length: fps * 8 }, (_, index) => ({ index, pts: index * 30000 / fps, time: index / fps, duration: 1 / fps })),
            video: { index: 0, timeBase: '1/30000' }
        }; }, render: async (request) => ({ actualTime: request.frame.time }),
        framewright: async (action, _project, subject) => action === 'status' ? { sources: Object.values(pins) } : structuredClone(pins[subject]) };
    options.captureComparisonFrame = async (source, frame, output) => fs.writeFile(output, source.revision + ':' + frame.index);
    const workspace = await StudioWorkspace.load(options);
    await workspace.bindFramewright(project); await workspace.importFramewright({ subject: 'output:A', expectedRevision: workspace.revision });
    await workspace.seek({ timeSec: 1.5, expectedRevision: workspace.revision });
    await workspace.addNote({ text: 'Original A note', expectedRevision: workspace.revision });
    return { workspace, options, pins, files };
}
test('a pinned pair switches by time across FPS, preserves original notes and restores the active side', async (t) => {
    const { workspace: w, options, pins } = await fixture(t);
    const note = structuredClone(w.state().notes[0]);
    await w.configureComparison({ aSubject: 'output:A', bSubject: 'output:B', expectedRevision: w.revision });
    w.setComparisonMapping({ mode: 'same-edit', offsetSec: 1, expectedRevision: w.revision });
    await w.seek({ timeSec: 1.5, expectedRevision: w.revision });
    await w.switchComparison({ side: 'B', expectedRevision: w.revision });
    assert.equal(w.position.frameIndex, 60); // 24 fps B at 2.5s, not frame 45 from A.
    assert.equal(w.state().comparison.commonTimeSec, 1.5);
    assert.equal(w.state().notes[0].materialRevision, note.materialRevision);
    assert.equal(w.state().notes[0].stale, true);
    await w.close();
    const restored = await StudioWorkspace.load(options); t.after(() => restored.close()); await restored.restore();
    assert.equal(restored.state().comparison.activeSide, 'B');
    assert.equal(restored.state().comparison.sources.A.revision, pins['output:A'].sha256);
    assert.equal(restored.state().comparison.mapping.offsetSec, 1);
    assert.equal(restored.position.mode, 'confirmed-still');
    assert.equal(restored.position.frameIndex, 60);
    assert.equal(restored.state().notes[0].id, note.id);
});
test('checking an A note on B records an explicit actor/decision and immutable evidence without resolving the original', async (t) => {
    const { workspace: w, pins } = await fixture(t); t.after(() => w.close());
    const original = structuredClone(w.record.notes[0]);
    await w.configureComparison({ aSubject: 'output:A', bSubject: 'output:B', expectedRevision: w.revision });
    await assert.rejects(w.jumpComparisonNote({ id: original.id, expectedRevision: w.revision }), { code: 'AB_UNMAPPED' });
    w.setComparisonMapping({ mode: 'same-edit', offsetSec: 1, expectedRevision: w.revision });
    await w.jumpComparisonNote({ id: original.id, expectedRevision: w.revision });
    await w.verifyComparisonNote({ noteId: original.id, actor: 'Anton', result: 'fixed', comment: 'Caption checked on B', expectedRevision: w.revision });
    const verification = w.state().comparison.verifications[0];
    assert.equal(verification.noteId, original.id); assert.equal(verification.actor, 'Anton');
    assert.equal(verification.result, 'fixed'); assert.equal(verification.stale, false);
    assert.equal(verification.pins.A.sha256, pins['output:A'].sha256);
    assert.equal(verification.pins.B.sha256, pins['output:B'].sha256);
    assert.equal(verification.frames.A.frameIndex, 45); assert.equal(verification.frames.B.frameIndex, 60);
    assert.equal(verification.files.length, 3);
    for (const file of verification.files) await fs.access(file.path);
    assert.deepEqual(w.record.notes[0], original);
    w.updateNote({ id: original.id, status: 'resolved', expectedRevision: w.revision });
    assert.equal(w.state().comparison.verifications[0].stale, false, 'workflow status alone does not change the question that was checked');
    w.updateNote({ id: original.id, text: 'Changed question', expectedRevision: w.revision });
    assert.equal(w.state().comparison.verifications[0].stale, true);
});
test('a missing or changed comparison source stays pinned and the previous side remains usable', async (t) => {
    const { workspace: w, files, options } = await fixture(t);
    await w.configureComparison({ aSubject: 'output:A', bSubject: 'output:B', expectedRevision: w.revision });
    await fs.rename(files.B, files.B + '.offline');
    await assert.rejects(w.switchComparison({ side: 'B', expectedRevision: w.revision }), { code: 'SOURCE_UNAVAILABLE' });
    assert.equal(w.state().comparison.activeSide, 'A'); assert.equal(w.position.mode, 'confirmed-still');
    await w.close();
    const restored = await StudioWorkspace.load(options); t.after(() => restored.close()); await restored.restore();
    assert.equal(restored.state().comparison.sourceErrors.B, 'SOURCE_UNAVAILABLE');
    await fs.rename(files.B + '.offline', files.B); await fs.appendFile(files.B, ' changed');
    await assert.rejects(restored.switchComparison({ side: 'B', expectedRevision: restored.revision }), { code: 'SOURCE_CHANGED' });
    const previous = restored.record.id;
    await restored.createSession({ expectedRevision: restored.revision });
    assert.equal(restored.root, null, 'a pinned-file grant does not silently become a folder grant');
    assert.equal(restored.store.data.sessions.find((s) => s.id === previous).notes.length, 1);
});
test('switching outside correspondence shows an independent view, never a silently clamped match', async (t) => {
    const { workspace: w } = await fixture(t); t.after(() => w.close());
    await w.configureComparison({ aSubject: 'output:A', bSubject: 'output:B', expectedRevision: w.revision });
    w.setComparisonMapping({ mode: 'same-edit', offsetSec: 1, expectedRevision: w.revision });
    await w.seek({ timeSec: 7.5, expectedRevision: w.revision });
    assert.equal(w.state().comparison.mappingStatus, 'out-of-range');
    await w.switchComparison({ side: 'B', expectedRevision: w.revision });
    assert.equal(w.state().comparison.mappingStatus, 'out-of-range');
    assert.equal(w.state().comparison.commonTimeSec, null);
    await assert.rejects(w.seekComparison({ timeSec: 7.5, expectedRevision: w.revision }), { code: 'AB_UNMAPPED' });
    await w.seekComparison({ timeSec: 1, expectedRevision: w.revision });
    assert.equal(w.state().comparison.mappingStatus, 'mapped');
    assert.equal(w.position.actualTime, 2);
});

test('a failed side-switch save restores the previous visible source and keeps pinned data intact', async (t) => {
    const { workspace: w, pins, options } = await fixture(t); t.after(() => w.close());
    const rendered = [];
    w.options.render = async (request) => { assert.equal(w.mediaSession.material.revision, request.material.revision, 'media protocol serves the source being decoded'); rendered.push(request.material.revision); return { actualTime: request.frame.time }; };
    await w.configureComparison({ aSubject: 'output:A', bSubject: 'output:B', expectedRevision: w.revision });
    const library = path.join(options.directory, 'library.json'), retained = library + '.retained';
    await fs.rename(library, retained); await fs.mkdir(library);
    await assert.rejects(w.switchComparison({ side: 'B', expectedRevision: w.revision }));
    assert.equal(w.state().comparison.activeSide, 'A');
    assert.equal(w.material.revision, pins['output:A'].sha256);
    assert.equal(rendered.at(-1), pins['output:A'].sha256);
    assert.ok(w.state().saveError);
    await fs.rmdir(library); await fs.rename(retained, library);
});

test('restoring an A/B session stays busy while checking both source versions', async (t) => {
    const { workspace: w, options } = await fixture(t);
    await w.configureComparison({ aSubject: 'output:A', bSubject: 'output:B', expectedRevision: w.revision });
    await w.close();
    const restored = await StudioWorkspace.load(options); t.after(() => restored.close());
    const check = restored.checkComparisonSources.bind(restored); let release;
    const gate = new Promise((resolve) => { release = resolve; });
    restored.checkComparisonSources = async () => { await gate; await check(); };
    const restoring = restored.restore();
    const busy = restored.state().busy;
    release(); await restoring;
    assert.equal(busy, true, 'agents cannot issue another comparison command during restoration');
    assert.equal(restored.position.mode, 'confirmed-still');
});
