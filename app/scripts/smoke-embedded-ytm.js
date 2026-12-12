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
const silent = taggedWav({ title: 'Silent fixture', seconds: 40, frequency: 0 });
const html = `<!doctype html><meta charset="utf-8"><title>YouTube Music</title><button aria-label="Далее" onclick="window.wrongButton=true">Carousel decoy</button><div aria-label="Now playing"><span id="track-title">First fixture</span><span><button>Generated audio</button></span></div><div aria-label="PLAYBACK_CONTROLS"><button id="next" aria-label="Далее">Next</button><button id="prev" aria-label="Назад">Prev</button></div><audio src="/one.wav" crossorigin="anonymous"></audio><script>const a=document.querySelector('audio');let index=0;function select(n){index=n;const title=['First fixture','Second fixture','Silent fixture'][index];document.querySelector('#track-title').textContent=title;navigator.mediaSession.metadata=new MediaMetadata({title,artist:'Generated audio',album:'Fixture album'});}select(0);document.querySelector('#next').onclick=()=>{select(Math.min(2,index+1));a.src=index===2?'/silent.wav':'/two.wav';a.play();};document.querySelector('#prev').onclick=()=>{select(Math.max(0,index-1));a.src='/one.wav';a.play();};</script>`;
const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (!req.url.endsWith('.wav')) { res.setHeader('Content-Type', 'text/html'); res.end(html); return; }
    const audio = req.url === '/silent.wav' ? silent : taggedAudio;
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
const taggedAudio = audio;
let player, recorder, state, track, failure, finished = false, wave, waveCount = 0;
const deadline = setTimeout(() => finish(Error('Embedded player smoke timed out')), 45000);
function finish(error) {
    if (finished) return; finished = true; clearTimeout(deadline);
    player?.close(); if (recorder?.recording) recorder.stop(); server.close();
    console.log(error ? 'EMBEDDED_YTM_SMOKE FAIL: ' + (error.stack || error) : 'EMBEDDED_YTM_SMOKE PASS: isolated embedded playback, metadata, transport, hidden audio, native-window hide, capture PCM/pause/save and source pause. Generated fixture only; Google sign-in untested.');
    if (!process.env.TONFELD_SMOKE_PARENT_CLEANUP) fs.rmSync(temporary, { recursive: true, force: true }); if (error) app.exit(1); else setImmediate(() => app.quit());
}
async function waitFor(predicate, label) {
    const start = Date.now(); while (Date.now() - start < 8000) { if (failure) throw failure; if (await predicate()) return; await new Promise((resolve) => setTimeout(resolve, 40)); }
    throw Error('Timed out: ' + label + '; state=' + JSON.stringify(state) + '; track=' + track?.title + '; wave=' + JSON.stringify(wave?.type === 'wave' ? { type: 'wave', min: Math.min(...wave.data), max: Math.max(...wave.data) } : wave));
}
app.whenReady().then(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const withinFixture = (url) => { try { return new URL(url).origin === origin; } catch { return false; } };
    // Test-process dependency injection only; the production app supplies no alternate entry or origin policy.
    player = new EmbeddedYtm({ electron, entry: origin + '/', allowNavigation: withinFixture, isMusic: withinFixture });
    recorder = new RadioRecorder({ directory: temporary });
    player.on('track', (value) => { track = value; }); player.on('state', (value) => { state = value; });
    player.on('wave', (value) => { wave = value; if (value.type === 'wave') waveCount++; });
    player.on('capture', (value) => {
        if (value.action === 'ready') { recorder.start('Internal sample'); player.captureControl({ active: true, paused: false, session: value.session }); }
        else if (value.action === 'chunk') recorder.chunk(value.data);
        else if (value.action === 'error') failure = Error(value.message);
    });
    ipcMain.on('ytm-internal-report', (event, value) => player.report(event, value));
    player.activate();
    await waitFor(() => track?.title === 'First fixture' && state?.durationSec > 39, 'embedded metadata');
    player.command({ cmd: 'playPause' }); await waitFor(() => state?.playing && state.positionSec > 0.2, 'embedded audio');
    await waitFor(() => wave?.type === 'wave' && Math.max(...wave.data) - Math.min(...wave.data) > 10, 'real audio waveform');
    player.setVisualizerVisible(false); const beforeHide = waveCount, beforePosition = state.positionSec;
    await new Promise((resolve) => setTimeout(resolve, 300)); assert.equal(waveCount, beforeHide);
    await waitFor(() => state.positionSec > beforePosition && state.playing, 'hidden visualizer leaves audio playing');
    player.setVisualizerVisible(true); await waitFor(() => waveCount > beforeHide, 'visualizer resumes');
    player.open(); assert.equal(player.window.isVisible(), true);
    player.window.close(); await waitFor(() => !player.window.isVisible(), 'close hides window');
    const before = state.positionSec; await waitFor(() => state.positionSec > before + 0.6 && state.playing, 'hidden audio continues');
    player.command({ cmd: 'seek', valueSec: 8 }); await waitFor(() => state.positionSec >= 8, 'seek');
    player.command({ cmd: 'setVolume', value: 0.3 }); await waitFor(() => Math.abs(track.volume - 0.3) < 0.01, 'volume feedback');
    player.command({ cmd: 'next' }); await waitFor(() => track.title === 'Second fixture' && state.playing && state.positionSec > 0.1 && state.positionSec < 4, 'next track');
    assert.equal(await player.window.webContents.executeJavaScript('!!window.wrongButton'), false, 'never click a page carousel');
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
    player.command({ cmd: 'next' }); await waitFor(() => track.title === 'Silent fixture' && state.playing && wave?.type === 'wave' && wave.data.every((x) => Math.abs(x - 128) < 2), 'silence yields a flat real waveform');
    player.command({ cmd: 'prev' }); await waitFor(() => track.title === 'Second fixture' && wave?.type === 'wave' && Math.max(...wave.data) - Math.min(...wave.data) > 10, 'previous restores real audio waveform');
    player.deactivate(); await waitFor(() => player.state?.playing === false, 'source change pauses internal media');
    assert.equal(player.command({ cmd: 'playPause' }), false);
    player.activate(); assert.equal(player.window.webContents.getURL().startsWith(origin), true);
    finish();
}).catch(finish);
