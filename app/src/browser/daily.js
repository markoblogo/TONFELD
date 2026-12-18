'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const {address,check}=require('./policy');
const {stored}=require('./library');
const limit=4*1024*1024;
const MAX=5000;

function bookmarks(text,existing){
    check(typeof text==='string'&&Buffer.byteLength(text)<=limit,'IMPORT_LIMIT');
    const seen=new Set(existing.map(x=>x.url));
    const result={add:[],duplicates:0,skipped:0};
    let count=0;
    function append(raw,title){
        check(++count<=20000,'IMPORT_LIMIT');
        const url=typeof raw==='string'&&stored(raw);
        if(!url||[...new URL(raw).searchParams.keys()].some(k=>/token|auth|code|pass|key|session|secret|signature|^sig$|^state$/i.test(k))){
            result.skipped++;return;
        }
        if(seen.has(url)){result.duplicates++;return;}
        check(existing.length+result.add.length<MAX,'IMPORT_LIMIT');
        seen.add(url);
        result.add.push({title:String(title||'').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,150)||url,url});
    }
    text=text.trim();
    if(text.startsWith('{')){
        let roots;
        try{roots=JSON.parse(text).roots;}catch{}
        check(roots&&typeof roots==='object'&&!Array.isArray(roots),'INVALID_BOOKMARKS');
        const stack=Object.values(roots).reverse();
        while(stack.length){
            const entry=stack.pop();
            if(entry?.type==='url')append(entry.url,entry.name);
            else if(Array.isArray(entry?.children)){
                for(let i=entry.children.length-1;i>=0;i--)stack.push(entry.children[i]);
            }
        }
    }else{
        check(text.startsWith('<'),'INVALID_BOOKMARKS');
        const stack=[require('parse5').parse(text)];
        while(stack.length){
            const node=stack.pop();
            if(node.tagName==='a'){
                const href=node.attrs.find(a=>a.name==='href')?.value;
                const label=node.childNodes.map(n=>n.value||'').join('');
                append(href,label);
            }else if(node.childNodes){
                for(let i=node.childNodes.length-1;i>=0;i--)stack.push(node.childNodes[i]);
            }
        }
    }
    check(count>0,'INVALID_BOOKMARKS');
    return result;
}
async function readFile(file){
    const handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
        const stat=await handle.stat();
        check(stat.isFile()&&stat.size>0&&stat.size<=limit,'IMPORT_LIMIT');
        const buf=Buffer.alloc(stat.size+1);
        let n=0;
        while(n<buf.length){
            const {bytesRead}=await handle.read(buf,n,buf.length-n,null);
            if(!bytesRead)break;
            n+=bytesRead;
        }
        check(n===stat.size,'INVALID_BOOKMARKS');
        return new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n));
    }finally{await handle.close();}
}
const languages={en:'English',fr:'Français',uk:'Українська',ru:'Русский',de:'Deutsch',es:'Español',it:'Italiano',pt:'Português',pl:'Polski'};
const pageText="(document.querySelector('main,article')||document.body)?.innerText.slice(0,3000)||''";
async function translatedSample(wc,host){
    if(host!=='translate.kagi.com')return wc.executeJavaScriptInIsolatedWorld(1002,[{code:pageText}]);
    // Kagi renders its controls in the main document and the article in a proxy frame.
    for(const frame of wc.mainFrame.frames){
        if(!/^https:\/\/[a-z0-9.-]+\.kagiproxy\.com\//i.test(frame.url))continue;
        const text=await frame.executeJavaScript(pageText);
        if(typeof text==='string'&&text.trim())return text.slice(0,3000);
    }
    return '';
}
function translationIssue(before,after,lang){
    const words=s=>s.toLowerCase().match(/\p{L}{2,}/gu)||[];
    const a=words(before),b=words(after);
    if(b.length<4)return 'Translation unconfirmed. Check the service page.';
    const seen=new Set(a);
    if(a.length>=5&&b.filter(w=>seen.has(w)).length>=b.length*0.85)
        return 'Page appears unchanged. Try the other translator from the original tab.';
    const script=['ru','uk'].includes(lang)?/\p{Script=Cyrillic}/u:/\p{Script=Latin}/u;
    if(!b.some(w=>script.test(w)))return 'Unexpected language. Try the other translator from the original tab.';
    return null;
}
function translation(raw,language,selection,provider='google'){
    const url=address(raw);
    url.hash='';
    for(const k of [...url.searchParams.keys()])if(/^utm_/i.test(k))url.searchParams.delete(k);
    check(Object.hasOwn(languages,language)&&url.protocol==='https:'&&stored(url.href)===url.href&&
        !/\.(?:internal|lan|local|localhost)$/.test(url.hostname),'PRIVATE_PAGE');
    check(provider==='kagi'||provider==='google','INVALID_PROVIDER');
    const kagi=provider==='kagi';
    if(kagi&&selection===undefined){
        check(!url.search,'KAGI_QUERY');
        const page=new URL('https://translate.kagi.com/'+language+'/'+url.hostname+url.pathname);
        check(page.href.length<=8192,'ADDRESS_TOO_LONG');
        return page.href;
    }
    const target=new URL(kagi?'https://translate.kagi.com/':selection===undefined?'https://translate.google.com/translate':'https://translate.google.com/');
    target.searchParams.set(kagi?'from':'sl','auto');
    target.searchParams.set(kagi?'to':'tl',language);
    if(selection===undefined)target.searchParams.set('u',url.href);
    else{
        check(typeof selection==='string'&&selection.trim()&&selection.length<=1500,'SELECTION_LIMIT');
        target.searchParams.set('text',selection);
        if(!kagi)target.searchParams.set('op','translate');
    }
    check(target.href.length<=8192,'ADDRESS_TOO_LONG');
    return target.href;
}
function clip(size,ratio){
    const width=Math.ceil(size.width),height=Math.ceil(size.height);
    check(width>0&&height>0&&width<=16000&&height<=32000&&width*height<=24000000&&
        Number.isFinite(ratio)&&ratio>0&&ratio<=8,'PAGE_TOO_LARGE');
    return {x:0,y:0,width,height,scale:1/ratio};
}
async function screenshot(wc,valid){
    const api=wc.debugger;
    check(!api.isAttached(),'PAGE_BUSY');
    api.attach('1.3');
    try{
        const metrics=await api.sendCommand('Page.getLayoutMetrics');
        const ratio=await wc.executeJavaScriptInIsolatedWorld(1002,[{code:'window.devicePixelRatio'}]);
        const rect=clip(metrics.cssContentSize,ratio);
        // CDP clip uses device-independent pixels, layout uses CSS pixels.
        const zoom=wc.getZoomFactor();
        const viewport={...rect,width:Math.ceil(rect.width*zoom),height:Math.ceil(rect.height*zoom)};
        check(valid(),'PAGE_CHANGED');
        const {data}=await api.sendCommand('Page.captureScreenshot',{
            format:'png',captureBeyondViewport:true,fromSurface:true,clip:viewport
        });
        check(valid(),'PAGE_CHANGED');
        const png=Buffer.from(data,'base64');
        check(png.length>24&&png.readUInt32BE(0)===0x89504e47&&
            Math.abs(png.readUInt32BE(16)-rect.width)<=1&&Math.abs(png.readUInt32BE(20)-rect.height)<=1,'INVALID_SCREENSHOT');
        return png;
    }finally{if(!wc.isDestroyed()&&api.isAttached())api.detach();}
}
module.exports={translatedSample,translationIssue,bookmarks,readFile,translation,languages,clip,screenshot};
