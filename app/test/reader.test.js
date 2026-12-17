const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Shelf}=require('../src/reader/shelf');
const {Reading}=require('../src/reader/model');
function setup(t){
    const base=fs.mkdtempSync(path.join(os.tmpdir(),'tf-reader-'));
    t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
    const root=path.join(base,'books'),file=path.join(base,'reader.json');
    fs.mkdirSync(root);
    return {base,root,file,shelf:new Shelf(file)};
}
test('only direct supported regular files, no traversal or swapped symlinks',async t=>{
    const {base,root,shelf}=setup(t);
    for(const n of ['b.MD','a.txt','c.Markdown','.secret.txt','x.epub','notes.js'])fs.writeFileSync(path.join(root,n),'private');
    fs.symlinkSync(path.join(root,'x.epub'),path.join(root,'link.txt'));
    fs.mkdirSync(path.join(root,'sub.txt'));
    const {files}=await shelf.list(root);
    assert.deepEqual(files.map(f=>f.name),['a.txt','b.MD','c.Markdown']);
    await assert.rejects(shelf.read('../x.epub'));
    fs.unlinkSync(path.join(root,'a.txt'));
    fs.symlinkSync(path.join(root,'x.epub'),path.join(root,'a.txt'));
    await assert.rejects(shelf.read(files[0].key));
    fs.renameSync(root,path.join(base,'old'));
    fs.mkdirSync(root);fs.writeFileSync(path.join(root,'b.MD'),'replaced');
    await assert.rejects(shelf.read(files[1].key));
    await assert.rejects(shelf.list());
});
test('restore only matching bytes, preserve originals and ignore stale updates',async t=>{
    const {file,root,shelf}=setup(t);
    const p=path.join(root,'book.txt'),s='\ufeffÊtre\r\nп’ять\nHello мир';
    fs.writeFileSync(p,s);
    const key=(await shelf.list(root)).files[0].key;
    const doc=await shelf.read(key);
    assert.equal(doc.text,s.slice(1));
    shelf.save({...doc,position:6,mark:3,wpm:600,font:2,size:24,mode:2});
    shelf.flush();
    const next=new Shelf(file),list=await next.list();
    assert.equal(list.last,key);
    assert.equal(list.prefs.wpm,600);
    const read=await next.read(key);
    assert.deepEqual([read.position,read.mark],[6,3]);
    assert.equal(fs.readFileSync(p,'utf8'),s);
    fs.writeFileSync(p,'new');
    const changed=await next.read(key);
    assert.deepEqual([changed.position,changed.mark,changed.changed],[0,null,true]);
    next.save({...changed,position:2,mark:null});
    next.save({...doc,position:1,mark:0});
    assert.equal((await next.read(key)).position,2);
});
test('Windows-1251, empty, binary and size limits',async t=>{
    const {root,shelf}=setup(t);
    const p=path.join(root,'book.txt');
    fs.writeFileSync(p,Buffer.from('cff0e8e2e5f2','hex'));
    const key=(await shelf.list(root)).files[0].key;
    assert.equal((await shelf.read(key)).text,'Привет');
    for(const data of ['   ','\0test',Buffer.from([255,0,2])]){
        fs.writeFileSync(p,data);await assert.rejects(shelf.read(key));
    }
    fs.truncateSync(p,8388609);await assert.rejects(shelf.read(key));
});
test('word positions and timing stay independent of line breaks and alphabet',()=>{
    const r=new Reading('  L’été e\u0301cole\r\nп’ять по-французски one');
    assert.equal(r.count,5);
    assert.equal(r.at(r.offset(2)),2);
    assert.equal(r.next(0,2),2);
    assert.equal(r.previous(2,2),0);
    assert.equal(r.delay(0,0,1000),60);
    assert.equal(r.delay(0,1,100),1200);
    assert.equal(r.delay(4,1,600),100);
    const big=new Reading('слово '.repeat(150000));
    assert.equal(big.at(big.offset(149999)),149999);
});
