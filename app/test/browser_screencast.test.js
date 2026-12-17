const test=require('node:test');
const assert=require('node:assert/strict');
const {summary,live,progress}=require('../src/browser/screencast');
const tracks=[{type:'video',width:960,height:540},{type:'audio'}];
test('old and recovered take formats preserve markers and audio source',()=>{
    const markers=[{ms:700,label:'Marker 1'}];
    const current=summary({tracks,recording:{source:'window',config:{audio:true},markers}});
    const old=summary({tracks,recovered:true,config:{mic:true},markers});
    assert.equal(current.markers,1);assert.equal(current.audio,'System');
    assert.equal(old.markers,1);assert.equal(old.audio,'Mic');assert(old.recovered);
    assert.deepEqual(old.size,[960,540]);
});
test('silence is a warning distinct from missing or disabled sound',()=>{
    const recording={source:'tab',config:{audio:true,mic:true},peaks:[0,40]};
    assert.equal(summary({recording,tracks:tracks.concat({type:'audio'})}).warning,'No tab level detected');
    assert.equal(summary({recording,tracks}).warning,'Missing audio track');
    assert.equal(summary({recording:{config:{}},tracks:tracks.slice(0,1)}).audio,'Silent');
    assert.equal(summary({tracks,recording:{config:{audio:true}}}).warning,'');
});
test('paused mic-only capture never gains a source meter',()=>{
    const job={config:{audio:false,mic:true},levels:[0,0],phase:'paused'};
    assert.deepEqual(live(job),{source:null,mic:0});
    assert.deepEqual(live({...job,phase:'recording',levels:[0,24]}),{source:null,mic:24});
});
test('FFmpeg progress handles split chunks and reserves completion for verification',()=>{
    const values=[];const update=progress(4,n=>values.push(n));
    update('frame=1\nout_time_');update('us=2000000\nprogress=continue\n');update('out_time_us=4100000\n');
    assert.deepEqual(values,[50,99]);
});
