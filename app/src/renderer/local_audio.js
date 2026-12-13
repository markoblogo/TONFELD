(() => {
    const api = window.electronAPI;
    const audio = new Audio();
    let previewTimer,previewRange;
    function setRange(range) {
        clearTimeout(previewTimer);
        previewRange=range;
        if(!range || audio.paused)return;
        if(audio.currentTime>=range.endSec) audio.currentTime=range.startSec;
        const wait=(range.endSec-audio.currentTime)*1000/audio.playbackRate;
        previewTimer=setTimeout(()=>setRange(previewRange),Math.max(12,Math.min(wait,250)));
    }
    for(const type of ['play','pause','ratechange','seeked'])
        audio.addEventListener(type,()=>{if(previewRange)setRange(previewRange);});
    audio.preload = 'metadata';
    audio.crossOrigin = 'anonymous';
    let source = 'local';
    let id = '';
    let revision = 0;
    let playTicket = 0;
    let playbackError = '';
    let context;
    let analyser, stereo;
    const samples = new Uint8Array(128).fill(128);
    const notice = document.getElementById('folder-notice');

    function report(extra = {}) {
        if (source !== 'local' || !id) return;
        api.reportLocalAudio({ id, revision,
            positionSec: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
            durationSec: Number.isFinite(audio.duration) ? audio.duration : 0,
            playing: !audio.paused && !audio.ended,
            ...(playbackError ? { error: playbackError } : {}), ...extra });
    }

    function fail(message) {
        playbackError = message;
        audio.pause();
        notice.textContent = message;
        document.getElementById('artist').textContent = message;
        report({ playing: false, error: message });
    }

    async function play() {
        const ticket = ++playTicket;
        const startedRevision = revision;
        playbackError = '';
        try {
            if (!context) {
                context = new AudioContext();
                analyser = context.createAnalyser();
                analyser.fftSize = 128;
                const input=context.createMediaElementSource(audio);
                input.connect(analyser);
                const split=context.createChannelSplitter(2);
                input.connect(split);
                stereo=[0,1].map(i=>{
                    const meter=context.createAnalyser();
                    meter.fftSize=2048;
                    split.connect(meter,i);
                    return meter;
                });
                analyser.connect(context.destination);
            }
            await context.resume();
            if (ticket !== playTicket || source !== 'local' || revision !== startedRevision) return;
            await audio.play();
            if (source !== 'local') audio.pause();
        } catch (error) {
            if (source !== 'local' || startedRevision !== revision || error.name === 'AbortError') return;
            fail(error.name === 'NotAllowedError' ? 'Press Play to start audio.' : 'Cannot play this file. Try another track.');
        }
    }

    const pcm=new Float32Array(2048);
    window.localPeaks=()=>{
        if(!stereo||source!=='local'||audio.paused||context.state!=='running')return null;
        return stereo.map(meter=>{
            meter.getFloatTimeDomainData(pcm);
            let peak=0;
            for(const x of pcm)peak=Math.max(peak,Math.abs(x));
            return peak?20*Math.log10(peak):-90;
        });
    };
    window.readLocalWave = () => {
        if (source !== 'local') return null;
        if (analyser && !audio.paused && context.state === 'running') analyser.getByteTimeDomainData(samples);
        else samples.fill(128);
        return samples;
    };

    api.onSourceChange((value) => {
        source = value;
        document.getElementById('like-btn').disabled = source === 'local';
        if (source !== 'local') {
            audio.pause();
            if (context) context.suspend().catch(() => {});
        }
    });
    api.onTrackUpdate((track) => {
        const image = document.getElementById('now-cover');
        const cover = track?.source === 'local' && /^ytmamp-media:\/\/art\/[a-f0-9]{64}$/.test(track.cover || '') ? track.cover : '';
        image.hidden = !cover;
        if (cover) {
            image.src = cover;
            image.alt = (track.album || 'Album') + ' cover';
        } else image.removeAttribute('src');
    });
    document.getElementById('now-cover').addEventListener('error', (event) => { event.target.hidden = true; });
    api.onLocalAudioCommand((command) => {
        if (command.action === 'load' || command.action === 'unload') {
            setRange(null);
            playbackError = '';
            playTicket++;
            audio.pause();
            if (command.backend === 'mpv') {
                id = '';
                revision = -1;
                audio.removeAttribute('src');
                audio.load();
                return;
            }
            revision = command.revision;
            id = command.id || '';
            if (command.action === 'unload') {
                audio.removeAttribute('src'); audio.load(); return;
            }
            audio.src = command.url;
            audio.volume = command.volume;
            audio.muted = !!command.muted;
            audio.defaultPlaybackRate = command.speed || 1;
            audio.load();
            audio.playbackRate = audio.defaultPlaybackRate;
            if (command.autoplay && source === 'local') play();
            return;
        }
        if (command.revision !== revision) return;
        if(command.action==='range-loop') {setRange(command.range);return;}
        if (command.action === 'pause' || command.action === 'stop') {
            playTicket++;
            audio.pause();
            if (command.action === 'stop') audio.currentTime = 0;
        }
        else if (source === 'local') {
            if (command.action === 'play') play();
            else if (command.action === 'volume') { audio.muted = !!command.muted; audio.volume = command.volume; }
            else if (command.action === 'speed') audio.playbackRate = command.speed;
            else if (command.action === 'seek' && audio.readyState > 0) audio.currentTime = command.positionSec;
        }
    });
    for (const event of ['loadedmetadata', 'durationchange', 'timeupdate', 'play', 'pause', 'seeked', 'volumechange']) {
        audio.addEventListener(event, () => report());
    }
    audio.addEventListener('ended', () => report({ ended: true }));
    audio.addEventListener('error', () => { if (id && source === 'local') fail('File unavailable or unsupported. Reconnect the drive or choose another track.'); });
})();
