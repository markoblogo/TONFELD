// A hidden preview's metadata events must not replace the confirmed canvas frame.
const { app } = require('electron');
app.on('window-all-closed', () => {});
const fs = require('node:fs/promises'), fsSync = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict');
const { run } = require('../src/studio-prototype/media');
const { createStudioWindow } = require('../src/studio/window');
const root = fsSync.realpathSync(fsSync.mkdtempSync(path.join(os.tmpdir(), 'tonfeld-frame-state-')));
app.setPath('userData', path.join(root, 'profile')); app.commandLine.appendSwitch('mute-audio');
let controller;
const deadline = setTimeout(() => { console.error('FRAME_STATE timeout'); app.exit(1); }, 30000);
app.whenReady().then(async () => {
    const source = path.join(root, 'source.mp4');
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=10:duration=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', source]);
    controller = await createStudioWindow({ root, directory: path.join(root, 'studio') });
    const w = controller.workspace; await w.open(source); await w.seek({ frameIndex: 6, expectedRevision: w.revision });
    assert.equal(await controller.window.webContents.executeJavaScript('document.getElementById("preview").hidden'), true);
    await controller.window.webContents.executeJavaScript('document.getElementById("preview").dispatchEvent(new Event("timeupdate"));true');
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(w.position.mode, 'confirmed-still', 'hidden preview metadata must not overwrite exact-frame state');
    assert.equal(w.position.frameIndex, 6);
    console.log('FRAME_STATE PASS');
}).catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
    clearTimeout(deadline); await controller?.close(); await fs.rm(root, { force: true, recursive: true }); app.exit(process.exitCode || 0);
});
