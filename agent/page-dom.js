'use strict';
// This function runs in a dedicated isolated world in the top frame only.
// Parameters are structured data. Neither page HTML nor tool arguments are code.
function pageDom(p,seed) {
    const fail=error=>({error});
    const clean=(v,n=240)=>String(v||'').replace(/\s+/gu,' ').trim().slice(0,n);
    const normalize=s=>clean(s,4096).normalize('NFC').toLowerCase();
    const visible=n=>n.isConnected && !n.closest('[hidden],[inert],[aria-hidden=true]') &&
        n.checkVisibility({opacityProperty:true,visibilityProperty:true}) && n.getClientRects().length>0;
    const locked=n=>n.matches(':disabled,[readonly]') || !!n.closest('[aria-disabled=true],[aria-readonly=true]');
    const roles={A:'link',BUTTON:'button',SELECT:'combobox',TEXTAREA:'textbox',TABLE:'table',
        TR:'row',P:'paragraph',LI:'listitem',SUMMARY:'button',OUTPUT:'status',ARTICLE:'article'};
    const roleOf=n=>{
        if(n.tagName==='INPUT')return ({search:'searchbox',number:'spinbutton',radio:'radio',checkbox:'checkbox',file:'file',
            button:'button',submit:'button',reset:'button'})[n.type]||'textbox';
        return n.getAttribute('role')?.split(' ')[0]||roles[n.tagName]||(/^H[1-6]$/.test(n.tagName)?'heading':'text');
    };
    const secret=n=>{
        const clue=[n.type,n.name,n.id,n.autocomplete,n.placeholder,n.getAttribute('aria-label'),
            ...Array.from(n.labels||[],l=>l.textContent)].join(' ');
        return /password|passcode|passphrase|one.time|\botp\b|\bcvv\b|cc-|credit.?card|card.?number|api.?key|secret|token|username|парол|мот де пас|mot de passe|verification.?code/i.test(clue) ||
            !!n.form?.querySelector('input[type=password],input[autocomplete=one-time-code]');
    };
    const label=n=>{
        const named=(n.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean)
            .map(id=>document.getElementById(id)?.innerText||'').join(' ');
        return clean(named||n.getAttribute('aria-label')||n.labels?.[0]?.innerText||
            (n.matches('input,textarea,select')?n.placeholder:n.innerText)||n.title);
    };
    const signature=n=>JSON.stringify([roleOf(n),n.type,n.name,label(n),n.href,n.form?.action,n.form?.method]);
    if(!globalThis.tfPage || globalThis.tfPage.url!==location.href || globalThis.tfPage.prefix!==seed){
        globalThis.tfPage={url:location.href,ids:new WeakMap(),refs:new Map(),prefix:seed,serial:0};
    }
    const state=globalThis.tfPage;
    function remember(n){
        const prev=state.ids.get(n),sig=signature(n);
        if(prev && state.refs.get(prev)?.sig===sig)return prev;
        if(prev)state.refs.delete(prev);
        if(state.refs.size>=3000)state.refs.delete(state.refs.keys().next().value);
        const id=state.prefix+'-'+(++state.serial);
        state.refs.set(id,{node:n,sig});state.ids.set(n,id);return id;
    }
    if(['read','diff','wait','table'].includes(p.action)){
        const selector='a[href],button,input:not([type=hidden]),textarea,select,summary,[role],h1,h2,h3,h4,h5,h6,p,li,output,table,tr,pre,blockquote,article,main,div,span';
        const items=[],offset=p.offset||0,limit=p.limit||30;
        let found=0,more=false,chars=0;
        for(const n of document.querySelectorAll(p.action==='table'?'tr':selector)){
            const role=roleOf(n);
            if(p.role && p.role!==role)continue;
            if(role==='text'&&!n.hasAttribute('role')&&n.childElementCount&&!Array.from(n.childNodes).some(c=>c.nodeType===3&&c.textContent.trim()))continue;
            if(n.parentElement?.closest('textarea,select,script,style,[contenteditable=true]')||!visible(n))continue;
            const form=n.matches('input,textarea,select,button');
            if(form&&secret(n))continue;
            const row=n.tagName==='TR',table=n.tagName==='TABLE';
            const name=table?clean(n.caption?.innerText||n.getAttribute('aria-label')||'Table'):label(n);
            if(!name&&!form&&!row)continue;
            const cells=row?Array.from(n.cells).slice(0,20).map(c=>clean(c.innerText,160)):undefined;
            if(p.query&&!normalize(row?cells.join(' '):form?name:n.innerText+' '+name).includes(normalize(p.query)))continue;
            if(found++<offset)continue;
            if(items.length>=limit){more=true;break;}
            const entry={ref:remember(n),role,name};
            if(row){entry.cells=cells;entry.table=remember(n.closest('table'));entry.index=n.rowIndex;}
            if(table)entry.rows=n.rows.length;
            if(locked(n))entry.disabled=true;
            if(n.type==='checkbox'||n.type==='radio')entry.checked=n.checked;
            if(n.tagName==='SELECT'){
                entry.options=Array.from(n.options).slice(0,40).map(o=>clean(o.label,80));
                entry.selected=clean(n.selectedOptions[0]?.label,80);
            }
            chars+=JSON.stringify(entry).length;
            if(items.length&&chars>24000){more=true;break;}
            items.push(entry);
        }
        return {title:clean(document.title),items,next:more?offset+items.length:null};
    }
    if(p.action==='text'){
        if(!document.body)return fail('PAGE_NOT_READY');
        const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
        let text='',node;
        const start=p.offset||0,limit=p.length||3500;
        while((node=walker.nextNode())&&text.length<=start+limit){
            const parent=node.parentElement;
            if(!parent||parent.closest('style,script,noscript,textarea,select,[contenteditable],template')||!node.data.trim()||!visible(parent))continue;
            text+=(text?'\n':'')+node.data.trim();
        }
        return {title:clean(document.title),text:text.slice(start,start+limit),next:text.length>start+limit?start+limit:null};
    }
    if(p.action==='scroll'&&!p.ref){
        scrollBy({top:p.delta??Math.round(innerHeight*.8),behavior:'instant'});
        return {y:scrollY,height:document.documentElement.scrollHeight};
    }
    const hit=state.refs.get(p.ref),n=hit?.node;
    if(!n?.isConnected||signature(n)!==hit.sig)return fail('STALE_REFERENCE');
    if(!visible(n))return fail('NOT_VISIBLE');
    if(p.action==='link'){
        if(!n.matches('a[href]'))return fail('LINK_REQUIRED');
        if(locked(n))return fail('NOT_EDITABLE');
        return {href:n.href};
    }
    if(p.action==='scroll'){n.scrollIntoView({block:'center',behavior:'instant'});return {y:scrollY};}
    if(locked(n))return fail('NOT_EDITABLE');
    if(secret(n))return fail('PRIVATE_FIELD');
    if(n.form&&['submit','image','reset'].includes(n.type)){
        // Only a deliberate click on YouTube's public guest refusal form.
        if(!p.guestRefusal||p.action!=='click'||location.origin!=='https://consent.youtube.com'||
           !n.matches('button[type=submit],button:not([type])')||n.form.method!=='post'||
           n.form.action!=='https://consent.youtube.com/save'||n.hasAttribute('formaction')||
           n.hasAttribute('formmethod')||n.hasAttribute('formtarget')||
           !['Reject all','Tout refuser','Отклонить все','Відхилити всі'].includes(label(n)))
            return fail('SUBMIT_REQUIRES_OWNER');
        if(p.guestRefusal==='check')return {refusal:true};
    }else if(p.guestRefusal==='check')return {refusal:false};
    else if(p.guestRefusal)return fail('STALE_REFERENCE');
    n.scrollIntoView({block:'center',behavior:'instant'});
    const rect=n.getClientRects()[0];
    const point=document.elementFromPoint((Math.max(0,rect.left)+Math.min(innerWidth,rect.right))/2,
        (Math.max(0,rect.top)+Math.min(innerHeight,rect.bottom))/2);
    if(!point||!n.contains(point))return fail('OBSCURED');
    const changed=()=>{
        n.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
        n.dispatchEvent(new Event('change',{bubbles:true}));
    };
    if(p.action==='fill'){
        if(!n.matches('textarea,input')||!['textarea','text','search','url','email','tel','number','date'].includes(n.type))return fail('TEXT_FIELD_REQUIRED');
        if(typeof p.value!=='string'||(n.maxLength>=0&&p.value.length>n.maxLength))return fail('INVALID_VALUE');
        n.focus({preventScroll:true});
        if(!visible(n)||signature(n)!==hit.sig||locked(n)||secret(n))return fail('STALE_REFERENCE');
        const proto=n.tagName==='INPUT'?HTMLInputElement.prototype:HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(proto,'value').set.call(n,p.value);
        changed();
        return n.value===p.value?{filled:true,length:n.value.length}:fail('VALUE_REJECTED');
    }
    if(p.action==='select'){
        if(n.tagName!=='SELECT'||n.multiple)return fail('SELECT_REQUIRED');
        const matches=Array.from(n.options).filter(o=>o.label===p.value||o.value===p.value);
        if(matches.length!==1||matches[0].matches(':disabled'))return fail('OPTION_UNAVAILABLE');
        n.selectedIndex=matches[0].index;changed();
        return n.selectedIndex===matches[0].index?{selected:clean(matches[0].label)}:fail('VALUE_REJECTED');
    }
    if(p.action==='check'){
        if(!n.matches('input[type=checkbox],input[type=radio]')||typeof p.checked!=='boolean')return fail('CHECKBOX_REQUIRED');
        if(n.type==='radio'&&!p.checked)return fail('RADIO_REQUIRES_SELECTION');
        if(n.checked!==p.checked)n.click();
        return n.checked===p.checked?{checked:n.checked}:fail('VALUE_REJECTED');
    }
    if(p.action==='attach'){
        if(location.origin!==p.file?.origin)return fail('ORIGIN_CHANGED');
        if(!n.matches('input[type=file]')||!p.file)return fail('FILE_FIELD_REQUIRED');
        const bytes=Uint8Array.from(atob(p.file.data),c=>c.charCodeAt(0));
        const transfer=new DataTransfer();
        transfer.items.add(new File([bytes],p.file.name,{type:p.file.mime}));
        n.files=transfer.files;changed();
        return {attached:n.files.length===1,bytes:bytes.length};
    }
    if(p.action==='press'){
        if(!p.key||!n.matches('input:not([type=file]),textarea,select,button,[role=button],a'))return fail('KEY_TARGET_REQUIRED');
        if(p.key==='Enter'&&n.form)return fail('SUBMIT_REQUIRES_OWNER');
        if(p.key==='Enter'&&n.matches('a')&&(!/^https?:$/.test(n.protocol)||n.target==='_blank'))return fail('USE_OPEN_LINK');
        n.focus({preventScroll:true});
        if(document.activeElement!==n||signature(n)!==hit.sig||secret(n)||!visible(n))return fail('NOT_FOCUSED');
        const fire=type=>n.dispatchEvent(new KeyboardEvent(type,{key:p.key,code:p.key,bubbles:true,cancelable:true}));
        if(fire('keydown')){
            if(p.key==='Enter'&&n.matches('button,[role=button],a[href]'))n.click();
            if(n.matches('input[type=text],input[type=search],textarea')&&['Home','End','ArrowLeft','ArrowRight'].includes(p.key)){
                const index=({Home:0,End:n.value.length,ArrowLeft:Math.max(0,n.selectionStart-1),ArrowRight:n.selectionEnd+1})[p.key];
                n.setSelectionRange(index,index);
            }
        }
        fire('keyup');return {dispatched:p.key};
    }
    if(p.action==='click'){
        if(!n.matches('button,a[href],summary,[role=button],[role=tab],[role=link],input[type=button]'))return fail('CLICK_TARGET_REQUIRED');
        if(n.matches('a')&&(!/^https?:$/.test(n.protocol)||n.target==='_blank'))return fail('USE_OPEN_LINK');
        const rect=n.getBoundingClientRect();
        const point=[(rect.x+rect.width/2)/innerWidth,(rect.y+rect.height/2)/innerHeight,1];
        n.click();return {clicked:true,point};
    }
    return fail('UNKNOWN_ACTION');
}
module.exports={pageDom};
