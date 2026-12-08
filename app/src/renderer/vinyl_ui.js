(() => {
    const api = window.electronAPI, $ = (id) => document.getElementById(id);
    const canvas = $('vinyl-canvas'), ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false, windowVisible = true, source = 'local', track = null;
    let state = { playing: false, positionSec: 0, durationSec: 0 }, frame = 0, previous = 0, angle = 0, reported = 0, cover = null;
    let lastFrame = 0, imageToken = 0;
    const command = (cmd, extra = {}) => api.sendCommand({ type: 'cmd', v: 1, cmd, ...extra });
    const time = (sec) => Math.floor(sec / 60).toString().padStart(2, '0') + ':' + Math.floor(sec % 60).toString().padStart(2, '0');
    const position = () => Math.min(state.durationSec || Infinity, state.positionSec + (state.playing ? Math.max(0, performance.now() - reported) / 1000 : 0));
    const active = () => visible && source === 'local' && windowVisible && !document.hidden;
    function circle(x, y, radius, fill, stroke) {
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
    }
    function draw() {
        const progress = state.durationSec > 0 ? Math.max(0, Math.min(1, position() / state.durationSec)) : 0;
        ctx.clearRect(0, 0, 1000, 470);
        const body = ctx.createLinearGradient(0, 0, 950, 470); body.addColorStop(0, '#66685f'); body.addColorStop(0.5, '#333e38'); body.addColorStop(1, '#1b241f');
        ctx.fillStyle = body; ctx.fillRect(12, 12, 976, 446);
        ctx.strokeStyle = '#777365'; ctx.strokeRect(12.5, 12.5, 975, 445);
        ctx.lineWidth = 1;
        for (const [x, y] of [[32, 32], [968, 32], [32, 438], [968, 438]]) { circle(x, y, 4, '#171d19', '#8d8a78'); }
        const x = 340, y = 235;
        circle(x + 5, y + 9, 204, '#101510');
        const rim = ctx.createRadialGradient(x, y, 180, x, y, 202); rim.addColorStop(0, '#959b8e'); rim.addColorStop(0.5, '#c0c3b4'); rim.addColorStop(1, '#404c42');
        circle(x, y, 201, rim); circle(x, y, 192, '#101411', '#131b15');
        ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
        ctx.lineWidth = 1;
        for (let radius = 73; radius < 188; radius += 3) circle(0, 0, radius, null, radius % 2 ? '#202821' : '#283028');
        const shine = ctx.createLinearGradient(-180, -180, 180, 180); shine.addColorStop(0, 'rgba(230,235,219,0)'); shine.addColorStop(0.27, 'rgba(230,235,219,.13)'); shine.addColorStop(0.48, 'rgba(230,235,219,0)'); shine.addColorStop(0.8, 'rgba(230,235,219,.09)'); shine.addColorStop(1, 'rgba(230,235,219,0)');
        circle(0, 0, 189, shine);
        circle(0, 0, 68, '#cfb783', '#e7dab9');
        if (cover) { ctx.save(); circle(0, 0, 65); ctx.clip(); ctx.drawImage(cover, -65, -65, 130, 130); ctx.restore(); }
        else {
            ctx.fillStyle = '#29392f'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('TONFELD', 0, -8);
            ctx.font = '10px monospace'; ctx.fillText('LOCAL COLLECTION', 0, 17);
            ctx.fillText('33⅓', 0, 34);
        }
        circle(0, 0, 8, '#d4d7c6', '#333d35'); circle(0, 0, 3, '#222a24'); ctx.restore();
        // Tonearm follows the shared player's position, never a second audio clock.
        const radius = 174 - progress * 96;
        const tip = track ? { x: x + radius * 0.79, y: y + radius * 0.61 } : { x: 797, y: 337 };
        circle(792, 87, 42, '#1d2720', '#7c8878'); circle(792, 87, 24, '#b1b5a4', '#d2d3bb');
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(792, 70); ctx.lineTo(817, 132); ctx.lineTo(tip.x + 45, tip.y - 20); ctx.lineTo(tip.x, tip.y);
        ctx.lineWidth = 13; ctx.strokeStyle = '#151d17'; ctx.stroke(); ctx.lineWidth = 7; ctx.strokeStyle = '#c9cbbb'; ctx.stroke();
        ctx.fillStyle = '#e0cf9f'; ctx.fillRect(tip.x - 12, tip.y - 7, 27, 16); circle(tip.x - 5, tip.y + 8, 3, '#dc693e');
        ctx.fillStyle = '#c7c9b8'; ctx.fillRect(776, 38, 29, 42);
        ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#ddd9c5'; ctx.fillText('TONFELD', 670, 402);
        ctx.font = '11px monospace'; ctx.fillStyle = '#a1ac98'; ctx.fillText('DIRECT DRIVE / 33⅓ RPM', 670, 424);
        circle(78, 397, 12, '#a2a796', '#e4dfc6'); circle(112, 397, 4, state.playing ? '#d9b36b' : '#656b5a');
        ctx.font = '10px monospace'; ctx.fillStyle = '#c8c9b5'; ctx.fillText(state.playing ? 'PLAYING' : 'STANDBY', 133, 401);
        $('vinyl-position').value = String(Math.round(progress * 1000)); $('vinyl-time').textContent = time(position());
        canvas.dataset.frames = String(Number(canvas.dataset.frames || 0) + 1);
    }
    function tick(now) {
        frame = 0;
        if (!active()) return;
        if (previous && state.playing) angle = (angle + Math.min(now - previous, 100) / 1000 * (Math.PI * 2 * 33.333 / 60)) % (Math.PI * 2);
        previous = now;
        if (now - lastFrame >= 32) { draw(); lastFrame = now; }
        if (state.playing && !reduced.matches) frame = requestAnimationFrame(tick);
    }
    function refresh() {
        if (frame) cancelAnimationFrame(frame);
        frame = 0; previous = 0;
        canvas.dataset.animating = String(active() && state.playing && !reduced.matches);
        if (!active()) return;
        draw();
        if (state.playing && !reduced.matches) frame = requestAnimationFrame(tick);
    }
    api.onVinylVisible((value) => {
        visible = value; $('vinyl-panel').hidden = !value;
        $('vinyl-toggle').setAttribute('aria-expanded', String(value));
        $('vinyl-toggle').setAttribute('aria-label', value ? 'Collapse vinyl deck' : 'Open vinyl deck');
        refresh();
    });
    $('vinyl-toggle').addEventListener('click', () => api.setVinylVisible(!visible));
    $('vinyl-collapse').addEventListener('click', () => { api.setVinylVisible(false); $('vinyl-toggle').focus(); });
    $('vinyl-play').addEventListener('click', () => command('playPause'));
    $('vinyl-next').addEventListener('click', () => command('next'));
    $('vinyl-prev').addEventListener('click', () => command('prev'));
    $('vinyl-position').addEventListener('input', (event) => { if (state.durationSec > 0) command('seek', { valueSec: Number(event.target.value) / 1000 * state.durationSec }); });
    api.onSourceChange((value) => { source = value; $('vinyl-toggle').hidden = value !== 'local'; refresh(); });
    api.onWindowVisibility((value) => { windowVisible = value; refresh(); });
    api.onTrackUpdate((value) => {
        if (source !== 'local') return;
        const changed = track?.mediaId !== value?.mediaId;
        track = value; $('vinyl-title').textContent = track?.title || 'Choose a local track';
        $('vinyl-artist').textContent = track?.artist || '33⅓ RPM';
        for (const id of ['vinyl-play', 'vinyl-next', 'vinyl-prev']) $(id).disabled = !track;
        if (changed) {
            const token = ++imageToken; cover = null;
            if (/^ytmamp-media:\/\/art\/[a-f0-9]{64}$/.test(track?.cover || '')) {
                const image = new Image(); image.onload = () => { if (token === imageToken) { cover = image; refresh(); } }; image.src = track.cover;
            }
        }
        refresh();
    });
    api.onStateUpdate((value) => {
        if (source !== 'local') return;
        state = { playing: !!value.playing, positionSec: Math.max(0, value.positionSec || 0), durationSec: Math.max(0, value.durationSec || 0) }; reported = performance.now();
        $('vinyl-play').textContent = state.playing ? 'Pause' : 'Play';
        $('vinyl-play').setAttribute('aria-label', state.playing ? 'Pause local music' : 'Play local music');
        $('vinyl-position').disabled = !state.durationSec;
        refresh();
    });
    document.addEventListener('visibilitychange', refresh); reduced.addEventListener('change', refresh);
})();
