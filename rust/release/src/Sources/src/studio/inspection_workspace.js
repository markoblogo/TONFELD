const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { failure, inside } = require('../studio-prototype/session');
const { selection, exportInspection, verifyInspection, SCHEMA } = require('./inspection');

module.exports = {
    beginInspection(params) {
        this.check(params.expectedRevision);
        if (!this.material) throw failure('NO_MATERIAL');
        if (params.expectedMaterialRevision !== this.material.revision) throw failure('SOURCE_CHANGED');
        const subject = this.record.binding?.subject || null;
        const request = selection(this.material, params.timesSec, subject), id = this.record.id, jobId = randomUUID();
        this.commit((record) => { record.job = { id: jobId, kind: 'inspection', phase: 'accepted', progress: 0 };
            if (record.comparison) record.comparison.jobs[record.comparison.activeSide] = record.job; });
        const accepted = this.engine.beginJob({ expectedRevision: this.engine.revision }, jobId,
            (engine, job) => exportInspection(engine, job, request, subject));
        this.engine.job.kind = 'inspection';
        require('./checkpoint.cjs').attach(this);
        this.engine.job.done = this.engine.job.done.then(() => {
            if (!this.closed && this.record.id === id) {
                try { this.commit((record) => { record.job = this.engine.state().job;
                    if (record.comparison) record.comparison.jobs[record.comparison.activeSide] = record.job; }, false); }
                catch (error) { this.saveError = error.code || 'SAVE_FAILED'; }
            }
        });
        return { ...accepted, inspectionId: request.id };
    },
    async verifyInspectionJob(job = this.record.job) {
        if (job?.phase !== 'complete' || job.receipt?.schema !== SCHEMA) throw failure('INSPECTION_REQUIRED');
        if (!inside(require('./jobs.cjs').location(this.directory), job.directory)) throw failure('INVALID_OUTPUT');
        const verified = await verifyInspection(job.directory, job.receipt);
        if (verified.manifestSha256 !== job.manifestSha256) throw failure('OUTPUT_CHANGED');
        return verified;
    },
    async exchangeInspection({ expectedRevision }) {
        this.check(expectedRevision);
        if (!this.record.binding?.subject) throw failure('FRAMEWRIGHT_IMPORT_REQUIRED');
        return this.exclusive(async () => {
            await this.engine.validateSource(true);
            const job = this.record.job;
            const { manifest } = await this.verifyInspectionJob(job);
            if (manifest.source.sha256 !== this.material.revision || manifest.source.subject !== this.record.binding.subject ||
                this.record.binding.importedRevision !== this.material.revision) throw failure('FRAMEWRIGHT_SOURCE_CHANGED');
            const file = path.join(job.directory, 'manifest.json');
            const result = await this.framewright('exchange', this.record.binding.project, manifest.source.subject, file);
            this.commit((record) => { record.binding.lastTransfer = { ...result, packetSha256: job.manifestSha256, recordedAt: new Date().toISOString() }; }, false);
            return { ...result, packetPath: file, packetSha256: job.manifestSha256 };
        });
    }
};
