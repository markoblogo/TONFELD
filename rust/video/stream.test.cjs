const test=require('node:test');
const assert=require('node:assert/strict');
const {envelope}=require('../../app/src/studio-prototype/video_stream.cjs');
test('peaks cross odd byte boundaries',async()=>{
    const bytes=[Buffer.from([0]),Buffer.from([128,255]),Buffer.from([127]),null];
    assert.deepEqual(await envelope({read:()=>bytes.shift()},2),[-1,0,0,32767/32768]);
});
test('one hour at 8 kHz, reused chunks and bounded output',async()=>{
    const chunk=Buffer.alloc(64000);
    chunk.writeInt16LE(-8192,0);
    let count=900;
    const out=await envelope({read:()=>count--?chunk:null},28800000);
    assert.ok(out.length<=8192);
    assert.equal(out.filter(x=>x===-.25).length,900);
});
