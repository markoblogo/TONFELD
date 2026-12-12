(() => {
    const api = window.electronAPI, $ = (id) => document.getElementById(id);
    let data = { playlists: [], queue: [], labels: {} }, tracks = [], current = '', selected = '', mode = '', count = 200, busy = false;
    const text = (value, css) => { const s = document.createElement('span'); s.textContent = value; s.className = css || ''; return s; };
    const notice = (message) => { $('list-notice').textContent = message || ''; };
    let favoritesOnly=false, local=true, matches=[];
    const sortPref='tonfeld.media.sort';
    const saved=localStorage.getItem(sortPref)?.split(':') || [];
    if ([...$('media-sort').options].some(o=>o.value===saved[0])) $('media-sort').value=saved[0];
    let reverse=saved[1]==='desc';
    function star(button,id) {
        const on=data.favorites?.includes(id) || false;
        button.textContent=on?'★':'☆';
        button.title=on?'Remove from favorites':'Add to favorites';
        button.setAttribute('aria-label',button.title);
        button.setAttribute('aria-pressed',String(on));
        button.onclick=()=>call('favorite',{trackId:id});
    }
    function updateStar() {
        $('favorite-current').hidden=!local || !current;
        star($('favorite-current'),current);
    }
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
            data = result; current=result.current || ''; notice(result.warning);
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
        const queue = mode === 'queue', media=mode==='media', recent=mode==='recent' || media;
        updateStar();
        $('media-browser').hidden=$('media-import').hidden=$('media-add').hidden=!media;
        $('media-favorites').setAttribute('aria-pressed',String(favoritesOnly));
        $('media-order').textContent=reverse?'↓':'↑';
        const files=data.opened || [];
        $('recent-clear').hidden=mode!=='recent';
        $('recent-clear').disabled=!data.recent?.length;
        $('queue-save').hidden=!queue;
        $('queue-save').disabled=!data.queue.length;
        $('list-files').hidden=recent;
        $('list-files').disabled=!queue && !playlist;
        $('list-play').hidden=recent;
        $('playlist-name').placeholder=queue?'Name this queue':'Playlist name';
        $('playlist-select').hidden = queue || recent; $('playlist-name').hidden = recent;
        for (const id of ['playlist-create', 'playlist-rename', 'playlist-delete']) $(id).hidden = queue || recent;
        $('playlist-rename').disabled = $('playlist-delete').disabled = !playlist;
        $('list-play').textContent = queue ? 'Play queue' : 'Play playlist';
        $('queue-clear').hidden = !queue;
        let ids = recent ? data.recent || [] : queue ? data.queue : (playlist?.ids || []);
        const known = new Map([...tracks,...files].map((t) => [t.id, t]));
        if (media) {
            for (const id of data.favorites || []) if (!known.has(id))
                known.set(id,{...data.labels[id],id,available:false});
            const rows=window.LibraryView.browse([...known.values()],{
                query:$('media-query').value, kind:$('media-kind').value, sort:$('media-sort').value,
                favorites:favoritesOnly?new Set(data.favorites):null, reverse
            });
            ids=rows.map(t=>t.id);
            matches=rows.filter(t=>t.available!==false).map(t=>t.id);
            $('media-add').disabled=!matches.length;
        }
        const direct=new Set(files.map(t=>t.id));
        $('list-play').disabled = !ids.some(id=>direct.has(id) || known.get(id)?.available!==false && known.has(id));
        $('list-count').textContent = ids.length + (ids.length===1?' item':' items') + (queue && !ids.length ? ' / current track can finish' : '');
        const fragment = document.createDocumentFragment();
        if (!ids.length) {
            const empty=document.createElement('li');
            empty.textContent=media?(favoritesOnly?'No matching favorites. Use ☆ to save an item.':known.size?'No matching media.':'Add files or a music folder to get started.'):recent?'Played files will appear here.':queue?'Add files or open them from Finder.':
                playlist?'Add files to this playlist.':'Enter a name and choose New, or save your queue.';
            fragment.append(empty);
        }
        ids.slice(0, count).forEach((id, index) => {
            const item = known.get(id) || data.labels[id] || { title: 'Unavailable track', artist: '' };
            const available = known.has(id) && item.available !== false;
            const row = document.createElement('li'); row.dataset.id = id;
            const play = document.createElement('button'); play.className = 'list-track'; play.disabled = !available && !direct.has(id);
            play.setAttribute('aria-current', String(id === current));
            const duration=item.durationSec>0 ? Math.floor(item.durationSec/60)+':'+String(Math.floor(item.durationSec%60)).padStart(2,'0') : '';
            const detail=media ? [(item.kind||'audio').toUpperCase(),item.artist,item.album,item.year,duration].filter(Boolean).join(' · ') : item.artist;
            play.append(text(item.title), text((detail || '') + (available ? '' : direct.has(id)?' / unavailable · click to retry':' / unavailable: reconnect or re-add folder'), 'track-detail'));
            play.addEventListener('click', () => call(media?'media-play':recent ? 'recent-play' : queue ? 'queue-play' : 'playlist-play', { id: selected, trackId: id }));
            row.append(play);
            if (media) {
                const favorite=document.createElement('button');
                favorite.className='list-edit favorite';
                star(favorite,id);
                row.append(favorite);
            }
            if (recent) {
                const add=document.createElement('button');
                add.className='list-edit';
                add.title='Add to queue';
                add.setAttribute('aria-label','Add to queue: '+item.title);
                add.textContent=data.queue.includes(id)?'✓':'+';
                add.disabled=data.queue.includes(id);
                add.onclick=()=>call('queue-add',{ids:[id]});
                row.append(add);
            }
            for (const [label, direction] of [['↑', -1], ['↓', 1], ['×', 0]]) {
                if (recent && direction || media && !data.media?.includes(id)) continue;
                const button = document.createElement('button'); button.className = 'list-edit'; button.textContent = label;
                button.setAttribute('aria-label', (direction === 0 ? 'Remove ' : direction < 0 ? 'Move up ' : 'Move down ') + item.title);
                if (media) button.title='Remove from Media. Other references in queue, recent files, favorites or playlists remain.';
                button.disabled = direction < 0 && index === 0 || direction > 0 && index === ids.length - 1;
                button.addEventListener('click', () => call((media?'catalog-':recent?'recent-':queue ? 'queue-' : '') + (direction ? 'move' : 'remove'), { id: selected, trackId: id, direction }));
                row.append(button);
            }
            fragment.append(row);
        });
        $('list-tracks').replaceChildren(fragment); $('list-more').hidden = ids.length <= count;
    }
    $('view-media').onclick=()=>{show('media');$('media-query').focus();};
    $('media-import').onclick=()=>call('catalog-add');
    $('media-add').onclick=()=>call('queue-add',{ids:matches});
    function filter() { count=200; render(); $('list-manager').scrollTop=0; }
    $('media-favorites').onclick=()=>{favoritesOnly=!favoritesOnly;filter();};
    $('media-kind').onchange=filter;
    $('media-query').oninput=filter;
    function sort() {
        localStorage.setItem(sortPref,$('media-sort').value+':'+(reverse?'desc':'asc'));
        filter();
    }
    $('media-sort').onchange=sort;
    $('media-order').onclick=()=>{reverse=!reverse;sort();};
    $('view-recent').onclick=()=>show('recent');
    $('recent-clear').onclick=()=>call('recent-clear');
    $('list-files').onclick=()=>call('pick-files',{id:mode==='queue'?'':selected});
    $('queue-save').onclick=async()=>{
        const result=await call('create',{name:$('playlist-name').value,fromQueue:true});
        if (result) { $('playlist-name').value=''; show('playlists'); }
    };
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
        current = value.id; updateStar();
        for (const button of $('list-tracks').querySelectorAll('.list-track')) button.setAttribute('aria-current', String(button.parentElement.dataset.id === current));
    });
    api.onLocalLists((value) => { data = value; current=value.current || ''; if (value.warning) notice(value.warning); render(); });
    api.onSourceChange((value) => { local=value==='local'; updateStar(); if (local) call('snapshot'); });
    call('snapshot');
})();
