const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {grant,consume}=require('../grants');
const {changes,actions}=require('../page');
const {z}=require('zod');

test('compare compact snapshots without leaking unchanged entries',()=>{
    const a={ref:'1',name:'a'},b={ref:'2',name:'b'},c={ref:'3',name:'c'};
    assert.deepEqual(changes([a,b],[a,c]),{items:[c],removed:['2']});
    assert.deepEqual(changes([a],[{...a,checked:true}]),{items:[{...a,checked:true}],removed:[]});
});
test('input limits disallow scripts, unbounded waits and nested batches',()=>{
    const schema=z.object(actions(z));
    const base={tab:require('node:crypto').randomUUID(),action:'read'};
    assert.ok(schema.safeParse(base).success);
    for(const args of [{action:'evaluate'},{limit:61},{timeout:20000},{action:'batch',steps:[{action:'batch'}]},{action:'batch',steps:Array(9).fill({action:'click'})}]){
        assert.ok(!schema.safeParse({...base,...args}).success);
    }
});
test('attachment controls bind exact origin, file bytes, expiry and single use',t=>{
    const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'page-grant-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    fs.mkdirSync(path.join(dir,'Input'));
    const site='https://example.org',file=path.join(dir,'Input/a.txt');
    fs.writeFileSync(file,'one');
    fs.symlinkSync(file,path.join(dir,'Input/link.txt'));
    for(const name of ['../a.txt','.hidden.txt','link.txt','/tmp/a.txt','x.js'])assert.throws(()=>grant(dir,site,name));
    const id=grant(dir,site,'a.txt');
    assert.throws(()=>consume(dir,id,'https://other.example.org'),/GRANT_DENIED/);
    fs.writeFileSync(file,'two');
    assert.throws(()=>consume(dir,id,site),/FILE_CHANGED/);
    const newer=grant(dir,site,'a.txt');
    assert.equal(consume(dir,newer,site).data,'dHdv');
    assert.throws(()=>consume(dir,newer,site));
    const conf=path.join(dir,'AttachmentGrants',id+'.json');
    fs.writeFileSync(conf,JSON.stringify({...JSON.parse(fs.readFileSync(conf)),expires:0}));
    assert.throws(()=>consume(dir,id,site),/GRANT_DENIED/);
});
