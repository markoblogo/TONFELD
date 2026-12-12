const test=require('node:test');
const assert=require('node:assert/strict');
const {browse}=require('../src/renderer/library_view');
const {RemotePlayback}=require('../src/main/remote_playback');
const {LocalPlaylists,fileKey}=require('../src/main/local_playlists');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

test('Media filters combine type, normalized metadata terms and favorites',()=>{
    const rows=[{id:'a',title:'Тест 11',artist:'Café',year:1998},{id:'b',title:'Тест 2',kind:'video',artist:'Cafe'}];
    assert.deepEqual(browse(rows,{query:'CAFE тест',kind:'audio',favorites:new Set(['a'])}),[rows[0]]);
    assert.deepEqual(browse(rows,{query:'café video'}),[rows[1]]);
    assert.deepEqual(browse(rows,{query:'1998',favorites:new Set(['b'])}),[]);
});
test('Natural sorting is stable, does not mutate queue, leaves missing metadata last',()=>{
    const rows=[{title:'Test 11',durationSec:45},{title:'Test 2',durationSec:150},{title:'Empty'}];
    assert.deepEqual(browse(rows),[rows[2],rows[1],rows[0]]);
    assert.deepEqual(browse(rows,{sort:'durationSec',reverse:true}),[rows[1],rows[0],rows[2]]);
    assert.equal(rows[0].title,'Test 11');
});
test('Favorite survives history and queue cleanup, removing last reference forgets path',t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'tf-fav-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const filePath=path.join(directory,'film.mp4'),signature='1:2:3:4',id=fileKey(filePath,signature);
    const lists=new LocalPlaylists({directory});
    const rows=[{id,title:'Film',filePath,signature}];
    lists.save({...lists.data,recent:[id],queue:[id]},rows);
    lists.favorite(id,rows);
    lists.save({...lists.data,recent:[],queue:[]});
    const next=new LocalPlaylists({directory});
    assert.deepEqual(next.snapshot().favorites,[id]);
    assert.ok(!JSON.stringify(next.snapshot()).includes(directory));
    assert.equal(next.data.files[id].signature,signature);
    next.favorite(id,[]);
    assert.deepEqual(next.data.files,{});
});
test('Remote commands require playback, are idempotent and reject stale callbacks',()=>{
    let handler,cleared=0,updates=0;
    const commands=[];
    const player={revision:1,current:{},state:{playing:false},track:()=>({title:'Example'}),command:c=>commands.push(c.cmd)};
    let active=player;
    const r=new RemotePlayback({bindRemote:fn=>{handler=fn;if(!fn)cleared++;return true;},publishRemote:()=>{updates++;return true;}},()=>({player:active,source:'local'}));
    r.update();assert.equal(handler,undefined);
    player.state.playing=true;r.update();r.update();assert.equal(updates,1);
    handler('play');handler('pause');handler('next');handler('prev');handler('playPause');handler('unexpected');
    player.state.playing=false;r.update();handler('pause');handler('play');
    const old=handler;active=null;r.update();old('next');
    assert.equal(cleared,1);
    assert.deepEqual(commands,['pause','next','prev','playPause','playPause']);
});
test('Radio uses wanted state during buffering',()=>{
    let key;
    const calls=[],player={current:{},wanted:true,state:{playing:true},track:()=>({title:'Station'}),command:c=>calls.push(c.cmd)};
    const r=new RemotePlayback({bindRemote:fn=>{key=fn;return true;},publishRemote:()=>true},()=>({source:'radio',player}));
    r.update();player.state.playing=false;r.update();key('play');key('pause');
    assert.deepEqual(calls,['pause']);
});

