// Agent entry point: use an already granted/selected STUDIO source. Never print its token.
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
(async () => {
    const [connectionFile, timesJson, exchange] = process.argv.slice(2);
    if (!connectionFile || !timesJson || exchange && exchange !== '--exchange') throw new Error('Usage: node request-studio-inspection.js /private/profile/studio/connection.json "[0,1.5,2]" [--exchange]');
    const connection = JSON.parse(await fs.readFile(connectionFile, 'utf8'));
    const endpoint = new URL(connection.url);
    assert.equal(endpoint.protocol, 'http:'); assert.equal(endpoint.hostname, '127.0.0.1');
    async function request(route, data) {
        const response = await fetch(new URL(route, endpoint), { method: data ? 'POST' : 'GET',
            headers: { Authorization: 'Bearer ' + connection.token }, body: data ? JSON.stringify(data) : undefined,
            signal: AbortSignal.timeout(130000) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error + ': ' + result.message);
        return result;
    }
    let state = (await request('/status')).state;
    if (!state?.ready || state.busy || !state.material) throw new Error('Select a granted source and wait for STUDIO ready.');
    const accepted = await request('/inspection', { expectedRevision: state.revision, expectedMaterialRevision: state.material.revision, timesSec: JSON.parse(timesJson) });
    const deadline = Date.now() + 600000;
    while (Date.now() < deadline) {
        state = (await request('/status')).state;
        if (state.job?.id !== accepted.jobId) throw new Error('Inspection job changed; do not use another result.');
        if (['complete', 'failed', 'cancelled', 'interrupted', 'unavailable'].includes(state.job.phase)) break;
        await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (state.job.phase !== 'complete') throw new Error(JSON.stringify(state.job.error || { phase: state.job.phase }));
    const result = { inspectionId: accepted.inspectionId, directory: state.job.directory, manifestSha256: state.job.manifestSha256,
        manifest: state.job.receipt, metrics: state.job.metrics };
    if (exchange) result.framewright = await request('/inspection/framewright', { expectedRevision: state.revision });
    console.log(JSON.stringify(result, null, 2));
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
