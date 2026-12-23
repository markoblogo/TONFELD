const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {RadioLibrary} = require('../../app/src/main/radio_library');
const {RadioPlayer} = require('../../app/src/main/radio_player');
const {radioMenu} = require('./src/Sources/src/main/radio_menu');
const stations = ['Christmas','Jazz Blue','Jazz Red'].map((name,i)=>({
    name, tags:'jazz', url:'https://example.org/'+i
}));
function fixture(t, search = async()=>stations) {
    const directory = fs.mkdtempSync(require('node:os').tmpdir()+'/tf-radio-');
    const library = new RadioLibrary({directory, browser:{search}});
    const player = new RadioPlayer({library});
    const settings = {};
    let visible = true;
    const menu = radioMenu({auraDirectory:directory,player,library,settings,save(){},refresh(){},active:()=>true,
        visible:()=>visible,hide:()=>visible=false,show:()=>visible=true});
    t.after(()=>{menu.cancel(); player.pause(); fs.rmSync(directory,{recursive:true});});
    const hit = (label,items=menu.template())=>items.find(i=>i.label===label).click();
    return {player,menu,hit,directory,settings,visible:()=>visible};
}
test('genre, favorites on disk, volume, background and next',async t=>{
    const {hit,player,directory,menu,visible,settings}=fixture(t);
    await hit('Jazz');
    assert.equal(player.current?.name,'Jazz Blue');
    hit('Add to Favorites');
    assert.ok(new RadioLibrary({directory}).isFavorite(settings.quickStation));
    hit('30%',menu.template().find(i=>i.label?.startsWith('Volume')).submenu);
    assert.equal(player.volume,0.3);
    hit('Hide Radio');
    assert.ok(!visible() && player.wanted);
    hit('Show Radio');
    assert.ok(visible());
    player.receive({id:player.id,revision:player.revision,playing:false,error:true});
    hit('Next station');
    assert.equal(player.current.name,'Jazz Red');
    assert.ok(!player.timer);
    hit('Pause');
    hit('Play');
    assert.ok(player.wanted);
});
test('ignore late directory result after cancel',async t=>{
    let finish;
    const {hit,player}=fixture(t,()=>new Promise(resolve=>finish=resolve));
    const req=hit('Jazz');
    hit('Cancel search');
    finish(stations);
    await req;
    assert.ok(!player.wanted);
});
test('sleep after wake, preserve station',async t=>{
    const {hit,player,menu}=fixture(t);
    await hit('Jazz');
    hit('15 min',menu.template().find(i=>i.label==='Sleep timer').submenu);
    const now=Date.now();
    t.mock.method(Date,'now',()=>now+900001);
    menu.check();
    assert.equal(player.wanted,false);
    assert.equal(player.current.name,'Jazz Blue');
});
test('opening the directory does not cancel menu tuning',async t=>{
    const {hit,player}=fixture(t,async(params,signal)=>{
        await new Promise(resolve=>setImmediate(resolve));
        signal.throwIfAborted();
        return stations;
    });
    await Promise.all([hit('Jazz'),player.library.search({})]);
    assert.equal(player.current?.name,'Jazz Blue');
});
test('AuraFi menu merges once, retains order and remembers only played stations', t => {
    const {hit,directory,menu,player}=fixture(t);
    fs.writeFileSync(directory+'/favorites.json',JSON.stringify([stations[0],stations[0]]));
    fs.writeFileSync(directory+'/recents.json',JSON.stringify([...stations,{url:'file:///tmp/x'}]));
    hit('Import from AuraFi…');
    hit('Import from AuraFi…');
    const recent=()=>menu.template().find(row=>row.label==='Recently played').submenu;
    assert.deepEqual(recent().map(x=>x.label),stations.map(x=>x.name));
    hit('Jazz Red',recent());
    const reload=()=>new RadioLibrary({directory});
    assert.equal(reload().favorites.size,1);
    assert.notEqual(reload().recent[0],player.id);
    player.receive({id:player.id,revision:player.revision,playing:true});
    assert.equal(reload().recent[0],player.id);
    assert.equal(reload().recent.length,3);
});
test('bad AuraFi history cannot commit favorites',t=>{
    const {directory}=fixture(t);
    const lib=new RadioLibrary({directory});
    fs.writeFileSync(directory+'/favorites.json',JSON.stringify(stations));
    fs.writeFileSync(directory+'/recents.json','{');
    assert.throws(()=>lib.importAuraFi(directory));
    assert.equal(lib.favorites.size,0);
    assert.equal(fs.existsSync(lib.file),false);
});
test('ICY metadata stripping across single-byte chunks and invalid intervals',async()=>{
    const {stationBody}=require('../../app/src/main/radio_network');
    const {Readable}=require('node:stream');
    const raw=Buffer.concat([Buffer.from('abc\x01'),Buffer.alloc(16,65),Buffer.from('def\x00ghi')]);
    const src=Readable.from([...raw].map(x=>Buffer.from([x])));
    src.headers={'icy-metaint':'3'};
    const chunks=[];
    for await(const chunk of stationBody(src)) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(),'abcdefghi');
    const bad=Readable.from([]);
    bad.headers={'icy-metaint':'-1'};
    assert.throws(()=>stationBody(bad));
});
test('live AAC+ starts on a confirmed ADTS boundary across fragmented input',async()=>{
    const {stationBody}=require('../../app/src/main/radio_network');
    const {Readable}=require('node:stream');
    const frame=Buffer.from([255,241,80,128,1,31,252,11]);
    const partial=Buffer.concat([Buffer.from([9,255,1]),frame,frame]);
    const input=Readable.from([...partial].map(x=>Buffer.from([x])));
    input.headers={'content-type':'audio/aacp'};
    const body=stationBody(input);
    assert.equal(body.headers['content-type'],'audio/aac');
    const chunks=[];
    for await(const b of body)chunks.push(b);
    assert.deepEqual(Buffer.concat(chunks),Buffer.concat([frame,frame]));
});
