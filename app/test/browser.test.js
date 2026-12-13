const {test}=require('node:test');
const assert=require('node:assert/strict');
const {address,publicSource,publicIP}=require('../src/browser/policy');
test('browser origins are exact, no default grants',()=>{
    const origin='https://media.example.org';
    assert.equal(address(origin+'/clip',[origin]).origin,origin);
    assert.throws(()=>address(origin,[]));
    assert.throws(()=>address(origin+'.example.com',[origin]));
    assert.equal(publicSource(origin+'/clip?secret=1#tag'),origin);
});
test('browser denies private or credentialed URLs and reserved local ports',()=>{
    for(const url of ['file:///tmp/x','javascript:alert(1)','https://u:p@example.org','https://10.1.1.1','http://127.0.0.1:18765','http://127.0.0.1:18880','https://host.local','https://127.0.0.1'])assert.throws(()=>address(url));
    for(const ip of ['::1','192.168.0.1','10.0.0.1','169.254.1.1','172.16.0.1'])assert.equal(publicIP(ip),false);
    assert.equal(address('http://127.0.0.1:8937/review.html').port,'8937');
});
