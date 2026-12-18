'use strict';
const {parse}=require('parse5');
const {post}=require('../../app/src/browser/posts');
const {check}=require('../../app/src/browser/policy');
function extract(html,item) {
 const stack=[parse(html)],r={mode:'PUBLIC_ONLY',access:'UNKNOWN',title:'',media:[],postId:item.id,canonicalMatch:'UNKNOWN'};
 let got,metaTitle;
 while(stack.length){
    const n=stack.pop();
    if(n.childNodes)for(const child of n.childNodes)stack.push(child);
    if(!n.attrs)continue;
    const attr=k=>n.attrs.find(a=>a.name===k)?.value;
    if(n.tagName==='title')r.title=(n.childNodes[0]?.value||'').slice(0,120);
    if(n.tagName==='meta'&&attr('property')==='og:title')metaTitle=attr('content');
    if(item.site==='YouTube'&&n.tagName==='link'&&attr('rel')==='canonical'){
        const listed=post(attr('href'));
        if(listed?.site===item.site){got=listed.id;r.canonical=listed.url;r.evidence='canonical';}
    }
    if(item.site==='TikTok'&&n.tagName==='script'&&attr('id')==='__UNIVERSAL_DATA_FOR_REHYDRATION__'){
        let info;
        try{info=JSON.parse(n.childNodes[0].value).__DEFAULT_SCOPE__['webapp.video-detail'].itemInfo.itemStruct;}catch{continue}
        if(typeof info.id==='string'&&/^\d{10,24}$/.test(info.id)){
            got=info.id;r.evidence='public_video_detail';metaTitle=info.desc;
            const author=info.author?.uniqueId;
            if(typeof author==='string'&&/^[\w.]+$/.test(author))r.canonical='https://www.tiktok.com/@'+author+'/video/'+got;
        }
    }
 }
 if(typeof metaTitle==='string')r.title=metaTitle.slice(0,120);
 if(got)r.canonicalMatch=got===item.id?'ID_MATCH':'MISMATCH';
 return r;
}
let pending=0;
async function inspect(item,signal){
 check(pending<2,'SERVICE_BUSY');
 pending++;
 try{return await read(item,signal);}finally{pending--;}
}
async function read(item,signal){
 const res=await fetch(item.url,{signal:AbortSignal.any([AbortSignal.timeout(8000),...(signal?[signal]:[])]),redirect:'manual',credentials:'omit'});
 if(!res.ok||!res.headers.get('content-type')?.includes('text/html')){
    await res.body?.cancel();throw Error('PUBLIC_PAGE_UNAVAILABLE');
 }
 let size=0;const buffers=[];
 for await(const bytes of res.body){
    size+=bytes.length;check(size<=4194304,'PAGE_TOO_LARGE');buffers.push(bytes);
 }
 return extract(Buffer.concat(buffers).toString('utf8'),item);
}
module.exports={extract,inspect};
