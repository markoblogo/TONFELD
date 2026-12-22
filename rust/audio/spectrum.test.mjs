import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spectrum} from '../../app/src/studio-prototype/audio_spectrum.mjs';
const tone=(hz,n=48000)=>Float32Array.from({length:n},(_,i)=>.5*Math.sin(i*2*Math.PI*hz/48000));
test('anti-phase stereo, 1 kHz at half scale, all FFT sizes',()=>{
    const a=tone(1000);
    for(const n of [1024,4096,8192]){
        const data=spectrum([a,a.map(x=>-x)],n);
        assert.ok(Math.abs(data.hz-1000)<1);
        assert.ok(Math.abs(data.level+6.02)<.25);
    }
});
test('time order, quiet range and boundaries',()=>{
    const a=tone(440);a.set(tone(3200,24000),24000);
    const {columns}=spectrum([a,a]);
    const peak=p=>p.indexOf(Math.max(...p))*48000/4096;
    assert.ok(Math.abs(peak(columns[0])-440)<6);
    assert.ok(Math.abs(peak(columns.at(-1))-3200)<6);
    a.fill(0);
    assert.equal(spectrum([a,a]).hz,null);
    assert.throws(()=>spectrum([a.slice(0,40)]));
    assert.throws(()=>spectrum([a],3000));
});
