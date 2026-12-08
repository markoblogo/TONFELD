// Sandboxed isolated world. No API is exposed to the remote page.
const { ipcRenderer } = require('electron');
let capture = null, pendingCapture = '', captureGeneration = 0, lastTrack = '';
const media = () => {
    const elements = [...document.querySelectorAll('video,audio')];
    return elements.find((el) => !el.paused && !el.ended && el.readyState >= 2) || elements.find((el) => el.duration > 0) || elements[0];
};
const send = (value) => ipcRenderer.send('ytm-internal-report', value);
const clean = (value) => typeof value === 'string' ? value.trim().slice(0, 300) : '';
function nowPlaying() {
    const metadata = typeof navigator === 'undefined' ? null : navigator.mediaSession?.metadata;
    const bar = document.querySelector('ytmusic-player-bar');
    const current = document.querySelector('[aria-label="Now playing"], [aria-label="NOW_PLAYING"]');
    const pageTitle = clean(document.title).replace(/\s*[|–-]\s*YouTube Music$/i, '');
    return { title: clean(metadata?.title) || clean(bar?.querySelector('.title')?.textContent) || clean(current?.firstElementChild?.textContent) || (pageTitle.toLowerCase() !== 'youtube music' ? pageTitle : ''),
        artist: clean(metadata?.artist) || clean(bar?.querySelector('.byline')?.textContent) || clean(current?.children[1]?.querySelector('button,a')?.textContent) || 'YouTube Music', album: clean(metadata?.album) };
}
function clickControl(cmd) {
    // Scope modern accessible controls to the transport group, never page carousels or sign-in buttons.
    const root = document.querySelector('[aria-label="PLAYBACK_CONTROLS"]') || document.querySelector('ytmusic-player-bar');
    const selectors = { next: '.next-button', prev: '.previous-button', playPause: '#play-pause-button', like: 'tp-yt-paper-icon-button.like, #button-shape-like', shuffle: '.shuffle', repeat: '.repeat' };
    const labels = { next: /^(next( (track|song))?|suivant(e)?|titre suivant|далее|следующий( трек)?|наступний( трек)?)$/,
        prev: /^(previous( (track|song))?|precedent(e)?|titre precedent|назад|предыдущий( трек)?|попередній( трек)?)$/,
        playPause: /^(play|pause|resume|воспроизвести|приостановить|пауза|lecture|lire|reprendre)$/,
        shuffle: /shuffle|перемешать|aleatoire/, repeat: /repeat|повтор|repeter/, like: /^(like|j'aime|нравится|поставить отметку .нравится.)/ };
    if (!selectors[cmd]) return false;
    const scope = cmd === 'like' ? document.querySelector('[aria-label="ACTION_BAR"]') || root : root;
    if (!scope) return false;
    const available = (el) => el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.getClientRects().length > 0;
    let button = scope.querySelector(selectors[cmd]);
    if (!available(button)) button = [...scope.querySelectorAll('button,[role="button"],tp-yt-paper-icon-button')].find((el) => {
        const label = clean(el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return available(el) && labels[cmd]?.test(label);
    });
    if (!available(button)) return false;
    button.click(); return true;
}
let visualEnabled = false, visual = null, visualPending = null, visualGeneration = 0, visualRetryAt = 0, lastFallback = '';
const watchedMedia = new WeakSet();
function waveFallback(reason) { if (lastFallback !== reason) { lastFallback = reason; send({ type: 'waveFallback', reason }); } }
function stopVisual(reason = 'No audio signal') {
    visualGeneration++; visualPending = null;
    const old = visual; visual = null;
    if (old) { clearInterval(old.timer); old.source.disconnect(); old.analyser.disconnect(); old.stream.getTracks().forEach((t) => t.stop()); old.context.close().catch(() => {}); }
    waveFallback(reason);
}
async function updateVisual(audio) {
    if (!visualEnabled || !audio || audio.paused || audio.ended) { if (visual || visualPending) stopVisual('Playback paused'); return; }
    if (!watchedMedia.has(audio)) {
        watchedMedia.add(audio);
        for (const event of ['emptied', 'loadedmetadata']) audio.addEventListener(event, () => {
            visualRetryAt = 0;
            if (visual?.media === audio || visualPending?.media === audio) stopVisual('Audio source changed');
        });
    }
    const sourceURL = audio.currentSrc;
    if ((visual?.media === audio && visual.sourceURL === sourceURL) || (visualPending?.media === audio && visualPending.sourceURL === sourceURL) || Date.now() < visualRetryAt) return;
    stopVisual('Preparing audio signal'); const generation = visualGeneration; visualPending = { media: audio, sourceURL };
    let context, stream;
    try {
        if (typeof audio.captureStream !== 'function') throw Error('Audio analysis unavailable');
        stream = audio.captureStream();
        if (!stream.getAudioTracks().length) throw Error('Audio stream unavailable');
        context = new AudioContext(); await context.resume();
        if (generation !== visualGeneration || !visualEnabled || audio.paused) { stream.getTracks().forEach((t) => t.stop()); await context.close(); return; }
        const source = context.createMediaStreamSource(stream), analyser = context.createAnalyser();
        analyser.fftSize = 256; source.connect(analyser); // No speaker connection: the site's original audio is untouched.
        const data = new Uint8Array(256);
        const state = visual = { media: audio, sourceURL, context, stream, source, analyser, timer: null }; visualPending = null; visualRetryAt = 0;
        state.timer = setInterval(() => {
            if (visual !== state || !visualEnabled) return;
            analyser.getByteTimeDomainData(data); lastFallback = ''; send({ type: 'wave', data: Array.from(data) });
        }, 50);
        for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => { if (visual === state) stopVisual('Audio source changed'); }, { once: true });
    } catch {
        stream?.getTracks().forEach((t) => t.stop()); context?.close().catch(() => {});
        if (generation === visualGeneration) { visualPending = null; visualRetryAt = Date.now() + 5000; waveFallback('Audio analysis unavailable'); }
    }
}
ipcRenderer.on('ytm-internal-visualizer', (_event, value) => {
    visualEnabled = value?.enabled === true; visualRetryAt = 0;
    if (!visualEnabled) stopVisual('Visualizer hidden'); else updateVisual(media());
});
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
    const audio = media();
    try {
        if (command.cmd === 'record') { await record(command.session); return; }
        if (command.cmd === 'pause') { audio?.pause(); return; }
        if (command.cmd === 'playPause' && audio) { if (audio.paused) await audio.play(); else audio.pause(); return; }
        if (command.cmd === 'seek' && audio && Number.isFinite(command.valueSec) && command.valueSec >= 0) { audio.currentTime = Math.min(command.valueSec, Number.isFinite(audio.duration) ? audio.duration : command.valueSec); return; }
        if (command.cmd === 'setVolume' && audio && Number.isFinite(command.value) && command.value >= 0 && command.value <= 1) { audio.volume = command.value; return; }
        if (!clickControl(command.cmd)) send({ type: 'notice', message: 'This control is unavailable or disabled on YouTube Music. Use OPEN to check the playlist or advertising.' });
    } catch { send({ type: 'notice', message: 'YouTube Music needs your attention. Press OPEN and start playback.' }); }
});
window.addEventListener('DOMContentLoaded', () => {
    const report = () => {
        const audio = media(), info = nowPlaying();
        if (info.title) {
            const track = { type: 'track', ...info, volume: audio?.volume };
            const key = JSON.stringify(track);
            if (key !== lastTrack) { lastTrack = key; send(track); }
        }
        if (audio) send({ type: 'state', playing: !audio.paused && !audio.ended, positionSec: Number.isFinite(audio.currentTime) ? audio.currentTime : 0, durationSec: Number.isFinite(audio.duration) ? audio.duration : 0 });
        updateVisual(audio);
    };
    report(); const timer = setInterval(report, 500);
    window.addEventListener('beforeunload', () => { clearInterval(timer); stopCapture(); stopVisual(); }, { once: true });
});
