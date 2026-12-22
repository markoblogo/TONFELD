const rustReview = require('./review.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { StudioSession, digest, failure, inside } = require('../studio-prototype/session');
const { run } = require('../studio-prototype/media');
const { mapTime, mapNote, validateMapping, updatePosition, noteHash, timeOf } = require('./comparison');
const sides = ['A', 'B'];
module.exports = {
    comparisonState() {
        const pair = this.record.comparison;
        if (!pair) return null;
        const status = pair.commonTimeSec !== null ? mapTime(pair, 'A', pair.commonTimeSec) : mapTime(pair, pair.activeSide, timeOf(this.position));
        return { ...structuredClone(pair), mappingStatus: pair.unmatchedStatus || status.status, sourceErrors: this.comparisonErrors || {},
            verifications: pair.verifications.map((v) => ({ ...v, stale: v.mappingId !== pair.mapping.id ||
                v.noteHash !== noteHash(this.record.notes.find((n) => n.id === v.noteId)) || sides.some((side) => this.comparisonErrors?.[side] || v.pins[side].sha256 !== pair.sources[side].revision) })) };
    },
    comparisonEngine(source, render = this.options.render) {
        const engine = new StudioSession({ root: path.dirname(source.file), output: require('./jobs.cjs').location(this.directory), inspectMedia: this.options.inspectMedia, render });
        engine.id = this.record.id;
        const resolve = engine.resolve.bind(engine);
        engine.resolve = async (file) => { const real = await resolve(file); if (real !== source.file) throw failure('OUTSIDE_ROOT'); return real; };
        return engine;
    },
    async inspectComparisonSource(descriptor) {
        const engine = this.comparisonEngine(descriptor, null); await engine.open(descriptor.file);
        if (engine.material.revision !== descriptor.sha256) throw failure('FRAMEWRIGHT_SOURCE_CHANGED');
        return { file: engine.material.file, revision: engine.material.revision, startSec: engine.material.frames[0].time,
            summary: engine.state().material, pin: { subject: descriptor.subject, sha256: descriptor.sha256 } };
    },
    async showComparisonSource(pair, side, time) {
        const source = pair.sources[side];
        try {
            if (await digest(source.file) !== source.revision) throw failure('SOURCE_CHANGED');
            if (!Number.isFinite(time) || time < source.startSec || time >= source.summary.duration) throw failure('AB_OUT_OF_RANGE');
            const engine = this.comparisonEngine(source);
            this.pendingMediaEngine = engine;
            await engine.open(source.file);
            if (engine.material.revision !== source.revision) throw failure('SOURCE_CHANGED');
            await engine.seek({ timeSec: time, expectedRevision: engine.revision });
            this.comparisonErrors ||= {}; delete this.comparisonErrors[side]; return engine;
        } catch (error) {
            this.pendingMediaEngine = null;
            this.comparisonErrors ||= {}; this.comparisonErrors[side] = error.code === 'ENOENT' ? 'SOURCE_UNAVAILABLE' : error.code;
            await this.restoreComparisonView();
            throw error.code === 'ENOENT' ? failure('SOURCE_UNAVAILABLE') : error;
        }
    },
    async restoreComparisonView() {
        try {
            await this.engine.validateSource(true);
            const index = this.position?.frameIndex ?? this.material.frames.findLastIndex((f) => f.time <= (timeOf(this.position) ?? 0));
            await this.engine.present(Math.max(0, index), { load: true });
        } catch { await this.options.clear?.(); this.engine.position = null; this.engine.sourceError ||= 'DECODE_FAILED'; }
    },
    async commitComparisonView(change, engine) {
        try { this.commit(change); }
        catch (error) { this.pendingMediaEngine = null; await this.restoreComparisonView(); throw error; }
        this.engine = engine; this.pendingMediaEngine = null;
    },
    adoptComparisonSide(record, pair, side, engine) {
        const delta=rustReview.review('side',{arg:side,project:pair.project,sources:rustReview.sources(pair.sources)});
        record.comparison=pair;pair.activeSide=delta.activeSide;
        record.source=pair.sources[side];record.root=path.dirname(record.source.file);
        record.binding=delta.binding;record.scope=delta.scope;record.range=delta.range;
        record.position=engine.position;record.job=pair.jobs[side]||null;
        rustReview.versions(record,Object.values(pair.sources),false);
        updatePosition(record, engine.position);
    },
    async configureComparison({ aSubject, bSubject, expectedRevision }) {
        this.check(expectedRevision);
        if (!this.record.binding?.project) throw failure('NO_FRAMEWRIGHT_PROJECT');
        if (this.record.player || this.record.comparison) throw failure('AB_NEW_SESSION_REQUIRED', 'Create another session to keep this comparison and its checks.');
        if (![aSubject, bSubject].every((v) => typeof v === 'string' && v.length <= 300) || aSubject === bSubject) throw failure('AB_INVALID_PAIR');
        return this.exclusive(async () => {
            this.flushPreview(); const project = this.record.binding.project;
            const A = await this.inspectComparisonSource(await this.framewright('inspect', project, aSubject));
            const B = await this.inspectComparisonSource(await this.framewright('inspect', project, bSubject));
            if (A.revision === B.revision) throw failure('AB_SAME_VERSION', 'A and B refer to identical bytes. Choose a different retained version.');
            const aTime = this.material?.revision === A.revision && Number.isFinite(timeOf(this.position)) ? timeOf(this.position) : A.startSec;
            const pair = { id: randomUUID(), project, sources: { A, B }, mapping: { ...validateMapping({ mode: 'unconfirmed' }, { A, B }), id: randomUUID() },
                activeSide: 'A', sideTimes: { A: aTime, B: B.startSec }, commonTimeSec: null, jobs: {}, verifications: [], reviewingNoteId: null };
            if (this.material?.revision === A.revision && this.record.job) pair.jobs.A = this.record.job;
            const engine = await this.showComparisonSource(pair, 'A', aTime);
            await this.commitComparisonView((record) => this.adoptComparisonSide(record, pair, 'A', engine), engine);
        }).then(() => this.state());
    },
    setComparisonMapping(params) {
        this.check(params.expectedRevision);
        if (!this.record.comparison) throw failure('AB_PAIR_REQUIRED');
        const mapping = { ...validateMapping(params, this.record.comparison.sources), id: randomUUID() };
        this.commit((record) => { record.comparison.mapping = mapping; record.comparison.reviewingNoteId = null; updatePosition(record, this.position); });
        return this.state();
    },
    async switchComparison({ side, aTime, expectedRevision }) {
        this.check(expectedRevision);
        if (!sides.includes(side) || !this.record.comparison) throw failure('AB_PAIR_REQUIRED');
        return this.exclusive(async () => {
            this.flushPreview(); const pair = structuredClone(this.record.comparison);
            pair.jobs[pair.activeSide] = this.engine.state().job || this.record.job;
            const common = aTime ?? pair.commonTimeSec;
            const mapped = Number.isFinite(common) ? mapTime(pair, 'A', common) : { status: pair.unmatchedStatus || mapTime(pair, pair.activeSide, timeOf(this.position)).status };
            if (aTime !== undefined && mapped.status !== 'mapped') throw failure('AB_UNMAPPED', 'No explicit correspondence at this time.');
            const target = mapped.status === 'mapped' ? (side === 'A' ? mapped.aTime : mapped.bTime) : Math.min(pair.sideTimes[side], pair.sources[side].summary.duration - 1e-6);
            const engine = await this.showComparisonSource(pair, side, target);
            await this.commitComparisonView((record) => {
                this.adoptComparisonSide(record, pair, side, engine);
                if (mapped.status === 'mapped') record.comparison.commonTimeSec = mapped.aTime;
                else { record.comparison.commonTimeSec = null; record.comparison.unmatchedStatus = mapped.status; }
            }, engine);
            await this.verifyOutputs();
        }).then(() => this.state());
    },
    async seekComparison({ timeSec, expectedRevision }) {
        if (!this.record.comparison || !Number.isFinite(timeSec)) throw failure('AB_PAIR_REQUIRED');
        return this.switchComparison({ side: this.record.comparison.activeSide, aTime: timeSec, expectedRevision });
    },
    async checkComparisonSources() {
        const pair = this.record.comparison; if (!pair) return;
        this.comparisonErrors = {};
        for (const side of sides) {
            try { if (await digest(pair.sources[side].file) !== pair.sources[side].revision) throw failure('SOURCE_CHANGED'); }
            catch (error) { this.comparisonErrors[side] = error.code === 'ENOENT' ? 'SOURCE_UNAVAILABLE' : error.code; }
        }
    },
    async jumpComparisonNote({ id, expectedRevision }) {
        this.check(expectedRevision);
        const pair = this.record.comparison, note = this.record.notes.find((n) => n.id === id);
        if (!pair || !note || note.materialRevision !== pair.sources.A.revision) throw failure('NOTE_VERSION_MISMATCH');
        mapNote(pair, note);
        const state = await this.switchComparison({ side: 'B', aTime: note.startSec, expectedRevision });
        this.check(state.revision); this.commit((record) => { record.comparison.reviewingNoteId = id; }); return this.state();
    },
    async verifyComparisonNote({ noteId, actor, result, comment, expectedRevision }) {
        this.check(expectedRevision);
        const pair = this.record.comparison, note = this.record.notes.find((n) => n.id === noteId);
        if (!pair || !note || note.materialRevision !== pair.sources.A.revision || pair.activeSide !== 'B' || pair.reviewingNoteId !== noteId) throw failure('AB_NOTE_NOT_SELECTED', 'Select an A note and open its corresponding frame in B.');
        if (!['fixed', 'not-fixed', 'unclear'].includes(result) || typeof actor !== 'string' || !actor.trim() || actor.length > 120 ||
            typeof comment !== 'string' || !comment.trim() || comment.length > 4096) throw failure('AB_INVALID_VERIFICATION', 'Enter your name, a decision and a comment.');
        if (pair.verifications.length >= 100) throw failure('AB_VERIFICATION_LIMIT');
        return this.exclusive(async () => {
            this.flushPreview(); await this.checkComparisonSources();
            if (Object.keys(this.comparisonErrors).length) throw failure('AB_SOURCE_UNAVAILABLE', 'A pinned version is missing or changed. Check both source files.');
            await this.engine.validateSource(true);
            const mapped = mapNote(pair, note);
            const expected = this.material.frames.findLastIndex((f) => f.time <= mapped.bTime + 1e-8);
            if (pair.unmatchedStatus || mapped.status !== 'mapped' || this.position?.mode !== 'confirmed-still' || this.position.frameIndex !== expected) throw failure('AB_EXACT_COUNTERPART_REQUIRED', 'Pause on the corresponding B frame before recording this check.');
            const aEngine = this.comparisonEngine(pair.sources.A, null); await aEngine.open(pair.sources.A.file);
            const aFrame = aEngine.material.frames[note.frameIndex], bFrame = this.material.frames[expected];
            if (aEngine.material.revision !== pair.sources.A.revision || aFrame?.pts !== note.sourcePts || aEngine.material.video.timeBase !== note.timeBase) throw failure('NOTE_VERSION_MISMATCH');
            const id = randomUUID(), root = path.join(this.directory, 'comparison-evidence');
            await fs.mkdir(root, { recursive: true, mode: 0o700 });
            const staging = await fs.mkdtemp(path.join(root, '.partial-')), directory = path.join(root, id);
            const pins = Object.fromEntries(sides.map((side) => [side, pair.sources[side].pin]));
            const frames = { A: { frameIndex: aFrame.index, sourcePts: aFrame.pts, timeBase: aEngine.material.video.timeBase, timeSec: aFrame.time },
                B: { frameIndex: bFrame.index, sourcePts: bFrame.pts, timeBase: this.material.video.timeBase, timeSec: bFrame.time } };
            const verification = { id, noteId, noteHash: noteHash(note), noteSnapshot: structuredClone(note), pins, mappingId: pair.mapping.id,
                mapping: structuredClone(pair.mapping), frames, result, actor: actor.trim(), comment: comment.trim(), checkedAt: new Date().toISOString(),
                ranges: { A: { startSec: note.startSec, endSec: note.endSec }, B: { startSec: mapped.bTime, endSec: note.endSec === null ? null : note.endSec + mapped.bTime - mapped.aTime } },
                coverage: 'two-point-frames; range playback is not asserted', files: [] };
            try {
                for (const side of sides) {
                    const file = path.join(staging, side.toLowerCase() + '.png');
                    if (this.options.captureComparisonFrame) await this.options.captureComparisonFrame(pair.sources[side], { index: frames[side].frameIndex }, file);
                    else {
                        await run('ffmpeg', ['-v', 'error', '-nostdin', '-n', '-protocol_whitelist', 'file,pipe,fd', '-i', pair.sources[side].file,
                            '-vf', 'select=eq(n\\,' + frames[side].frameIndex + ')', '-frames:v', '1', '-pix_fmt', 'rgb24', '-fps_mode', 'passthrough', file]);
                        await run('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-f', 'null', '-']);
                    }
                    if ((await fs.stat(file)).size > 32 * 1024 * 1024) throw failure('AB_EVIDENCE_LIMIT');
                    verification.files.push({ role: 'v-' + id + '-' + side.toLowerCase(), kind: 'review-frame', path: path.join(directory, path.basename(file)), sha256: await digest(file) });
                }
                await fs.writeFile(path.join(staging, 'receipt.json'), JSON.stringify({ schema: 'tonfeld-verification/1', ...verification }, null, 2) + '\n', { mode: 0o600 });
                verification.files.push({ role: 'v-' + id + '-receipt', kind: 'review-report', path: path.join(directory, 'receipt.json'), sha256: await digest(path.join(staging, 'receipt.json')) });
                await this.checkComparisonSources();
                if (Object.keys(this.comparisonErrors).length) throw failure('AB_SOURCE_UNAVAILABLE', 'A pinned version is missing or changed. Check both source files.');
                await fs.rename(staging, directory);
                this.commit((record) => { const pair=record.comparison;
                    rustReview.review('verify',{count:pair.verifications.length,active:pair.activeSide,revision:pair.sources.A.revision,selected:pair.reviewingNoteId,mappingId:pair.mapping.id,arg:verification});
                    pair.verifications.push(verification); });
            } catch (error) {
                await fs.rm(staging, { recursive: true, force: true });
                if (!this.record.comparison.verifications.some((v) => v.id === id)) await fs.rm(directory, { recursive: true, force: true });
                throw error;
            }
        }).then(() => this.state());
    },
    async comparisonEvidenceFiles() {
        const files = [];
        for (const verification of this.record.comparison?.verifications || []) {
            for (const file of verification.files) {
                const real = await fs.realpath(file.path);
                if (!inside(path.join(this.directory, 'comparison-evidence'), real) || await digest(real) !== file.sha256) throw failure('AB_EVIDENCE_CHANGED');
                files.push(file);
            }
            const receipt = verification.files.find((f) => f.role === 'v-' + verification.id + '-receipt');
            const { files: _files, ...fields } = verification;
            const expected = { schema: 'tonfeld-verification/1', ...fields, files: verification.files.filter((f) => f !== receipt) };
            if (!receipt || JSON.stringify(JSON.parse(await fs.readFile(receipt.path, 'utf8'))) !== JSON.stringify(expected)) throw failure('AB_EVIDENCE_CHANGED');
        }
        return files;
    }
};
