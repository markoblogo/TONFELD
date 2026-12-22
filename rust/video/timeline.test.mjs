import test from 'node:test';
import assert from 'node:assert/strict';
import {sample,split,validate} from './timeline.mjs';
import {amplitude} from '../../app/src/studio-prototype/audio_pcm.mjs';
const fps={num:30000,den:1001};
const frames=sample(30,fps);
const fixture=()=>({schema:'tonfeld-video/1',fps,assets:{v:{frames:60}},
    video:[{id:'one',asset:'v',lane:0,start:10,end:40,at:0,link:0}],
    audio:{schema:'tonfeld-audio/1',name:'Mix',sources:[{key:'a'.repeat(64),frames,name:'voice'}],
        clips:[{id:0,lane:0,start:0,end:frames,at:0,gain:.8,fadeIn:24000,fadeOut:24000}],
        bpm:120,markers:[{at:24000,label:'Verse'}]}});
test('absolute frame boundaries stay within half a sample over an hour',()=>{
    for(const [num,den] of [[24,1],[25,1],[30,1],[24000,1001],[30000,1001],[60000,1001]]){
        for(let i=0;i<=3600*num/den;i+=113)
            assert.ok(Math.abs(sample(i,{num,den})*num-i*48000*den)<=num/2);
    }
});
test('two linked edits retain source offsets, cue, fades and original snapshot',()=>{
    const p=fixture(),q=split(split(p,'one',7,'two'),'two',20,'three');
    assert.deepEqual(p,fixture());
    assert.deepEqual(q.video.map(v=>[v.start,v.end]),[[10,17],[17,30],[30,40]]);
    assert.deepEqual(q.audio.markers,p.audio.markers);
    validate(JSON.parse(JSON.stringify(q)));
    for(const c of q.audio.clips)for(let i=0;i<c.end-c.start;i++)
        assert.equal(amplitude(c,i),amplitude(p.audio.clips[0],c.at+i));
});
test('reject invalid edits and a one-sample drift',()=>{
    const p=fixture();
    for(const at of [0,30,1.5])assert.throws(()=>split(p,'one',at,'two'),/INVALID_CUT/);
    assert.throws(()=>split(p,'one',2,'one'));
    p.audio.clips[0].at++;
    assert.throws(()=>validate(p),/LINK_DRIFT/);
});
test('silent layers can overlap across lanes only',()=>{
    const p=fixture();
    delete p.audio;
    delete p.video[0].link;
    p.video.push({...p.video[0],id:'top',lane:1});
    validate(p);
    p.video[1].lane=0;
    assert.throws(()=>validate(p),/OVERLAP/);
});
