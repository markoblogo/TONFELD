'use strict';
// Sandboxed preload. There is no page-facing API. Never read a website's passwords.
const {ipcRenderer}=require('electron');
// Media visibility is independent of the stricter credential grant rules.
const mediaBlocked=()=>!!document.activeElement?.matches('input[type=password],input[autocomplete~="one-time-code" i],input[autocomplete~="new-password" i],input[name="otp" i]');
if(process.isMainFrame){
    const visible=n=>n.isConnected&&n.checkVisibility({opacityProperty:true,visibilityProperty:true})&&
        n.getClientRects().length&&!n.closest('[inert],[hidden],[aria-hidden=true]')&&!n.disabled&&!n.readOnly;
    const current=()=>location.origin+location.pathname;
    function inspect(){
        const fields=[...document.querySelectorAll('input[type=password]')];
        const gate=document.querySelector('[autocomplete=one-time-code],iframe[src*="captcha" i],input[autocomplete=new-password],input[name*="otp" i]');
        const blocked={blocked:!!(fields.length||gate),login:null};
        if(location.protocol!=='https:'||gate||fields.length!==1)return blocked;
        const pass=fields[0],form=pass.form;
        if(!pass.name||pass.autocomplete==='new-password'||document.querySelector('base[target]'))return blocked;
        if(!form||!visible(pass)||form.method!=='post'||!['','_self'].includes(form.target))return blocked;
        if(typeof form.action!=='string')return blocked;
        const action=new URL(form.action);
        if(action.origin!==location.origin||action.username||action.password||action.search||action.hash)return blocked;
        const users=[...form.elements].filter(el=>el instanceof HTMLInputElement&&['email','text'].includes(el.type)&&visible(el));
        if(users.length!==1||!users[0].name)return blocked;
        const submit=[...form.elements].filter(el=>el.type==='submit'&&visible(el));
        return {blocked:true,login:current(),action:action.href,form,pass,user:users[0],
            submit:submit.length===1&&!['formaction','formmethod','formtarget'].some(a=>submit[0].hasAttribute(a))?submit[0]:null};
    }
    let previous;
    function signal(){
        const {blocked,login,action,submit}=inspect();
        const value={blocked,mediaBlocked:mediaBlocked(),login,action,submit:!!submit};
        const key=JSON.stringify(value);
        if(previous!==key){previous=key;ipcRenderer.send('tf-login-state',value);}
    }
    addEventListener('DOMContentLoaded',()=>{
        signal();
        let pending;
        const refresh=()=>{if(!pending)pending=setTimeout(()=>{pending=null;signal();},100);};
        addEventListener('focusin',signal,true);
        addEventListener('focusout',signal,true);
        new MutationObserver(refresh)
            .observe(document.documentElement,{subtree:true,attributes:true,childList:true});
    },{once:true});
    addEventListener('pageshow',()=>{previous=null;signal();});
    ipcRenderer.on('tf-use-login',(_event,m)=>{
        const done=state=>ipcRenderer.send('tf-login-result',{nonce:m.nonce,state});
        try{
            const initial=inspect();
            const matches=f=>f.login===m.login&&f.action===m.action&&f.form===initial.form&&
                f.user===initial.user&&f.pass===initial.pass&&(!m.submit||f.submit&&f.submit===initial.submit);
            if(!initial.login||!matches(initial))return done('FORM_CHANGED');
            const put=(element,value)=>{
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,value);
                element.dispatchEvent(new Event('input',{bubbles:true}));
                element.dispatchEvent(new Event('change',{bubbles:true}));
            };
            put(initial.user,m.username);
            if(!matches(inspect()))return done('FORM_CHANGED');
            put(initial.pass,m.password);
            if(!matches(inspect()))return done('FORM_CHANGED');
            if(!m.submit)return done('FILLED');
            if(!initial.form.checkValidity())return done('OWNER_REQUIRED');
            done('SUBMIT_REQUESTED');
            initial.form.requestSubmit(initial.submit);
        }catch{done('OWNER_REQUIRED');}
    });
}

// Isolated desktop preload only. No page-facing IPC.
if(process.isMainFrame&&process.argv.includes('--tonfeld-desktop-media')){
    let target,control;
    const hide=()=>{control?.remove();control=null;target=null;};
    addEventListener('pointermove',e=>{
        if(!e.isTrusted||e.target===control)return;
        const n=e.target;
        if(!(n instanceof HTMLMediaElement||n instanceof HTMLImageElement))return hide();
        if(target===n&&control?.isConnected)return;
        hide();
        const r=n.getBoundingClientRect();
        if(r.width<120||r.height<30)return;
        target=n;
        control=document.createElement('span');
        const image=n instanceof HTMLImageElement;
        control.title=image?'Download image only':'Download media';
        control.textContent=image?'IMG':'↓';
        control.style.cssText='all:initial;position:fixed;z-index:2147483647;cursor:pointer;background:linear-gradient(#424742,#202320);color:#e2eee5;border:1px solid #78847b;border-radius:4px;text-align:center;font: bold 16px/24px system-ui;width:25px;top:'+Math.max(3,r.top+3)+'px;left:'+Math.min(innerWidth-30,r.right-32)+'px';
        if(image)control.style.fontSize='10px';
        control.addEventListener('click',event=>{
            if(!event.isTrusted||!n.isConnected||target!==n||event.target!==control)return;
            const rect=n.getBoundingClientRect();
            if(Math.abs(event.clientX-Math.min(innerWidth-30,rect.right-32)-13)>14||
                Math.abs(event.clientY-Math.max(3,rect.top+3)-13)>14)return;
            event.preventDefault();event.stopPropagation();
            ipcRenderer.send('tf:save-media',n.currentSrc||n.src,location.href);hide();
        });
        document.documentElement.append(control);
    },true);
    addEventListener('scroll',hide,true);addEventListener('resize',hide);
    addEventListener('blur',hide);
}

// Capture public embed IDs at DOM readiness even while third-party frames load.
if(process.isMainFrame&&/^(www\.)?yaplakal\.(com|ru)$/.test(location.hostname)){
    addEventListener('DOMContentLoaded',()=>{
        const ids=Array.from(document.querySelectorAll('div[rel="yapfiles"]')).slice(0,12)
            .map(el=>el.id.match(/^yfp-\d+-([\w-]{6,80})$/)?.[1]).filter(Boolean);
        if(ids.length)ipcRenderer.send('tf:yap-embeds',location.href,ids);
    },{once:true});
}

// Do not wait for third-party subframes or lazy player initialization.
if(process.isMainFrame&&process.argv.includes('--tonfeld-desktop-media')&&
   /(^|\.)(pikabu\.ru|fishki\.net|9gag\.com|linkedin\.com|facebook\.com|twitter\.com|x\.com)$/.test(location.hostname)){
    addEventListener('DOMContentLoaded',()=>{
        const list=new Set();
        for(const n of document.querySelectorAll('video,video source,link[itemprop="contentUrl"],meta[property^="og:video"]')){
            const src=n.currentSrc||n.src||n.href||n.content;
            if(src?.startsWith('https://')&&src.length<8192&&/\.(mp4|webm|m3u8|mpd)(?:[?#]|$)/i.test(src))list.add(src);
            if(list.size===20)break;
        }
        if(list.size)ipcRenderer.send('tf:video-sources',location.href,[...list]);
    },{once:true});
}
