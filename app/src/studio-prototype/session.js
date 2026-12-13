const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createReadStream } = require('node:fs');

function failure(code, message = code) { return Object.assign(new Error(message), { code }); }
function inside(root, file) {
    const relative = path.relative(root, file);
    return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}
async function digest(file, { signal } = {}) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file, { signal })) hash.update(chunk);
    return hash.digest('hex');
}

class StudioSession {
    constructor({ root, output, inspectMedia, render }) {
        this.root = root; this.output = output; this.inspectMedia = inspectMedia || require('./media').inspectMedia; this.render = render;
        this.id = randomUUID(); this.revision = 0; this.material = null; this.busy = false;
        this.position = null; this.job = null;
        this.sourceError = null;
    }
    async resolve(file) {
        const [root, real] = await Promise.all([fs.realpath(this.root), fs.realpath(file)]);
        if (!inside(root, real)) throw failure('OUTSIDE_ROOT');
        const stat = await fs.stat(real);
        if (!stat.isFile()) throw failure('NOT_FILE');
        return real;
    }
    async open(file, { signal } = {}) {
        await this.lock(async () => {
            const real = await this.resolve(file);
            const signature = await this.signature(real);
            const revision = await digest(real, { signal });
            const media = await this.inspectMedia(real);
            if (await this.signature(real) !== signature) throw failure('SOURCE_CHANGED');
            this.material = { id: createHash('sha256').update(real).digest('hex'), revision, file: real, name: path.basename(real), signature, ...media };
            this.position = null; this.job = null; this.sourceError = null; this.revision++;
            if (this.render) {
                try {
                    if(this.material.video===null) {
                        await this.render({clear:true});
                        this.position={mode:'paused-preview',timeSec:0};
                    } else await this.present(0, { load: true });
                }
                catch (error) { this.material = null; this.position = null; this.revision++; throw error; }
            }
        });
        return this.state();
    }
    async signature(file) {
        const stat = await fs.stat(file, { bigint: true });
        return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
    }
    async validateSource(full = false, signal) {
        if (!this.material) throw failure('NO_MATERIAL');
        const { file, signature, revision } = this.material;
        try {
            if (await this.resolve(file) !== file || await this.signature(file) !== signature ||
                full && await digest(file, { signal }) !== revision) throw failure('SOURCE_CHANGED');
        } catch (error) {
            this.position = null;
            this.sourceError = error.code === 'ENOENT' ? 'SOURCE_UNAVAILABLE' : error.code;
            if (error.code === 'ENOENT') throw failure('SOURCE_UNAVAILABLE');
            throw error;
        }
    }
    checkRevision(expected) {
        if (expected !== this.revision) throw failure('SESSION_CONFLICT');
        if (!this.material) throw failure('NO_MATERIAL');
    }
    async lock(action) {
        if (this.busy) throw failure('BUSY');
        this.busy = true;
        try { return await action(); } finally { this.busy = false; }
    }
    state() {
        const material = this.material && { id: this.material.id, revision: this.material.revision, name: this.material.name,
            duration: this.material.duration, frameCount: this.material.frames.length, video: this.material.video, audio: this.material.audio };
        return { sessionId: this.id, revision: this.revision, material, position: this.position, sourceError: this.sourceError, busy: this.busy,
            job: this.job && { id: this.job.id, phase: this.job.phase, progress: this.job.progress, error: this.job.error, directory: this.job.directory, receipt: this.job.receipt,
                ...(this.job.kind ? { kind: this.job.kind, manifestSha256: this.job.manifestSha256, metrics: this.job.metrics } : {}) } };
    }
    async present(index, extra = {}) {
        const frame = this.material.frames[index];
        const result = await this.render({ ...extra, material: this.material, frame });
        if (!Number.isFinite(result.actualTime) || Math.abs(result.actualTime - frame.time) > 0.00001) throw failure('FRAME_MISMATCH');
        this.position = { frameIndex: index, sourcePts: frame.pts, actualTime: frame.time, decoderTime: result.decoderTime ?? null, mode: 'confirmed-still' };
    }
    async seek({ frameIndex, timeSec, expectedRevision }) {
        await this.lock(async () => {
            this.checkRevision(expectedRevision);
            await this.validateSource();
            const frames = this.material.frames;
            if(this.material.video===null) {
                if(frameIndex!==undefined || !Number.isFinite(timeSec) || timeSec<0 || timeSec>=this.material.duration) throw failure('INVALID_TIME');
                await this.render({clear:true});
                this.position={mode:'paused-preview',timeSec};
                return;
            }
            let index = frameIndex;
            if (index === undefined) {
                if (!Number.isFinite(timeSec) || timeSec < frames[0].time || timeSec >= this.material.duration) throw failure('INVALID_TIME');
                index = frames.findLastIndex((frame) => frame.time <= timeSec + 1e-9);
            }
            if (!Number.isInteger(index) || index < 0 || index >= frames.length) throw failure('INVALID_FRAME');
            this.position = null;
            try { await this.present(index); }
            catch (error) { this.revision++; throw error; }
            await this.validateSource();
            this.position.requestedTime = timeSec ?? frames[index].time;
            this.revision++;
        });
        return this.state();
    }
    beginExport(params, fixedJobId) {
        return this.beginJob(params, fixedJobId, require('./exports').exportPacket);
    }
    beginJob(params, fixedJobId, execute) {
        this.checkRevision(params.expectedRevision);
        if (this.busy) throw failure('BUSY');
        this.busy = true;
        if (fixedJobId !== undefined && !/^[a-f0-9-]{36}$/.test(fixedJobId)) { this.busy = false; throw failure('INVALID_JOB_ID'); }
        const job = { id: fixedJobId || randomUUID(), phase: 'accepted', progress: 0, controller: new AbortController() };
        this.job = job;
        job.done = Promise.resolve().then(() => execute(this, job, params)).then((result) => {
            Object.assign(job, result, { phase: 'complete', progress: 1 });
        }).catch((error) => {
            job.phase = error.code === 'CANCELLED' ? 'cancelled' : 'failed';
            job.error = { code: error.code || 'EXPORT_FAILED', message: error.message };
        }).finally(() => { this.busy = false; });
        return { jobId: job.id, phase: 'accepted' };
    }
    async waitForJob(id) {
        if (this.job?.id !== id) throw failure('UNKNOWN_JOB');
        await this.job.done;
        return this.state().job;
    }
    cancel(id) {
        if (this.job?.id !== id) throw failure('UNKNOWN_JOB');
        if (['complete', 'failed', 'cancelled', 'committing'].includes(this.job.phase)) throw failure('NOT_CANCELLABLE');
        this.job.controller.abort();
        return { jobId: id, phase: 'cancelling' };
    }
}
module.exports = { StudioSession, failure, inside, digest };
