const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { StudioWorkspace } = require('../src/studio/workspace');

async function fixture(t) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-studio-workspace-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const media = path.join(root, 'media'); await fs.mkdir(media);
    const file = path.join(media, 'film.mp4'); await fs.writeFile(file, 'original film bytes');
    const options = { directory: path.join(root, 'studio'), root: media,
        inspectMedia: async () => ({ origin: 0, duration: 1, frames: [0, 0.1, 0.3, 0.7].map((time, index) => ({ index, pts: index * 10, time, duration: 0.1 })), video: { index: 0, timeBase: '1/100' } }),
        render: async (request) => ({ actualTime: request.frame.time }) };
    return { root, file, options };
}
test('STUDIO restores the selected session, frame and version-bound note paused after restart', async (t) => {
    const { file, options } = await fixture(t);
    const studio = await StudioWorkspace.load(options);
    await studio.open(file);
    await studio.seek({ frameIndex: 2, expectedRevision: studio.state().revision });
    await studio.addNote({ text: 'Caption overlaps the edge', category: 'picture', expectedRevision: studio.state().revision });
    const saved = studio.state();
    await studio.close();
    const restored = await StudioWorkspace.load(options);
    t.after(() => restored.close());
    await restored.restore();
    assert.equal(restored.state().sessionId, saved.sessionId);
    assert.equal(restored.state().position.frameIndex, 2);
    assert.equal(restored.state().position.mode, 'confirmed-still');
    assert.equal(restored.state().notes[0].text, saved.notes[0].text);
    assert.equal(restored.state().notes[0].stale, false);
});

test('changed or missing sources preserve notes and require an explicit new-version open', async (t) => {
    const { file, options } = await fixture(t);
    let studio = await StudioWorkspace.load(options);
    await studio.open(file);
    await studio.addNote({ text: 'Original version', expectedRevision: studio.revision });
    const noteId = studio.state().notes[0].id;
    await studio.close();
    await fs.writeFile(file, 'a revised film');
    studio = await StudioWorkspace.load(options);
    await studio.restore();
    assert.equal(studio.state().sourceError, 'SOURCE_CHANGED');
    assert.equal(studio.state().notes[0].stale, true);
    await studio.open(file);
    await assert.rejects(studio.jumpNote({ id: noteId, expectedRevision: studio.revision }), { code: 'NOTE_VERSION_MISMATCH' });
    await studio.close();
    await fs.rename(file, file + '.offline');
    studio = await StudioWorkspace.load(options);
    t.after(() => studio.close());
    await studio.restore();
    assert.equal(studio.state().sourceError, 'SOURCE_UNAVAILABLE');
    assert.equal(studio.state().notes[0].text, 'Original version');
});

test('multiple sessions keep their own positions, notes and ranges across selection', async (t) => {
    const { file, options } = await fixture(t);
    const studio = await StudioWorkspace.load(options);
    t.after(() => studio.close());
    await studio.open(file);
    const first = studio.state().sessionId;
    studio.setRange({ startSec: 0.1, endSec: 0.7, expectedRevision: studio.revision });
    await studio.addNote({ text: 'First session', expectedRevision: studio.revision });
    await studio.createSession({ title: 'Second review', expectedRevision: studio.revision });
    assert.equal(studio.state().material, null);
    assert.equal(studio.state().notes.length, 0);
    await studio.selectSession({ id: first, expectedRevision: studio.revision });
    assert.equal(studio.state().notes[0].text, 'First session');
    assert.deepEqual(studio.state().range, { startSec: 0.1, endSec: 0.7 });
    const revision = studio.revision;
    studio.updateNote({ id: studio.state().notes[0].id, text: 'Updated', status: 'resolved', expectedRevision: revision });
    assert.throws(() => studio.renameSession({ title: 'stale command', expectedRevision: revision }), { code: 'SESSION_CONFLICT' });
    assert.equal(studio.state().notes[0].history.length, 1);
});

test('a second writer and a corrupt store cannot overwrite saved sessions', async (t) => {
    const { options } = await fixture(t);
    const studio = await StudioWorkspace.load(options);
    await assert.rejects(StudioWorkspace.load(options), { code: 'STUDIO_LOCKED' });
    await studio.close();
    const file = path.join(options.directory, 'library.json');
    await fs.writeFile(file, '{interrupted');
    await assert.rejects(StudioWorkspace.load(options), { code: 'STORE_CORRUPT' });
    assert.equal(await fs.readFile(file, 'utf8'), '{interrupted');
});

test('a background checkpoint failure is visible and retry preserves unsaved position', async (t) => {
    const { file, options } = await fixture(t);
    const studio = await StudioWorkspace.load(options);
    await studio.open(file);
    const library = path.join(options.directory, 'library.json'), retained = library + '.retained';
    await fs.rename(library, retained); await fs.mkdir(library);
    studio.reportPreview({ materialId: studio.material.id, timeSec: 0.3, playing: false });
    await new Promise((resolve) => setTimeout(resolve, 600));
    assert.ok(studio.state().saveError, 'checkpoint error is reported rather than crashing the app');
    await assert.rejects(studio.addNote({ text: 'Not saved', expectedRevision: studio.revision }));
    assert.equal(studio.state().notes.length, 0);
    await fs.rmdir(library); await fs.rename(retained, library);
    await studio.close();
    const restored = await StudioWorkspace.load(options);
    t.after(() => restored.close()); await restored.restore();
    assert.equal(restored.state().position.actualTime, 0.3);
    assert.equal(restored.state().notes.length, 0);
});

test('a real save failure rejects close, keeps the workspace available and can be retried', async (t) => {
    const { file, options } = await fixture(t);
    const studio = await StudioWorkspace.load(options);
    await studio.open(file);
    await studio.addNote({ text: 'Preserve this note', expectedRevision: studio.revision });
    const noteId = studio.state().notes[0].id;
    const library = path.join(options.directory, 'library.json'), retained = library + '.retained';
    await fs.rename(library, retained); await fs.mkdir(library);
    studio.reportPreview({ materialId: studio.material.id, timeSec: 0.3, playing: false });
    await assert.rejects(studio.close());
    assert.equal(studio.closed, false);
    assert.equal(studio.busy, false);
    assert.ok(studio.state().saveError);
    assert.equal(studio.state().notes[0].id, noteId);
    await fs.access(library + '.lock');
    await fs.rmdir(library); await fs.rename(retained, library);
    await studio.close();
    const restored = await StudioWorkspace.load(options);
    t.after(() => restored.close()); await restored.restore();
    assert.equal(restored.state().position.actualTime, 0.3);
    assert.equal(restored.state().notes[0].id, noteId);
});
