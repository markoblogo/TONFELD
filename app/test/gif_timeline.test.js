const test=require('node:test'),assert=require('node:assert/strict');
const {parseGifTimeline}=require('../src/renderer/gif_timeline');
const header=[...Buffer.from('GIF89a'),1,0,1,0,0,0,0],image=[0x2c,0,0,0,0,1,0,1,0,0,2,2,0x44,1,0];
test('GIF keeps frame delays, loops and a seekable one-cycle timeline',()=>{
 const app=[0x21,0xff,11,...Buffer.from('NETSCAPE2.0'),3,1,0,0,0];
 const control=delay=>[0x21,0xf9,4,0,delay,0,0,0];
 const t=parseGifTimeline(Uint8Array.from([...header,...app,...control(10),...image,...control(25),...image,0x3b]));
 assert.equal(t.loopCount,0);assert.equal(t.duration,0.35);assert.deepEqual(t.frames.map(f=>[f.time,f.duration]),[[0,0.1],[0.1,0.25]]);
 assert.throws(()=>parseGifTimeline(Uint8Array.from([...header,...image])));
});
