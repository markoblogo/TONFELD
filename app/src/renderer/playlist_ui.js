(() => {
    const api = window.electronAPI, $ = (id) => document.getElementById(id);
    let data = { playlists: [], queue: [], labels: {} }, tracks = [], current = '', selected = '', mode = '', count = 200, busy = false;
    const text = (value, css) => { const s = document.createElement('span'); s.textContent = value; s.className = css || ''; return s; };
    const notice = (message) => { $('list-notice').textContent = message || ''; };
    function show(value) {
        mode = value; count = 200; window.localSpecialView = value;
        window.setLocalLibraryView(value); render();
    }
    async function call(action, input) {
        if (busy) return null;
        busy = true;
        try {
            const result = await api.localLists(action, input);
            if (result.error) throw new Error(result.error);
            data = result; notice(result.warning);
            if (action === 'create') { selected = result.id; $('list-target').value = result.id; }
            render(); return result;
        } catch (error) { notice(error.message); return null; }
        finally { busy = false; }
    }
    function render() {
        const target = $('list-target').value;
        $('list-target').replaceChildren(new Option('Playback queue', ''));
        $('playlist-select').replaceChildren();
        if (!data.playlists.some((p) => p.id === selected)) selected = data.playlists[0]?.id || '';
        for (const p of data.playlists) {
            $('list-target').append(new Option(p.name, p.id));
            $('playlist-select').append(new Option(p.name + ' (' + p.ids.length + ')', p.id));
        }
        $('list-target').value = data.playlists.some((p) => p.id === target) ? target : '';
        $('playlist-select').value = selected;
        const playlist = data.playlists.find((p) => p.id === selected);
        const queue = mode === 'queue';
        $('playlist-select').hidden = queue; $('playlist-name').hidden = queue;
        for (const id of ['playlist-create', 'playlist-rename', 'playlist-delete']) $(id).hidden = queue;
        $('playlist-rename').disabled = $('playlist-delete').disabled = !playlist;
        $('list-play').textContent = queue ? 'Play queue' : 'Play playlist';
        $('queue-clear').hidden = !queue;
        const ids = queue ? data.queue : (playlist?.ids || []);
        const known = new Map(tracks.map((t) => [t.id, t]));
        $('list-play').disabled = !ids.some((id) => known.get(id)?.available !== false && known.has(id));
        $('list-count').textContent = ids.length + ' tracks' + (queue && !ids.length ? ' / current track can finish' : '');
        const fragment = document.createDocumentFragment();
        ids.slice(0, count).forEach((id, index) => {
            const item = known.get(id) || data.labels[id] || { title: 'Unavailable track', artist: '' };
            const available = known.has(id) && item.available !== false;
            const row = document.createElement('li'); row.dataset.id = id;
            const play = document.createElement('button'); play.className = 'list-track'; play.disabled = !available;
            play.setAttribute('aria-current', String(id === current));
            play.append(text(item.title), text(item.artist + (available ? '' : ' / unavailable: reconnect or re-add folder'), 'track-detail'));
            play.addEventListener('click', () => call(queue ? 'queue-play' : 'playlist-play', { id: selected, trackId: id }));
            row.append(play);
            for (const [label, direction] of [['↑', -1], ['↓', 1], ['×', 0]]) {
                const button = document.createElement('button'); button.className = 'list-edit'; button.textContent = label;
                button.setAttribute('aria-label', (direction === 0 ? 'Remove ' : direction < 0 ? 'Move up ' : 'Move down ') + item.title);
                button.disabled = direction < 0 && index === 0 || direction > 0 && index === ids.length - 1;
                button.addEventListener('click', () => call((queue ? 'queue-' : '') + (direction ? 'move' : 'remove'), { id: selected, trackId: id, direction }));
                row.append(button);
            }
            fragment.append(row);
        });
        $('list-tracks').replaceChildren(fragment); $('list-more').hidden = ids.length <= count;
    }
    $('view-playlists').addEventListener('click', () => show('playlists'));
    $('view-queue').addEventListener('click', () => show('queue'));
    for (const id of ['view-tracks', 'view-albums']) $(id).addEventListener('click', () => { mode = ''; window.localSpecialView = ''; window.setLocalLibraryView(id === 'view-tracks' ? 'tracks' : 'albums'); });
    $('playlist-create').addEventListener('click', async () => {
        const r = await call('create', { name: $('playlist-name').value });
        if (r) { $('playlist-name').value = ''; $('list-target').value = r.id; }
    });
    $('playlist-rename').addEventListener('click', async () => { if (await call('rename', { id: selected, name: $('playlist-name').value })) $('playlist-name').value = ''; });
    $('playlist-delete').addEventListener('click', () => call('delete', { id: selected }));
    $('playlist-select').addEventListener('change', () => { selected = $('playlist-select').value; count = 200; render(); });
    $('list-play').addEventListener('click', () => call(mode === 'queue' ? 'queue-play' : 'playlist-play', { id: selected }));
    $('queue-clear').addEventListener('click', () => call('queue-clear'));
    $('list-more').addEventListener('click', () => { count += 200; render(); });
    $('list-add').addEventListener('click', async () => {
        const checked = [...document.querySelectorAll('#queue-tracks .track-check:checked')].map((n) => n.dataset.id);
        const ids = checked.length ? checked : (window.getLocalLibraryResults?.() || []).map((t) => t.id);
        if (!ids.length) { notice('Select Tracks and choose tracks or search results to add.'); return; }
        const target = $('list-target').value;
        if (await call(target ? 'add' : 'queue-add', { id: target, ids })) notice('Added ' + ids.length + ' tracks to ' + (target ? 'playlist.' : 'queue.'));
    });
    document.addEventListener('change', (event) => {
        if (event.target.classList.contains('track-check')) $('list-add').textContent = document.querySelector('#queue-tracks .track-check:checked') ? 'Add checked' : 'Add results';
    });
    api.onLocalCatalog((catalog) => { tracks = catalog.tracks; render(); });
    api.onLocalSelection((value) => {
        current = value.id;
        for (const button of $('list-tracks').querySelectorAll('.list-track')) button.setAttribute('aria-current', String(button.parentElement.dataset.id === current));
    });
    api.onLocalLists((value) => { data = value; if (value.warning) notice(value.warning); render(); });
    api.onSourceChange((value) => { if (value === 'local') call('snapshot'); });
    call('snapshot');
})();
