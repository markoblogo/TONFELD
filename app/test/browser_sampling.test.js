const test=require('node:test');
const assert=require('node:assert/strict');
const {plan,audit}=require('../src/browser/sampling');
const {timing}=require('../src/browser/geometry');

test('one slot per tick, real PTS only, including 650 ms preroll boundary',()=>{
    const raw=Array.from({length:1240},(_,i)=>Math.round(i*1000/60));
    const s=plan(raw,650);
    assert.deepEqual(s.indices.slice(0,3),[39,41,43]);
    assert.deepEqual(s.expected,s.indices.map(i=>raw[i]-650));
    assert.equal(new Set(s.indices).size,s.indices.length);
    assert.equal(s.expected.length,601);
    assert.equal(timing(s.expected).maxGapMs,34);
    assert.equal(audit(s,s.expected).originalPtsVerified,true);
});
test('real 51 ms gaps cannot become passing samples, 50 ms stays allowed',()=>{
    for(const delta of [50,51]){
        const s=plan([0,650,650+delta,650+delta+33,650+delta+66],650);
        assert.equal(s.source.gapsOver50ms,Number(delta===51));
        assert.equal(timing(s.expected).gapsOver50ms,Number(delta===51));
    }
});
test('dropped, duplicated or shifted timestamps fail verification',()=>{
    const s=plan([0,17,33,50,67],0);
    for(const pts of [[0,33],[0,33,33],[0,34,67]])assert.throws(()=>audit(s,pts),/TIMESTAMP_MISMATCH/);
    for(const pts of [[0,0],[1,0],[NaN,33],[]])assert.throws(()=>plan(pts,0),/INVALID_TIMESTAMPS/);
});
test('FW 0413: final source PTS 2965 survives a 2949 tick exactly once',()=>{
    const raw=Array.from({length:178},(_,i)=>650+16+Math.round(i*1000/60));
    raw[177]=650+2965;
    const s=plan(raw,650);
    assert.deepEqual(s.expected.slice(-2),[2949,2965]);
    assert.equal(new Set(s.indices).size,s.indices.length);
    assert.equal(s.indices.at(-1),177);
    assert.throws(()=>audit(s,s.expected.slice(0,-1)),/TIMESTAMP_MISMATCH/);
    assert.equal(plan([650,667,683],650).expected.join(','),'0,33');
});
test('avoid a 51 ms selection gap without changing genuine presentation times',()=>{
 const raw=[0,17,50,68,100];
 const s=plan(raw,0);
 assert.equal(s.expected.length,4);
 assert.deepEqual(s.expected,[0,17,50,100]);
 assert.equal(timing(s.expected).gapsOver50ms,0);
});
test('irregular source keeps endpoints, order and all real gaps visible',()=>{
 for(let seed=0;seed<100;seed++){
    const raw=[0];
    for(let i=1;i<180;i++)raw.push(raw.at(-1)+[15,16,17,18,33,16,17][(seed*i+i*i)%7]);
    const s=plan(raw,0);
    assert.equal(s.expected[0],0);
    assert.equal(s.expected.at(-1),raw.at(-1));
    assert.deepEqual(s.expected,s.indices.map(i=>raw[i]));
    assert(timing(s.expected).monotonic);
    assert.equal(timing(s.expected).gapsOver50ms,0);
 }
});
