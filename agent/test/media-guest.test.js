const test=require('node:test');
const assert=require('node:assert/strict');
const {armRefusal,secure}=require('../browser-runtime/policy');
test('Guest refusal applies once to one tab, origin, destination and top frame',async()=>{
    let request;
    const mock=new Proxy({webRequest:{onBeforeRequest:fn=>request=fn},
        resolveHost:async()=>({endpoints:[{address:'8.8.8.8'}]})},{get:(t,k)=>t[k]||(()=>{})});
    const wc={isDestroyed:()=>false,getURL:()=>'https://consent.youtube.com/m'};
    secure(mock,null,true);
    const blocked=(opts={})=>new Promise(r=>request({method:'POST',resourceType:'mainFrame',
        url:'https://consent.youtube.com/save',webContents:wc,...opts},v=>r(!!v.cancel)));
    assert.ok(await blocked());
    armRefusal(wc);
    assert.ok(await blocked({resourceType:'subFrame'}));
    assert.ok(await blocked({webContents:{...wc}}));
    assert.ok(await blocked({url:'https://consent.youtube.com/other'}));
    assert.equal(await blocked(),false);
    assert.ok(await blocked());
    armRefusal(wc)();
    assert.ok(await blocked());
    assert.ok(await blocked({method:'GET',url:'https://accounts.google.com/'}));
});
