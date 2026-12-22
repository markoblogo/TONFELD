import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openPCM,scan,mix,rate,overview} from '../../app/src/studio-prototype/audio_pcm.mjs';

// A sparse WAV fixture. Return real sample bytes only for the requested interval.
function wav(frames,channels=2){
    const header=Buffer.alloc(44);
    const length=frames*channels*2;
    header.write('RIFF');header.writeUInt32LE(length+36,4);header.write('WAVEfmt ',8);
    header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(channels,22);
    header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2*channels,28);
    header.writeUInt16LE(channels*2,32);header.writeUInt16LE(16,34);
    header.write('data',36);header.writeUInt32LE(length,40);
    return {size:44+length,max:0,slice(a,b){
        this.max=Math.max(this.max,b-a);
        assert.ok(b-a<=1048576);
        const block=Buffer.alloc(Math.min(this.size,b)-a);
        if(a<44)header.copy(block,0,a);
        if(a===44)block.writeInt16LE(16384);
        if(b===this.size)block.writeInt16LE(-8192,block.length-2);
        return {arrayBuffer:()=>block.buffer};
    }};
}
test('two hours stereo plus partial bucket, bounded reads and end seek',async()=>{
    const file=wav(rate*7200+17);
    const src=await openPCM(file);
    await scan(src);
    assert.equal(src.ready,src.peaks.length);
    assert.equal(src.peaks[1],16384);
    assert.equal(src.peaks.at(-2),-8192);
    assert.ok(src.peaks.byteLength<=800000);
    const [,r]=await mix([{id:0,at:0,start:0,end:src.frames,gain:1}],[src],src.frames-2,src.frames);
    assert.deepEqual([...r],[0,-.25]);
    const coarse=overview(src,1000/src.frames);
    assert.ok(coarse.ready<=4096);
    assert.equal(coarse.peaks.at(-2),-8192);
    let bytes=0;for(let layer=src;layer;layer=layer.coarse)bytes+=layer.peaks.byteLength;
    assert.ok(bytes<1600000);console.log({bytes});
    console.log({maxRead:file.max,peakBytes:src.peaks.byteLength,bytes:file.size});
});
test('mono duplication, offset, gain and adjacent cuts',async()=>{
    const src=await openPCM(wav(4,1));
    const a={id:0,at:1,start:0,end:4,gain:.5};
    const pair=await mix([a],[src],0,6);
    assert.deepEqual([...pair[0]],[0,.25,0,0,-.125,0]);
    assert.deepEqual(pair[0],pair[1]);
    assert.deepEqual(await mix([{...a,end:2},{...a,at:3,start:2}],[src],0,6),pair);
});
test('reject incomplete WAV',async()=>{
    const file=wav(20);file.size--;
    await assert.rejects(openPCM(file),/Incomplete/);
});

import {amplitude} from '../../app/src/studio-prototype/audio_pcm.mjs';
test('fade endpoints, split continuity and nonzero timeline offset',()=>{
    const c={gain:1,at:300,start:3,end:103,fadeIn:20,fadeOut:30};
    assert.deepEqual([0,10,20,69,84,99].map(i=>amplitude(c,i)),[0,.5,1,1,.5,0]);
    for(const cut of [5,50,91]){
        const before={...c,end:c.start+cut,right:100-cut};
        const after={...c,start:c.start+cut,left:cut};
        for(let i=0;i<100;i++)assert.equal(amplitude(c,i),i<cut?amplitude(before,i):amplitude(after,i-cut));
    }
});
