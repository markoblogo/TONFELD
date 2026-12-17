const {test}=require('node:test');
const assert=require('node:assert/strict');
const {watchVideo}=require('../src/browser/record');
const frame=(frames,bytes)=>({frames,chunks:[Buffer.alloc(bytes),Buffer.alloc(500)]});
test('mic traffic cannot conceal missing video output',()=>{
    assert.equal(watchVideo(0)(6100,frame(140,0)), 'VIDEO_OUTPUT_STALLED');
    assert.equal(watchVideo(0)(900,frame(15,0),false,true),'VIDEO_OUTPUT_STALLED');
});
test('duplicating an old frame does not conceal lost input',()=>{
    const watch=watchVideo(0);
    assert.equal(watch(100,frame(2,60)),undefined);
    assert.equal(watch(6200,frame(2,80)),'VIDEO_INPUT_STALLED');
});
test('pause time does not count towards a stall',()=>{
    const watch=watchVideo(0);
    assert.equal(watch(60000,frame(0,0),true),undefined);
    assert.equal(watch(60500,frame(3,120),false,true),undefined);
});
