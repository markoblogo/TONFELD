const { app, dialog, ipcMain } = require('electron');
require('electron').shell.openExternal = async () => {};
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { taggedWav } = require('./audio-fixture');
const { RadioLibrary } = require('../src/main/radio_library');
const network = require('../src/main/radio_network');
// Keep real curated channels out of the generated-audio transport fixture.
require('../src/main/fm_catalog').areas = [];
require('../src/main/radio_frequency_provider').FranceFrequencyProvider.prototype.lookup = async () => { throw new Error('Isolated generated-audio fixture.'); };
require('../src/main/device_location').locateMac = async () => ({ lat: 47.22, lon: -1.55, label: 'Test location', countrycode: 'FR' });
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'ytmamp-radio-desktop-'));
const output = path.join(temporary, 'recorded.wav');
app.setPath('userData', temporary); app.setLoginItemSettings = () => {};
app.commandLine.appendSwitch('mute-audio'); app.disableHardwareAcceleration();
process.env.BRIDGE_TOKEN = 'isolated-radio-smoke'; process.env.INTEGRATION_PORT = '24883';
for (const key of ['INTEGRATION_HOST', 'LASTFM_ENABLED', 'LASTFM_API_KEY', 'LASTFM_API_SECRET', 'LASTFM_SESSION_KEY']) delete process.env[key];
const first = { name: 'Test Jazz 92.1 FM', url: 'https://radio.example.org/first', tags: 'jazz', countrycode: 'FR', language: 'French', state: 'Nantes', geo_lat: 47.22, geo_long: -1.55 };
const second = { ...first, name: 'Test Rock FM 101.3', url: 'https://radio.example.org/second', tags: 'rock' };
const online = { ...first, name: 'Internet Only', url: 'https://radio.example.org/online', geo_lat: null, geo_long: null };
const broken = { ...online, name: 'Broken station', url: 'https://radio.example.org/broken' };
const destination = { ...first, name: 'Menton Test FM 96.1', url: 'https://radio.example.org/menton', geo_lat: 43.78, geo_long: 7.5 };
const broadcast=(station,frequency)=>({name:station.name,aliases:[station.name],frequency,source:'https://example.org/fixture-frequency'});
require('../src/main/fm_catalog').areas=[
    {id:'test-nantes',label:'Nantes',countrycode:'FR',lat:47.22,lon:-1.55,radiusKm:25,stations:[broadcast(first,92.1),broadcast(second,101.3)]},
    {id:'test-menton',label:'Menton',countrycode:'FR',lat:43.78,lon:7.5,radiusKm:8,stations:[broadcast(destination,96.1)]}
];
network.RadioBrowser.prototype.search = async () => [first, second, online, broken, destination];
network.RadioBrowser.prototype.click = () => {};
const wav = taggedWav({ seconds: 60, frequency: 440 });
// Stub only the exported transport in this test process. Production has no LAN bypass.
network.createRadioMediaHandler = (resolve) => async (request) => {
    const station = resolve(new URL(request.url).pathname.slice(1));
    const body = new URL(request.url).hostname === 'radio-check' ? wav.subarray(0, 128 * 1024) : wav;
    return station?.name === broken.name ? new Response('not audio', { headers: { 'content-type': 'text/html', 'access-control-allow-origin': '*' } }) : new Response(body, { headers: { 'content-type': 'audio/wav', 'access-control-allow-origin': '*' } });
};
dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
let report; let record; let finished = false;
ipcMain.on('radio-audio-report', (_event, value) => { report = value; });
ipcMain.on('radio-record-chunk', (_event, value) => { record = value; });
const deadline = setTimeout(() => finish(new Error('Radio desktop smoke timed out')), 60000);
function finish(error) {
    if (finished) return; finished = true; clearTimeout(deadline);
    console.log(error ? 'RADIO_DESKTOP_SMOKE FAIL: ' + (error.stack || error) : 'RADIO_DESKTOP_SMOKE PASS: source, cards/search, local-only frequency queue, waveform, hide, recording pause/resume, PCM WAV save and source exclusivity');
    if (!process.env.TONFELD_SMOKE_PARENT_CLEANUP) fs.rmSync(temporary, { recursive: true, force: true }); if (error) app.exit(1); else setImmediate(() => app.quit());
}
async function waitFor(predicate, label) {
    const started = Date.now();
    while (Date.now() - started < 10000) { if (await predicate()) return; await new Promise((resolve) => setTimeout(resolve, 40)); }
    throw new Error('Timed out: ' + label);
}
async function run(window) {
    const evaluate = (code) => window.webContents.executeJavaScript(code, true);
    const action = (name, data = {}) => evaluate('window.electronAPI.radio(' + JSON.stringify(name) + ',' + JSON.stringify(data) + ')');
    assert.equal(await evaluate('document.getElementById("source-select").value'), 'local');
    await evaluate('window.electronAPI.setSource("radio")');
    await waitFor(() => evaluate('document.body.classList.contains("radio-mode")'), 'radio source');
    await evaluate('document.getElementById("queue-toggle").click(); document.getElementById("radio-search-form").requestSubmit()');
    await waitFor(() => evaluate('document.querySelectorAll("#radio-grid .album-card").length === 4'), 'radio cards');
    await waitFor(() => evaluate('document.getElementById("radio-notice").textContent.includes("1 unavailable hidden")'), 'broken stream is checked and hidden');
    assert.equal(report?.playing === true, false, 'muted catalog checks must not start the main player');
    assert.equal(await evaluate('document.getElementById("radio-grid").textContent.includes("Broken station")'), false);
    await waitFor(()=>evaluate('document.querySelector("#radio-grid .radio-brand-placeholder img")?.naturalWidth>0'),'missing station art uses TF');
    assert.equal(await evaluate('(() => {const a=document.querySelector(".radio-brand-placeholder").getBoundingClientRect(),b=document.querySelector(".radio-brand-placeholder img").getBoundingClientRect();return Math.abs(a.width-a.height)<1&&Math.abs(a.x+a.width/2-b.x-b.width/2)<1&&Math.abs(a.y+a.height/2-b.y-b.height/2)<1;})()'),true,'wordmark centered in square station artwork');
    assert.equal(await evaluate('document.querySelector("#brand-wordmark")?.naturalWidth>0'),true,'TONFELD wordmark loads');
    await evaluate('document.querySelector("#radio-grid .radio-card-actions button").click()');
    await evaluate('document.getElementById("radio-favorites").click()');
    await waitFor(()=>evaluate('document.querySelectorAll("#radio-grid .album-card").length===1'),'saved view contains the chosen station');
    await evaluate('document.querySelector("#radio-grid .radio-card-actions button").click()');
    await waitFor(()=>evaluate('document.querySelectorAll("#radio-grid .album-card").length===0'),'unsaving removes the card immediately');
    await evaluate('document.getElementById("radio-all").click()');
    await waitFor(()=>evaluate('document.querySelectorAll("#radio-grid .album-card").length===4'),'all stations restored');

    await evaluate('document.getElementById("radio-sort").value = "name"; document.getElementById("radio-sort").dispatchEvent(new Event("change"))');
    await waitFor(() => evaluate('document.querySelector("#radio-grid .album-name")?.textContent === "Internet Only"'), 'name sorting survives progressive checks');
    assert.equal(await evaluate('document.getElementById("radio-country") === null && document.getElementById("radio-city") === null'), true);
    await action('location', { lat: 47.22, lon: -1.55, label: 'Nantes', countrycode: 'FR' });
    await evaluate('document.getElementById("radio-local").click()');
    await waitFor(() => evaluate('document.querySelectorAll("#radio-grid .album-card").length === 2'), 'local frequency cards');
    assert.equal(await evaluate('document.querySelector(".radio-mhz").textContent'), '92.1 MHz');
    await evaluate('document.querySelector("#radio-grid .album-card").click()');
    await waitFor(() => report?.playing, 'radio audio');
    await waitFor(() => evaluate('window.canRecordRadio() && [...window.readRadioWave()].some(v => v !== 128)'), 'radio analyzer');
    await evaluate('document.getElementById("like-btn").click()');
    await waitFor(()=>evaluate('document.getElementById("like-btn").getAttribute("aria-pressed")==="true" && [...document.querySelectorAll("#radio-grid .radio-card")].some(c=>c.querySelector("[aria-current=true]") && c.querySelector(".radio-card-actions button").getAttribute("aria-pressed")==="true")'),'mini-player Save synchronizes the station card');
    await evaluate('document.getElementById("like-btn").click()');
    await waitFor(()=>evaluate('document.getElementById("like-btn").getAttribute("aria-pressed")==="false"'),'mini-player unsave');
    const id = report.id;
    await evaluate('document.getElementById("next-btn").click()');
    await waitFor(() => report?.playing && report.id !== id, 'next local station');
    assert.equal(await evaluate('document.getElementById("radio-frequency").textContent.startsWith("101.3 MHz")'), true);
    const stationAt101 = report.id;
    const revisionAt101 = report.revision;
    await evaluate('document.getElementById("prev-btn").click()');
    await waitFor(() => evaluate('document.getElementById("radio-frequency").textContent.includes("SEEK")'), 'animated seek starts');
    await evaluate('document.getElementById("next-btn").click()');
    await waitFor(() => report?.playing && report.id === stationAt101 && report.revision > revisionAt101, 'new seek supersedes old seek');
    assert.equal(await evaluate('document.getElementById("radio-frequency").textContent.startsWith("101.3 MHz")'), true);
    await evaluate('document.getElementById("radio-record").click()');
    await waitFor(() => record?.data?.byteLength > 0, 'PCM worklet recording');
    const bytesBefore = fs.statSync(fs.readdirSync(temporary).filter((name) => /^radio-recording-[a-f0-9]{24}\.wav$/.test(name)).map((name) => path.join(temporary, name))[0]).size;
    assert.ok(bytesBefore > 44);
    await evaluate('document.getElementById("radio-record-pause").click()');
    await waitFor(() => evaluate('document.getElementById("radio-record-pause").textContent === "REC"'), 'pause recording');
    const temporaryRecording = fs.readdirSync(temporary).find((name) => /^radio-recording-[a-f0-9]{24}\.wav$/.test(name));
    const pausedBytes = fs.statSync(path.join(temporary, temporaryRecording)).size;
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(fs.statSync(path.join(temporary, temporaryRecording)).size, pausedBytes);
    assert.equal(report.playing, true);
    await evaluate('document.getElementById("radio-record-pause").click()');
    await waitFor(() => fs.statSync(path.join(temporary, temporaryRecording)).size > pausedBytes, 'resume recording');
    await evaluate('document.getElementById("radio-record-stop").click()');
    await waitFor(async () => fs.existsSync(output) && await evaluate('document.getElementById("radio-record-status").textContent === "Recording saved."'), 'completed WAV save');
    const recorded = fs.readFileSync(output);
    assert.equal(recorded.readUInt32LE(40), recorded.length - 44); assert.equal(recorded.readUInt32LE(24), 48000);
    assert.ok(recorded.subarray(44).some((v) => v !== 0), 'saved WAV has audible PCM samples');
    fs.writeFileSync(path.join(__dirname, '../radio-library-smoke.png'),(await window.webContents.capturePage()).toPNG());
    await evaluate('document.getElementById("radio-collapse").click()');
    assert.equal(await evaluate('document.getElementById("radio-library").hidden'), true);
    await evaluate('document.getElementById("hide-btn").click()');
    await waitFor(() => !window.isVisible(), 'hide while radio plays');
    assert.equal(report.playing, true); window.show();
    // Compact radio controls and frequency strip must fit at every scale.
    for (const factor of [0.75, 1, 1.25, 1.5]) {
        window.webContents.setZoomFactor(factor); window.setContentSize(Math.round(360 * factor), Math.round(116 * factor));
        await new Promise((resolve) => setTimeout(resolve, 50));
        const fit = await evaluate('(()=>{const root=document.getElementById("container").getBoundingClientRect();return ["radio-dial","radio-record","volume-slider","close-btn"].every(id=>{const r=document.getElementById(id).getBoundingClientRect();return r.width>0&&r.right<=root.right+1&&r.bottom<=root.bottom+1;});})()');
        assert.equal(fit, true, 'compact radio fit at ' + factor);
    }
    window.webContents.setZoomFactor(1); window.setContentSize(360, 116);
    const beforeMove = { id: report.id, revision: report.revision };
    await action('location', { lat: 43.78, lon: 7.5, label: 'Menton', countrycode: 'FR' });
    assert.equal(report.id, beforeMove.id); assert.equal(report.revision, beforeMove.revision); assert.equal(report.playing, true);
    await evaluate('window.electronAPI.radio("snapshot").then(data=>{const picker=document.getElementById("radio-place");picker.value="test-nantes";picker.dispatchEvent(new Event("change"));});');
    await waitFor(async()=>!(await evaluate('document.getElementById("radio-place").disabled')) && (await action('snapshot')).selectedPlaceId==='test-nantes','saved city selection');
    await action('location',{lat:43.78,lon:7.5,label:'Menton',countrycode:'FR'});
    assert.equal((await action('snapshot')).location.label,'Nantes','GPS must preserve manual selection');
    await evaluate('document.getElementById("radio-place").value="";document.getElementById("radio-place").dispatchEvent(new Event("change"));');
    await waitFor(async()=>!(await evaluate('document.getElementById("radio-place").disabled')) && (await action('snapshot')).location.label==='Menton','return to device city');
    assert.equal(report.id,beforeMove.id);assert.equal(report.revision,beforeMove.revision);
    await evaluate('document.getElementById("next-btn").click()');
    await waitFor(() => report?.playing && report.id !== beforeMove.id, 'Next uses the new city queue');
    assert.equal(await evaluate('document.getElementById("radio-frequency").textContent.startsWith("96.1 MHz")'), true);
    fs.writeFileSync(path.join(__dirname, '../radio-smoke.png'), (await window.webContents.capturePage()).toPNG());
    await evaluate('window.electronAPI.setSource("local")');
    await waitFor(() => evaluate('!document.body.classList.contains("radio-mode")'), 'back to local');
    assert.equal(await evaluate('window.readRadioWave() === null'), true);
    const library = new RadioLibrary({ directory: temporary }); assert.equal(library.local().length, 1); assert.equal(library.local()[0].frequency, 96.1);
    finish();
}
app.on('browser-window-created', (_event, window) => window.webContents.once('did-finish-load', () => setTimeout(() => run(window).catch(finish), 80)));
fs.writeFileSync(path.join(app.getPath('userData'), 'settings.json'), JSON.stringify({ytmMode:'companion'}));
require('../src/main/main');
