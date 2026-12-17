const test=require('node:test');
const assert=require('node:assert/strict');
const {endWarning}=require('../src/browser/take');
test('timed recording enforces both edges of the stop window',()=>{
    const check=(stopMs,lastMs,encoded=lastMs)=>endWarning({requestedMs:3000,stopMs},
        {sampling:{source:{lastMs}},cadence:{lastMs:encoded}});
    assert.equal(check(3000,2950),undefined);
    assert.equal(check(3050,3050),undefined);
    assert.equal(check(3000,2949),'SHORT_VIDEO');
    assert.equal(check(3000,2983,2949),'SHORT_VIDEO');
    assert.equal(check(2949,2950),'SHORT_VIDEO');
    assert.equal(check(3051,3000),'LATE_STOP');
    assert.equal(check(3000,3051,3000),'LATE_STOP');
    assert.equal(check(3000,3000,3051),'LATE_STOP');
    assert.equal(check(3000,NaN),'DURATION_UNKNOWN');
});
