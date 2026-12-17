'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os');
const {randomUUID,createHash}=require('node:crypto');
const {actions}=require('../src/browser/context-actions');
const {createRequire}=require('node:module');

test('link and image menu uses separate addresses, tab mode and native save dialog',()=>{
    const calls=[],url='https://example.org/post',src='https://example.org/photo.jpg';
    const t={id:1,wc:{getURL:()=>url,isDestroyed:()=>false,downloadURL:v=>calls.push(v)},saveMedia:v=>calls.push(v)};
    const b={selected:1,visible:true,tabs:new Map([[1,t]]),follow:(_,v,bg)=>calls.push([v,bg])};
    const menu=()=>actions(b,t,{linkURL:url,mediaType:'image',srcURL:src},{writeText:v=>calls.push(v)});
    const items=menu();
    for(const label of ['Open Link in New Tab','Open Image in Background Tab','Copy Link','Copy Image Address','Save Image As…','Download Image'])
        items.find(x=>x.label===label).click();
    assert.deepEqual(calls,[[url,false],[src,true],url,src,src,src]);
    t.blocked=true;
    assert.ok(!menu().some(x=>/Download|Save/.test(x.label)));
    t.documentId='changed';
    items[0].click();assert.equal(calls.length,6);
    assert.ok(!actions(b,t,{linkURL:'javascript:alert(1)'},{}).some(x=>/Link/.test(x.label)));
});
test('flat media storage preserves existing files, history, duplicate protection and handoff',async t=>{
    const temp=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'pair-files-'));
    t.after(()=>fs.rm(temp,{recursive:true,force:true}));
    const app=path.resolve(__dirname,'..'),dir=path.join(temp,'src/browser');
    await fs.mkdir(dir,{recursive:true});
    for(const root of ['src/browser','paired/browser/src/browser'])
        await fs.cp(path.join(app,root),dir,{recursive:true});
    for(const name of ['main','studio-prototype'])
        await fs.symlink(path.join(app,'src',name),path.join(temp,'src',name),'dir');
    await fs.copyFile(path.join(app,'paired/browser/materials.js'),path.join(temp,'materials.js'));
    const use=createRequire(path.join(dir,'test.js')), {Downloads}=use('./downloads'),{publish}=use('./flat');
    const root=path.join(temp,'Downloads');await fs.mkdir(root);
    const owner={output:root,jobs:new Map()},picker=()=>new Downloads(owner,path.join(temp,'library.json'));
    const q=picker(),url='https://example.org/A%20file.mp4?token=redacted';
    const write=async body=>{
        const file=path.join(temp,randomUUID());await fs.writeFile(file,body);
        return publish(q,root,file,{source:'https://example.org',name:'original.mp4',kind:'download',
            bytes:body.length,createdAt:new Date().toISOString(),sha256:createHash('sha256').update(body).digest('hex')},
            url,randomUUID(),new AbortController().signal);
    };
    const a=await write('one'),b=await write('two');
    assert.equal(a.name,'A file.mp4');assert.equal(b.name,'A file (1).mp4');
    assert.equal((await write('one')).duplicate,true);
    assert.deepEqual((await fs.readdir(root)).sort(),[a.name,b.name].sort());
    assert.equal(await fs.readFile(a.file,'utf8'),'one');
    owner.downloads=picker();
    const rows=await use('./history').history(owner);
    assert.equal(rows.length,2);
    const r=await use('../../materials').resolve(owner,{jobId:a.flatId});
    assert.equal(r.file,a.file);assert.equal(r.key,'flat-'+a.flatId);
    await fs.writeFile(a.file,'bad');
    await assert.rejects(use('./history').verified(owner,a.flatId),/SOURCE_CHANGED/);
    assert.ok(!(await fs.readFile(q.file,'utf8')).includes('redacted'));
});
