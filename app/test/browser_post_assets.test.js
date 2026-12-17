const test=require('node:test');
const assert=require('node:assert/strict');
const {post,verifyPost}=require('../src/browser/posts');
const {assetPage,resolveAsset}=require('../src/browser/post-assets');
test('reject suggested clips and unstable IDs',()=>{
 const t=post('https://www.tiktok.com/@scout2015/video/6718335390845095173');
 const data={id:t.id,webpage_url:t.url};
 verifyPost(t,data);
 for(const id of ['7718269521009593631',Number(t.id)])assert.throws(()=>verifyPost(t,{...data,id}),/POST_MISMATCH/);
 assert.throws(()=>verifyPost(t,{...data,has_drm:true}));
 assert.throws(()=>verifyPost(t,{...data,webpage_url:'https://example.com/'}));
});
test('canonical gallery, preview only, no silent replacement of selected slides',()=>{
 const t=assetPage('https://www.instagram.com/nasa/p/Bfw_zcynDfl/');
 assert.equal(t.id,'Bfw_zcynDfl');
 assert.equal(assetPage(t.url+'?img_index=2'),null);
 assert.equal(assetPage('https://x.com/nasa/status/123456/photo/2'),null);
 const html='<meta property="og:url" content="'+t.url+'"><meta property="og:image" content="https://a.cdninstagram.com/a.jpg">';
 assert.equal(resolveAsset(t,html),'https://a.cdninstagram.com/a.jpg');
 for(const bad of [html.replace('Bfw','BBB'),html.replace('.com/a.jpg','.com.example.com/a.jpg'),html.replace('https://a','http://a')])assert.throws(()=>resolveAsset(t,bad));
});
test('Suno does not turn cover artwork or unrelated audio into a song',()=>{
 const t=assetPage('https://suno.com/song/226e9571-0e3b-49fd-9432-3eb2f4d66597');
 const head='<link rel="canonical" href="'+t.url+'"><meta property="og:image" content="https://cdn2.suno.ai/x.jpg">';
 assert.throws(()=>resolveAsset(t,head),/USE_SUNO_LIBRARY/);
 assert.throws(()=>resolveAsset(t,head+'<meta property="og:audio" content="https://cdn1.suno.ai/other.mp3">'));
 assert.equal(assetPage(t.url.replace('suno.com','suno.com.example.com')),null);
});

test('a later gallery selection cannot start the first video job',()=>{
 const {singleVideo}=require('../src/browser/posts');
 assert.equal(singleVideo('https://instagram.com/p/ABC/?img_index=2'),null);
 assert.equal(singleVideo('https://x.com/nasa/status/123456/video/2'),null);
 assert.equal(singleVideo('https://x.com/nasa/status/123456/photo/1'),null);
 assert.equal(singleVideo('https://x.com/nasa/status/123456/video/1').id,'123456');
});
