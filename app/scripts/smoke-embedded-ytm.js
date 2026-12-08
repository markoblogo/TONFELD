const electron = require('electron');
const { app, ipcMain } = electron;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { taggedWav } = require('./audio-fixture');
const { EmbeddedYtm } = require('../src/main/embedded_ytm');
const { RadioRecorder } = require('../src/main/radio_recorder');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'tonfeld-internal-ytm-'));
app.setPath('userData', temporary); app.disableHardwareAcceleration(); app.commandLine.appendSwitch('mute-audio');
const audio = taggedWav({ title: 'Internal fixture', seconds: 40 });
const html = `<!doctype html><meta charset="utf-8"><title>Generated internal-player fixture</title><ytmusic-player-bar><span class="title">First fixture</span><span class="byline">Generated audio</span><button class="next-button">Next</button><button class="previous-button">Prev</button></ytmusic-player-bar><audio src="/one.wav" crossorigin="anonymous"></audio><script>const a=document.querySelector('audio');document.querySelector('.next-button').onclick=()=>{document.querySelector('.title').textContent='Second fixture';a.src='/two.wav';a.play();};document.querySelector('.previous-button').onclick=()=>{document.querySelector('.title').textContent='First fixture';a.src='/one.wav';a.play();};</script>`;
const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (!req.url.endsWith('.wav')) { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
    res.setHeader('Content-Type', 'audio/wav'); res.setHeader('Accept-Ranges', 'bytes');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
        const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), audio.length - 1) : audio.length - 1;
        if (start >= audio.length || end < start) { res.writeHead(416, { 'Content-Range': 'bytes */' + audio.length }); res.end(); return; }
        res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${audio.length}`, 'Content-Length': end - start + 1 });
        res.end(audio.subarray(start, end + 1)); return;
    }
    res.setHeader('Content-Length', audio.length); res.end(audio);
});
let player, recorder, state, track, failure, finished = false;
const deadline = setTimeout(() => finish(Error('Embedded player smoke timed out')), 45000);
function finish(error) {
    if (finished) return; finished = true; clearTimeout(deadline);
    player?.close(); if (recorder?.recording) recorder.stop(); server.close();
    console.log(error ? 'EMBEDDED_YTM_SMOKE FAIL: ' + (error.stack || error) : 'EMBEDDED_YTM_SMOKE PASS: isolated embedded playback, metadata, transport, hidden audio, native-window hide, capture PCM/pause/save and source pause. Generated fixture only; Google sign-in untested.');
    fs.rmSync(temporary, { recursive: true, force: true }); app.exit(error ? 1 : 0);
}
async function waitFor(predicate, label) {
    const start = Date.now(); while (Date.now() - start < 8000) { if (failure) throw failure; if (await predicate()) return; await new Promise((resolve) => setTimeout(resolve, 40)); }
    throw Error('Timed out: ' + label + '; state=' + JSON.stringify(state));
}
app.whenReady().then(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const withinFixture = (url) => { try { return new URL(url).origin === origin; } catch { return false; } };
    // Test-process dependency injection only; the production app supplies no alternate entry or origin policy.
    player = new EmbeddedYtm({ electron, entry: origin + '/', allowNavigation: withinFixture, isMusic: withinFixture });
    recorder = new RadioRecorder({ directory: temporary });
    player.on('track', (value) => { track = value; }); player.on('state', (value) => { state = value; });
    player.on('capture', (value) => {
        if (value.action === 'ready') { recorder.start('Internal sample'); player.captureControl({ active: true, paused: false, session: value.session }); }
        else if (value.action === 'chunk') recorder.chunk(value.data);
        else if (value.action === 'error') failure = Error(value.message);
    });
    ipcMain.on('ytm-internal-report', (event, value) => player.report(event, value));
    player.activate();
    await waitFor(() => track?.title === 'First fixture' && state?.durationSec > 39, 'embedded metadata');
    player.command({ cmd: 'playPause' }); await waitFor(() => state?.playing && state.positionSec > 0.2, 'embedded audio');
    player.open(); assert.equal(player.window.isVisible(), true);
    player.window.close(); await waitFor(() => !player.window.isVisible(), 'close hides window');
    const before = state.positionSec; await waitFor(() => state.positionSec > before + 0.6 && state.playing, 'hidden audio continues');
    player.command({ cmd: 'seek', valueSec: 8 }); await waitFor(() => state.positionSec >= 8, 'seek');
    player.command({ cmd: 'setVolume', value: 0.3 }); await waitFor(() => Math.abs(track.volume - 0.3) < 0.01, 'volume feedback');
    player.command({ cmd: 'next' }); await waitFor(() => track.title === 'Second fixture' && state.playing && state.positionSec > 0.1 && state.positionSec < 4, 'next track');
    const session = 'a'.repeat(32); player.startCapture(session);
    await waitFor(() => recorder.bytes > 8192, 'real media capture PCM');
    recorder.togglePause(); player.captureControl({ active: true, paused: true, session });
    const paused = recorder.bytes; await new Promise((resolve) => setTimeout(resolve, 250)); assert.equal(recorder.bytes, paused);
    recorder.togglePause(); player.captureControl({ active: true, paused: false, session });
    await waitFor(() => recorder.bytes > paused + 8192, 'capture resume');
    player.stopCapture(); recorder.stop();
    const destination = path.join(temporary, 'sample.wav'); await recorder.save(destination);
    const wav = fs.readFileSync(destination); assert.equal(wav.toString('ascii', 0, 4), 'RIFF'); assert.equal(wav.readUInt32LE(24), 48000);
    assert.ok([...wav.subarray(44)].some((value) => value !== 0), 'captured PCM is nonzero');
    player.deactivate(); await waitFor(() => player.state?.playing === false, 'source change pauses internal media');
    assert.equal(player.command({ cmd: 'playPause' }), false);
    player.activate(); assert.equal(player.window.webContents.getURL().startsWith(origin), true);
    finish();
}).catch(finish);
