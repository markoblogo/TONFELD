'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const ig=require(require('node:path').resolve(process.argv[2],'Browser/src/browser/instagram'));
const cdn='https://s.test.cdninstagram.com/';
const photos=['a','b'].map(id=>({media_type:1,image_versions2:{candidates:[
    {url:cdn+id+'.jpg?stp=p320x320',width:320,height:320},
    {url:cdn+id+'.jpg',width:1080,height:1350}
]}}));
const post={code:'demo',carousel_media:photos,carousel_media_count:2};
const image={tagName:'IMG',naturalWidth:320,naturalHeight:320,complete:true,
    currentSrc:cdn+'b.jpg?stp=p320x320',closest:()=>false,checkVisibility:()=>true,
    getBoundingClientRect:()=>({left:0,top:0,right:320,bottom:320})};
const document={querySelectorAll:()=>[{textContent:JSON.stringify(post)}],
    querySelector:()=>({querySelectorAll:()=>[image]}),elementsFromPoint:()=>[image]};
const location={href:'https://www.instagram.com/p/demo/'};
const wc={getURL:()=>location.href,executeJavaScriptInIsolatedWorld:(_,scripts)=>
    vm.runInNewContext(scripts[0].code,{URL,document,location,innerWidth:640,innerHeight:640})};
const tab={id:1,wc,documentId:2,igScan:{code:'demo',doc:2}};
(async()=>{
 const data=await ig.inspect(tab,'demo');
 assert.equal(data.index,2);
 assert.equal(data.rows[1].url,cdn+'b.jpg');
 assert.equal(ig.options(data).length,2);
 const order=[];
 const browser={jobs:new Map(),selected:1,start:(_t,_a,_s,url)=>({jobId:order.push(url)})};
 await ig.enqueue(browser,tab,'ig-current','demo');
 await ig.enqueue(browser,tab,'ig-all','demo');
 assert.deepEqual(order,['b','a','b'].map(x=>cdn+x+'.jpg'));
 assert.equal(await ig.inspect(tab,'other'),null);
 photos[0].image_versions2.candidates=[{url:cdn.replace('com/','com.example/')+'x.jpg'}];
 assert.equal(ig.options(await ig.inspect(tab,'demo')).length,1);
 await assert.rejects(ig.enqueue(browser,tab,'ig-all','demo'));
 assert.equal(order.length,3);
 post.carousel_media_count=3;
 assert.equal(await ig.inspect(tab,'demo'),null);
 tab.documentId++;
 await assert.rejects(ig.enqueue(browser,tab,'ig-current','demo'));
 console.log('PASS current without img_index, quality, order, wrong post, untrusted URL, incomplete carousel, stale document');
})().catch(e=>{console.error(e);process.exitCode=1});
