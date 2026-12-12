const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { failure } = require('../studio-prototype/session');

function atomic(file, data) {
    const temporary = file + '.' + randomUUID() + '.tmp';
    let descriptor;
    try {
        descriptor = fs.openSync(temporary, 'wx', 0o600);
        fs.writeFileSync(descriptor, data); fs.fsyncSync(descriptor);
        fs.closeSync(descriptor); descriptor = undefined;
        fs.renameSync(temporary, file);
    } finally {
        if (descriptor !== undefined) fs.closeSync(descriptor);
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
}
class StudioStore {
    constructor(directory, root) {
        fs.mkdirSync(directory, { recursive: true, mode: 0o700 }); fs.chmodSync(directory, 0o700);
        this.file = path.join(directory, 'library.json'); this.lock = this.file + '.lock';
        this.owner = { pid: process.pid, token: randomUUID() };
        try {
            try { this.fd = fs.openSync(this.lock, 'wx', 0o600); }
            catch (error) {
                if (error.code !== 'EEXIST') throw error;
                let owner;
                try { owner = JSON.parse(fs.readFileSync(this.lock, 'utf8')); } catch { throw failure('STUDIO_LOCK_INVALID'); }
                if (!Number.isInteger(owner.pid) || owner.pid < 1) throw failure('STUDIO_LOCK_INVALID');
                try { process.kill(owner.pid, 0); throw failure('STUDIO_LOCKED'); }
                catch (alive) { if (alive.code !== 'ESRCH') throw alive; }
                fs.unlinkSync(this.lock);
                this.fd = fs.openSync(this.lock, 'wx', 0o600);
            }
            fs.writeFileSync(this.fd, JSON.stringify(this.owner)); fs.fsyncSync(this.fd);
            if (fs.existsSync(this.file)) {
                if (fs.statSync(this.file).size > 16 * 1024 * 1024) throw failure('STORE_LIMIT');
                try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { throw failure('STORE_CORRUPT'); }
                this.validate(this.data);
            } else {
                const record = this.newSession('Untitled review', root);
                this.data = { schema: 'tonfeld-studio/1', generation: 0, activeId: record.id, sessions: [record] };
                this.save(this.data);
            }
        } catch (error) { this.close(); throw error; }
    }
    newSession(title, root = null) {
        return { id: randomUUID(), title, revision: 0, root, scope: 'folder', source: null, versions: [], position: null,
            range: null, notes: [], binding: null, job: null, updatedAt: new Date().toISOString() };
    }
    validate(data) {
        if (data?.schema !== 'tonfeld-studio/1' || !Number.isSafeInteger(data.generation) || data.generation < 0 ||
            !Array.isArray(data.sessions) || !data.sessions.length || data.sessions.length > 50 ||
            !data.sessions.some((s) => s.id === data.activeId)) throw failure('STORE_CORRUPT');
        if (data.collection) require('./collection').validateStored(data.collection);
        const ids = new Set();
        for (const s of data.sessions) {
            if (typeof s.id !== 'string' || !/^[a-f0-9-]{36}$/.test(s.id) || ids.has(s.id) ||
                typeof s.title !== 'string' || s.title.length > 120 || !Number.isSafeInteger(s.revision) || s.revision < 0 ||
                !Array.isArray(s.notes) || s.notes.length > 500 || !Array.isArray(s.versions)) throw failure('STORE_CORRUPT');
            ids.add(s.id);
            if (s.comparison) {
                const c = s.comparison;
                if (!['A', 'B'].includes(c.activeSide) || typeof c.project !== 'string' || typeof c.mapping?.id !== 'string' ||
                    !Array.isArray(c.verifications) || c.verifications.length > 100 || !c.jobs || !c.sideTimes ||
                    !['A', 'B'].every((side) => typeof c.sources?.[side]?.file === 'string' && /^[a-f0-9]{64}$/.test(c.sources[side].revision) &&
                        c.sources[side].pin?.sha256 === c.sources[side].revision && typeof c.sources[side].pin.subject === 'string' &&
                        Number.isFinite(c.sources[side].startSec) && Number.isFinite(c.sources[side].summary?.duration) && Number.isFinite(c.sideTimes[side]))) throw failure('STORE_CORRUPT');
                try { require('./comparison').validateMapping(c.mapping, c.sources); } catch { throw failure('STORE_CORRUPT'); }
                for (const v of c.verifications) if (typeof v.id !== 'string' || typeof v.noteId !== 'string' || !v.noteSnapshot || !v.frames?.A || !v.frames?.B ||
                    !['fixed', 'not-fixed', 'unclear'].includes(v.result) || typeof v.actor !== 'string' || typeof v.comment !== 'string' ||
                    !Array.isArray(v.files) || v.files.length !== 3 || !v.pins?.A || !v.pins?.B) throw failure('STORE_CORRUPT');
            }
        }
    }
    save(data) {
        this.validate(data);
        const text = JSON.stringify(data, null, 2) + '\n';
        if (Buffer.byteLength(text) > 16 * 1024 * 1024) throw failure('STORE_LIMIT');
        if (fs.existsSync(this.file)) atomic(this.file + '.bak', fs.readFileSync(this.file));
        atomic(this.file, text);
        this.data = data;
    }
    close() {
        if (this.fd === undefined) return;
        fs.closeSync(this.fd); this.fd = undefined;
        try { if (JSON.parse(fs.readFileSync(this.lock, 'utf8')).token === this.owner.token) fs.unlinkSync(this.lock); } catch { /* Preserve unknown lock. */ }
    }
}
module.exports = { StudioStore, atomic };
