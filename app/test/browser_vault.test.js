const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Vault,site,loginPage,canDelegate}=require('../src/browser/vault');
const {secure}=require('../src/browser/policy');
const mock={
    isAsyncEncryptionAvailable:async()=>true,
    encryptStringAsync:async s=>Buffer.from(s),
    decryptStringAsync:async data=>({result:data.toString()})
};
function setup(t,storage=mock){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tf-keys-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const file=path.join(dir,'vault.json');
    return {file,v:new Vault(file,storage)};
}
const entry={login:'https://example.org/login',action:'https://example.org/session',label:'Demo',username:'demo',password:'fake-password'};
test('HTTPS origin and path scope, no new Google or social grants',()=>{
    for(const url of ['http://127.0.0.1:8899','http://example.org','https://accounts.google.com','https://me:fake@example.org'])assert.throws(()=>site(url));
    for(const origin of ['https://m.youtube.com','https://www.tiktok.com','https://google.fr'])assert.equal(canDelegate(origin),false);
    assert.equal(loginPage('https://example.org/login?next=1#x'),entry.login);
    assert.equal(canDelegate('https://example.org'),true);
});
test('closed storage and corruption fail without plaintext fallback or overwrite',async t=>{
    const {file,v}=setup(t,{...mock,isAsyncEncryptionAvailable:async()=>false});
    await assert.rejects(v.save(entry),/KEYCHAIN_UNAVAILABLE/);
    assert.equal(fs.existsSync(file),false);
    fs.writeFileSync(file,'broken',{mode:0o600});
    await assert.rejects(new Vault(file,mock).save(entry));
    assert.equal(fs.readFileSync(file,'utf8'),'broken');
});
test('serialized writes, redacted listing, duplicate, update, delete and never',async t=>{
    const {file,v}=setup(t);
    const [a,b]=await Promise.all([v.save(entry),v.save({...entry,username:'two'})]);
    assert.notEqual(a.id,b.id);
    assert.equal((await v.list()).items.length,2);
    assert.ok(!JSON.stringify(await v.list()).includes(entry.password));
    await assert.rejects(v.save(entry),/CHOOSE_UPDATE/);
    assert.throws(()=>v.save({...entry,id:a.id,action:'https://other.example.org/post'}),/ORIGIN_CHANGED/);
    await v.save({...entry,id:a.id,password:'new'});
    assert.equal((await new Vault(file,mock).get(a.id)).password,'new');
    await v.delete(a.id);await assert.rejects(v.get(a.id));
    await v.never('https://example.org',true);assert.equal((await v.list()).never.length,1);
    await v.never('https://example.org',false);assert.equal((await v.list()).never.length,0);
    assert.equal(fs.statSync(file).mode&0o077,0);
});
test('only one specifically granted main frame POST, no background submission',async()=>{
    let listener;
    const ses={setPermissionCheckHandler(){},setPermissionRequestHandler(){},setDevicePermissionHandler(){},setDisplayMediaRequestHandler(){},on(){},webRequest:{onBeforeRequest(fn){listener=fn;}},resolveHost:async()=>({endpoints:[{address:'203.0.113.1'}]})};
    const gate={post:{url:entry.action,expires:Date.now()+5000}};
    secure(ses,['https://example.org'],true,gate);
    const send=(url,resourceType='mainFrame')=>new Promise(resolve=>listener({url,method:'POST',resourceType},resolve));
    assert.deepEqual(await send(entry.action,'xhr'),{cancel:true});
    assert.deepEqual(await send(entry.action+'2'),{cancel:true});
    assert.deepEqual(await send(entry.action),{});
    assert.deepEqual(await send(entry.action),{cancel:true});
});
