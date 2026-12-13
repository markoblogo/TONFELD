const test=require('node:test');
const assert=require('node:assert/strict');
const {normalize,needsNative}=require('../src/main/audio_profile');
const {outputs,patchFor,snapshot}=require('../src/main/audio_rack');
const rows=[{name:'auto'}, {name:'coreaudio/uid1',description:'Speakers'},
    {name:'avfoundation/uid1',description:'Speakers'}, {name:'coreaudio/uid2',description:'Interface'}];
test('CoreAudio output names stay in main and stale device keys are rejected',()=>{
    const choices=outputs(rows);
    const ui=snapshot({output:'coreaudio/uid1'},choices,true);
    assert.deepEqual(ui.devices.map(d=>d.label),['System default','Speakers','Interface']);
    assert.ok(!JSON.stringify(ui).includes('uid1'));
    assert.equal(patchFor({action:'output',value:ui.output},choices).output,'coreaudio/uid1');
    assert.throws(()=>patchFor({action:'output',value:ui.output},outputs([])));
    assert.throws(()=>patchFor({action:'output',value:'coreaudio/uid2'},choices));
    assert.equal(needsNative(normalize({output:'coreaudio/uid2'})),true);
    assert.equal(normalize({output:'bad'}).output,'auto');
});
test('rack accepts only bounded curves, named presets and fixed playback controls',()=>{
    for(const value of [null,Array(9).fill(0),Array(10).fill(1.5),Array(10).fill(7),Array(10).fill('0'),new Array(10)])
        assert.throws(()=>patchFor({action:'curve',value},outputs([])));
    const value=Array(10).fill(2);
    assert.deepEqual(patchFor({action:'curve',value}),{preset:'Custom',custom:value,eq:true});
    for(const action of ['gain','preset','eq','gapless','volume','other'])assert.throws(()=>patchFor({action,value:'invalid'}));
    assert.deepEqual(snapshot({preset:'Voice'},outputs([]),true).curve,[-4,-3,-2,0,1,2,3,2,0,-1]);
});
