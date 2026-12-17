const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Downloads,safeName}=require('../src/browser/downloads');
function setup(t){
    const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'tf402-'));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const owner={output:root,selected:1,visible:true,host:{isFocused:()=>true},jobs:new Map(),tabs:new Map()};
    const wc={isDestroyed:()=>false};
    owner.tabs.set(1,{wc});
    const make=()=>new Downloads(owner,path.join(root,'library.json'));
    return {root,owner,wc,make,q:make()};
}
function mock(){
    return Object.assign(new EventEmitter(),{
        getFilename:()=>'../note.txt',getTotalBytes:()=>4,getReceivedBytes:()=>4,
        setSaveDialogOptions(o){this.path=o.defaultPath},getSavePath(){return this.path},
        pause(){this.paused=true},resume(){this.paused=false},isPaused(){return this.paused},
        cancel(){this.emit('done',{},'cancelled')}
    });
}
test('native Save As only for a visible personal page',t=>{
    const {q,owner,wc}=setup(t);
    for(const flags of [{covered:true},{selected:2},{visible:false},{stopping:true}]){
        const copy={...owner};Object.assign(owner,flags);assert.equal(q.accept(mock(),wc),false);Object.assign(owner,copy);
    }
    assert.equal(q.accept(mock(),{}),false);
    owner.tabs.get(1).blocked=true;assert.equal(q.accept(mock(),wc),false);
});
test('filename cannot escape target or conceal final extension',()=>{
    assert.equal(safeName('../../file.txt'),'file.txt');
    assert(!/[\/\\\u202e]/.test(safeName('..\\abc\u202eexe.pdf')));
    assert(!safeName('.hidden').startsWith('.'));
});
test('pause, resume and cancel are scoped to one native item',t=>{
    const {q,wc}=setup(t),item=mock();assert(q.accept(item,wc));
    const {id}=q.rows()[0];q.control(id,'pause');assert(item.paused);
    q.control(id,'resume');assert(!item.paused);q.control(id,'cancel');
    assert.equal(q.rows()[0].phase,'cancelled');assert.throws(()=>q.control(id,'resume'));
});
test('remember completed files, never disclose source URLs, detect changes',async t=>{
    const {q,wc,make}=setup(t),item=mock();q.accept(item,wc);
    fs.writeFileSync(item.path,'data');item.emit('done',{},'completed');await q.flush();
    const next=make(),[row]=next.rows();assert.equal(row.name,'note.txt');assert.equal(row.phase,'complete');
    assert(!JSON.stringify(row).includes(item.path));assert.equal(await next.locate(row.id),item.path);
    fs.writeFileSync(item.path,'replaced');await assert.rejects(next.locate(row.id));
});
test('chosen folder survives restart, disconnected folder never silently falls back',async t=>{
    const {root,q,make}=setup(t),folder=path.join(root,'Selected');fs.mkdirSync(folder);
    await q.choose(folder);assert.equal(make().folder,folder);fs.renameSync(folder,folder+'-gone');
    await assert.rejects(make().target());assert(!fs.existsSync(folder));
});
test('queue gate wakes on resume and cancellation',async t=>{
    const {q}=setup(t);q.hold(true);let n=0;
    const c=new AbortController(),wait=q.wait(c.signal).then(()=>n++);
    await Promise.resolve();assert.equal(n,0);q.hold(false);await wait;assert.equal(n,1);
    q.hold(true);const pending=q.wait(c.signal);c.abort();await assert.rejects(pending);
});
test('gallery preserves per-item quality metadata and deduplicates selected URLs',()=>{
    const {prepare,enqueue}=require('../src/browser/gallery');
    const page='https://demo.example/page',t={wc:{getURL:()=>page}};
    const original={href:'https://demo.example/full.png',label:'Site original',original:true};
    const current={href:'https://demo.example/thumb.png',label:'Current',current:true};
    const {rows}=prepare(t,[{kind:'image',choices:[original,current]},{kind:'image',choices:[original]}],page);
    assert.equal(rows[0].choices[0].original,true);
    assert.equal(rows[0].choices[1].current,true);
    const jobs=enqueue({jobs:new Map(),start:(_t,_k,_s,url)=>url},t,rows.map(r=>r.choices[0].id),false);
    assert.deepEqual(jobs,[original.href]);
});
