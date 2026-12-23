'use strict';

const moods = { 'Lo-Fi': 'lofi', Focus: 'chillout', Ambient: 'ambient', Jazz: 'jazz', Nature: 'nature', Sleep: 'sleep' };

function radioMenu({ auraDirectory, player, library, settings, save, refresh, active, visible, hide, show, exit }) {
    let queue = [], message = '', generation = 0, deadline = 0, timer;
    let pending = false, lookup;
    const valid = id => library.stations.has(id) && library.usable(library.stations.get(id));
    const saved = () => [...library.favorites].filter(id => library.stations.has(id));
    function play(id, ids) {
        if (!active()) return;
        ++generation;
        lookup?.abort();
        pending = false;
        queue = ids;
        if (player.select(id)) {
            settings.quickStation = id;
            message = '';
            save();
        } else message = 'Station unavailable';
        refresh();
    }
    async function tune(name) {
        if (!active() || !Object.hasOwn(moods, name)) return;
        lookup?.abort();
        lookup = new AbortController();
        const token = ++generation;
        const revision = player.revision;
        pending = true;
        message = 'Finding ' + name + '…';
        refresh();
        let ids = [];
        try {
            const result = await library.search({ genre: moods[name], order: 'clickcount' }, lookup);
            const score = station => {
                const title = station.name.toLowerCase().replace(/[^a-z]/g, '');
                const match = title.includes(name.toLowerCase().replace('-', ''));
                return (match ? 2 : 0) - (/christmas|holiday|xmas/.test(title) ? 4 : 0);
            };
            ids = [...result.stations].sort((a,b) => score(b)-score(a)).map(s => s.id).filter(valid);
        } catch { /* The full directory can supersede this request. */ }
        if (token !== generation || !active()) return;
        pending = false;
        if (revision !== player.revision) message = '';
        else if (ids.length) {
            settings.quickMood = name;
            return play(ids[0], ids);
        } else message = 'No stations · Try another mood';
        refresh();
    }
    function next() {
        const ids = queue.includes(player.id) ? queue : saved();
        const i = ids.indexOf(player.id);
        const id = ids.slice(i + 1).concat(ids.slice(0, Math.max(i, 0))).find(valid);
        if (id) play(id, ids);
        else if (Object.hasOwn(moods, settings.quickMood)) tune(settings.quickMood);
        else { message = 'Choose a mood'; refresh(); }
    }
    function cancel() {
        ++generation;
        lookup?.abort();
        pending = false;
        message = '';
        clearTimeout(timer);
        deadline = 0;
    }
    function check() {
        if (deadline && Date.now() >= deadline) {
            cancel();
            if (active()) player.pause();
            refresh();
        }
    }
    function sleep(minutes) {
        clearTimeout(timer);
        deadline = minutes ? Date.now() + minutes * 60000 : 0;
        if (minutes) timer = setTimeout(check, minutes * 60000);
        refresh();
    }
    function template() {
        const ids = saved();
        const current = player.current;
        const resume = current?.id || settings.quickStation;
        const volume = Math.round(player.volume * 100);
        const title = current?.name || library.stations.get(resume)?.name || 'TONFELD Radio';
        const pause = () => { ++generation; pending = false; message = ''; player.pause(); refresh(); };
        return [
            { label: message || (player.state.connecting ? 'Connecting…' : player.state.error || title), enabled: false },
            { label: pending ? 'Cancel search' : player.wanted ? 'Pause' : 'Play', click: () => {
                if (pending) { lookup?.abort(); ++generation; pending = false; message = ''; refresh(); }
                else if (player.wanted) pause();
                else if (valid(resume)) play(resume, queue.includes(resume) ? queue : ids);
                else tune(Object.hasOwn(moods, settings.quickMood) ? settings.quickMood : 'Lo-Fi');
            }},
            { label: 'Next station', click: next },
            { type: 'separator' },
            ...Object.keys(moods).map(name => ({ label: name, click: () => tune(name) })),
            { type: 'separator' },
            { label: current && library.isFavorite(current.id) ? 'Remove from Favorites' : 'Add to Favorites',
                enabled: !!current, click: () => {
                    try {
                        if (current && player.id === current.id) player.command({cmd:'like'});
                        message = '';
                    } catch { message = 'Could not change Favorites'; }
                    refresh();
                }},
            { label: 'Recently played', enabled: !!library.recent.length, submenu: library.recent.map(id => ({
                label: library.stations.get(id).name, click: () => { library.retryStation(id); play(id, [...library.recent]); }
            })) },
            { label: 'Import from AuraFi…', visible: !!auraDirectory, click: () => {
                try {
                    const r = library.importAuraFi(auraDirectory);
                    message = 'Added ' + r.favorites + ' favorites · ' + r.recent + ' recent · skipped ' + r.skipped;
                } catch { message = 'AuraFi import failed · Check files and space'; }
                refresh();
            }},
            { label: 'Favorites', enabled: !!ids.length, submenu: ids.map(id => ({
                label: library.stations.get(id).name, click: () => { library.retryStation(id); play(id, ids); }
            })) },
            { label: 'Volume · ' + volume + '%', submenu: Array.from({length:11}, (_,i) => ({
                label: i ? i*10+'%' : 'Mute', type:'radio', checked: i===Math.round(volume/10),
                click: () => { player.command({cmd:'setVolume', value:i/10}); refresh(); }
            })) },
            { label: deadline ? 'Sleep at ' + new Date(deadline).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : 'Sleep timer',
                submenu: [15,30,45,60,90,0].map(m => ({label: m ? m+' min' : 'Off', click: () => sleep(m)})) },
            { type: 'separator' },
            { label: visible() ? 'Hide Radio' : 'Show Radio', click: () => { visible() ? hide() : show(); refresh(); } },
            { label: 'Return to PLAYER', click: exit }
        ];
    }
    return { template, check, cancel, tune };
}
module.exports = { radioMenu, moods: Object.keys(moods) };
