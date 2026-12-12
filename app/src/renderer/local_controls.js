// Scoped to LOCAL. Bind every action to the same selection that enabled it.
(() => {
    const api = window.electronAPI;
    const $ = id => document.getElementById(id);
    const stop = $('local-stop'), mute = $('local-mute'), speed = $('local-speed');
    let local = true, selection = null;
    for (const rate of PlayerInput.rates) speed.add(new Option(rate + '×', String(rate)));

    function display() {
        document.body.classList.toggle('local-controls', local);
        stop.hidden = mute.hidden = speed.hidden = !local;
        $('places-menu').hidden = !local || !selection;
        $('local-tracks').hidden = !local || !selection?.native;
        $('local-tracks').textContent = selection?.frames ? '♪ CC' : '♪';
        $('frame-controls').hidden = !local || !selection?.frames;
        speed.disabled = stop.disabled = !selection;
        mute.disabled = !selection || selection.gif;
        speed.value = String(selection?.speed ?? 1);
        const muted = !!selection?.muted;
        mute.setAttribute('aria-pressed', String(muted));
        mute.title = selection?.gif ? 'GIF has no audio' : muted ? 'Unmute' : 'Mute';
        mute.setAttribute('aria-label', mute.title);
        if (local && !selection?.gif) mute.title += ' (M)';
        $('play-pause-btn').title = local ? 'Play / Pause (Space)' : 'Play / Pause';
    }
    function select(command, direct) {
        if (command.action === 'load') {
            const gif = command.renderType === 'gif';
            const frames = direct && command.mediaType === 'video' && (gif || command.backend === 'mpv');
            selection = {id:command.id, revision:command.revision, speed:command.speed, muted:command.muted, frames, gif, direct, native:direct && command.backend === 'mpv'};
        } else if (command.action === 'unload' && selection?.direct === direct) selection = null;
        else return;
        gesture.cancel();
        display();
    }
    async function send(action, value) {
        if (!local || !selection) return;
        const current = selection;
        const result = await api.localTransport({id:current.id, revision:current.revision, action, ...value});
        if (selection !== current) return;
        if (result) {
            Object.assign(current, result);
            if (local && result.volume !== undefined) {
                uiVolume = result.volume;
                $('volume-slider').value = Math.round(result.volume * 100);
            }
        }
        display();
    }
    function perform(action) {
        if (!local || !selection) return false;
        const jump = {back:-5,forward:5,back30:-30,forward30:30}[action];
        if (['bookmark','previousChapter','nextChapter','menu'].includes(action)) {
            api.localMenu({id:selection.id,revision:selection.revision,place:action});
        } else if (jump) {
            if ($('progress-bar').disabled) return false;
            send('jump', {seconds:jump});
        } else if (action === 'time') {
            if ($('timer').disabled) return false;
            $('timer').click();
        } else if (window.VideoView.perform(action, selection)) {
            return true;
        } else if (action === 'fullscreen') {
            if ($('file-video-panel').hidden) return false;
            api.toggleMediaFullscreen();
        } else if (action === 'nextFrame' || action === 'previousFrame') {
            if (!selection.frames) return false;
            send('frame', {direction:action === 'nextFrame' ? 1 : -1});
        } else if (action === 'quieter' || action === 'louder') {
            if (selection.gif) return false;
            send('gain', {direction:action === 'louder' ? 1 : -1});
        } else if (action === 'faster' || action === 'slower') {
            send('rateStep', {direction:action === 'faster' ? 1 : -1});
        } else if (action === 'normal' || action.startsWith('rate:')) {
            send('speed', {speed:action === 'normal' ? 1 : Number(action.slice(5))});
        } else if (['stop','toggle','mute'].includes(action)) {
            if (action === 'mute' && selection.gif) return false;
            send(action);
        } else return false;
        return true;
    }
    const gesture = PlayerInput.bind(window, document, {
        get: () => local && selection, perform,
        popup: () => api.localMenu({id:selection.id, revision:selection.revision})
    });
    api.onLocalMenu(data => {
        if (selection?.id === data.id && selection.revision === data.revision) perform(data.action);
    });
    // Preserve native button activation for Tab users, release mouse focus after clicks.
    document.addEventListener('click', event => {
        const button = event.target.closest('#controls > button, #local-mute, .file-video-toolbar button, #timer-end, #progress-bar, #volume-slider');
        if (local && event.detail && button === document.activeElement) button.blur();
    });
    stop.onclick = () => send('stop');
    $('places-menu').onclick = () => {
        $('places-menu').blur();
        perform('menu');
    };
    $('local-tracks').onclick = () => {
        if (local && selection?.native) api.localMenu({id:selection.id,revision:selection.revision,tracksOnly:true});
        $('local-tracks').blur();
    };
    mute.onclick = () => send('mute');
    speed.onchange = () => send('speed', {speed:Number(speed.value)});
    $('frame-prev').onclick = () => send('frame', {direction:-1});
    $('frame-next').onclick = () => send('frame', {direction:1});
    api.onSourceChange(value => {
        gesture.cancel();
        local = value === 'local';
        // Returning from the STUDIO view restores the old DOM focus on macOS.
        // Release only the mode picker, never a search field or text editor.
        if (local && document.activeElement === $('source-select')) $('source-select').blur();
        display();
    });
    api.onLocalAudioCommand(command => select(command, false));
    api.onDirectMediaCommand(command => select(command, true));
    display();
})();

