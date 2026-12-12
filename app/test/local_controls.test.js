const test = require('node:test');
const assert = require('node:assert/strict');
const {LocalControls}=require('../src/main/local_controls');
const {NativeMedia}=require('../src/main/native_media');
const {LocalPlayer}=require('../src/main/local_player');

function fixture(){
    const player=new LocalPlayer({volume:.63});
    player.setLibrary({tracks:[{id:'one',kind:'video',ext:'mp4',durationSec:5}]});
    const controls=new LocalControls(), events=[];
    player.on('audio',c=>events.push(controls.apply(c)));
    return {player,controls,events,send:(action,data={},native=true)=>controls.dispatch(player,{id:'one',revision:player.revision,action,...data},native)};
}
test('local controls reject stale selections, invalid speed and non-video stepping',()=>{
    const {events,send}=fixture();
    for(const speed of [0,.24,4.1,NaN,Infinity,'1'])assert.equal(send('speed',{speed}),null);
    assert.equal(send('stop',{revision:-1}),null);
    assert.equal(send('mute',{id:'older'}),null);
    assert.equal(send('frame',{direction:1},false),null);
    assert.equal(send('frame',{direction:2}),null);
    assert.deepEqual(events,[]);
});
test('muting never writes the saved level, unmute restores the latest volume',()=>{
    const {player,send,events}=fixture();
    send('mute');assert.equal(player.volume,.63);
    player.command({cmd:'setVolume',value:.32});
    assert.equal(events.at(-1).muted,true);
    send('mute');assert.equal(events.at(-1).volume,.32);
    assert.equal(events.at(-1).muted,false);
});
test('local speed and mute survive a new selection, stop retains it',()=>{
    const {player,events,send}=fixture();
    send('speed',{speed:.25});send('speed',{speed:4});send('mute');
    player.select(0);
    assert.equal(events.at(-1).speed,4);assert.equal(events.at(-1).muted,true);
    send('stop');assert.equal(events.at(-1).action,'stop');assert.equal(player.current.id,'one');
});
test('native stop and stepping clear replay intent and keep the player loaded',()=>{
    const n=new NativeMedia({}),events=[];
    Object.assign(n,{id:'one',revision:1,source:{},loaded:true,width:100,height:64,state:{positionSec:2},wantPlay:true,pendingReplay:'seek',
        player:{pause:()=>events.push('pause'),seek:t=>events.push(t),stepFrame:d=>events.push(d),setVolume:v=>events.push(v),setSpeed:s=>events.push(s)}});
    const command=(action,args={})=>n.command({revision:1,action,...args});
    command('frame',{direction:-1});command('stop');
    assert.deepEqual(events,['pause',-1,'pause',0]);assert.equal(n.wantPlay,false);
    assert.equal(n.pendingReplay,'');assert.equal(n.loaded,true);
    command('volume',{volume:.6,muted:true});command('speed',{speed:2});
    assert.deepEqual(n.source,{volume:.6,muted:true,speed:2});assert.deepEqual(events.slice(-2),[0,2]);
});

