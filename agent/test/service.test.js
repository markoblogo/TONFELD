const test=require('node:test'),a=require('node:assert/strict');
const {target,permits}=require('../browser-service/index.cjs');
const {extract}=require('../browser-service/public-source');
const yt='https://www.youtube.com',tt='https://www.tiktok.com';
test('only approved services and canonical read targets',()=>{
 const source=yt+'/watch?v=YEk6wQTMyag';
 a.equal(target(source+'&token=secret',[yt]).url,source);
 for(const u of [yt+'/logout',yt+'/account',yt+'/?token=a',tt+'/', 'https://other.invalid'])a.throws(()=>target(u,[yt,'https://other.invalid']));
});
test('service writes, sockets, media, other origins and frames denied',()=>{
 const r={url:yt+'/',method:'GET',resourceType:'mainFrame'};
 a.ok(permits(yt,r));
 for(const patch of [{method:'POST'},{url:tt},{resourceType:'subFrame'},{resourceType:'media'},{resourceType:'webSocket'},{url:yt+'/logout'}])a.ok(!permits(yt,{...r,...patch}));
});
test('a successful page alone is no evidence for post ID',()=>{
 const item=target(yt+'/watch?v=YEk6wQTMyag',[yt]).item;
 a.equal(extract('<title>Sign in</title>',item).canonicalMatch,'UNKNOWN');
 a.equal(extract('<link rel="canonical" href="https://www.youtube.com/watch?v=aaaaaaaaaaa">',item).canonicalMatch,'MISMATCH');
});
test('TikTok public ID from video details and no ownership claim',()=>{
 const item=target(tt+'/@test/video/123456789012345',[tt]).item;
 const json={__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:{id:item.id,author:{uniqueId:'test'}}}}}};
 const r=extract('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">'+JSON.stringify(json)+'</script>',item);
 a.equal(r.canonicalMatch,'ID_MATCH');a.equal(r.access,'UNKNOWN');a.equal(r.mode,'PUBLIC_ONLY');
});
