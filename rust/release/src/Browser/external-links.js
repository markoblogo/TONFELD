'use strict';
// Only accept full web URLs. Never pass an unsupported scheme to search.
function webLink(raw, address) {
    if(typeof raw!=='string'||raw.length>8192||!/^https?:\/\//i.test(raw)||/[\x00-\x20\\]/.test(raw))return null;
    try{
        const url=new URL(raw);
        if(url.protocol==='http:'&&url.hostname==='localhost')url.hostname='127.0.0.1';
        return address(url.href).href;
    }catch{return null;}
}
function externalLinks(app,address,reveal){
    const waiting=[];
    let send;
    const receive=(event,raw)=>{
        event.preventDefault();
        let url;
        try{
            const local=require('./local-html');
            url=local.candidate(raw)?local.parse(raw):webLink(raw,address);
        }catch{}
        const item=url?{externalUrl:url}:{notice:'Unsupported or restricted address'};
        if(!send){
            if(waiting.length<8)waiting.push(item);
            return;
        }
        reveal();
        send(item);
    };
    app.on('open-url',receive);
    app.on('open-file',receive);
    return deliver=>{
        send=deliver;
        for(const item of waiting.splice(0))send(item);
    };
}
module.exports={webLink,externalLinks};
