const test=require('node:test');
const assert=require('node:assert/strict');
const {displays}=require('../src/browser/displays');
const active=()=>true;
test('screen identities precede thumbnail request, expose current list only',async()=>{
    const calls=[];
    const result=await displays({async getSources(opts){
        assert.deepEqual(opts.types,['screen']);
        calls.push(opts.thumbnailSize.width);
        return opts.thumbnailSize.width?[{id:'screen:2'}]:[{id:'screen:1'}];
    }},active);
    assert.deepEqual(calls,[0,480]);
    assert.deepEqual(result,[{id:'screen:2'}]);
});
test('screen stays selectable without preview, no fabricated source',async()=>{
    const original=[{id:'screen:1'}];
    for(const preview of [()=>[],()=>{throw Error('timeout');}]){
        const result=await displays({async getSources(o){return o.thumbnailSize.width?preview():original;}},active);
        assert.equal(result,original);
    }
    assert.deepEqual(await displays({async getSources(){return [];}},active),[]);
    await assert.rejects(displays({async getSources(){throw Error('denied');}},active),/denied/);
});
test('superseded display selection stops before thumbnail capture',async()=>{
    let calls=0;
    assert.deepEqual(await displays({async getSources(){calls++;return [{}];}},()=>false),[]);
    assert.equal(calls,1);
});
