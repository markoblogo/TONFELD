const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LocalPlaylists } = require('../src/main/local_playlists');
const { LocalPlayer } = require('../src/main/local_player');
const tracks = ['a', 'b', 'c'].map((letter) => ({ id: letter.repeat(64), title: letter, artist: 'Artist', albumId: 'd'.repeat(64), available: true }));
function fixture(t) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tonfeld-playlists-'));
    t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    return { directory, lists: new LocalPlaylists({ directory }) };
}
test('playlists and queue preserve ordered IDs and labels across restart and an offline library', (t) => {
    const { directory, lists } = fixture(t);
    const id = lists.edit('create', { name: 'Evening' });
    lists.edit('add', { id, ids: [tracks[0].id, tracks[1].id, tracks[0].id] }, tracks);
    lists.edit('move', { id, trackId: tracks[1].id, direction: -1 }, tracks);
    lists.edit('rename', { id, name: 'Night radio' }, tracks);
    lists.queue([tracks[1].id, tracks[0].id], tracks);
    const restored = new LocalPlaylists({ directory });
    assert.deepEqual(restored.data.queue, [tracks[1].id, tracks[0].id]);
    assert.equal(restored.data.playlists[0].name, 'Night radio');
    restored.edit('remove', { id, trackId: tracks[1].id }, []);
    assert.equal(restored.data.labels[tracks[0].id].title, 'a');
    assert.equal(restored.data.labels[tracks[1].id].title, 'b', 'queue still references the offline track');
    assert.equal(JSON.stringify(restored.snapshot()).includes(directory), false);
    restored.edit('delete', { id });
    assert.deepEqual(restored.data.playlists, []);
    assert.equal(new LocalPlaylists({ directory }).data.queue.length, 2);
});
test('invalid input and a failed atomic save leave the original playlists intact', (t) => {
    const { lists } = fixture(t);
    const id = lists.edit('create', { name: 'Keep me' });
    const before = fs.readFileSync(lists.file, 'utf8');
    for (const [action, input] of [['create', { name: ' ' }], ['rename', { id, name: 'x'.repeat(81) }], ['add', { id, ids: ['../private'] }], ['add', { id, ids: ['f'.repeat(64)] }]]) assert.throws(() => lists.edit(action, input, tracks));
    const rename = fs.renameSync; fs.renameSync = () => { throw new Error('Disk unavailable'); };
    try { assert.throws(() => lists.edit('rename', { id, name: 'Changed' })); } finally { fs.renameSync = rename; }
    assert.equal(lists.data.playlists[0].name, 'Keep me');
    assert.equal(fs.readFileSync(lists.file, 'utf8'), before);
    assert.deepEqual(fs.readdirSync(path.dirname(lists.file)), ['local-playlists-v1.json']);
});
test('corrupt playlist file is retained on load and reports a warning', (t) => {
    const { directory, lists } = fixture(t);
    fs.writeFileSync(lists.file, '{broken');
    const restored = new LocalPlaylists({ directory });
    assert.ok(restored.warning); assert.equal(fs.readFileSync(lists.file, 'utf8'), '{broken');
});
test('custom queue edits preserve current playback and revision; Next follows the new order', () => {
    const player = new LocalPlayer(); player.setLibrary({ tracks, roots: [] }); player.playTrack(tracks[0].id);
    player.receive({ id: tracks[0].id, revision: player.revision, positionSec: 8, durationSec: 20, playing: true });
    const revision = player.revision;
    player.setQueue([tracks[0].id, tracks[2].id, tracks[1].id]);
    assert.equal(player.revision, revision); assert.equal(player.state.positionSec, 8); assert.equal(player.state.playing, true);
    player.command({ cmd: 'next' }); assert.equal(player.current.id, tracks[2].id);
    player.setQueue([tracks[0].id, tracks[1].id]);
    player.command({ cmd: 'prev' }); assert.equal(player.current.id, tracks[1].id, 'removed current item: Prev chooses queue tail');
    player.setQueue([]); assert.equal(player.command({ cmd: 'next' }), false);
});
test('a manifest beyond the total reference budget cannot install partial saved state', (t) => {
    const { directory, lists } = fixture(t);
    const ids = Array.from({ length: 10000 }, (_, i) => i.toString(16).padStart(64, '0'));
    const raw = JSON.stringify({ schema: 1, queue: [], labels: {}, playlists: [1, 2, 3].map((i) => ({ id: i.toString(16).padStart(32, '0'), name: 'Large list', ids })) });
    fs.writeFileSync(lists.file, raw);
    const restored = new LocalPlaylists({ directory });
    assert.ok(restored.warning); assert.deepEqual(restored.data.playlists, []); assert.equal(restored.data.queue, null);
    assert.equal(fs.readFileSync(lists.file, 'utf8'), raw);
});
test('custom queue survives indexing and skips offline tracks without deleting references', () => {
    const player = new LocalPlayer(); player.setLibrary({ tracks, roots: [] }); player.setQueue(tracks.map((t) => t.id));
    player.playQueueTrack();
    player.setLibrary({ tracks: tracks.map((t, i) => ({ ...t, available: i !== 1 })), roots: [] }, '', { preservePlayback: true });
    assert.equal(player.queueIds.length, 3);
    player.command({ cmd: 'next' }); assert.equal(player.current.id, tracks[2].id);
    player.setLibrary({ tracks, roots: [] }, '', { preservePlayback: true });
    player.command({ cmd: 'prev' }); assert.equal(player.current.id, tracks[1].id);
    const last = () => player.receive({ id: player.current.id, revision: player.revision, positionSec: 20, durationSec: 20, playing: false, ended: true });
    player.playQueueTrack(tracks[2].id); last(); assert.equal(player.current.id, tracks[2].id);
});
