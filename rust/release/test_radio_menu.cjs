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
    const menu = radioMenu({player,library,settings,save(){},refresh(){},active:()=>true,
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
