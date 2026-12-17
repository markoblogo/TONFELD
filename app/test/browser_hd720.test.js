const test=require('node:test');
const assert=require('node:assert/strict');
const {verify,codec}=require('../src/browser/hd720');
test('720p agent uses preroll and fits AVC, desktop stays unchanged',()=>{
    const {settings}=require('../src/browser/take');
    const c=settings({quality:'720p30'},false);
    assert.deepEqual([c.width,c.height,c.fixed,c.preRollMs],[1280,720,true,650]);
    assert.equal(settings({quality:'720p30'},true).fixed,undefined);
    assert.match(codec({width:1280,height:720},true)[1],/pad=1280:720/);
});
test('exact source is copied and nonstandard input is fitted without stretching',()=>{
    assert.deepEqual(codec({width:1280,height:720}),['-c','copy']);
    assert.match(codec({width:1248,height:720})[1],/decrease.*pad=1280:720/);
    assert.throws(()=>verify([{codec_type:'video',width:1248,height:720}]),/QUALITY_CHANGED/);
    verify([{codec_type:'video',width:1280,height:720}]);
});
