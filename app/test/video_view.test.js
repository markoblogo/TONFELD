const test = require('node:test');
const assert = require('node:assert/strict');
const {pictureSize} = require('../src/renderer/video_view');
const {menuItems} = require('../src/main/player_menu');
const {shortcut} = require('../src/renderer/player_input');
test('Fit and crop use the oriented viewport before scaling', () => {
    assert.deepEqual(pictureSize(800,600,16/9,0,1,false), {width:800,height:450});
    assert.deepEqual(pictureSize(800,600,16/9,2,1,true), {width:600*(16/9),height:600});
    for (const turn of [1,3]) {
        assert.deepEqual(pictureSize(800,600,2,turn,1,false), {width:600,height:300});
        assert.deepEqual(pictureSize(800,600,2,turn,1.25,true), {width:2000,height:1000});
    }
    assert.deepEqual(pictureSize(400,200,1,1,.5,false), {width:100,height:100});
});
test('Window actions respect presentation mode', () => {
    const labels = flags => menuItems(flags,()=>{}).map(x=>x.label);
    assert.ok(!labels({}).includes('Picture'));
    assert.ok(labels({video:true}).includes('Picture in Picture'));
    assert.ok(labels({video:true,pip:true}).includes('Return to Player'));
    assert.ok(!labels({video:true,pip:true}).includes('Always on Top'));
    assert.ok(!labels({video:true,fullscreen:true}).includes('Picture in Picture'));
});
test('Physical video keys honour focus, composition, modifiers and repeat', () => {
    for (const key of ['p','з']) assert.equal(shortcut({code:'KeyP',key}), 'pip');
    for (const flag of ['ctrlKey','metaKey','altKey','repeat','isComposing']) {
        assert.equal(shortcut({code:'KeyR',[flag]:true}),null);
    }
    assert.equal(shortcut({code:'KeyR'},true),null);
    assert.equal(shortcut({code:'Digit0'}),'resetPicture');
});
