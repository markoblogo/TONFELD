const test=require('node:test');
const assert=require('node:assert/strict');
const {post,search,metadata,fetchPost}=require('../src/browser/posts');

test('post links remove tracking and preserve exact video identifiers',()=>{
    for(const url of ['https://youtu.be/YE7VzlLtp-4?si=secret','https://youtube.com/watch?v=YE7VzlLtp-4&list=x','https://m.youtube.com/shorts/YE7VzlLtp-4']){
        assert.deepEqual(post(url),{site:'YouTube',id:'YE7VzlLtp-4',url:'https://www.youtube.com/watch?v=YE7VzlLtp-4'});
    }
    const tt=post('https://www.tiktok.com/@demo/video/7718269521009593631?secret=yes');
    assert.equal(tt.id,'7718269521009593631');assert.ok(!tt.url.includes('?'));
    assert.equal(post('https://instagram.com/reel/Ab-12_/').site,'Instagram');
    assert.equal(post('https://twitter.com/demo/status/123456789/video/1').url,'https://x.com/demo/status/123456789');
});
test('extractor accepts only recognized individual posts',async()=>{
    for(const url of ['https://youtube.com.example.org/watch?v=YE7VzlLtp-4','https://www.youtube.com:8443/watch?v=YE7VzlLtp-4',
        'https://foo@www.youtube.com/watch?v=YE7VzlLtp-4','https://www.youtube.com/playlist?list=x','http://instagram.com/p/ABC/',
        'https://x.com/username','https://www.tiktok.com/@name','file:///tmp/film.mp4','ytsearch:query']){
        assert.equal(post(url),null);
        await assert.rejects(metadata(url),/POST_REQUIRED/);
    }
    await assert.rejects(search('',1),/INVALID_SEARCH/);
    await assert.rejects(search('movie',13),/INVALID_SEARCH/);
    await assert.rejects(fetchPost('https://youtu.be/YE7VzlLtp-4','/tmp',{language:'../en'}),/INVALID_LANGUAGE/);
});
test('anonymous sessions block local targets, account login and non-read mutations',async()=>{
    let gate;
    const s={setPermissionCheckHandler(){},setPermissionRequestHandler(){},setDevicePermissionHandler(){},setDisplayMediaRequestHandler(){},on(){},
        webRequest:{onBeforeRequest(fn){gate=fn;}},async resolveHost(host){return {endpoints:[{address:host==='private.example.org'?'10.0.0.1':'93.184.216.34'}]};}};
    require('../src/browser/policy').secure(s,null,true);
    const visit=(url,method='GET')=>new Promise(resolve=>gate({url,method,resourceType:'mainFrame'},resolve));
    assert.deepEqual(await visit('https://example.org'),{});
    for(const url of ['http://127.0.0.1:8080','https://private.example.org','https://accounts.google.com/','file:///tmp/x'])assert.equal((await visit(url)).cancel,true);
    assert.equal((await visit('https://example.org','POST')).cancel,true);
});
