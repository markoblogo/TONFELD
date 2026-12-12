// Synthetic HTTPS responses in an isolated test session. No real account or Google request is used.
const electron = require('electron');
const { app, ipcMain, session } = electron;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EmbeddedYtm } = require('../src/main/embedded_ytm');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'tonfeld-signin-navigation-'));
app.setPath('userData', temporary); app.disableHardwareAcceleration();
let player, finished = false, verifiedPost = false, reachedHandoff = false, reachedRegional = false, reachedSignin = false, track;
const notices = [];
const deadline = setTimeout(() => finish(Error('Synthetic sign-in navigation timed out')), 20000);
function finish(error) {
    if (finished) return; finished = true; clearTimeout(deadline); player?.close();
    console.log(error ? 'SIGNIN_NAVIGATION_SMOKE FAIL: ' + (error.stack || error) : 'SIGNIN_NAVIGATION_SMOKE PASS: synthetic form POST, Google-account to YouTube-account 302 handoff including the French account host, signin return, music-only IPC and visible blocked destination. No real Google authentication tested.');
    if (!process.env.TONFELD_SMOKE_PARENT_CLEANUP) fs.rmSync(temporary, { recursive: true, force: true }); if (error) app.exit(1); else setImmediate(() => app.quit());
}
async function waitFor(predicate, label) {
    const start = Date.now(); while (Date.now() - start < 6000) { if (await predicate()) return; await new Promise((resolve) => setTimeout(resolve, 40)); }
    throw Error('Timed out: ' + label);
}
app.whenReady().then(async () => {
    const isolated = session.fromPartition('persist:tonfeld-ytm', { cache: false });
    await isolated.protocol.handle('https', async (request) => {
        const url = new URL(request.url);
        if (url.hostname === 'music.youtube.com' && url.pathname === '/') return new Response('<a id="signin" href="https://accounts.google.com/challenge">Generated sign-in fixture</a>', { headers: { 'content-type': 'text/html' } });
        if (url.hostname === 'accounts.google.com' && url.pathname === '/challenge') return new Response('<form method="POST" action="/verify"><input name="fixture" value="generated-factor"><button id="next">Next fixture step</button></form><ytmusic-player-bar><span class="title">Untrusted auth-page title</span></ytmusic-player-bar>', { headers: { 'content-type': 'text/html' } });
        if (url.hostname === 'accounts.google.com' && url.pathname === '/verify') {
            verifiedPost = request.method === 'POST' && (await request.text()) === 'fixture=generated-factor';
            return Response.redirect('https://accounts.youtube.com/accounts/SetSID?sidt=synthetic-fixture', 302);
        }
        if (url.hostname === 'accounts.youtube.com' && url.pathname === '/accounts/SetSID') { reachedHandoff = true; return Response.redirect('https://accounts.google.fr/accounts/SetSID?sidt=synthetic-regional-fixture', 302); }
        if (url.hostname === 'accounts.google.fr' && url.pathname === '/accounts/SetSID') { reachedRegional = true; return Response.redirect('https://www.youtube.com/signin?action_handle_signin=true', 302); }
        if (url.hostname === 'www.youtube.com' && url.pathname === '/signin') { reachedSignin = true; return Response.redirect('https://music.youtube.com/library', 302); }
        if (url.hostname === 'music.youtube.com' && url.pathname === '/library') return new Response('<ytmusic-player-bar><span class="title">Signed-in synthetic fixture</span><span class="byline">Generated metadata</span></ytmusic-player-bar><a id="blocked" href="https://untrusted.invalid/secret-path?code=synthetic-secret">Blocked fixture destination</a>', { headers: { 'content-type': 'text/html' } });
        return new Response('Not a fixture route', { status: 404 });
    });
    player = new EmbeddedYtm({ electron });
    player.on('track', (value) => { track = value; }); player.on('notice', (value) => notices.push(value));
    ipcMain.on('ytm-internal-report', (event, value) => player.report(event, value));
    player.activate();
    const evaluate = (code) => player.window.webContents.executeJavaScript(code, true);
    await waitFor(() => player.window.webContents.getURL() === 'https://music.youtube.com/' && !player.window.webContents.isLoading(), 'entry fixture');
    await evaluate('document.getElementById("signin").click()');
    await waitFor(() => player.window.webContents.getURL() === 'https://accounts.google.com/challenge' && !player.window.webContents.isLoading(), 'account fixture');
    assert.equal(track, undefined, 'account page has no privileged music reports');
    await evaluate('document.getElementById("next").click()');
    await waitFor(() => track?.title === 'Signed-in synthetic fixture', 'complete simulated session handoff');
    assert.equal(verifiedPost, true); assert.equal(reachedHandoff, true); assert.equal(reachedRegional, true); assert.equal(reachedSignin, true);
    await evaluate('document.getElementById("blocked").click()');
    await waitFor(() => notices.some((value) => value.includes('untrusted.invalid')), 'blocked navigation is visible');
    assert.equal(player.window.webContents.getURL(), 'https://music.youtube.com/library');
    const diagnostics = player.diagnostics(); assert.ok(diagnostics.events.some((e) => e.host === 'accounts.youtube.com'));
    assert.equal(/synthetic-secret|synthetic-fixture|synthetic-regional-fixture|secret-path|generated-factor/.test(JSON.stringify(diagnostics)), false);
    finish();
}).catch(finish);
