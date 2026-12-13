const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {StudioWorkspace}=require('../src/studio/workspace');
const {snapshot,fromPlayer,returnPosition}=require('../src/studio/player_link');
const {applyTracks}=require('../src/studio/player_preview');
const {signature}=require('../src/main/file_media');

async function fixture(t) {
    const directory=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'tf-link-')));
    const file=path.join(directory,'sample.mp4');
    fs.writeFileSync(file,'test');
    const item={filePath:file,id:'one',signature:signature(fs.statSync(file))};
    const commands=[];
    const transport={pause(){},current:item,revision:1,command:c=>commands.push(c),state:{positionSec:.137}};
    const rows=[{type:'audio',id:'2','ff-index':'4',selected:'yes'}];
    const native={loaded:true,id:item.id,revision:1,item,player:{tracks:()=>({rows})},source:{}};
    const options={directory,render:async ({frame})=>({actualTime:frame?.time}),
        inspectMedia:async (_,o)=>({frames:[0,.1,.2].map((time,index)=>({time,index,pts:index})),
            duration:.3,video:{timeBase:'1/10'},audio:o.audioIndex==null?null:{index:o.audioIndex}})};
    const w=await StudioWorkspace.load(options);
    t.after(async()=>{if(!w.closed)await w.close();fs.rmSync(directory,{recursive:true,force:true});});
    return {options,w,commands,transport,file,rows,link:snapshot(transport,native,()=>true)};
}
test('PLAYER cursor and confirmed PTS remain distinct across return and restart',async t=>{
    const {w,link,commands,options}=await fixture(t);
    await fromPlayer(w,link);
    assert.equal(w.material.audio.index,4);
    assert.equal(w.position.actualTime,.1);
    assert.equal(w.position.requestedTime,.137);
    returnPosition(w,link);
    assert.deepEqual(commands,[]);
    const id=w.record.id;
    await fromPlayer(w,link);
    assert.equal(w.record.id,id);
    await w.seek({timeSec:.219,expectedRevision:w.revision});
    returnPosition(w,link);
    assert.deepEqual(commands,[{cmd:'seek',valueSec:.219}]);
    await w.close();
    const restored=await StudioWorkspace.load(options);
    try {
        await restored.restore();
        assert.equal(restored.material.audio.index,4);
        assert.equal(restored.position.actualTime,.2);
        assert.equal(restored.record.player.sourceId,'one');
    } finally {await restored.close();}
});
test('replaced file and stale selection cannot overwrite a session',async t=>{
    const {w,link,file,transport}=await fixture(t);
    const id=w.record.id;
    transport.revision++;
    await assert.rejects(fromPlayer(w,link),{code:'PLAYER_CHANGED'});
    transport.revision--;
    fs.appendFileSync(file,'changed');
    await assert.rejects(fromPlayer(w,link),{code:'SOURCE_CHANGED'});
    assert.equal(w.record.id,id);
    assert.equal(w.store.data.sessions.length,1);
});
test('late cancellation after inspection leaves previous session active',async t=>{
    const {w,link,transport}=await fixture(t);
    const before=w.engine;
    w.options.render=async ({frame})=>{transport.revision++;return {actualTime:frame.time};};
    await assert.rejects(fromPlayer(w,link),{code:'PLAYER_CHANGED'});
    assert.equal(w.engine,before);
    assert.equal(w.pendingMediaEngine,null);
});
test('map by ff-index even if runtime IDs differ, preserve off and delay',()=>{
    const calls=[];
    const n={player:{tracks:()=>({rows:[{type:'audio',id:'7','ff-index':'4'}]})},
        tracks:{change:(_,key,value)=>calls.push([key,value])}};
    const choice={audio:{id:2,index:4},sub:null,audioDelay:0.1,subDelay:-.2};
    applyTracks(n,choice);
    assert.deepEqual(calls,[['aid',7],['sid',0],['audio-delay',.1],['sub-delay',-.2]]);
    assert.throws(()=>applyTracks(n,{...choice,audio:{index:99}}),{code:'TRACK_UNAVAILABLE'});
    assert.throws(()=>applyTracks(n,{...choice,sub:{digest:'missing'}}),{code:'REATTACH_SUBTITLE_IN_PLAYER'});
});
test('pause during GPU handover clears stale reports and pending recovery autoplay',()=>{
    const {NativeMedia}=require('../src/main/native_media');
    const n=new NativeMedia({});
    let pauses=0;
    Object.assign(n,{revision:1,player:{pause(){pauses++;}},state:{playing:true},wantPlay:true,transition:{},recovery:{playing:true}});
    n.command({action:'pause',revision:1});
    assert.equal(n.state.playing,false);
    assert.equal(n.recovery.playing,false);
    assert.equal(n.wantPlay,false);
    assert.equal(pauses,1);
});
