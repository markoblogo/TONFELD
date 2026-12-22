'use strict';
const {check,address,randomUUID}=require('./policy');

// Isolated renderer world. Do not read page scripts, fields or storage.
function candidates(set){
    if(set.length>32768)return [];
    const result=[];
    // Commas inside a URL are data. Only finish a descriptor at a comma.
    for(const m of set.matchAll(/(?:^|,)\s*([^\s,][^\s]*)\s+(\d+(?:\.\d+)?)(w|x)\s*(?=,|$)/g)){
        if(!/^data:/i.test(m[1])&&Number(m[2])>0)result.push([m[1],Number(m[2]),m[3]]);
        if(result.length>=32)break;
    }
    return result;
}
function collect(candidates){
    const items=[];
    const instagram=location.hostname==='www.instagram.com'&&/^\/(?:[\w.]+\/)?(?:p|reels?)\//.test(location.pathname);
    const root=document.querySelector('dialog[open] article,[role=dialog] article')||
        (instagram&&document.querySelector('main article'))||document;
    const url=raw=>{
        if(!raw||raw.length>8192)return;
        try{
            const u=new URL(raw,document.baseURI);
            if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password){
                u.hash='';return u.href;
            }
        }catch{}
    };
    for(const n of root.querySelectorAll('img,video,audio')){
        if(items.length>=48)break;
        const kind=n.localName==='img'?'image':n.localName;
        const src=url(n.currentSrc||n.src);
        const width=n.naturalWidth||n.videoWidth,height=n.naturalHeight||n.videoHeight;
        if(kind==='image'&&width&&(width<100||height<64))continue;
        if(instagram&&kind==='image'&&
            (width&&width<=150&&height<=150||/profile picture$/i.test(n.alt)))continue;
        const choices=[];
        const add=(raw,label,rank=0)=>{
            const href=url(raw);
            if(!href)return;
            const prev=choices.find(v=>v.href===href);
            const current=label.startsWith('Current');
            const original=label==='Site original'||label==='X · Full size';
            if(prev){
                prev.current||=current;prev.original||=original;
                if(rank>prev.rank)Object.assign(prev,{label,rank});
            }else if(choices.length<16)choices.push({href,label,rank,current,original});
        };
        const a=n.closest('a[href]');
        const linked=a?.hasAttribute('download')||/\.(jpe?g|png|webp|gif|avif|mp4|mov|webm|mp3|wav|flac)$/i.test(a?.pathname||'');
        if(linked)add(a.href,'Linked file',1e8);
        if(n.getAttribute('data-original'))add(n.getAttribute('data-original'),'Site original',1e10);
        if(kind==='image'){
            if(src){
                const u=new URL(src);
                if(u.hostname==='pbs.twimg.com'&&u.pathname.startsWith('/media/')){
                    u.searchParams.set('name','orig');add(u.href,'X · Full size',1e9);
                }
            }
            const set=n.srcset||'';
            for(const [href,size,unit] of candidates(set)){
                add(href,size+unit,size*(unit==='x'?(width||1):1));
            }
        }else for(const s of n.querySelectorAll('source[src]')){
            const h=Number(s.getAttribute('height'))||0;
            add(s.src,(h?h+'p · ':'')+(s.type||'Source').slice(0,32),h);
        }
        add(src,'Current'+(width?' · '+width+'×'+height:''),kind==='image'?width||0:height||0);
        const caption=String(n.alt||n.title||n.getAttribute('aria-label')||'').replace(/\s+/g,' ').slice(0,90);
        if(choices.length)items.push({kind,caption,choices:choices.sort((a,b)=>b.rank-a.rank)});
    }
    return items;
}
function prepare(t,items,page){
    const origin=new URL(page).origin;
    t.gallery={page,entries:new Map(),batch:randomUUID()};
    const rows=[],seen=new Set();
    for(const item of items.slice(0,48)){
        const index=rows.length+1,choices=[];
        for(const v of item.choices){
            let u;
            try{u=address(v.href,t.origins);}catch{continue;}
            if((u.protocol!=='https:'&&!t.origins?.includes(u.origin))||/\.(mpd|m3u8)$/i.test(u.pathname))continue;
            const id=randomUUID(),same=u.protocol==='https:'&&u.origin===origin;
            const label=v.label.slice(0,64);
            choices.push({id,label,host:u.host,same,current:!!v.current,original:!!v.original});
            t.gallery.entries.set(id,{url:u.href,index,label,same,kind:item.kind});
        }
        if(!choices.length)continue;
        const key=choices.map(c=>t.gallery.entries.get(c.id).url).join('\n');
        if(seen.has(key)){for(const c of choices)t.gallery.entries.delete(c.id);continue;}
        seen.add(key);
        rows.push({index,kind:item.kind,caption:item.caption,choices});
    }
    return {rows,origin};
}
function enqueue(browser,t,refs,auth){
    const g=t.gallery;
    check(g&&(!t.blocked||t.mediaAccess)&&g.page===t.wc.getURL(),'SCAN_AGAIN');
    check(Array.isArray(refs)&&refs.length>0&&refs.length<=48,'INVALID_SELECTION');
    const chosen=refs.map(id=>g.entries.get(id));
    check(chosen.every(Boolean)&&new Set(chosen.map(c=>c.index)).size===chosen.length,'INVALID_SELECTION');
    const pending=[...browser.jobs.values()].filter(j=>!j.finished);
    check(!pending.some(j=>j.kind==='record')&&pending.length+chosen.length<=48,'QUEUE_FULL');
    const unique=new Set();
    return chosen.sort((a,b)=>a.index-b.index).filter(c=>{
        if(unique.has(c.url))return false;
        unique.add(c.url);return true;
    }).map(c=>{
        const pick={batch:g.batch,index:c.index,label:c.label,kind:c.kind,authenticated:auth===true&&c.same};
        return browser.start(t,'download',600,c.url,null,null,pick);
    });
}
let prepared=false;
async function gallery(browser,p){
    const t=browser.tab(p.tab);
    check((browser.host?t.id===browser.selected&&browser.visible:!p.auth)&&(!t.blocked||t.mediaAccess)&&!t.wc.isLoading(),'PRIVATE_PAGE');
    if(p.action==='gallery-save')return enqueue(browser,t,p.refs,p.auth);
    const page=t.wc.getURL();
    const rows=await t.wc.executeJavaScriptInIsolatedWorld(1012,[{code:'('+collect.toString()+')('+candidates.toString()+')'}]);
    check((!t.blocked||t.mediaAccess)&&t.wc.getURL()===page&&(!browser.host||t.id===browser.selected),'PAGE_CHANGED');
    const selection=prepare(t,rows,page);
    if(selection.rows.length&&!prepared){
        prepared=true;
        require('../studio-prototype/media').run('ffprobe',['-version'],{timeout:5000}).catch(()=>{});
    }
    return selection;
}
module.exports={candidates,gallery,prepare,enqueue};
