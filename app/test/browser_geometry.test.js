const test=require('node:test');
const assert=require('node:assert/strict');
const {timing,content,mapBox}=require('../src/browser/geometry');
test('PTS cadence and leading gaps are independent of declared rate',()=>{
    const result=timing([0,186,219,252,285]);
    assert.equal(result.firstGapMs,186);
    assert.equal(result.gapsOver50ms,1);
    assert.equal(result.fps,14.035);
    assert.equal(timing([0,33,33,67]).monotonic,false);
    assert.equal(timing([123]).fps,null);
    assert.equal(timing([0,33,67,100]).fps,30);
});
test('fit full source and apply crop before mapping canvas coordinates',()=>{
    const v={width:800,height:600},out={width:1920,height:1080};
    assert.deepEqual(content({},out,v),{x:240,y:0,width:1440,height:1080});
    const crop=[.25,.25,.5,.5],rect=content({crop},out,v);
    assert.deepEqual(mapBox({x:200,y:150,width:400,height:300},v,rect,crop),rect);
    assert.deepEqual(mapBox({x:0,y:0,width:800,height:600},v,{x:0,y:0,width:960,height:720}),{x:0,y:0,width:960,height:720});
});
test('Unity viewport and game differ and remain in frame',()=>{
    const v={width:1249,height:720},out={width:1920,height:1080};
    const b=mapBox({x:160,y:39,width:960,height:600},v,content({},out,v));
    assert.deepEqual(b,{x:263.25,y:58.5,width:1440,height:900});
});
