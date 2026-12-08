const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const MAX_ITEMS = 10000;
const MAX_LISTS = 100;
const MAX_BYTES = 4 * 1024 * 1024;
const trackId = (id) => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id);
const listId = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
function ids(value) {
    if (!Array.isArray(value) || value.length > MAX_ITEMS || value.some((id) => !trackId(id))) throw new Error('Invalid or oversized track list.');
    return [...new Set(value)];
}
function name(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 80) throw new Error('Use a playlist name of 1–80 characters.');
    return value.trim();
}

class LocalPlaylists {
    constructor({ directory }) {
        this.file = path.join(directory, 'local-playlists-v1.json');
        this.data = { schema: 1, playlists: [], queue: null, labels: {} };
        this.warning = '';
        try {
            if (!fs.existsSync(this.file)) return;
            if (fs.statSync(this.file).size > MAX_BYTES) throw new Error('Too large');
            const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            if (saved.schema !== 1 || !Array.isArray(saved.playlists) || saved.playlists.length > MAX_LISTS) throw new Error('Invalid playlists');
            const seen = new Set();
            const playlists = saved.playlists.map((p) => {
                if (!p || !listId(p.id) || seen.has(p.id)) throw new Error('Invalid playlist');
                seen.add(p.id); return { id: p.id, name: name(p.name), ids: ids(p.ids) };
            });
            const labels = {};
            for (const [id, label] of Object.entries(saved.labels || {}).slice(0, MAX_ITEMS)) {
                if (trackId(id) && label && typeof label === 'object') labels[id] = this.label(label);
            }
            const next = { schema: 1, playlists, queue: saved.queue === null ? null : ids(saved.queue), labels };
            this.check(next); this.data = next;
        } catch { this.warning = 'Saved playlists could not be read. The original file is retained until you change a list.'; }
    }
    label(track) {
        return { title: String(track.title || 'Unavailable track').slice(0, 300), artist: String(track.artist || '').slice(0, 300), album: String(track.album || '').slice(0, 300) };
    }
    check(data) {
        if (data.playlists.length > MAX_LISTS || data.playlists.reduce((sum, p) => sum + p.ids.length, 0) > 20000) throw new Error('Playlist storage is full. Remove a list or some tracks.');
        const text = JSON.stringify(data);
        if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('Playlist storage is full.');
        return text;
    }
    save(next, tracks = []) {
        const used = new Set([...(next.queue || []), ...next.playlists.flatMap((p) => p.ids)]);
        const labels = {};
        let labelCount = 0;
        const known = new Map(tracks.map((t) => [t.id, t]));
        for (const id of used) {
            const item = known.get(id) || this.data.labels[id];
            if (item && labelCount < MAX_ITEMS) { labels[id] = this.label(item); labelCount++; }
        }
        next = { ...next, labels };
        const text = this.check(next);
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const temporary = this.file + '.' + randomBytes(6).toString('hex') + '.tmp';
        try { fs.writeFileSync(temporary, text, { flag: 'wx', mode: 0o600 }); fs.renameSync(temporary, this.file); }
        finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
        this.data = next; this.warning = '';
    }
    queue(trackIds, tracks) { this.save({ ...this.data, queue: ids(trackIds) }, tracks); }
    edit(action, input = {}, tracks = []) {
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid playlist request.');
        const next = { ...this.data, playlists: this.data.playlists.map((p) => ({ ...p, ids: [...p.ids] })) };
        if (action === 'create') {
            const p = { id: randomBytes(16).toString('hex'), name: name(input.name), ids: [] };
            next.playlists.push(p); this.save(next, tracks); return p.id;
        }
        const p = next.playlists.find((p) => p.id === input.id);
        if (!p) throw new Error('Choose a saved playlist.');
        if (action === 'rename') p.name = name(input.name);
        else if (action === 'delete') next.playlists = next.playlists.filter((item) => item.id !== p.id);
        else if (action === 'add') {
            const additions = ids(input.ids);
            const known = new Set(tracks.map((t) => t.id));
            if (additions.some((id) => !known.has(id))) throw new Error('Only tracks in your library can be added.');
            p.ids = ids([...p.ids, ...additions]);
        } else if (action === 'remove') p.ids = p.ids.filter((id) => id !== input.trackId);
        else if (action === 'move') {
            const at = p.ids.indexOf(input.trackId);
            const to = at + input.direction;
            if (at < 0 || ![-1, 1].includes(input.direction) || to < 0 || to >= p.ids.length) throw new Error('Cannot move this track.');
            [p.ids[at], p.ids[to]] = [p.ids[to], p.ids[at]];
        } else throw new Error('Unknown playlist action.');
        this.save(next, tracks); return p.id;
    }
    snapshot() { return { playlists: this.data.playlists, labels: this.data.labels, warning: this.warning }; }
}
module.exports = { LocalPlaylists, MAX_ITEMS, MAX_LISTS };
