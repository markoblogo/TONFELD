const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Library,stored}=require('../src/browser/library');
function setup(t){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tf401-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    return ()=>new Library(path.join(dir,'library.json'));
}
const u='https://example.org/a',v='https://example.org/b';
test('pending restore survives two exits and a partial restore',t=>{
    const make=setup(t),l=make();
    l.save({tabs:[{url:u,id:1},{url:v,id:2}],selected:2});
    const next=make();next.save({tabs:[]});
    const again=make();assert.deepEqual(again.restore,[u,v]);assert.equal(again.selected,v);
    again.forget('restore',u);again.save({tabs:[]});assert.deepEqual(make().restore,[v]);
});
test('deletion removes recovery paths, keeps independent bookmarks',t=>{
    const make=setup(t),l=make();
    l.visit(u,'Name');l.star(u,'Name');l.remember(u);l.forget('history',u);
    l.save({tabs:[{url:u}]});const next=make();
    assert.deepEqual(next.restore,[]);assert.deepEqual(next.history,[]);assert.deepEqual(l.closed,[]);
    assert.equal(next.favorites.length,1);
});
test('no URL secrets, private pages or local FW sessions on disk',t=>{
    const make=setup(t),l=make(),raw=u+'?token=hidden#hidden';
    l.visit(raw,'Page '+raw);l.star(raw,'Page '+raw);
    l.save({tabs:[{url:raw},{url:v,private:true},{url:'http://127.0.0.1:8937/'}]});
    assert.deepEqual(make().restore,[u]);assert.ok(!fs.readFileSync(l.file,'utf8').includes('hidden'));
    for(const p of ['/signin','/oauth/callback','/login','/reset','/sign-in','/password'])assert.equal(stored(u+p),null);
});
test('closed stack is bounded, in memory only, and cleared with history',t=>{
    const make=setup(t),l=make();
    for(let i=0;i<20;i++)l.remember(u+i);
    assert.equal(l.closed.length,16);assert.equal(l.closed[0],u+19);
    l.save({tabs:[]});assert.deepEqual(make().closed,[]);
    l.clear([{url:u}]);l.save({tabs:[{url:u}]});assert.deepEqual(make().restore,[]);assert.deepEqual(l.closed,[]);
});
test('physical shortcuts distinguish Shift and Option',()=>{
    const {shortcut}=require('../src/browser/personal');
    const key=(code,extra)=>shortcut({type:'keyDown',meta:true,code,...extra});
    for(const text of ['t','е','Е'])assert.equal(key('KeyT',{shift:true,key:text}),'undo');
    assert.equal(key('KeyT'),'new');assert.ok(!key('KeyW',{shift:true}));
    assert.equal(key('ArrowRight',{alt:true}),'next');assert.equal(key('Digit8'),'Digit8');
    assert.ok(!key('KeyT',{meta:false}));
});
test('new tabs do not displace a pending session',t=>{
    const make=setup(t),l=make();
    const group=url=>Array.from({length:8},(_,id)=>({id,url:url+id}));
    l.save({tabs:group(u),selected:3});make().save({tabs:group(v),selected:4});
    assert.equal(make().restore.length,16);
});

test('YouTube theme handoff waits for a real document without retry or swallowing unrelated failures',async()=>{
    const {guarded,LIMIT}=require('../paired/browser/stability');
    const {EventEmitter}=require('node:events');
    const desktop=Object.create(guarded(class {},{...LIMIT,navigation:100}).prototype);
    const home='https://youtube.com/',next='https://www.youtube.com/?themeRefresh=1';
    const wc=new EventEmitter(),tab={wc};
    let calls=0;
    wc.loadURL=async()=>{calls++;throw Object.assign(Error('aborted'),{code:'ERR_ABORTED',url:next});};
    wc.isLoadingMainFrame=()=>true;
    wc.getURL=()=>'https://www.youtube.com/';
    wc.isDestroyed=()=>false;
    wc.stop=()=>{};
    const done=desktop.loadPage(tab,home);
    await new Promise(resolve=>setImmediate(resolve));
    wc.emit('did-finish-load');
    await done;
    assert.equal(calls,1);
    assert.deepEqual(wc.eventNames(),[]);
    await assert.rejects(desktop.loadPage(tab,'https://youtube.com.example.org/'),/aborted/);
    const failed=desktop.loadPage(tab,home);
    setImmediate(()=>wc.emit('did-fail-load',{},-105,'failed',next,true));
    await assert.rejects(failed,/aborted/);
    assert.deepEqual(wc.eventNames(),[]);
    await assert.rejects(desktop.loadPage(tab,home),/DEADLINE_EXCEEDED/);
    assert.deepEqual(wc.eventNames(),[]);
});
