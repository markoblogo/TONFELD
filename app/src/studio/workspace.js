const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { StudioSession, digest, failure, inside } = require('../studio-prototype/session');
const { StudioStore } = require('./store');
const { updatePosition } = require('./comparison');

class StudioWorkspace {
    static async load(options) {
        const root = options.root ? await fs.realpath(options.root) : null;
        return new StudioWorkspace({ ...options, root });
    }
    constructor(options) {
        this.options = options; this.directory = options.directory;
        this.store = new StudioStore(options.directory, options.root);
        this.closed = false; this.transition = false; this.preview = null;
        this.makeEngine();
        const interrupted = this.store.data.sessions.some((s) => s.job && !['complete', 'failed', 'cancelled', 'interrupted', 'unavailable'].includes(s.job.phase));
        if (interrupted) {
            const data = structuredClone(this.store.data);
            for (const s of data.sessions) if (s.job && !['complete', 'failed', 'cancelled', 'interrupted', 'unavailable'].includes(s.job.phase)) {
                s.job.phase = 'interrupted'; s.job.directory = undefined; s.job.error = { code: 'INTERRUPTED', message: 'Export interrupted; no final result registered.' };
                if (s.comparison) s.comparison.jobs[s.comparison.activeSide] = s.job;
            }
            this.store.save(data);
        }
    }
    get record() { return this.store.data.sessions.find((s) => s.id === this.store.data.activeId); }
    get material() { return this.engine.material; }
    get position() { return this.engine.position; }
    get revision() { return this.store.data.generation; }
    get mediaSession() { return this.pendingMediaEngine || (!this.engine.material && !this.record.source ? this.collectionImage : null) || this.engine; }
    get root() { return this.record.root; }
    get job() { return this.engine.job || this.record.job; }
    get busy() { return this.transition || this.engine.busy || !!this.closing; }
    makeEngine() {
        this.collectionImage = null;
        this.engine = new StudioSession({ root: this.record.root || '', output: path.join(this.directory, 'exports'),
            inspectMedia: this.record.player ? require("./player_link").inspector(this.options.inspectMedia,this.record.player) : this.options.inspectMedia, render: this.options.render });
        this.engine.id = this.record.id;
        const engine = this.engine;
        engine.allowedFile = this.record.scope === 'file' ? (this.record.source?.file || this.record.collectionLocation?.path) : null;
        const resolve = engine.resolve.bind(engine);
        engine.resolve = async (file) => {
            const real = await resolve(file);
            if (engine.allowedFile && real !== engine.allowedFile) throw failure('OUTSIDE_ROOT');
            return real;
        };
    }
    commit(change, bump = true) {
        const data = structuredClone(this.store.data);
        const record = data.sessions.find((s) => s.id === data.activeId);
        change(record, data);
        if (bump) { record.revision++; data.generation++; }
        record.updatedAt = new Date().toISOString();
        try { this.store.save(data); this.saveError = null; }
        catch (error) { this.saveError = error.code || 'SAVE_FAILED'; throw error; }
    }
    check(expected) {
        if (this.closed) throw failure('STUDIO_CLOSED');
        if (expected !== this.revision) throw failure('SESSION_CONFLICT');
        if (this.busy) throw failure('BUSY');
    }
    async exclusive(action) {
        if (this.busy) throw failure('BUSY');
        if (this.closed) throw failure('STUDIO_CLOSED');
        this.transition = true;
        this.pendingAction = Promise.resolve().then(action);
        try { return await this.pendingAction; } finally { this.transition = false; this.pendingAction = null; }
    }
    state() {
        const live = this.engine.state();
        const notes = this.record.notes.map((note) => ({ ...note,
            stale: live.sourceError === 'SOURCE_CHANGED' || note.materialRevision !== (live.material?.revision || this.record.source?.revision) }));
        return { ...live, player: this.record.player || null, delivery: require('./delivery_workspace').publicDelivery(this.record), studio: true, embedded: !!this.options.embedded, sessionId: this.record.id, revision: this.revision, title: this.record.title,
            material: live.material || this.record.source?.summary || null, ready: !this.initializing, busy: this.busy || !!this.initializing, range: this.record.range, saveError: this.saveError || null,
            job: live.job || this.record.job, notes, comparison: this.comparisonState(), binding: this.record.binding && { subject: this.record.binding.subject, name: path.basename(path.dirname(this.record.binding.project)),
                lastTransfer: this.record.binding.lastTransfer },
            ...(this.store.data.collection || this.collectionScanController ? { collection: this.collectionState() } : {}),
            sessions: this.store.data.sessions.map((s) => ({ id: s.id, title: s.title, sourceName: s.source?.summary?.name || null, updatedAt: s.updatedAt })) };
    }
    async grantRoot(root, expectedRevision = this.revision) {
        if(this.record.player) throw failure('NEW_SESSION_REQUIRED');
        if (this.record.comparison) throw failure('AB_NEW_SESSION_REQUIRED');
        this.check(expectedRevision);
        return this.exclusive(async () => {
            const real = await fs.realpath(root);
            if (!(await fs.stat(real)).isDirectory()) throw failure('NOT_DIRECTORY');
            this.commit((record) => { record.root = real; record.scope = 'folder'; });
            this.engine.root = real;
            this.engine.allowedFile = null;
        });
    }
    sourceRecord() {
        const { file, revision } = this.material;
        return { file, revision, summary: this.engine.state().material };
    }
    async open(file, { expectedRevision = this.revision } = {}) {
        if(this.record.player) throw failure('NEW_SESSION_REQUIRED');
        if (this.record.comparison) throw failure('AB_NEW_SESSION_REQUIRED');
        this.check(expectedRevision);
        return this.exclusive(async () => {
            if (!this.root) throw failure('ROOT_REQUIRED');
            this.flushPreview();
            await this.engine.open(file);
            const source = this.sourceRecord();
            this.commit((record) => {
                if (!record.versions.some((v) => v.revision === source.revision)) record.versions.push({ ...source, recordedAt: new Date().toISOString() });
                record.versions = record.versions.slice(-100);
                record.source = source; record.position = this.engine.position; record.range = null; record.job = null;
                if (record.title === 'Untitled review') record.title = source.summary.name;
            });
            return this.state();
        }).then(() => this.state());
    }
    async restore() {
        return this.exclusive(async () => {
            await this.checkComparisonSources();
            const saved = this.record;
            if (saved.collectionLocation?.kind === 'image' && !saved.source) {
                try { await this.restoreCollectionImage(saved.collectionLocation); } catch (error) { this.collectionImage = null; this.engine.sourceError = error.code || 'RESTORE_FAILED'; }
                return this.state();
            }
            if (!saved.source) return this.state();
            try {
                const real = await this.engine.resolve(saved.source.file);
                if (await digest(real) !== saved.source.revision) throw failure('SOURCE_CHANGED');
                await this.engine.open(real);
                const time = saved.position?.actualTime ?? saved.position?.timeSec;
                if (Number.isFinite(time)) await this.engine.seek({ timeSec: Math.min(Math.max(time, this.material.frames[0]?.time ?? 0), this.material.duration - 1e-8), expectedRevision: this.engine.revision });
                await this.verifyOutputs();
            } catch (error) {
                this.engine.material = null; this.engine.position = null;
                this.engine.sourceError = error.code === 'ENOENT' ? 'SOURCE_UNAVAILABLE' : error.code || 'RESTORE_FAILED';
            }
        }).then(() => this.state());
    }
    async seek(params) {
        this.check(params.expectedRevision);
        return this.exclusive(async () => {
            this.flushPreview();
            await this.engine.seek({ ...params, expectedRevision: this.engine.revision });
            this.commit((record) => { record.position = this.engine.position; updatePosition(record, record.position); });
        }).then(() => this.state());
    }
    setRange({ startSec, endSec, expectedRevision }) {
        this.check(expectedRevision);
        if (!this.material?.video || !Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < this.material.frames[0].time ||
            endSec <= startSec || endSec > this.material.duration + 1e-8) throw failure('INVALID_RANGE');
        this.commit((record) => { record.range = { startSec, endSec }; });
        return this.state();
    }
    async addNote(params) {
        if(this.material?.video===null) throw failure('VIDEO_REQUIRED');
        this.check(params.expectedRevision);
        return this.exclusive(async () => {
            await this.engine.validateSource(true);
            if (this.record.notes.length >= 500) throw failure('NOTE_LIMIT');
            const text = String(params.text || '').trim(), category = params.category || 'general';
            if (!text || text.length > 4096 || !['general', 'picture', 'motion', 'audio', 'timing'].includes(category)) throw failure('INVALID_NOTE');
            const startSec = params.startSec ?? this.engine.position?.actualTime ?? this.engine.position?.timeSec;
            const endSec = params.endSec ?? null;
            if (!Number.isFinite(startSec) || startSec < this.material.frames[0].time || startSec >= this.material.duration ||
                endSec !== null && (!Number.isFinite(endSec) || endSec < startSec || endSec > this.material.duration)) throw failure('INVALID_NOTE_TIME');
            const frame = this.material.frames.findLast((f) => f.time <= startSec + 1e-9);
            const note = { id: randomUUID(), materialId: this.material.id, materialRevision: this.material.revision,
                startSec: frame.time, endSec, frameIndex: frame.index, sourcePts: frame.pts, timeBase: this.material.video.timeBase,
                text, category, status: 'open', createdAt: new Date().toISOString(), history: [] };
            this.commit((record) => { record.notes.push(note); });
        }).then(() => this.state());
    }
    updateNote(params) {
        this.check(params.expectedRevision);
        const note = this.record.notes.find((n) => n.id === params.id);
        if (!note) throw failure('UNKNOWN_NOTE');
        if (params.text !== undefined && (typeof params.text !== 'string' || !params.text.trim() || params.text.length > 4096) ||
            params.category !== undefined && !['general', 'picture', 'motion', 'audio', 'timing'].includes(params.category) ||
            params.status !== undefined && !['open', 'resolved', 'archived'].includes(params.status)) throw failure('INVALID_NOTE');
        this.commit((record) => {
            const target = record.notes.find((n) => n.id === params.id);
            target.history.push({ text: target.text, category: target.category, status: target.status, recordedAt: new Date().toISOString() });
            target.history = target.history.slice(-50);
            if (params.text !== undefined) target.text = params.text.trim();
            if (params.category !== undefined) target.category = params.category;
            if (params.status !== undefined) target.status = params.status;
            target.modifiedAt = new Date().toISOString();
        });
        return this.state();
    }
    async jumpNote({ id, expectedRevision }) {
        this.check(expectedRevision);
        const note = this.record.notes.find((n) => n.id === id);
        if (!note) throw failure('UNKNOWN_NOTE');
        if (!this.material || note.materialRevision !== this.material.revision) throw failure('NOTE_VERSION_MISMATCH');
        return this.seek({ ...(this.material.video ? {frameIndex:note.frameIndex} : {timeSec:note.startSec}), expectedRevision });
    }
    async createSession({ title = 'Untitled review', expectedRevision }) {
        this.check(expectedRevision);
        if (typeof title !== 'string' || !title.trim() || title.length > 120 || this.store.data.sessions.length >= 50) throw failure('INVALID_SESSION');
        return this.exclusive(async () => {
            this.flushPreview();
            const data = structuredClone(this.store.data), record = this.store.newSession(title.trim(), this.record.scope === 'file' ? null : this.root);
            data.sessions.push(record); data.activeId = record.id; data.generation++; this.store.save(data);
            await this.options.clear?.(); this.makeEngine();
        }).then(() => this.state());
    }
    async selectSession({ id, expectedRevision }) {
        this.check(expectedRevision);
        if (!this.store.data.sessions.some((s) => s.id === id)) throw failure('UNKNOWN_SESSION');
        await this.exclusive(async () => {
            this.flushPreview();
            const data = structuredClone(this.store.data); data.activeId = id; data.generation++; this.store.save(data);
            await this.options.clear?.(); this.makeEngine();
        });
        return this.restore();
    }
    renameSession({ title, expectedRevision }) {
        this.check(expectedRevision);
        if (typeof title !== 'string' || !title.trim() || title.length > 120) throw failure('INVALID_SESSION');
        this.commit((record) => { record.title = title.trim(); }); return this.state();
    }
    reportPreview(data) {
        if (this.closed || this.busy || !this.material || data.materialId !== this.material.id || !Number.isFinite(data.timeSec) || data.timeSec < 0 || data.timeSec > this.material.duration) return;
        this.engine.position = { mode: data.playing ? 'continuous-preview' : 'paused-preview', timeSec: data.timeSec };
        this.preview = { id: this.record.id, revision: this.material.revision, position: this.engine.position };
        if (!this.previewTimer) this.previewTimer = setTimeout(() => {
            this.previewTimer = null;
            if (!this.busy) { try { this.flushPreview(); } catch (error) { this.saveError = error.code || 'SAVE_FAILED'; } }
        }, 500);
    }
    flushPreview() {
        clearTimeout(this.previewTimer); this.previewTimer = null;
        if (this.preview?.id === this.record.id && this.preview.revision === this.record.source?.revision) {
            const position = this.preview.position; this.commit((record) => { record.position = position; updatePosition(record, position); }, false);
        }
        this.preview = null;
    }
    beginExport(params) {
        this.check(params.expectedRevision);
        if (this.engine.position?.mode !== 'confirmed-still') throw failure('EXACT_FRAME_REQUIRED', 'Pause and confirm an exact frame before exporting.');
        const id = this.record.id;
        const jobId = randomUUID();
        const range = { startSec: params.startSec ?? this.record.range?.startSec, endSec: params.endSec ?? this.record.range?.endSec };
        this.commit((record) => { record.range = range; record.job = { id: jobId, phase: 'accepted', progress: 0 };
            if (record.comparison) record.comparison.jobs[record.comparison.activeSide] = record.job; });
        let accepted;
        try { accepted = this.engine.beginExport({ ...range, expectedRevision: this.engine.revision }, jobId); }
        catch (error) { this.commit((record) => { record.job = { phase: 'failed', error: { code: error.code } }; }, false); throw error; }
        this.engine.job.done = this.engine.job.done.then(() => {
            if (!this.closed && this.record.id === id) {
                try { this.commit((record) => { record.job = this.engine.state().job; if (record.comparison) record.comparison.jobs[record.comparison.activeSide] = record.job; }, false); }
                catch (error) { this.saveError = error.code || 'SAVE_FAILED'; }
            }
        });
        return accepted;
    }
    cancel(id) { return this.engine.cancel(id); }
    async waitForJob(id) { await this.engine.waitForJob(id); return this.state().job; }
    async verifyOutputs() {
        const job = this.record.job;
        if (job?.phase !== 'complete') return;
        try {
            if (job.kind === 'inspection') { await this.verifyInspectionJob(job); return; }
            if (!inside(path.join(this.directory, 'exports'), job.directory)) throw failure('INVALID_OUTPUT');
            for (const output of job.receipt.outputs) {
                if (!['frame.png', 'range.wav', 'range.mp4'].includes(output.name) || await digest(path.join(job.directory, output.name)) !== output.sha256) throw failure('OUTPUT_CHANGED');
            }
        } catch {
            if (this.engine.job?.id === job.id) { this.engine.job.phase = 'unavailable'; this.engine.job.error = { code: 'OUTPUT_UNAVAILABLE' }; }
            this.commit((record) => { record.job.phase = 'unavailable'; record.job.error = { code: 'OUTPUT_UNAVAILABLE' }; if (record.comparison) record.comparison.jobs[record.comparison.activeSide] = record.job; }, false);
        }
    }
    async close() {
        if (this.closed) return;
        this.closing = true;
        this.collectionScanController?.abort();
        try {
            if (this.engine.job && !['complete', 'failed', 'cancelled', 'committing', 'unavailable'].includes(this.engine.job.phase)) this.engine.cancel(this.engine.job.id);
            await this.pendingAction?.catch(() => {});
            await this.engine.job?.done;
            if (this.engine.job && this.record.job?.id === this.engine.job.id) this.commit((record) => { record.job = this.engine.state().job; if (record.comparison) record.comparison.jobs[record.comparison.activeSide] = record.job; }, false);
            this.flushPreview(); this.store.close(); this.closed = true;
        } catch (error) { this.closing = false; throw error; }
    }
    framewright(...args) { return (this.options.framewright || require('./framewright').framewright)(...args); }
    async bindFramewright(project, expectedRevision = this.revision) {
        if (this.record.comparison) throw failure('AB_NEW_SESSION_REQUIRED');
        this.check(expectedRevision);
        return this.exclusive(async () => {
            const real = await fs.realpath(project);
            const view = await this.framewright('status', real);
            this.commit((record) => { record.binding = record.binding?.project === real ? record.binding : { project: real, subject: null, importedRevision: null }; });
            this.framewrightView = view;
            return view;
        });
    }
    async framewrightStatus() {
        if (!this.record.binding) throw failure('NO_FRAMEWRIGHT_PROJECT');
        return this.exclusive(async () => {
            this.framewrightView = await this.framewright('status', this.record.binding.project);
            return this.framewrightView;
        });
    }
    async importFramewright({ subject, expectedRevision }) {
        if (this.record.comparison) throw failure('AB_NEW_SESSION_REQUIRED');
        this.check(expectedRevision);
        if (!this.record.binding || typeof subject !== 'string' || subject.length > 300) throw failure('NO_FRAMEWRIGHT_PROJECT');
        return this.exclusive(async () => {
            const source = await this.framewright('inspect', this.record.binding.project, subject);
            this.flushPreview();
            const oldEngine = this.engine;
            this.engine = new StudioSession({ root: path.dirname(source.file), output: path.join(this.directory, 'exports'),
                inspectMedia: this.options.inspectMedia, render: this.options.render });
            this.engine.id = this.record.id;
            const engine = this.engine, resolve = engine.resolve.bind(engine);
            engine.allowedFile = source.file;
            engine.resolve = async (file) => { const real = await resolve(file); if (real !== source.file) throw failure('OUTSIDE_ROOT'); return real; };
            try {
                await engine.open(source.file);
                if (engine.material.revision !== source.sha256) throw failure('FRAMEWRIGHT_SOURCE_CHANGED');
                const retained = this.sourceRecord();
                this.commit((record) => {
                    delete record.player; record.root = path.dirname(source.file); record.scope = 'file'; record.source = retained;
                    if (!record.versions.some((v) => v.revision === retained.revision)) record.versions.push(retained);
                    record.versions = record.versions.slice(-100);
                    record.position = engine.position; record.range = null; record.job = null;
                    record.binding.subject = subject; record.binding.importedRevision = source.sha256;
                    if (record.title === 'Untitled review') record.title = source.name;
                });
            } catch (error) {
                this.engine = oldEngine;
                await this.options.clear?.();
                this.engine.position = null;
                throw error;
            }
        }).then(() => this.state());
    }
    async exportFramewright({ expectedRevision, prepareOnly = false }) {
        this.check(expectedRevision);
        if (!prepareOnly && !this.record.binding?.subject) throw failure('FRAMEWRIGHT_IMPORT_REQUIRED');
        return this.exclusive(async () => {
            await this.engine.validateSource(true);
            if (this.record.binding?.subject && this.record.binding.importedRevision !== this.material.revision) throw failure('FRAMEWRIGHT_SOURCE_CHANGED');
            await this.verifyOutputs();
            if (this.record.job?.phase === 'unavailable') throw failure('OUTPUT_UNAVAILABLE');
            const record = this.record, files = [];
            if (record.job?.phase === 'complete' && record.job.kind !== 'inspection' && record.job.receipt.materialRevision === this.material.revision) {
                for (const [name, role, kind] of [['frame.png', 'frame', 'review-frame'], ['range.wav', 'audio', 'review-audio'],
                    ['range.mp4', 'video', 'review-preview'], ['receipt.json', 'receipt', 'review-report']]) {
                    const file = path.join(record.job.directory, name);
                    if (name === 'receipt.json' && JSON.stringify(JSON.parse(await fs.readFile(file, 'utf8'))) !== JSON.stringify(record.job.receipt)) throw failure('OUTPUT_CHANGED');
                    files.push({ role, kind, path: file, sha256: await digest(file) });
                }
            }
            let comparison;
            if (record.comparison) {
                await this.checkComparisonSources();
                if (Object.keys(this.comparisonErrors).length) throw failure('AB_SOURCE_UNAVAILABLE');
                const pair = this.comparisonState();
                comparison = { id: pair.id, activeSide: pair.activeSide, mapping: pair.mapping, commonTimeSec: pair.commonTimeSec,
                    pins: Object.fromEntries(['A', 'B'].map((side) => [side, pair.sources[side].pin])),
                    materials: Object.fromEntries(['A', 'B'].map((side) => [side, pair.sources[side].summary])),
                    referenceNotes: record.notes.filter((n) => n.materialRevision === pair.sources.A.revision), verifications: pair.verifications };
                files.push(...await this.comparisonEvidenceFiles());
            }
            const packet = { schema: comparison ? 'tonfeld-review/2' : 'tonfeld-review/1', sessionId: record.id, sessionRevision: record.revision, title: record.title,
                subject: record.binding?.subject || null, materialRevision: this.material.revision, material: this.engine.state().material,
                range: record.range, notes: this.state().notes.filter((n) => !n.stale),
                staleNoteCount: this.state().notes.filter((n) => n.stale).length, files, ...(comparison ? { comparison } : {}),
                analysis: { listening: 'not-performed', creativeAcceptance: 'not-asserted', sourceQuality: 'review-pending' } };
            const text = JSON.stringify(packet, null, 2) + '\n';
            const sha = createHash('sha256').update(text).digest('hex');
            const directory = path.join(this.directory, 'packets'); await fs.mkdir(directory, { recursive: true, mode: 0o700 });
            const file = path.join(directory, sha + '.json');
            try { await fs.writeFile(file, text, { flag: 'wx', mode: 0o600 }); }
            catch (error) { if (error.code !== 'EEXIST' || await digest(file) !== sha) throw error; }
            if (prepareOnly) return { packetPath: file, packetSha256: sha, schema: packet.schema, subject: packet.subject };
            const result = await this.framewright('exchange', record.binding.project, record.binding.subject, file);
            this.commit((row) => { row.binding.lastTransfer = { ...result, packetSha256: sha, recordedAt: new Date().toISOString() };
                if (row.comparison) row.comparison.lastTransfer = row.binding.lastTransfer; }, false);
            return { ...result, packetSha256: sha, packetPath: file };
        });
    }
    async transport({ action, expectedRevision }) {
        this.check(expectedRevision);
        if (!['play', 'pause'].includes(action)) throw failure('INVALID_TRANSPORT');
        return this.exclusive(async () => {
            this.flushPreview(); await this.engine.validateSource();
            const result = await this.options.render({ control: { action, timeSec: this.engine.position?.actualTime ?? this.engine.position?.timeSec ?? 0 } });
            if (result.playing !== (action === 'play') || !Number.isFinite(result.timeSec)) throw failure('TRANSPORT_NOT_CONFIRMED');
            if(this.record.player && !result.playing && this.material.video) {
                const timeSec=Math.max(this.material.frames[0].time,Math.min(result.timeSec,this.material.duration-1e-7));
                await this.engine.seek({timeSec,expectedRevision:this.engine.revision});
            } else this.engine.position = { mode: result.playing ? 'continuous-preview' : 'paused-preview', timeSec: result.timeSec };
            this.commit((record) => { record.position = this.engine.position; updatePosition(record, record.position); });
        }).then(() => this.state());
    }
}
Object.assign(StudioWorkspace.prototype, require('./comparison_workspace'));
Object.assign(StudioWorkspace.prototype, require('./inspection_workspace'));
Object.assign(StudioWorkspace.prototype, require('./collection_workspace'));
module.exports = { StudioWorkspace };
