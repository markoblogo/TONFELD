const test=require('node:test');
const assert=require('node:assert/strict');
const {prepare,enqueue}=require('../src/browser/gallery');
const {request}=require('../src/browser/streams');
const page='https://owner.test/post';
function fixture(){
    const t={wc:{getURL:()=>page,isDestroyed:()=>false}};
    const items=['https://owner.test/one.jpg?token=test','https://cdn.test/two.jpg','file:///tmp/no','https://owner.test/one.jpg?token=test'].map(href=>({kind:'image',choices:[{href,label:'Current'}]}));
    const {rows}=prepare(t,items,page);
    const browser={jobs:new Map(),start:(_t,_k,_s,_url,_l,_v,p)=>p};
    return {t,browser,rows,refs:rows.map(r=>r.choices[0].id)};
}
test('gallery references hide signed URLs and preserve order across selections',()=>{
    const {t,browser,rows,refs}=fixture();
    assert.equal(rows.length,2);
    assert.ok(!JSON.stringify(rows).includes('token'));
    assert.deepEqual(enqueue(browser,t,refs.reverse(),true).map(p=>[p.index,p.authenticated]),[[1,true],[2,false]]);
    assert.ok(enqueue(browser,t,refs,false).every(p=>!p.authenticated));
});
test('reject stale, private and over-capacity batches before starting any jobs',()=>{
    const {t,browser,refs}=fixture();
    assert.throws(()=>enqueue(browser,t,[refs[0],refs[0]]));
    assert.throws(()=>enqueue(browser,t,[refs[0],'bad']));
    browser.jobs=new Map(Array.from({length:47},(_,i)=>[i,{}]));
    assert.throws(()=>enqueue(browser,t,refs),/QUEUE_FULL/);
    t.blocked=true;assert.throws(()=>enqueue(browser,t,refs),/SCAN_AGAIN/);
    t.blocked=false; t.wc.getURL=()=>page+'2';
    assert.throws(()=>enqueue(browser,t,refs),/SCAN_AGAIN/);
});
test('session scope is opt-in and exact origin, including range retry',async()=>{
    const {t}=fixture();
    const seen=[];
    t.wc.session={fetch:async(url,params)=>{seen.push(params);return {body:true,status:params.headers.Range?206:200};}};
    await request(t,page);
    await request(t,page,undefined,{Range:'bytes=123-'},true);
    assert.deepEqual(seen.map(p=>p.credentials),['omit','include']);
    assert.ok(seen.every(p=>p.redirect==='error'&&p.cache==='no-store'));
    await assert.rejects(request(t,'https://cdn.owner.test/foo',undefined,{},true),/SESSION_ORIGIN_CHANGED/);
    assert.equal(seen.length,2);
});
test('prefer native renditions without a 1080p ceiling and without forced upscale',()=>{
    const {youtubeRendition}=require('../src/browser/posts');
    const base={vcodec:'av1',acodec:'none',height:720,format_id:'398'};
    const sr={...base,format_id:'399-sr',height:1080};
    assert.deepEqual(youtubeRendition([base,sr]),{selector:'398+ba',height:720});
    assert.equal(youtubeRendition([base,{...base,height:2160,format_id:'401'}]).height,2160);
    assert.throws(()=>youtubeRendition([sr,{...base,format_note:'AI-upscaled'}]),/NO_NATIVE/);
});
test('responsive source attributes preserve comma-bearing paths and signed values',()=>{
    const {candidates}=require('../src/browser/gallery');
    const url='https://images.example.test/v1/fit/w_2048,h_2048,q_80/art.jpg?key=a,b';
    assert.deepEqual(candidates('small.jpg 375w, '+url+' 2048w,thumb.jpg 2x'),[['small.jpg',375,'w'],[url,2048,'w'],['thumb.jpg',2,'x']]);
    assert.deepEqual(candidates('data:image/jpeg;base64,abc 2x'),[]);
});
test('mark only Suno owner exports from the observed delivery host',()=>{
    const {exportLabel}=require('../src/browser/discovery');
    const file='https://suno-data-uploads.s3.amazonaws.com/song.mp3';
    assert.equal(exportLabel('https://suno.com/song/123',file,'audio/mpeg'),'MP3');
    assert.equal(exportLabel('https://suno.com/',file,'audio/mp4'),'M4A');
    assert.equal(exportLabel('https://suno.com.example.com',file,'audio/mpeg'),undefined);
    assert.equal(exportLabel('https://suno.com/',file.replace('.com/','.com.example.net/'),'audio/mpeg'),undefined);
});
test('retained downloads survive restart and renumbering, reject replacement or symlink',async t=>{
    const fs=require('node:fs/promises'),p=require('node:path'),crypto=require('node:crypto');
    const {retained}=require('../src/browser/retained');
    const root=await fs.realpath(await fs.mkdtemp(p.join(require('node:os').tmpdir(),'tf-duplicate-')));
    t.after(()=>fs.rm(root,{force:true,recursive:true}));
    const base=p.join(root,'download-'+crypto.randomUUID());
    await fs.mkdir(base);
    const file=p.join(base,'item-02.jpg');
    await fs.writeFile(file,'abc');
    const old={name:'item-02.jpg',bytes:3,kind:'download',source:'https://test.example',gallery:{authenticated:false,index:2},
        schema:'tonfeld-browser/1',sha256:crypto.createHash('sha256').update('abc').digest('hex')};
    await fs.writeFile(p.join(base,'source.json'),JSON.stringify(old));
    const signal=new AbortController().signal;
    const find=changes=>retained(root,{...old,name:'item-01.jpg',gallery:{authenticated:false,index:1},...changes},signal);
    assert.equal((await find()).file,file);
    assert.equal((await find()).gallery.index,1);
    assert.equal(await find({gallery:{authenticated:true}}),undefined);
    assert.equal(await find({source:'https://other.example'}),undefined);
    await fs.writeFile(file,'xyz');assert.equal(await find(),undefined);
    await fs.unlink(file);await fs.writeFile(p.join(root,'other'),'abc');
    await fs.symlink(p.join(root,'other'),file);assert.equal(await find(),undefined);
});
