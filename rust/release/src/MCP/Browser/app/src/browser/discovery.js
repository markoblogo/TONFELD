'use strict';
const {check,randomUUID,address}=require('./policy');
const {playlist}=require('./streams');
const watched=new WeakSet();
function describe(url,type,size){
    const ext=new URL(url).pathname.match(/\.([a-z0-9]{2,6})$/i)?.[1]?.toLowerCase();
    const manifest=/mpegurl|dash\+xml/i.test(type)||['mpd','m3u8'].includes(ext);
    if(!manifest&&(!/^(image\/(jpeg|png|webp|gif|avif)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|wav|ogg|flac)|text\/vtt)$/i.test(type)||['ts','m4s'].includes(ext)))return;
    return {manifest,label:(manifest?'Stream':type)+(size?' · '+(size/1048576).toFixed(2)+' MB':'')};
}
function exportLabel(page,url,type){
    const u=new URL(url);
    if(new URL(page).origin!=='https://suno.com'||u.origin!=='https://suno-data-uploads.s3.amazonaws.com')return;
    return ({'audio/mpeg':'MP3','audio/mp4':'M4A','audio/wav':'WAV','audio/x-wav':'WAV'})[type];
}
function observe(browser,t){
    const wc=t.wc,s=wc.session;
    // Only ordinary media tabs are observed. Credential windows remain isolated.
    t.mediaAccess=true;t.responses=new Map();t.options=new Map();
    wc.on('did-start-navigation',(_e,_url,_inPlace,main)=>{
        if(main){t.exportReady=null;t.documentId=randomUUID();t.gallery=null;t.responses.clear();t.options.clear();t.scanned=null;}
    });
    if(!watched.has(s)){
        watched.add(s);
        s.webRequest.onCompleted(d=>{
            const target=[...browser.tabs.values()].find(x=>x.wc.id===d.webContentsId&&x.wcSession===s);
            if(!target||![200,206].includes(d.statusCode)||d.method!=='GET')return;
            try{
                address(d.url,target.origins);
                const header=k=>Object.entries(d.responseHeaders||{}).find(([name])=>name.toLowerCase()===k)?.[1][0];
                const info=describe(d.url,header('content-type')?.split(';')[0],Number(d.statusCode===206?header('content-range')?.split('/')[1]:header('content-length')));
                if(!info)return;
                const format=exportLabel(target.wc.getURL(),d.url,header('content-type')?.split(';')[0]);
                if(format){
                    if(target.responses.size>=120)target.responses.delete(target.responses.keys().next().value);
                    info.format=format;
                    target.exportReady=randomUUID();
                }
                if(target.responses.size<120)target.responses.set(d.url,info);
            }catch{}
        });
    }
    if(!browser.host)return;
    const save=url=>{
        if(!browser.visible||browser.selected!==t.id||browser.covered||wc.isDestroyed())return;
        try{
            address(url,t.origins);
            const info=t.responses.get(url)||describe(url,'');
            if(info?.manifest){browser.shortcut('scan');return;}
            browser.start(t,'download',600,url);
            browser.shortcut({notice:'Added to downloads'});
        }catch{browser.shortcut('scan');}
    };
    wc.on('context-menu',(event,p)=>{
        if(!['audio','video','image'].includes(p.mediaType)||t.blocked)return;
        event.preventDefault();
        const page=wc.getURL();
        require('electron').Menu.buildFromTemplate([{label:'Download '+p.mediaType,click:()=>{if(!wc.isDestroyed()&&page===wc.getURL())save(p.srcURL);}},
            {label:'Media…',click:()=>browser.shortcut('scan')}]).popup({window:browser.host});
    });
    wc.ipc.on('tf:save-media',(e,url,page)=>{
        if(e.senderFrame===wc.mainFrame&&page===wc.getURL())save(url);
    });
}
function options(t,info){
    t.options.clear();
    for(const [url,desc] of t.responses){
        const dom=info.items.filter(x=>x.src===url);
        for(const x of dom)x.label+=' · '+desc.label;
        if(!dom.length||desc.manifest||desc.format){
            const id=randomUUID();
            t.options.set(id,{url,manifest:desc.manifest});
            if(desc.format){
                info.items.unshift({id,kind:'media',label:'Suno export · '+desc.format+' · '+desc.label});
                continue;
            }
            info.items.push({id,kind:'media',label:'Network · '+desc.label+' · '+new URL(url).hostname});
        }
    }
    for(const x of info.items){
        if(x.src&&(describe(x.src,'')?.manifest||t.responses.get(x.src)?.manifest))t.options.set(x.id,{url:x.src,manifest:true});
        delete x.src;
    }
}
async function resolve(browser,t,ref){
    const choice=t.options.get(ref);
    check(choice&&t.scanned===t.wc.getURL()&&t.mediaAccess,'SCAN_AGAIN');
    if(!choice.manifest)return browser.start(t,'download',600,choice.url,null,choice.variant);
    const variants=await playlist(t,choice.url,AbortSignal.timeout(15000));
    check(t.options.get(ref)===choice&&t.mediaAccess,'SCAN_AGAIN');
    if(variants.length===1)return browser.start(t,'download',600,choice.url,null,variants[0]);
    check(t.options.size+variants.length<=320,'SCAN_AGAIN');
    return {variants:variants.map(variant=>{
        const id=randomUUID();t.options.set(id,{url:choice.url,variant});
        return {id,label:variant.label+' · Remux'};
    })};
}
module.exports={exportLabel,observe,options,resolve,describe};
