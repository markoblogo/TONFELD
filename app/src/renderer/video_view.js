// Picture transforms are presentation only. The decoder owns the backing pixels.
function pictureSize(w, h, aspect, turn, zoom, fill) {
    const [x,y] = turn % 2 ? [h,w] : [w,h];
    const height = (fill ? Math.max : Math.min)(x / aspect, y) * zoom;
    return {width:height * aspect, height};
}

if (typeof module !== 'undefined') module.exports = {pictureSize};
else window.VideoView = (() => {
    const api = window.electronAPI, $ = id => document.getElementById(id);
    const panel = $('file-video-panel'), display = panel.querySelector('.file-display');
    const canvas = $('gif-media'), media = $('direct-media');
    const fit = $('picture-fit'), aspect = $('picture-aspect');
    let ref, turn = 0, zoom = 1, playing = false, overlay = false, timeout;
    function ratio() {
        return Number(aspect.value) || (canvas.hidden ? media.videoWidth / media.videoHeight : canvas.width / canvas.height) || 16/9;
    }
    function draw() {
        const surface = canvas.hidden ? media : canvas;
        const size = pictureSize(display.clientWidth, display.clientHeight, ratio(), turn, zoom, fit.value === 'fill');
        surface.style.width = size.width + 'px';
        surface.style.height = size.height + 'px';
        surface.style.transform = 'translate(-50%, -50%) rotate(' + turn*90 + 'deg)';
        $('resetPicture').textContent = Math.round(100 * zoom) + '%';
        $('zoomOut').disabled = zoom <= .5;
        $('zoomIn').disabled = zoom >= 3;
    }
    function viewport(rect) {
        const size = pictureSize(rect.width, rect.height, ratio(), turn, Math.max(zoom,1), fit.value === 'fill');
        const factor = Math.min(devicePixelRatio, 16384/size.width, 16384/size.height, 8192/Math.sqrt(size.width*size.height));
        return {width:Math.floor(size.width*factor), height:Math.floor(size.height*factor)};
    }
    function refresh() {
        draw();
        display.dispatchEvent(new Event('picturechange'));
    }
    new ResizeObserver(draw).observe(display);
    let lastRatio = 0;
    new MutationObserver(() => {
        if (Math.abs(ratio() - lastRatio) > lastRatio * .01) {
            lastRatio = ratio();
            refresh();
        } else draw();
    }).observe(canvas, {attributes:true, attributeFilter:['width','height']});
    media.addEventListener('loadedmetadata', refresh);
    function reset() {
        turn = 0;
        zoom = 1;
        fit.value = 'fit';
        aspect.value = '0';
    }
    api.onDirectMediaCommand(command => {
        if (command.action === 'load') {
            ref = {id:command.id, revision:command.revision};
            reset();
            requestAnimationFrame(refresh);
        } else if (command.action === 'unload') ref = null;
    });
    function perform(action, selection = ref) {
        if (!ref || panel.hidden || selection?.id !== ref.id || selection.revision !== ref.revision) return false;
        switch (action) {
        case 'pin': case 'pip':
            api.videoWindow({...ref, action, ratio:turn%2 ? 1/ratio() : ratio()});
            return true;
        case 'zoomIn': zoom = Math.min(3, zoom + .25); break;
        case 'zoomOut': zoom = Math.max(.5, zoom - .25); break;
        case 'rotate': turn = (turn+1)%4; break;
        case 'resetPicture': reset(); break;
        case 'fit': case 'fill': fit.value = action; break;
        default: return false;
        }
        refresh();
        return true;
    }
    for (const id of ['zoomIn','zoomOut','rotate','resetPicture','pin','pip']) $(id).onclick = () => perform(id);
    for (const control of [fit,aspect]) control.onchange = () => { refresh(); control.blur(); };
    $('pip-back').onclick = () => perform('pip');
    $('pip-play').onclick = () => { $('play-pause-btn').click(); $('pip-play').blur(); };

    function reveal() {
        clearTimeout(timeout);
        document.body.classList.remove('video-idle');
        if (overlay && playing) timeout = setTimeout(() => {
            if (document.querySelector('#container:hover,.file-video-toolbar:hover,.pip-bar:hover,input:focus,select:focus,button:focus-visible')) return;
            document.body.classList.add('video-idle');
        }, 2200);
    }
    for (const event of ['pointermove','pointerdown','keydown','focusin','focusout','pointerleave'])
        document.addEventListener(event, () => { if (overlay) reveal(); }, true);
    api.onStateUpdate(state => {
        if (playing === !!state.playing) return;
        playing = !!state.playing;
        $('pip-play').textContent = playing ? 'Ⅱ' : '▶';
        reveal();
    });
    api.onVideoWindow(({fullscreen,pip,pinned}) => {
        overlay = fullscreen || pip;
        document.body.classList.toggle('video-full', fullscreen);
        document.body.classList.toggle('video-pip', pip);
        $('pin').setAttribute('aria-pressed', String(pinned));
        $('pin').disabled = $('pip').disabled = fullscreen;
        $('file-fullscreen').title = fullscreen ? 'Exit full screen (Esc)' : 'Full screen (F)';
        reveal();
    });
    return {perform, viewport};
})();

