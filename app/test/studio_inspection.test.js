const test = require('node:test');
const assert = require('node:assert/strict');
const { selection } = require('../src/studio/inspection');

const material = { id: 'file-identity', revision: 'a'.repeat(64), origin: 2, duration: 0.9,
    video: { timeBase: '1/100' }, frames: [0, 0.1, 0.35, 0.7].map((time, index) => ({ index, pts: 200 + time * 100, time })) };
test('inspection uses containing VFR frame, ordered duplicate requests and exact source identity', () => {
    const request = selection(material, [0.349, 0.1, 0.11, 0.899999], 'output:v2');
    assert.deepEqual(request.requests.map((r) => r.frameIndex), [1, 1, 1, 3]);
    assert.deepEqual(request.requests.map((r) => r.requestIndex), [0, 1, 2, 3]);
    assert.equal(request.requests[0].sourcePts, 210);
    assert.equal(request.requests[0].normalizedTimeSec, 0.1);
    assert.equal(request.requests[0].timeBase, '1/100');
    assert.equal(request.requests[0].subject, 'output:v2');
    assert.equal(request.requests[0].materialRevision, material.revision);
    assert.equal(request.id, selection(material, [0.349, 0.1, 0.11, 0.899999], 'output:v2').id);
    assert.notEqual(request.id, selection({ ...material, revision: 'b'.repeat(64) }, [0.349, 0.1, 0.11, 0.899999], 'output:v2').id);
    assert.notEqual(request.id, selection(material, [0.1, 0.349, 0.11, 0.899999], 'output:v2').id);
});
test('inspection rejects the entire invalid selection without clamping or hidden sampling', () => {
    for (const times of [[], Array(49).fill(0), [NaN], [Infinity], [-0.01], [0.9], [0, '0.1'], [null], {}]) {
        assert.throws(() => selection(material, times, null), { code: 'INVALID_INSPECTION_TIMES' });
    }
    assert.equal(selection(material, Array(48).fill(0), null).requests.length, 48);
    assert.equal(selection(material, [-0], null).id, selection(material, [0], null).id);
});
