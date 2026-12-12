const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PlaybackPlaces}=require('../src/main/playback_places');
const {LocalPlayer}=require('../src/main/local_player');

function fixture(t) {
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'places-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    return (signature='v1',ext='mp4')=>{
        const store=new PlaybackPlaces(dir,()=>{}),player=new LocalPlayer(),seeks=[];
        store.attach(player);
        t.after(()=>store.flush());
        player.on('audio',c=>{if(c.action==='seek')seeks.push(c.positionSec);});
        const id=String(Math.random());
        player.setLibrary({tracks:[{id,filePath:'/private/sample',signature,ext}]});
        const report=(positionSec,extra={})=>player.receive({id,revision:player.revision,positionSec,durationSec:20,playing:false,...extra});
        const menu=(action,allowed=true)=>store.menu(player,[],()=>allowed,action);
        return {store,player,report,menu,seeks};
    };
}
test('Resume once across random queue IDs, ignore stale progress and changed versions',t=>{
    const open=fixture(t), first=open();
    first.report(8.125);first.store.flush();
    assert.ok(!fs.readFileSync(first.store.file,'utf8').includes('/private/sample'));
    const second=open();
    second.report(0,{revision:0});second.report(0);second.report(.1);second.report(8.125);
    assert.deepEqual(second.seeks,[8.125]);
    const changed=open('v2');changed.report(0);assert.deepEqual(changed.seeks,[]);
});
test('Stop clears position only, duplicate marks collapse, menu actions revalidate',t=>{
    const open=fixture(t),a=open();
    a.report(8);a.menu('bookmark');a.menu('bookmark');
    a.player.emit('audio',{action:'stop',revision:a.player.revision});a.report(8);
    const b=open();b.report(0);
    const marks=valid=>b.menu('',valid).find(i=>i.label==='Bookmarks (1)');
    marks(false).submenu[0].click();assert.deepEqual(b.seeks,[]);
    marks(true).submenu[0].click();assert.deepEqual(b.seeks,[8]);
    b.menu().find(i=>i.label==='Remove Bookmark').submenu[0].click();
    assert.equal(marks(true),undefined);
});
test('Opening seconds, credits, EOF and looping GIF do not resume',t=>{
    const open=fixture(t);
    for(const [time,extra,ext] of [[1],[19],[10,{ended:true}],[8,{},'gif']]){
        const a=open('v1',ext);a.report(time,extra);a.store.flush();
        assert.equal(Object.keys(a.store.data.files).length,0);
    }
});
test('Unreadable or future profile stays untouched',t=>{
    const open=fixture(t),a=open();
    fs.writeFileSync(a.store.file,'{"version":2}');
    const b=open();b.report(5);b.menu('bookmark');b.store.flush();
    assert.equal(fs.readFileSync(a.store.file,'utf8'),'{"version":2}');
});
test('Library metadata resolves to the same file version as direct playback',async t=>{
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'places-library-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const filePath=path.join(dir,'song.m4a');
    fs.writeFileSync(filePath,'synthetic');
    const stat=fs.statSync(filePath);
    const store=new PlaybackPlaces(dir,()=>{}),player=new LocalPlayer();
    store.attach(player);
    const load=item=>{
        player.setLibrary({tracks:[{filePath,...item}]});
        player.receive({id:item.id,revision:player.revision,positionSec:6,durationSec:20,playing:false});
    };
    load({id:'library',size:stat.size,mtimeMs:stat.mtimeMs});
    for(let i=0;i<100 && !Object.keys(store.data.files).length;i++) await new Promise(resolve=>setTimeout(resolve,5));
    const jumps=[];
    player.on('audio',c=>{if(c.action==='seek') jumps.push(c.positionSec);});
    load({id:'direct',signature:require('../src/main/file_media').signature(stat)});
    assert.deepEqual(jumps,[6]);
    store.menu(player,[],()=>true).find(row=>row.label==='Remember Playback Positions').click();
    assert.equal(new PlaybackPlaces(dir,()=>{}).data.resume,false);
    load({id:'reopened',signature:require('../src/main/file_media').signature(stat)});
    assert.deepEqual(jumps,[6]);
    store.flush();
});
