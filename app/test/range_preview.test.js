const test=require('node:test');
const assert=require('node:assert/strict');
const {QuickTools}=require('../src/main/quick_tools');
const {RangeLoop,Thumbnails}=require('../src/main/range_preview');
const {LocalPlayer}=require('../src/main/local_player');
function fixture() {
    const player=new LocalPlayer();
    player.library={tracks:[{id:'one'},{id:'two'}]};
    player.index=0;player.queueIds=['one','two'];
    player.state={durationSec:8,playing:false,positionSec:3};
    const commands=[];
    player.on('audio',c=>commands.push(c));
    const native={loaded:true,player:{setRangeLoop(...args){commands.push(args);}},
        chain:{sync(){commands.push(native.rangeLoop?'suspend':'resume');}}};
    const link={key:'one',transport:player,guard(){}};
    return {player,commands,link,native};
}
const range={startSec:1,endSec:2};
test('native range loop leaves queue repeat alone and disengages gapless only while enabled',()=>{
    const {player,link,commands,native}=fixture(),loop=new RangeLoop();
    player.repeat=true;
    loop.play(link,range,native);
    assert.deepEqual(commands.slice(0,2),['suspend',[1,2]]);
    assert.equal(commands[2].action,'seek');
    assert.equal(commands[2].positionSec,1);
    assert.equal(commands[3].action,'play');
    loop.stop();
    assert.deepEqual(commands.slice(-2),[[],'resume']);
    assert.equal(player.previewRange,null);
    assert.equal(player.repeat,true);
    assert.deepEqual(player.queueIds,['one','two']);
});
test('failed native set releases loop state without starting playback',()=>{
    const {player,link,native,commands}=fixture();
    native.player.setRangeLoop=(...args)=>{if(args.length)throw Error('rejected');};
    const loop=new RangeLoop();
    assert.throws(()=>loop.play(link,range,native),/rejected/);
    assert.equal(loop.key,null);
    assert.equal(native.rangeLoop,false);
    assert.equal(commands.some(c=>c.action==='play'),false);
});
test('fallback EOF does not advance the queue until range loop is off',()=>{
    const {player,commands,link}=fixture(),loop=new RangeLoop();
    const report={id:'one',revision:player.revision,positionSec:8,durationSec:8,playing:false,ended:true};
    loop.play(link,range,null);
    player.receive(report);
    assert.equal(player.current.id,'one');
    assert.equal(commands.at(-2).positionSec,1);
    assert.equal(commands.at(-1).action,'play');
    loop.stop();player.receive(report);
    assert.equal(player.current.id,'two');
});
test('timeline rejects stale drags, crossed handles and invalid preview requests',async()=>{
    const {player,native}=fixture();
    const q=new QuickTools({source:()=>({player,native})});
    const {ref}=q.selection();
    q.mark={start:1,range};
    const calls=[];
    q.start=(...args)=>calls.push(args);
    await q.timeline({ref:'old',action:'drag',start:1,end:3});
    for(const [start,end] of [[-1,2],[1,1],[2,1],[1,10],[1,NaN],[1,null]])await q.timeline({ref,action:'drag',start,end});
    assert.equal(calls.length,0);
    await q.timeline({ref,action:'drag',start:1,end:3});
    assert.equal(calls.length,1);
    assert.equal(await q.timeline({ref,action:'thumbnail',time:4}),null);
    player.revision++;
    assert.equal(q.selection().start,null);
});
test('a replaced source cannot reuse a cached thumbnail',async()=>{
    const cache=new Thumbnails();
    cache.cache.set('id@1.000',new Uint8Array(4));
    await assert.rejects(cache.get({key:'id',guard(){throw Error('changed');}},1),/changed/);
    cache.reset();assert.equal(cache.cache.size,0);
});
