'use strict';
const {address}=require('./policy');

function actions(browser,t,p,clipboard){
    const wc=t.wc,page=wc.getURL(),document=t.documentId,items=[];
    const current=()=>browser.visible&&!browser.covered&&browser.selected===t.id&&
        browser.tabs.get(t.id)===t&&!wc.isDestroyed()&&wc.getURL()===page&&document===t.documentId;
    const group=list=>{
        if(!list.length)return;
        if(items.length)items.push({type:'separator'});
        items.push(...list);
    };
    const action=(label,fn)=>({label,click:()=>{
        if(!current())return;
        try{fn()}catch{browser.shortcut({notice:'Action unavailable'})}
    }});
    const add=(raw,type,link=false)=>{
        if(!raw)return;
        let url;
        try{url=address(raw,t.origins).href}catch{return}
        const list=[
            action('Open '+type+' in New Tab',()=>browser.follow(t,url,false)),
            action('Open '+type+' in Background Tab',()=>browser.follow(t,url,true)),
            action(link?'Copy Link':'Copy '+type+' Address',()=>clipboard.writeText(url))
        ];
        if(!t.blocked||t.mediaAccess){
            if((link||type==='Video'||type==='Audio')&&/^https?:/.test(url)&&browser.openNetwork)
                list.push(action('Open in Network Player',()=>browser.openNetwork(url)));
            if(!link&&t.saveMedia)list.push(action('Download '+type,()=>{t.saveMedia(url)}));
            list.push(action(link?'Download Linked File As…':'Save '+type+' As…',()=>{
                wc.downloadURL(url);
            }));
        }
        group(list);
    };
    if(p.isEditable)group(['cut','copy','paste','selectAll'].map(role=>({role})));
    else if(p.selectionText)group([{role:'copy'}]);
    add(p.linkURL,'Link',true);
    if(['image','video','audio'].includes(p.mediaType)){
        add(p.srcURL,p.mediaType[0].toUpperCase()+p.mediaType.slice(1));
        if(!t.blocked||t.mediaAccess)group([action('Media…',()=>browser.shortcut('scan'))]);
    }
    if(!p.isEditable){
        if(!p.linkURL&&!p.srcURL&&!t.blocked){
            const pageItems=[action('Copy Page URL',()=>clipboard.writeText(page))];
            try{
                address(page,t.origins);
                pageItems.unshift(action('Open Page in New Tab',()=>browser.follow(t,page,false)));
                pageItems.push(action('Save Page As…',()=>{wc.downloadURL(page)}));
            }catch{}
            group(pageItems);
        }
        if(!t.blocked&&!t.loginBlocked&&browser.library){
            const tools=require('./daily-menu').tools(browser,t);
            const extra=[];
            if(page.startsWith('https:'))extra.push({label:p.selectionText?'Translate Selection…':'Translate Page…',
                click:tools.translate(p.selectionText||undefined)});
            extra.push({label:'Save Full Page as PNG…',click:tools.capture});
            group(extra);
        }
        group(['back','forward','reload'].map(key=>action(key[0].toUpperCase()+key.slice(1),()=>browser.shortcut(key))));
    }
    return items;
}
module.exports={actions};
