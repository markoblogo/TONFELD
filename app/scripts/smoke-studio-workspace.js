// Real PLAYER and STUDIO together, private profiles and a disposable Framewright project.
const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createFixtures } = require('./studio-fixtures');
const fsSync = require('node:fs');
const { run } = require('../src/studio-prototype/media');
const { cli, python } = require('../src/studio/framewright');
const directory = path.resolve(__dirname, '../../.tmp/studio-workspace-qualification');
fsSync.mkdirSync(directory, { recursive: true });
const runDirectory = fsSync.mkdtempSync(path.join(directory, 'run-'));
const profile = path.join(runDirectory, 'profile'), media = path.join(runDirectory, 'media');
app.setPath('userData', profile); app.setLoginItemSettings = () => {};
app.commandLine.appendSwitch('mute-audio');
process.env.BRIDGE_TOKEN = 'isolated-studio-player-check';
process.env.INTEGRATION_PORT = '24977'; process.env.TONFELD_STUDIO_ROOT = media;
delete process.env.INTEGRATION_HOST; delete process.env.LASTFM_ENABLED;
let dialogTarget = media, playerReport, studioWindow, player;
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dialogTarget] });
dialog.showErrorBox = (title, message) => console.error('TEST app error', title, message);
ipcMain.on('local-audio-report', (_event, data) => { playerReport = data; });
app.on('browser-window-created', (_event, window) => {
    const id = window.id;
    console.log('TEST window created', id);
    window.on('closed', () => console.log('TEST window closed', id));
    window.webContents.on('render-process-gone', (_event, details) => console.error('TEST renderer gone', id, details.reason));
    window.webContents.on('console-message', (_event, level, message) => { if (level >= 2) console.error('TEST renderer', id, message); });
});
const report = { startedAt: new Date().toISOString(), result: 'pending', checks: {}, listening: 'not-performed', ownerData: 'not-accessed' };
const timeout = setTimeout(() => { console.error('STUDIO_WORKSPACE timeout'); app.exit(1); }, 360000);
const runtime = require('../src/main/main');

async function waitFor(predicate, label) {
    const until = Date.now() + 20000;
    while (Date.now() < until) { if (await predicate()) return; await new Promise((resolve) => setTimeout(resolve, 50)); }
    const windows = BrowserWindow.getAllWindows().map((w) => ({ id: w.id, title: w.getTitle(), url: w.webContents.getURL() }));
    console.error('TEST windows at timeout', JSON.stringify(windows));
    throw new Error('Timed out: ' + label);
}
async function connection() { return JSON.parse(await fs.readFile(path.join(profile, 'studio/connection.json'), 'utf8')); }
async function request(route, data) {
    const auth = await connection();
    const response = await fetch(auth.url + route, { method: data ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + auth.token },
        body: data ? JSON.stringify(data) : undefined });
    const body = await response.json();
    if (response.status >= 400) throw Object.assign(new Error(JSON.stringify(body)), { status: response.status, code: body.error });
    return body;
}
const state = async () => (await request('/status')).state;
const evaluate = (code) => {
    if (!studioWindow || studioWindow.isDestroyed()) return Promise.resolve(false);
    if (!studioWindow) return Promise.resolve(false);
    return studioWindow.webContents.executeJavaScript(code, true);
};
function openMenu() { Menu.getApplicationMenu().items.find((item) => item.label === 'Workspace').submenu.items.find((item) => item.label === 'STUDIO').click(); }
async function waitStudio() {
    studioWindow = (await runtime.openStudio()).window;
    await waitFor(async () => { try { return (await state()).ready; } catch { return false; } }, 'STUDIO ready');
}
app.whenReady().then(async () => {
    await fs.mkdir(directory, { recursive: true });
    const files = await createFixtures(media);
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=16000:duration=180', path.join(media, 'player.wav')]);
    player = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('/renderer/index.html'));
    assert.ok(player);
    await waitFor(() => player.webContents.executeJavaScript('!document.getElementById("open-folder").disabled'), 'PLAYER ready');
    await player.webContents.executeJavaScript('document.getElementById("open-folder").click()', true);
    await waitFor(() => player.webContents.executeJavaScript('document.querySelectorAll("#queue-tracks button").length === 1'), 'PLAYER collection');
    await player.webContents.executeJavaScript('document.querySelector("#queue-tracks button").click()', true);
    await waitFor(() => playerReport?.playing && playerReport.positionSec > 0.1, 'PLAYER playback');
    const playerId = playerReport.id, playerPosition = playerReport.positionSec;
    openMenu(); await waitStudio();
    assert.notEqual(studioWindow.webContents.session, player.webContents.session);
    let s = await request('/open', { path: files.vfr, expectedRevision: (await state()).revision });
    studioWindow.hide();
    s = await request('/seek', { frameIndex: 30, expectedRevision: s.revision });
    assert.equal(s.position.mode, 'confirmed-still');
    assert.equal(studioWindow.webContents.getBackgroundThrottling(), true);
    studioWindow.show(); report.checks.hiddenFrameAcknowledgement = 'pass';
    s = await request('/range', { startSec: 0.8, endSec: 1.9, expectedRevision: s.revision });
    await waitFor(() => evaluate('!document.getElementById("note-save").disabled && Number(document.getElementById("in").value) === 0.8 && Number(document.getElementById("out").value) === 1.9'), 'note composer with displayed API range');
    await evaluate('document.getElementById("note-text").value="Caption overlaps the frame edge";document.getElementById("note-category").value="picture";document.getElementById("note-save").click()');
    await waitFor(async () => (await state()).notes.length === 1, 'saved UI note');
    s = await state(); const first = s.sessionId, noteId = s.notes[0].id;
    s = await request('/notes/add', { text: 'Check the transition', category: 'motion', startSec: 1.2, endSec: 1.5, expectedRevision: s.revision });
    const beforeTransport = playerReport.positionSec;
    s = await request('/transport', { action: 'play', expectedRevision: s.revision });
    assert.equal(s.position.mode, 'continuous-preview');
    await new Promise((resolve) => setTimeout(resolve, 400));
    s = await request('/transport', { action: 'pause', expectedRevision: s.revision });
    assert.equal(s.position.mode, 'paused-preview');
    assert.ok(playerReport.playing && playerReport.id === playerId && playerReport.positionSec > beforeTransport);
    s = await request('/notes/jump', { id: noteId, expectedRevision: s.revision });
    assert.equal(s.position.frameIndex, 30);
    const oldRevision = s.revision;
    s = await request('/sessions/create', { title: 'Second review', expectedRevision: s.revision });
    assert.equal(s.notes.length, 0);
    s = await request('/sessions/select', { id: first, expectedRevision: s.revision });
    await assert.rejects(request('/seek', { frameIndex: 0, expectedRevision: oldRevision }), { code: 'SESSION_CONFLICT' });
    assert.equal(s.notes.length, 2);
    assert.deepEqual(s.range, { startSec: 0.8, endSec: 1.9 });
    const project = path.join(runDirectory, 'framewright/project.json');
    await fs.mkdir(path.dirname(project), { recursive: true });
    await run(python, [cli, 'create', project, '--goal', 'Generated STUDIO Mac qualification', '--note', 'Disposable test project']);
    await run(python, [cli, 'asset', project, 'film', '--kind', 'video-export']);
    await run(python, [cli, 'retain', project, 'film', files.vfr]);
    dialogTarget = project;
    await evaluate('document.querySelector("[data-panel=framewright]").click()');
    await waitFor(() => evaluate('!document.getElementById("framewright-choose").disabled'), 'project picker');
    await evaluate('document.getElementById("framewright-choose").click()');
    await waitFor(async () => !!(await state()).binding, 'Framewright binding');
    s = await request('/framewright/import', { subject: 'output:film', expectedRevision: (await state()).revision });
    await assert.rejects(request('/open', { path: files.fractional, expectedRevision: s.revision }), { code: 'OUTSIDE_ROOT' });
    s = await request('/range', { startSec: 0.8, endSec: 1.9, expectedRevision: s.revision });
    const accepted = await request('/export', { expectedRevision: s.revision });
    await waitFor(async () => ['complete', 'failed'].includes((await state()).job?.phase), 'range export');
    s = await state(); assert.equal(s.job.id, accepted.jobId); assert.equal(s.job.phase, 'complete', JSON.stringify(s.job.error));
    const exchange = await request('/framewright/export', { expectedRevision: s.revision });
    assert.equal(exchange.artifactIds.length, 5);
    assert.equal((await request('/framewright/export', { expectedRevision: s.revision })).unchanged, true);
    const checkpoint = JSON.parse(await fs.readFile(project, 'utf8'));
    assert.equal(Object.keys(checkpoint.artifacts).length, 6);
    assert.equal(checkpoint.journal[0].result, 'pending');
    s = await request('/notes/update', { id: noteId, status: 'resolved', expectedRevision: (await state()).revision });
    await request('/notes/jump', { id: noteId, expectedRevision: s.revision });
    const beforeClose = await state();
    studioWindow.close();
    await waitFor(() => studioWindow.isDestroyed(), 'STUDIO close');
    assert.ok(playerReport.playing && playerReport.id === playerId);
    openMenu(); await waitStudio();
    await waitFor(async () => (await state()).position?.mode === 'confirmed-still', 'session restored');
    const restored = await state();
    assert.equal(restored.sessionId, first);
    assert.equal(restored.position.frameIndex, beforeClose.position.frameIndex);
    assert.equal(restored.notes[0].status, 'resolved');
    assert.equal(restored.binding.subject, 'output:film');
    assert.equal(restored.job.phase, 'complete');
    // Persisted job history belongs to the workspace, not the new export engine.
    // Exercise the real window-close path after each terminal-history restore.
    const completeJob = structuredClone(restored.job);
    const closeCases = [];
    studioWindow.close();
    await waitFor(() => studioWindow.isDestroyed(), 'close before terminal-history cases');
    for (const phase of ['interrupted', 'cancelled', 'unavailable', 'complete']) {
        const library = path.join(profile, 'studio/library.json');
        const saved = JSON.parse(await fs.readFile(library, 'utf8'));
        const record = saved.sessions.find((entry) => entry.id === saved.activeId);
        record.job = { ...completeJob, phase };
        if (phase === 'interrupted') { delete record.job.directory; record.job.error = { code: 'INTERRUPTED', message: 'Test interrupted history' }; }
        if (phase === 'unavailable') record.job.error = { code: 'OUTPUT_UNAVAILABLE' };
        await fs.writeFile(library, JSON.stringify(saved, null, 2), { mode: 0o600 });
        openMenu(); await waitStudio();
        const history = await state();
        assert.equal(history.job.phase, phase);
        assert.equal(history.notes[0].id, noteId);
        assert.equal(history.notes[0].status, 'resolved');
        assert.equal(history.position.frameIndex, beforeClose.position.frameIndex);
        const position = playerReport.positionSec;
        studioWindow.close();
        await waitFor(() => studioWindow.isDestroyed(), 'close restored ' + phase);
        await waitFor(() => playerReport.playing && playerReport.id === playerId && playerReport.positionSec > position, 'PLAYER continues after ' + phase);
        const retained = JSON.parse(await fs.readFile(library, 'utf8'));
        const closed = retained.sessions.find((entry) => entry.id === retained.activeId);
        assert.equal(closed.job.phase, phase);
        assert.equal(closed.notes[0].id, noteId);
        closeCases.push(phase);
    }
    report.checks.closeRestoredTerminalHistory = closeCases;
    openMenu(); await waitStudio();
    report.comparison = await require('./studio-ab-scenario')({ request, state, evaluate, waitFor, files, project,
        studio: () => studioWindow, output: directory, openMenu, waitStudio, player: () => playerReport });
    assert.ok(playerReport.playing && playerReport.id === playerId && playerReport.positionSec > playerPosition);
    await waitFor(() => evaluate('document.querySelectorAll("#notes .note").length === 2'), 'visible restored notes');
    await waitFor(() => evaluate('!document.getElementById("note-save").disabled && document.getElementById("mode").textContent === "CONFIRMED STILL"'), 'restored UI ready');
    await fs.writeFile(path.join(directory, 'studio.png'), (await studioWindow.webContents.capturePage()).toPNG());
    report.checks = { ...report.checks, independentPartitions: 'pass', playerContinuesDuringStudioTransport: 'pass', sessionsAndRanges: 'pass',
        uiNotesAndResolution: 'pass', staleCommands: 'pass', framewrightRetainedSource: 'pass', sourceFileGrant: 'pass',
        fiveArtifactExchange: 'pass', idempotentExchange: 'pass', closedWindowRestore: 'pass' };
    report.sessionId = first; report.noteCount = restored.notes.length; report.frame = restored.position;
    report.exchange = { artifactCount: exchange.artifactIds.length, observation: 'technical/pending', sourceHash: checkpoint.artifacts.film.file.sha256 };
    report.result = 'pass';
}).catch(async (error) => {
    report.result = 'fail'; report.error = error.stack; console.error(error);
    report.windows = BrowserWindow.getAllWindows().map((w) => ({ id: w.id, title: w.getTitle(), url: w.webContents.getURL() }));
    const live = studioWindow && !studioWindow.isDestroyed() ? studioWindow : null;
    if (live) {
        report.dom = await live.webContents.executeJavaScript('JSON.stringify({notes:document.querySelectorAll("#notes .note").length,status:document.getElementById("status").textContent,mode:document.getElementById("studio-mode").textContent})');
        await fs.writeFile(path.join(directory, 'failure.png'), (await live.webContents.capturePage()).toPNG());
    }
}).finally(async () => {
    clearTimeout(timeout); report.finishedAt = new Date().toISOString();
    await fs.mkdir(directory, { recursive: true }); await fs.writeFile(path.join(directory, 'qualification.json'), JSON.stringify(report, null, 2));
    console.log('STUDIO_WORKSPACE ' + report.result.toUpperCase());
    if (report.result === 'fail') app.exit(1);
    else app.quit();
});
