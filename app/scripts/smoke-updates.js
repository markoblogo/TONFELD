// Isolated generated release/installer only. Native installer execution and quit are intercepted.
const electron = require('electron');
const { app, shell, dialog } = electron;
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const assert = require('node:assert/strict');
const { AppUpdates } = require('../src/main/app_updates');
const { UpdatesWindow } = require('../src/main/update_ui');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'tonfeld-update-ui-'));
app.setPath('userData', temporary); app.disableHardwareAcceleration();
fs.writeFileSync(path.join(temporary, 'settings.json'), 'profile sentinel');
let response = 1, dialogCount = 0, opened = '', quit = false, window, finished = false;
app.quit = () => { quit = true; }; shell.openPath = async (file) => { opened = file; return ''; };
dialog.showMessageBox = async () => { dialogCount++; return { response }; };
const deadline = setTimeout(() => finish(Error('Update UI smoke timed out')), 20000);
function finish(error) {
    if (finished) return; finished = true; clearTimeout(deadline); window?.destroy(); if (!process.env.TONFELD_SMOKE_PARENT_CLEANUP) fs.rmSync(temporary, { recursive: true, force: true });
    console.log(error ? 'UPDATES_DESKTOP_SMOKE FAIL: ' + (error.stack || error) : 'UPDATES_DESKTOP_SMOKE PASS: stable release discovery, inert release-note text, download/hash verification, cancellation, installer handoff/quit, preference and retained profile. Generated package only; no installer executed.');
    app.exit(error ? 1 : 0);
}
async function waitFor(fn, label) { const start = Date.now(); while (Date.now() - start < 6000) { if (await fn()) return; await new Promise((resolve) => setTimeout(resolve, 40)); } throw Error('Timed out: ' + label); }
app.whenReady().then(async () => {
    const payload = Buffer.from('Generated installer; never executed'), name = 'TONFELD-0.12.0-mac.dmg';
    const hash = crypto.createHash('sha256').update(payload).digest('hex'), root = 'https://github.com/markoblogo/TONFELD/releases/download/v0.12.0/';
    const release = { tag_name: 'v0.12.0', draft: false, prerelease: false, body: '<img src=x onerror=alert(1)>\nGenerated update notes', assets: [{ name, size: payload.length, browser_download_url: root + name, digest: 'sha256:' + hash }, { name: 'SHA256SUMS', browser_download_url: root + 'SHA256SUMS' }] };
    const updater = new AppUpdates({ current: '0.11.3', directory: path.join(temporary, 'updates'), platform: 'darwin', arch: 'arm64', transport: async (url) => Readable.from([Buffer.from(url.endsWith('/latest') ? JSON.stringify(release) : url.endsWith('/SHA256SUMS') ? hash + '  ' + name : payload)]) });
    let automatic = true;
    const ui = new UpdatesWindow({ electron, updater, isRecording: () => false, getAutomatic: () => automatic, setAutomatic: (value) => { automatic = value; } });
    ui.open(); window = ui.window; const evaluate = (code) => window.webContents.executeJavaScript(code, true);
    await waitFor(() => !window.webContents.isLoading() && updater.state.phase === 'available', 'available release');
    await waitFor(() => evaluate('document.getElementById("notes").textContent.includes("Generated update notes")'), 'release notes');
    assert.equal(await evaluate('document.querySelectorAll("#notes img").length'), 0);
    await evaluate('document.getElementById("automatic").click()'); await waitFor(() => !automatic, 'automatic preference');
    await evaluate('document.getElementById("download").click()'); await waitFor(() => updater.state.phase === 'ready', 'verified download');
    await evaluate('document.getElementById("install").click()'); await waitFor(() => dialogCount === 1, 'installer cancellation'); assert.equal(opened, ''); assert.equal(quit, false);
    fs.writeFileSync(path.join(__dirname, '../updates-smoke.png'), (await window.webContents.capturePage()).toPNG());
    response = 0; await evaluate('document.getElementById("install").click()'); await waitFor(() => quit, 'explicit installer handoff');
    assert.equal(path.basename(opened), name); assert.equal(fs.readFileSync(path.join(temporary, 'settings.json'), 'utf8'), 'profile sentinel');
    finish();
}).catch(finish);
