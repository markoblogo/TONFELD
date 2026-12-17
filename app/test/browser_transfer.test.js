const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {transfer,checkpoints,rangeMatches}=require('../src/browser/transfer');
const {history,verified}=require('../src/browser/history');
const {Vault}=require('../src/browser/vault');
const url='https://example.org/a.png?token=secret';
async function setup(t){
    const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'tf-queue-')));
    t.after(()=>fs.rm(root,{recursive:true,force:true}));
    const target=async()=>path.join(await fs.mkdtemp(path.join(root,'.partial-')),'original.png');
    const job=()=>({id:randomUUID(),bytes:0,kind:'download',desktop:true,abort:new AbortController()});
    const headers={'content-type':'image/png','accept-ranges':'bytes','content-length':'6',etag:'"opaque"'};
    const full=(body,h={})=>new Response(body,{headers:{...headers,...h}});
    const partial=(h={})=>new Response('def',{status:206,headers:{...headers,'content-range':'bytes 3-5/6','content-length':'3',...h}});
    const tab={responses:new Map(),wc:{isDestroyed:()=>false,getURL:()=>url,session:{fetch:async()=>{throw Error('offline');}}}};
    async function fail(j=job(),h={}){
        await assert.rejects(transfer(tab,url,j,await target(),full('abc',h)));
        return j;
    }
    return {root,target,job,tab,full,partial,fail};
}
test('interruption survives restart with no stored URL, credentials or ETag',async t=>{
    const {root,tab,job,target,fail,full,partial}=await setup(t);
    const prior=await fail();
    const [item]=await checkpoints(root);
    assert.ok(prior.recoverable);
    assert.doesNotMatch(await fs.readFile(item.meta,'utf8'),/secret|opaque|example.org/);
    let options;
    tab.wc.session.fetch=async(_,opts)=>{options=opts;return partial();};
    const j=job(),file=await target();
    await transfer(tab,url,j,file,full('abcdef'));
    assert.equal(j.resumed,3);
    assert.equal(options.credentials,'omit');
    assert.deepEqual(options.headers,{Range:'bytes=3-','If-Range':'"opaque"'});
    assert.equal(await fs.readFile(file,'utf8'),'abcdef');
});
test('modified bytes, validator or object never cause splicing',async t=>{
    const {root,tab,target,job,fail,full}=await setup(t);
    await fail();
    const [item]=await checkpoints(root);
    await fs.writeFile(item.file,'BAD');
    for(const [u,h] of [[url,{}],[url,{etag:'"new"'}],[url+'2',{}]]){
        const j=job(),file=await target();
        await transfer(tab,u,j,file,full('123456',h));
        assert.equal(await fs.readFile(file,'utf8'),'123456');
        assert.equal(j.resumed,undefined);
    }
});
test('range response requires exact interval, status, encoding and media identity',async t=>{
    const {partial,full}=await setup(t);
    const matches=res=>rangeMatches(res,3,6,'"opaque"','image/png');
    assert.ok(matches(partial()));
    assert.ok(!matches(full('abcdef')));
    for(const h of [{'content-range':'bytes 2-5/6'},{'content-type':'video/mp4'},{etag:'"other"'},{'content-encoding':'gzip'},{'content-length':'4'}])
        assert.ok(!matches(partial(h)));
});
test('weak validators, authenticated jobs and explicit cancellation leave no checkpoints',async t=>{
    const {root,job,fail}=await setup(t);
    await fail(job(),{etag:'W/"weak"'});
    await fail({...job(),pick:{authenticated:true}});
    const j=job();j.abort.abort();await fail(j);
    assert.deepEqual(await checkpoints(root),[]);
});
test('history rejects replaced files, paths and symlinks',async t=>{
    const {root}=await setup(t);
    const browser={jobs:new Map(),output:root};
    const id='download-'+randomUUID(),folder=path.join(root,id);
    await fs.mkdir(folder);
    const file=path.join(folder,'original.png');
    await fs.writeFile(file,'abc');
    const receipt={schema:'tonfeld-browser/1',kind:'download',name:'original.png',createdAt:new Date().toISOString(),bytes:3,sha256:createHash('sha256').update('abc').digest('hex')};
    await fs.writeFile(path.join(folder,'source.json'),JSON.stringify(receipt));
    assert.equal((await history(browser)).length,1);
    assert.equal((await verified(browser,id)).file,file);
    await fs.writeFile(file,'xyz');await assert.rejects(verified(browser,id),/SOURCE_CHANGED/);
    await fs.unlink(file);await fs.symlink(path.join(folder,'source.json'),file);
    assert.deepEqual(await history(browser),[]);
});
test('vault validates encrypted roundtrip and on-disk size before replacing',async t=>{
    const {root}=await setup(t);
    const file=path.join(root,'vault');
    const storage={isAsyncEncryptionAvailable:async()=>true,encryptStringAsync:async s=>Buffer.from(s),decryptStringAsync:async b=>({result:String(b)})};
    const v=new Vault(file,storage);
    await v.never('https://example.org',true);
    const original=await fs.readFile(file);
    storage.encryptStringAsync=async()=>Buffer.from('bad');
    await assert.rejects(v.never('https://example.org',false),/VAULT_VERIFY_FAILED/);
    storage.encryptStringAsync=async()=>Buffer.alloc(3500000);
    await assert.rejects(v.never('https://example.org',false),/VAULT_SIZE/);
    assert.deepEqual(await fs.readFile(file),original);
});
