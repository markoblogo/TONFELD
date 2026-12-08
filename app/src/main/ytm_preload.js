// Sandboxed isolated world. No API is exposed to the remote page.
const { ipcRenderer } = require('electron');
let capture = null, pendingCapture = '', captureGeneration = 0, lastTrack = '';
const media = () => document.querySelector('video') || document.querySelector('audio');
const send = (value) => ipcRenderer.send('ytm-internal-report', value);
function stopCapture() {
    captureGeneration++; pendingCapture = '';
    if (!capture) return;
    const old = capture; capture = null; old.node.onaudioprocess = null; old.node.disconnect(); old.source.disconnect(); old.gain.disconnect();
    old.stream.getTracks().forEach((t) => t.stop()); old.context.close().catch(() => {});
}
async function record(session) {
    stopCapture();
    const generation = captureGeneration; pendingCapture = session;
    const audio = media();
    let context, stream;
    try {
        if (!audio || audio.paused || typeof audio.captureStream !== 'function') throw new Error('Start a track before recording. This browser must support media capture.');
        stream = audio.captureStream();
        if (!stream.getAudioTracks().length) throw new Error('This track does not expose a recordable audio stream.');
        context = new AudioContext({ sampleRate: 48000 }); await context.resume();
        if (generation !== captureGeneration) { stream.getTracks().forEach((t) => t.stop()); context.close().catch(() => {}); return; }
        pendingCapture = '';
        if (context.sampleRate !== 48000) throw new Error('YouTube capture needs a 48 kHz audio context.');
        const source = context.createMediaStreamSource(stream), node = context.createScriptProcessor(4096, 2, 2), gain = context.createGain();
        gain.gain.value = 0; source.connect(node); node.connect(gain); gain.connect(context.destination);
        const state = capture = { session, context, stream, source, node, gain, active: false, paused: false, sequence: 0 };
        node.onaudioprocess = ({ inputBuffer }) => {
            if (capture !== state || !state.active || state.paused) return;
            const a = inputBuffer.getChannelData(0), b = inputBuffer.numberOfChannels > 1 ? inputBuffer.getChannelData(1) : a;
            const pcm = new Float32Array(a.length * 2);
            for (let i = 0; i < a.length; i++) { pcm[i * 2] = a[i]; pcm[i * 2 + 1] = b[i]; }
            send({ type: 'capture', action: 'chunk', session, sequence: state.sequence++, data: pcm.buffer });
        };
        stream.getAudioTracks()[0].addEventListener('ended', () => { if (capture === state) { send({ type: 'capture', action: 'ended', session }); stopCapture(); } }, { once: true });
        send({ type: 'capture', action: 'ready', session });
    } catch (error) {
        stream?.getTracks().forEach((t) => t.stop()); context?.close().catch(() => {});
        if (generation === captureGeneration) { pendingCapture = ''; send({ type: 'capture', action: 'error', session, message: error.message }); }
    }
}
ipcRenderer.on('ytm-internal-capture', (_event, state) => {
    if (state.session !== (capture?.session || pendingCapture)) return;
    if (!state.active) stopCapture(); else if (capture) { capture.active = true; capture.paused = !!state.paused; }
});
ipcRenderer.on('ytm-internal-command', async (_event, command) => {
    const audio = media(), bar = document.querySelector('ytmusic-player-bar');
    try {
        if (command.cmd === 'record') { await record(command.session); return; }
        if (command.cmd === 'pause') { audio?.pause(); return; }
        if (command.cmd === 'playPause' && audio) { if (audio.paused) await audio.play(); else audio.pause(); return; }
        if (command.cmd === 'seek' && audio && Number.isFinite(command.valueSec) && command.valueSec >= 0) { audio.currentTime = Math.min(command.valueSec, Number.isFinite(audio.duration) ? audio.duration : command.valueSec); return; }
        if (command.cmd === 'setVolume' && audio && Number.isFinite(command.value) && command.value >= 0 && command.value <= 1) { audio.volume = command.value; return; }
        const selectors = { next: '.next-button', prev: '.previous-button', playPause: '#play-pause-button', like: 'tp-yt-paper-icon-button.like, #button-shape-like', shuffle: '.shuffle', repeat: '.repeat' };
        if (selectors[command.cmd]) {
            const button = bar?.querySelector(selectors[command.cmd]);
            if (button) button.click(); else send({ type: 'notice', message: 'This YouTube Music control is not available on the current page. Use OPEN.' });
        }
    } catch { send({ type: 'notice', message: 'YouTube Music needs your attention. Press OPEN and start playback.' }); }
});
window.addEventListener('DOMContentLoaded', () => {
    const report = () => {
        const audio = media(), bar = document.querySelector('ytmusic-player-bar');
        const title = bar?.querySelector('.title')?.textContent?.trim().slice(0, 300);
        if (title) {
            const track = { type: 'track', title, artist: (bar.querySelector('.byline')?.textContent?.trim() || 'YouTube Music').slice(0, 300), volume: audio?.volume };
            const key = JSON.stringify(track);
            if (key !== lastTrack) { lastTrack = key; send(track); }
        }
        if (audio) send({ type: 'state', playing: !audio.paused && !audio.ended, positionSec: Number.isFinite(audio.currentTime) ? audio.currentTime : 0, durationSec: Number.isFinite(audio.duration) ? audio.duration : 0 });
    };
    report(); const timer = setInterval(report, 500);
    window.addEventListener('beforeunload', () => { clearInterval(timer); stopCapture(); }, { once: true });
});
