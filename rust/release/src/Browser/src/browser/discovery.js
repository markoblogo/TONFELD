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
        if(main){t.embeds=null;t.exportReady=null;t.documentId=randomUUID();t.gallery=null;t.responses.clear();t.options.clear();t.scanned=null;}
    });
    if(!watched.has(s)){
        watched.add(s);
        const observeResponse=d=>{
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
                if(target.responses.size>=120&&(info.manifest||info.label.startsWith('video/'))){
                    for(const [key,item] of target.responses)if(item.label.startsWith('image/')){target.responses.delete(key);break;}
                }
                if(target.responses.size<120&&!target.responses.get(d.url)?.label.startsWith('Video · '))target.responses.set(d.url,info);
            }catch{}
        };
        // Media range responses may remain open throughout playback.
        s.webRequest.onResponseStarted?.(observeResponse);
        s.webRequest.onCompleted(observeResponse);
    }
    if(!browser.host)return;
    wc.ipc.on('tf:video-sources',(event,page,urls)=>{
        if(event.senderFrame!==wc.mainFrame||wc.getURL()!==page||!Array.isArray(urls)||t.origins)return;
        const rules={'pikabu.ru':['pikabu.ru'],'fishki.net':['fishki.net'],'9gag.com':['9cache.com'],
            'x.com':['twimg.com'],'twitter.com':['twimg.com'],'linkedin.com':['licdn.com'],
            'facebook.com':['fbcdn.net']};
        const host=new URL(page).hostname;
        const under=(h,d)=>h===d||h.endsWith('.'+d);
        const site=Object.keys(rules).find(d=>under(host,d));
        if(!site)return;
        for(const raw of urls.slice(0,20)){
            try{
                const u=address(raw);
                if(u.protocol!=='https:'||!rules[site].some(d=>under(u.hostname,d)))continue;
                if(site==='fishki.net'&&!u.pathname.startsWith('/upload/'))continue;
                if(!/\.(mp4|webm|m3u8|mpd)$/i.test(u.pathname))continue;
                if(t.responses.size<120)t.responses.set(raw,{label:'Video · '+site,manifest:/\.(m3u8|mpd)$/i.test(u.pathname)});
            }catch{}
        }
    });
    wc.ipc.on('tf:yap-embeds',(event,page,ids)=>{
        if(event.senderFrame!==wc.mainFrame||wc.getURL()!==page||!Array.isArray(ids)||
           !/^https:\/\/(www\.)?yaplakal\.(com|ru)\//.test(page))return;
        t.embeds=[...new Set(ids.slice(0,12).filter(id=>typeof id==='string'&&/^[\w-]{6,80}$/.test(id)))];
    });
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
    t.saveMedia=save;
    wc.ipc.on('tf:save-media',(e,url,page)=>{
        if(e.senderFrame===wc.mainFrame&&page===wc.getURL())save(url);
    });
}
// Public YapFiles embeds render inside a different frame. Resolve only on
// explicit download, with no cookies, credentials, referrer or redirect.
async function yapFile(tab,id,signal){
    check(/^[A-Za-z0-9_-]{6,80}$/.test(id)&&!tab.origins&&tab.mediaAccess,'SCAN_AGAIN');
    const page=tab.wc.getURL(),doc=tab.documentId;
    check(/^https:\/\/(?:www\.)?yaplakal\.(?:ru|com)\//i.test(page),'SCAN_AGAIN');
    const read=async url=>{
        const res=await require('./streams').request(tab,url,signal);
        const reader=res.body.getReader(),decoder=new TextDecoder();
        let size=0,text='';
        try{
            for(;;){
                const {done,value}=await reader.read();
                if(done)break;
                size+=value.length;check(size<=262144,'PLAYER_TOO_LARGE');
                text+=decoder.decode(value,{stream:true});
            }
            return text+decoder.decode();
        }finally{await reader.cancel().catch(()=>{});}
    };
    const html=await read('https://api.yapfiles.ru/get_player/?v='+id);
    const config=html.match(/\burl\s*:\s*['"](https:\/\/api\.yapfiles\.ru\/load\/[^'"\s]+)['"]/i)?.[1];
    check(config&&new URL(config).pathname==='/load/'+id+'/','PLAYER_UNAVAILABLE');
    const data=JSON.parse(await read(config));
    check(data.code===200&&data.player&&!data.player.drm,'PLAYER_UNAVAILABLE');
    check(tab.documentId===doc&&tab.wc.getURL()===page,'SCAN_AGAIN');
    for(const src of [data.player.file_hd,data.player.file]){
        if(typeof src==='string'&&/^https:\/\/s\d+\.yapfiles\.ru\/files\/\d+\/[a-z0-9_-]+\.mp4(?:\?|$)/i.test(src)){
            return address(src).href;
        }
    }
    throw Error('NO_DIRECT_VIDEO');
}
function options(t,info){
    t.options.clear();
    for(const [index,code] of [...(info.yap||[]).entries()].reverse()){
        const id=randomUUID();
        t.options.set(id,{yap:code});
        info.items.unshift({id,kind:'media',label:'YapFiles · Video '+(index+1)+' · MP4'});
    }
    delete info.yap;
    for(const [url,desc] of t.responses){
        const dom=info.items.filter(x=>x.src===url);
        for(const x of dom)x.label+=' · '+desc.label;
        if(!dom.length||desc.manifest||desc.format){
            const id=randomUUID();
            t.options.set(id,{url,manifest:desc.manifest});
            if(desc.label.startsWith('Video · ')){
                info.items.unshift({id,kind:'media',label:desc.label});continue;
            }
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
    if(choice.yap)return browser.start(t,'download',600,'https://api.yapfiles.ru/get_player/?v='+choice.yap,null,null,null,{yap:choice.yap});
    if(!choice.manifest)return browser.start(t,'download',600,choice.url,null,choice.variant);
    const variants=await playlist(t,choice.url,AbortSignal.timeout(15000),browser.host&&t.mediaAccess&&!t.origins?new URL(t.wc.getURL()).origin:null);
    check(t.options.get(ref)===choice&&t.mediaAccess,'SCAN_AGAIN');
    if(variants.length===1)return browser.start(t,'download',600,choice.url,null,variants[0]);
    check(t.options.size+variants.length<=320,'SCAN_AGAIN');
    return {variants:variants.map(variant=>{
        const id=randomUUID();t.options.set(id,{url:choice.url,variant});
        return {id,label:variant.label+' · Remux'};
    })};
}
module.exports={yapFile,exportLabel,observe,options,resolve,describe};
