const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {digest}=require('../src/studio-prototype/session');
const {fromManifest,fromURL,verifyFile,saveCopy,reviewArgs}=require('../src/studio/delivery');
const {openDelivery}=require('../src/studio/delivery_workspace');
const {StudioWorkspace}=require('../src/studio/workspace');
async function fixture(t) {
    const dir=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'tf-review-')));
    t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    const manifest=path.join(dir,'delivery.json');
    const page=path.join(dir,'review.html');
    const receipt=path.join(dir,'delivery-receipt.json');
    const data={schema_version:1,title:'Film',state:'review',revision:'v1',
        variants:[{platform:'youtube',files:{video:'тест.mp4',subtitles:'film.srt'}},{platform:'tiktok',files:{video:'short.mp4'}}]};
    const rows=[];
    await fs.writeFile(page,'<video src="тест.mp4"></video><a download href="film.srt">Save</a>');
    for(const v of data.variants)for(const [role,name] of Object.entries(v.files)){
        const file=path.join(dir,name);
        await fs.writeFile(file,name);
        rows.push({platform:v.platform,role,path:name,bytes:Buffer.byteLength(name),sha256:await digest(file)});
    }
    const write=async()=>{
        await fs.writeFile(manifest,JSON.stringify(data));
        await fs.writeFile(receipt,JSON.stringify({schema_version:1,state:data.state,manifest_sha256:await digest(manifest),page_sha256:await digest(page),files:rows}));
    };
    await write();
    return {dir,manifest,page,receipt,data,rows,write};
}
test('FW pins receipt, file list, page, copies and source',async t=>{
    const f=await fixture(t);
    const d=await fromManifest(f.manifest);
    const copy=path.join(f.dir,'copy.mp4');
    await saveCopy(d,0,copy);
    assert.equal(await digest(copy),d.files[0].sha);
    await assert.rejects(saveCopy(d,0,copy),{code:'EEXIST'});
    await fs.appendFile(f.page,'x');
    await assert.rejects(fromManifest(f.manifest),{code:'DELIVERY_CHANGED'});
    f.rows.push(f.rows[0]);await f.write();
    await assert.rejects(fromManifest(f.manifest),{code:'FILE_LIST_MISMATCH'});
    f.rows.pop();f.data.state='rejected';await f.write();
    await assert.rejects(fromManifest(f.manifest),{code:'DELIVERY_REJECTED'});
    await fs.writeFile(d.files[0].file,'new');
    await assert.rejects(verifyFile(d,0),{code:'SOURCE_CHANGED'});
    await fs.unlink(d.files[0].file);
    await fs.symlink(copy,d.files[0].file);
    await assert.rejects(verifyFile(d,0),{code:'OUTSIDE_DELIVERY'});
});
test('FW session survives variant, duplicate, new revision and restart',async t=>{
    const f=await fixture(t);
    const opts={directory:path.join(f.dir,'studio'),inspectMedia:async()=>({origin:0,duration:1,
        frames:[{index:0,pts:0,time:0,duration:1}],video:{index:0,timeBase:'1/1'}}),
        render:async()=>({actualTime:0})};
    let w=await StudioWorkspace.load(opts);
    t.after(()=>w.close());
    const req=reviewArgs(['app','--fw-review-manifest',f.manifest]);
    const a=await openDelivery(w,req);
    await w.addNote({expectedRevision:w.revision,text:'Keep me'});
    await openDelivery(w,{index:2});
    assert.equal(w.record.notes.length,0);
    assert.equal((await openDelivery(w,req)).delivery.selected,2);
    await openDelivery(w,{index:0});
    assert.equal(w.record.id,a.sessionId);
    await w.close();w=await StudioWorkspace.load(opts);await w.restore();
    const again=await openDelivery(w,req);
    assert.equal(again.sessions.length,3);assert.equal(again.notes[0].text,'Keep me');
    f.data.revision='v2';await f.write();
    const b=await openDelivery(w,req);
    assert.notEqual(b.sessionId,a.sessionId);
    assert.equal(b.notes.length,0);
    await assert.rejects(w.open(path.join(f.dir,'short.mp4')),{code:'OUTSIDE_ROOT'});
    await fs.unlink(f.page);
    await assert.rejects(openDelivery(w,req),{code:'ENOENT'});
    assert.equal(w.record.id,b.sessionId);
});
test('FW loopback preview isolates origins and rejects redirects, repeats reuse content',async t=>{
    const f=await fixture(t);
    const server=http.createServer(async(req,res)=>{
        if(req.url==='/redirect.mp4')return res.writeHead(302,{Location:'/film.mp4'}).end();
        if(req.url==='/review.html')return res.end(await fs.readFile(f.page));
        res.end('film');
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>server.close());
    const url='http://127.0.0.1:'+server.address().port+'/review.html';
    const a=await fromURL(url,f.dir);
    assert.equal(a.files.length,2);
    assert.equal(a.root,(await fromURL(url,f.dir)).root);
    for(const src of ['http://127.0.0.1:18880/x.mp4','https://example.com/v.mp4','../x.mp4','file:///x.mp4','redirect.mp4']){
        await fs.writeFile(f.page,'<video src="'+src+'"></video>');
        await assert.rejects(fromURL(url,f.dir),/OUTSIDE_DELIVERY|REVIEW_HTTP_302/);
    }
    assert.equal((await fs.readdir(path.join(f.dir,'deliveries'))).length,1);
    await assert.rejects(fromURL('http://127.0.0.1:18880/review.html',f.dir),{code:'RESERVED_PORT'});
    await assert.rejects(fromURL('https://example.com/review.html',f.dir),{code:'LOCAL_REVIEW_URL_REQUIRED'});
});


test('FW handles Chromium regrouping switches during warm launch',()=>{
    const url='http://127.0.0.1:8937/review.html';
    assert.deepEqual(reviewArgs(['app','--fw-review-url','--allow-file-access-from-files','--enable-avfoundation',url]),{url});
    assert.deepEqual(reviewArgs(['app','--fw-review-manifest','--secure-schemes=x','/tmp/a b.json']),{manifest:'/tmp/a b.json'});
    assert.deepEqual(reviewArgs(['app','--fw-review-url='+url]),{url});
    assert.equal(reviewArgs(['app','/tmp/film.mp4']),null);
});
test('Publication is bound to the variant and exposes only character counts',async t=>{
    const f=await fixture(t);
    f.data.variants[0].publication={titles:['Title 🟢'],description:'  First\r\n\r\nДругий  ',tags:['a','b']};
    await f.write();
    const d=await fromManifest(f.manifest);
    assert.deepEqual(d.publication.youtube,{title:'Title 🟢',description:'First\n\nДругий',tags:'a, b'});
    const {publicDelivery}=require('../src/studio/delivery_workspace');
    const state=selected=>publicDelivery({delivery:{...d,selected},source:{file:d.files[selected].file,revision:d.files[selected].sha}});
    assert.deepEqual(state(0).counts,{title:7,description:13,tags:4});
    assert.equal(state(0).files[0].bytes,Buffer.byteLength('тест.mp4'));
    assert.ok(!JSON.stringify(state(0)).includes('Другий'));
    assert.deepEqual(state(2).counts,{});
});
test('FW page associates a labelled cover and decoded publication text with YouTube',async t=>{
    const f=await fixture(t);
    const html='<section id="youtube"><video src="film.mp4"></video></section>'+
        '<a download href="poster.jpg">Download YouTube cover · 7 KB</a>'+
        '<section data-field="Primary title"><pre id="copy-youtube-0">A &amp; B</pre></section>'+
        '<section data-field="Description"><pre id="copy-youtube-1">First\n\n&lt;second&gt;</pre></section>';
    const server=http.createServer((req,res)=>res.end(req.url==='/review.html'?html:'media'));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>server.close());
    const d=await fromURL('http://127.0.0.1:'+server.address().port+'/review.html',f.dir);
    assert.deepEqual(d.publication,{youtube:{title:'A & B',description:'First\n\n<second>'}});
    assert.equal(d.files[1].role,'cover');
    assert.equal(d.files[1].platform,'youtube');
    assert.equal(d.files[1].bytes,5);
});
test('FW labels follow platform and explicit Shorts format, even with TikTok listed first',async t=>{
    const f=await fixture(t);
    const [yt,tt]=f.data.variants;
    f.data.variants=[tt,yt];
    tt.publication={caption:'Vertical',first_comment:'Second'};
    yt.publication={titles:['YouTube title']};
    const {publicDelivery}=require('../src/studio/delivery_workspace');
    for(const format of ['standard','shorts']){
        yt.format=format;
        await f.write();
        const d=await fromManifest(f.manifest);
        const card=selected=>publicDelivery({delivery:{...d,selected},source:{file:d.files[selected].file,revision:d.files[selected].sha}});
        const label=format==='shorts'?'YouTube Shorts':'YouTube';
        assert.deepEqual(card(0).variants,[{index:0,label},{index:2,label:'TikTok'}]);
        assert.equal(card(0).heading,label+' · Film');
        assert.equal(card(2).heading,'TikTok · Film');
        assert.deepEqual(card(2).counts,{caption:8,first_comment:6});
        assert.deepEqual(card(0).counts,{title:13});
    }
});
test('FW local page keeps both vertical cards when the master and cover are shared',async t=>{
    const f=await fixture(t);
    const html='<h1>A &amp; B</h1><section id="tiktok"><video src="v.mp4"></video></section>'+
        '<section class="preview-card youtube-preview shorts-preview" id="youtube"><video src="v.mp4"></video></section>'+
        '<a download href="poster.jpg">Download YouTube cover</a><a download href="poster.jpg">Download TikTok cover</a>';
    const server=http.createServer((req,res)=>res.end(req.url==='/review.html'?html:'media'));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>server.close());
    const d=await fromURL('http://127.0.0.1:'+server.address().port+'/review.html',f.dir);
    assert.equal(d.title,'A & B');
    assert.equal(d.shorts,true);
    assert.deepEqual(d.files.map(f=>[f.platform,f.role]),[['youtube','video'],['youtube','cover'],['tiktok','video'],['tiktok','cover']]);
});
