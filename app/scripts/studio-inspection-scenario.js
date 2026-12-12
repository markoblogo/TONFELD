const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

module.exports = async function inspectionScenario({ request, waitFor, start, quit, stop }) {
    const state = async () => (await request('/status')).state;
    async function begin(timesSec) {
        const s = await state();
        return request('/inspection', { timesSec, expectedRevision: s.revision, expectedMaterialRevision: s.material.revision });
    }
    async function complete() {
        await waitFor(async () => ['complete', 'failed', 'cancelled'].includes((await state()).job?.phase), 'inspection final');
        const s = await state(); assert.equal(s.job.phase, 'complete', JSON.stringify(s.job.error)); return s;
    }
    assert.ok((await request('/status')).capabilities.includes('inspection-pack/1'));
    const first = await begin([0, 1.53, 1.54]); let s = await complete();
    const job = s.job, pairId = s.comparison.id;
    assert.equal(job.kind, 'inspection'); assert.equal(job.receipt.source.subject, 'output:film-b');
    assert.equal(job.receipt.source.sha256, s.material.revision);
    assert.equal(job.receipt.requests[1].frameIndex, job.receipt.requests[2].frameIndex);
    const transfer = await request('/inspection/framewright', { expectedRevision: s.revision });
    assert.equal(transfer.artifactIds.length, job.receipt.files.length + 1);
    await quit(); await start(); s = await state();
    assert.equal(s.comparison.id, pairId); assert.equal(s.job.manifestSha256, job.manifestSha256);
    assert.equal((await request('/inspection/framewright', { expectedRevision: s.revision })).unchanged, true);
    assert.equal((await begin([0, 1.53, 1.54])).inspectionId, first.inspectionId);
    s = await complete(); assert.equal(s.job.directory, job.directory); assert.equal(s.job.metrics.reused, true);
    const cancelled = await begin(Array.from({ length: 48 }, (_, i) => i * 0.6));
    await request('/cancel', { jobId: cancelled.jobId });
    await waitFor(async () => (await state()).job?.phase === 'cancelled', 'inspection cancellation');
    const interrupted = await begin(Array.from({ length: 48 }, (_, i) => i * 0.61));
    await waitFor(async () => ['frames', 'sheets', 'validating'].includes((await state()).job?.phase), 'inspection in-flight');
    await stop(); await start(); s = await state();
    assert.equal(s.job.id, interrupted.jobId); assert.equal(s.job.phase, 'interrupted'); assert.equal(s.job.directory, undefined);
    await quit(); await start(); s = await state(); assert.equal(s.job.phase, 'interrupted');
    await begin([0.123, 2.345]); s = await complete();
    await fs.access(path.join(s.job.directory, 'sheet-01.png'));
    return { result: 'pass', firstInspectionId: first.inspectionId, metrics: job.metrics,
        checks: ['packaged API + native contact-sheet helper', 'active B source pin', 'containing-frame duplicate',
            'complete Quit/restart', 'same packet after restart', 'FW exchange idempotence', 'cancel then new job',
            'hard-kill interrupted job recovery', 'ordinary Quit after interrupted', 'successful inspection after recovery'] };
};
