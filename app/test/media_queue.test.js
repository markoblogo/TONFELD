const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {MediaQueue}=require('../src/main/media_queue');
const {LocalPlaylists}=require('../src/main/local_playlists');
const {LocalPlayer}=require('../src/main/local_player');
const {FileMedia}=require('../src/main/file_media');

function fixture(t) {
    const directory=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'tf-queue-')));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const paths=['one.mp3','two.mp4','three.gif'].map(name=>path.join(directory,name));
    paths.forEach(file=>fs.writeFileSync(file,'media'));
    const restart=()=>new MediaQueue(new LocalPlaylists({directory}),new LocalPlayer(),new FileMedia(),()=>{});
    return {paths,restart,q:restart()};
}
function report(p,ended=false) {
    p.receive({id:p.current.id,revision:p.revision,positionSec:1,durationSec:2,playing:!ended,ended});
}
test('Ordered mixed playback, reorder, EOF, clear without unloading current',async t=>{
    const {paths,q}=fixture(t);
    await q.open([...paths,paths[0]]);
    const [a,b,c]=q.queue,p=q.files.player,rev=p.revision;
    assert.equal(q.queue.length,3);
    report(p);
    await q.install([a,c,b]);
    assert.equal(p.revision,rev);assert.equal(p.state.positionSec,1);
    report(p,true);assert.equal(p.current.key,c);
    report(p);p.command({cmd:'next'});assert.equal(p.current.key,b);
    await q.install([]);assert.equal(p.current.key,b);assert.equal(p.command({cmd:'next'}),false);
    assert.deepEqual(q.snapshot().recent,[c,a]);
});
test('Restart restores references, no paths leave main, replacements fail closed',async t=>{
    const {paths,q,restart}=fixture(t);
    await q.open(paths);report(q.files.player);
    const id=q.lists.edit('create',{name:'Mixed',fromQueue:true},q.catalog());
    const next=restart();
    assert.equal(next.files.active,false);assert.deepEqual(next.queue,q.queue);
    assert.deepEqual(next.snapshot().playlists[0].ids,q.queue);
    assert.ok(!JSON.stringify(next.snapshot()).includes(path.dirname(paths[0])));
    fs.appendFileSync(paths[0],'different');fs.unlinkSync(paths[1]);
    await assert.rejects(next.install(next.queue,[],q.queue[0]),/unavailable/);
    await next.install(next.queue,[],'');
    assert.equal(next.files.player.current.key,q.queue[2]);
    assert.equal(next.snapshot().opened.filter(x=>!x.available).length,2);
    next.lists.edit('delete',{id},next.catalog());
    assert.equal(fs.readFileSync(paths[0],'utf8'),'mediadifferent');
});
test('Mixed playlist plays authorized library music and direct video in one transport',async t=>{
    const {paths,q}=fixture(t),id='a'.repeat(64);
    q.library.setLibrary({tracks:[{id,filePath:paths[0],title:'Library',artist:'Author'}]});
    const rows=await q.prepare([paths[1]]);
    await q.install([id,rows[0].id],rows,id);
    assert.equal(q.files.player.current.title,'Library');
    q.files.player.command({cmd:'next'});
    assert.equal(q.files.player.current.kind,'video');
    assert.equal(q.library.library.tracks.length,1);
});
test('Recent list deduplicates and clears without deleting saved references',async t=>{
    const {q,paths,restart}=fixture(t);
    for(const file of [paths[0],paths[1],paths[0]]){await q.open([file]);report(q.files.player);}
    assert.deepEqual(q.snapshot().recent,[...q.queue].reverse());
    assert.equal(q.files.player.current.key,q.queue[1]);
    q.lists.save({...q.lists.data,recent:[]},q.catalog());
    assert.deepEqual(restart().snapshot().recent,[]);
    assert.equal(restart().snapshot().opened.length,2);
});


test('playlist replaces the previous queue atomically and invalid paths leave it intact',async t=>{
    const {q,paths,restart}=fixture(t);
    await q.open([paths[0]]);
    await q.open([paths[2],paths[1]],undefined,true);
    const ids=[...q.queue];
    assert.equal(ids.length,2);
    assert.equal(q.files.player.current.filePath,paths[2]);
    await assert.rejects(q.open([paths[0],paths[1]+'.missing'],undefined,true));
    assert.deepEqual(q.queue,ids);
    assert.deepEqual(restart().queue,ids);
    const file=paths[0]+'.m3u8';
    const {exportList,readList}=require('../src/main/player_sources');
    await exportList(file,q);
    assert.deepEqual(await readList(file),[paths[2],paths[1]]);
    await assert.rejects(exportList(file,q),{code:'EEXIST'});
});
