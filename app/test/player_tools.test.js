const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {interval,frameAt,encodeArgs,saveReview,readRange,prepare}=require('../src/studio/player_tools');
const {StudioStore}=require('../src/studio/store');
const m={file:'/fixture/film.mp4',id:'file',name:'film.mp4',revision:'a'.repeat(64),
    video:{index:0,timeBase:'1/1000'},audio:{index:2},duration:1,origin:2,
    frames:[0,.1,.25,.3,.55,.8].map((time,index)=>({time,index,pts:2000+time*1000}))};
test('VFR and nonzero origin use source PTS, exclusive Out and stable boundaries',()=>{
    const r=interval(m,.16,.3);
    assert.deepEqual(r,{startSec:.1,endSec:.3});
    assert.equal(frameAt(m,.249).pts,2100);
    assert.deepEqual(interval(m,.12,.29),r);
    assert.deepEqual(interval(m,.8,1),{startSec:.8,endSec:1});
    for(const pair of [[0,0],[.5,.4],[-1,.1],[0,2],[NaN,.1]]) assert.throws(()=>interval(m,...pair));
    const args=encodeArgs(m,'mp4',0,r).join(' ');
    assert.match(args,/trim=start=2.1:end=2.3/);
    assert.match(args,/\[0:2\]atrim/);
});
test('clean frame, disabled audio, GIF caps and audio-only guard',()=>{
    const r=interval(m,.12,.3);
    assert.ok(encodeArgs(m,'png',.23).includes('select=eq(n\\,1)'));
    assert.ok(encodeArgs({...m,audio:null},'mp4',0,r).includes('-an'));
    assert.throws(()=>encodeArgs({...m,audio:null},'wav',0,r));
    assert.throws(()=>encodeArgs({...m,video:null,frames:[]},'png',0,r));
    assert.throws(()=>encodeArgs({...m,duration:20},'gif',0,{startSec:0,endSec:20}));
});
test('notes and range share the pinned review, preserve active session and separate audio streams',t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tf-quick-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const store=new StudioStore(directory,null),active=store.data.activeId;
    store.close();
    const engine={material:m,state:()=>({material:{name:m.name}})};
    const link={guard(){},choice:{audio:m.audio,cursor:.14}};
    const id=saveReview({directory},engine,link,{text:'Look'});
    const range=interval(m,.1,.3);
    assert.equal(saveReview({directory},engine,link,{range}),id);
    assert.deepEqual(readRange({directory},engine),range);
    assert.equal(readRange({directory},{material:{...m,audio:{index:1}}}),undefined);
    assert.equal(readRange({directory},{material:{...m,revision:'b'.repeat(64)}}),undefined);
    const data=JSON.parse(fs.readFileSync(store.file));
    assert.equal(data.activeId,active);
    assert.equal(data.sessions.length,2);
    const note=data.sessions.find(s=>s.id===id).notes[0];
    assert.equal(note.sourcePts,2100);
    assert.equal(note.startSec,.1);
    assert.throws(()=>saveReview({directory},engine,{guard(){throw Error('changed');}},{text:'stale'}));
});
test('reject a stale source before starting analysis',async()=>{
    await assert.rejects(prepare({guard(){throw Error('source changed');}}),/source changed/);
});
