'use strict';
const fs=require('node:fs');
const {address,check}=require('./policy');
const {saveSettingsFile}=require('../main/settings_file');

const engines={
    duckduckgo:['DuckDuckGo','https://duckduckgo.com/?q=','d'],
    kagi:['Kagi','https://kagi.com/search?q=','k'],
    google:['Google','https://www.google.com/search?q=','g'],
    bing:['Bing','https://www.bing.com/search?q=','b'],
    brave:['Brave','https://search.brave.com/search?q=','br']
};
function destination(input,engine){
    const value=String(input||'').trim();
    check(value&&value.length<=8192,'ENTER_ADDRESS');
    const shortcut=/^!(d|k|g|b|br)\s+(.+)$/i.exec(value);
    if(shortcut){
        const provider=Object.values(engines).find(v=>v[2]===shortcut[1].toLowerCase());
        return provider[1]+encodeURIComponent(shortcut[2]);
    }
    if(/^(?:http:\/\/)?localhost:\d+(?:[/?#]|$)/i.test(value))
        return address(value.replace(/^(?:http:\/\/)?localhost:/i,'http://127.0.0.1:')).href;
    if(/^127\.0\.0\.1:\d+/.test(value))return address('http://'+value).href;
    if(/^[a-z][a-z0-9+.-]*:/i.test(value))return address(value).href;
    if(!/\s/.test(value)&&value.split('/')[0].includes('.'))return address('https://'+value).href;
    return (Object.hasOwn(engines,engine)?engines[engine]:engines.duckduckgo)[1]+encodeURIComponent(value);
}
function stored(raw){
    try{
        const u=address(raw);
        if(u.protocol!=='https:'||/(^|\.)accounts\.google\./i.test(u.hostname)||/\/(oauth2?|authorize|callback|login|sign-?in|reset|password|logout|signout|register)(\/|$)/i.test(u.pathname))return null;
        if(u.hostname.endsWith('.kagiproxy.com')||u.hostname==='translate.kagi.com'||u.hostname.endsWith('.translate.kagi.com')||u.hostname==='consent.google.com'||u.hostname==='translate.google.com'||u.hostname.endsWith('.translate.goog'))return null;
        u.hash='';
        for(const key of [...u.searchParams.keys()]){
            if(/token|auth|code|pass|key|session|secret|signature|^sig$|^state$|^utm_/i.test(key))u.searchParams.delete(key);
        }
        return u.href;
    }catch{return null;}
}
function label(raw,url,title){
    return raw!==url || !title || title===raw ? url : String(title).slice(0,150);
}
function validPosition(p){
    return /^[a-f0-9]{64}$/.test(p?.key)&&Number.isFinite(p.seconds)&&p.seconds>=3
        ?{key:p.key,seconds:p.seconds}:undefined;
}
function entries(items,positions=false){
    return (Array.isArray(items)?items:[]).flatMap(item=>{
        const url=stored(item?.url);
        const position=positions&&validPosition(item?.position);
        return url?[{url,title:label(item.url,url,item.title),...(position?{position}:{})}]:[];
    });
}
function site(raw,title=''){
    const text=String(raw||'').trim();
    if(!text||text.length>2048||/\s/.test(text))return;
    try{
        const u=new URL(/^https:\/\//i.test(text)?text:'https://'+text);
        if(!u.hostname.includes('.')||u.username||u.password||stored(u.href)!==u.href)return;
        return {url:u.href,title:String(title||'').trim().slice(0,60)||u.hostname.replace(/^www\./,'')};
    }catch{}
}
function deck(items){
    const list=[];
    for(const entry of Array.isArray(items)?items:[]){
        const value=site(entry?.url,entry?.title);
        if(value&&!list.some(x=>x.url===value.url))list.push(value);
        if(list.length===8)break;
    }
    return list;
}
const providers=Object.values(engines).map(([,base])=>new URL(base));
function searchTerm(url){
    const u=new URL(url);
    for(const target of providers){
        if(u.origin===target.origin&&u.pathname===target.pathname)return u.searchParams.get('q')?.trim();
    }
}
function limitSearches(history){
    const queries=new Set();
    return history.filter(row=>{
        const q=searchTerm(row.url)?.toLowerCase();
        if(!q)return true;
        if(queries.has(q)||queries.size>=20)return false;
        queries.add(q);return true;
    });
}
function recent(history,hidden){
    const seen=new Set(),out=[];
    for(const {url,title} of history){
        if(hidden.some(item=>item.url===url))continue;
        const query=searchTerm(url);
        const key=query?'q:'+query.toLowerCase():url;
        if(seen.has(key))continue;
        seen.add(key);out.push({url,title:query||title,search:!!query});
        if(out.length===20)break;
    }
    return out;
}
class Library{
    constructor(file){
        this.file=file;
        const data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
        this.engine=Object.hasOwn(engines,data.engine)?data.engine:'duckduckgo';
        this.language=typeof data.language==='string'?data.language:'en';
        this.history=limitSearches(entries(data.history,true).slice(0,250));
        this.favorites=entries(data.favorites);
        this.restore=[...new Set([...(data.tabs||[]),...(data.pending||[])].map(stored).filter(Boolean))].slice(0,40);
        this.selected=stored(data.selected);
        this.sites=[deck(data.sites?.[0]),deck(data.sites?.[1])];
        this.closed=[];
        this.excluded=new Set();
    }
    recent(){return recent(this.history,this.sites[1]);}
    editSite({bank,remove,url,title}){
        check(bank===0||bank===1,'INVALID_GROUP');
        const list=this.sites[bank];
        if(remove===true){
            const i=list.findIndex(x=>x.url===url);
            check(i>=0,'INVALID_URL');list.splice(i,1);return;
        }
        const item=site(url,title);
        check(item,'CANNOT_SAVE_ADDRESS');
        check(!list.some(x=>x.url===item.url),'SITE_EXISTS');
        check(list.length<8,'SITE_LIMIT');
        list.push(item);
    }
    remember(raw){
        const url=stored(raw);
        if(url&&!this.excluded.has(url))this.closed=[url,...this.closed].slice(0,16);
    }
    forget(group,url){
        check(['restore','history','favorites'].includes(group),'INVALID_GROUP');
        if(group==='history'){
            this.excluded.add(url);
            this.closed=this.closed.filter(x=>x!==url);
            this.restore=this.restore.filter(x=>x!==url);
        }
        this[group]=this[group].filter(x=>(x.url||x)!==url);
    }
    clear(tabs){
        this.history=[];this.restore=[];this.closed=[];
        this.excluded=new Set(tabs.map(t=>stored(t.url)).filter(Boolean));
    }
    visit(raw,title){
        const url=stored(raw);
        title=label(raw,url,title);
        if(url)this.excluded.delete(url);
        const position=this.history.find(i=>i.url===url)?.position;
        if(url)this.history=limitSearches([{url,title:title||url,...(position?{position}:{})},...this.history.filter(i=>i.url!==url)].slice(0,250));
    }
    star(raw,title){
        const url=stored(raw);
        check(url,'CANNOT_SAVE_ADDRESS');
        title=label(raw,url,title);
        if(this.favorites.some(f=>f.url===url))this.favorites=this.favorites.filter(f=>f.url!==url);
        else this.favorites.unshift({url,title:title||url});
    }
    save(state){
        const live=state.tabs.filter(t=>!t.private&&!t.loginBlocked&&!this.excluded.has(stored(t.url)));
        const tabs=[...new Set(live.map(t=>stored(t.url)).filter(Boolean))].slice(0,8);
        const pending=this.restore.filter(url=>!tabs.includes(url)).slice(0,32);
        const current=stored(live.find(t=>t.id===state.selected)?.url);
        const selected=current||(pending.includes(this.selected)?this.selected:tabs[0]);
        saveSettingsFile(this.file,{sites:this.sites,engine:this.engine,language:this.language,tabs,pending,selected,history:this.history,favorites:this.favorites});
    }
}
module.exports={engines,Library,destination,stored};
