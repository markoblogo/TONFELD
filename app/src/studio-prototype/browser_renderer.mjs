const $=id=>document.getElementById('web-'+id);
const call=(action,args={})=>window.studio.command('browser',{action,...args});
let draft=false,drawer='',lastTasks='',active=false,tab,job,key='',page='',busy=false,until=0;
function message(text){$('status').textContent=text;until=Date.now()+3200;}
function guard(fn){return async()=>{try{await fn();await update();}catch(e){message(e.message.split('Error: ').at(-1));}};}
let ready;
async function scan(){
    const current=tab;
    $('media').replaceChildren();$('save').disabled=true;
    if(!current||draft)return;
    const {items}=await call('snapshot',{tab});
    if(current!==tab||draft)return;
    for(const i of items.filter(i=>i.kind==='media'))$('media').add(new Option(i.label,i.id));
    if(!$('media').length)$('media').add(new Option('No direct media',''));
    $('save').disabled=!$('media').value;
}
async function update(){
    if(!active||busy)return;
    busy=true;
    try{
        const s=await call('status');
        if(tab!==s.selected&&['keys','media','capture'].includes(drawer))await dismiss();
        tab=s.selected;
        const t=s.tabs.find(x=>x.id===tab);
        const next=JSON.stringify([tab,s.tabs]);
        if(next!==key){
            key=next;$('tabs').replaceChildren();
            for(const x of s.tabs){
                const b=document.createElement('button');
                b.textContent=x.title||'Loading…';b.title=x.title;
                b.setAttribute('aria-pressed',String(x.id===tab));
                b.onclick=guard(async()=>{draft=false;await dismiss();await call('select',{tab:x.id});key='';});$('tabs').append(b);
            }
            if(!draft&&document.activeElement!==$('url'))$('url').value=t?.url||'';
            for(const a of ['back','forward','reload','close','scan'])$(a).disabled=!tab;
        }
        for(const name of ['star','mute','minus','plus','reset','find','scan','back','forward','reload','record'])$(name).disabled=!t||draft;
        $('close').disabled=!draft&&!t;
        $('star').textContent=t?.star?'★':'☆';
        $('star').setAttribute('aria-pressed',String(!!t?.star));
        $('mute').textContent=t?.muted?'Unmute':'Mute';
        $('reset').textContent=(t?.zoom||100)+'%';
        job=s.jobs.find(j=>!['failed','complete','cancelled'].includes(j.phase))||s.jobs.at(-1);
        if(drawer==='jobs')renderJobs(s.jobs);
        const running=job && !['failed','complete','cancelled'].includes(job.phase);
        hud(running&&job.kind==='record'?job:null);
        $('record').disabled=running?job.kind!=='record':!tab||draft||t?.private;
        $('keys').textContent=t?.login==='save'?'Save login?':t?.login==='fill'?'Fill login':'Passwords';
        $('keys').classList.toggle('suggest',!!t?.login);
        if(t?.private){$('media').replaceChildren();$('save').disabled=true;}
        $('record').textContent=running&&job.kind==='record'?'■ Stop':'● Rec';
        $('record').classList.toggle('live',!!running&&job.kind==='record');
        $('cancel').disabled=!running;$('show').disabled=!job?.result;
        $('save').disabled=!!draft||t?.private||t?.loading||job?.kind==='record'&&running||!$('media').value;
        const failure={NO_WINDOW_FRAME:'No video. Show window and retry.',VIDEO_INPUT_STALLED:'Video stopped. Check window.',VIDEO_OUTPUT_STALLED:'Video encoding failed. Retry.'}[job?.error];
        if(failure)$('status').textContent=failure;
        else if(Date.now()>until)$('status').textContent=s.saveError?'Could not save tabs':job?job.error||[job.kind,job.phase,job.total?Math.floor(100*job.bytes/job.total)+'%':job.result?.duplicate?'Already saved':job.elapsed?job.elapsed+'s':'',(job.bytes/1048576).toFixed(1)+' MB'].join(' '):'Tab audio only';
        const k=tab+' '+t?.url+' '+t?.loading+' '+t?.private;
        if(!t)$('search').hidden=true;
        if(t?.loading){page='';$('save').disabled=true;}
        if(drawer==='media'&&(k!==page||t?.private))await dismiss();
        if(!draft&&!drawer&&t?.exportReady&&!t.private&&!t.loading&&ready!==t.exportReady){
            await scan();ready=t.exportReady;
            message('Suno export ready · choose a format and save');
        }
        if(!draft&&k!==page&&!t?.loading&&!t?.private){
            await scan();page=k;
            if(tab)setTimeout(()=>{if(active&&!drawer&&page===k&&!$('media').value)guard(scan)();},2200);
        }
    }finally{busy=false;}
}
async function panel(name,title){
    await call('cover',{value:true});
    drawer=name;lastTasks='';$('rows').replaceChildren();$('drawer').hidden=false;
    $('clear').hidden=true;$('search').hidden=true;$('heading').textContent=title;
}
let savedDownloads=[];
function renderJobs(jobs){
    const files=new Set(jobs.map(j=>j.result?.file).filter(Boolean));
    const recent=new Set(jobs.map(j=>j.id));
    const replaced=new Set(jobs.filter(j=>j.result||j.recoverable).map(j=>j.replaces).filter(Boolean));
    jobs=[...savedDownloads.filter(j=>!recent.has(j.id)&&!files.has(j.result?.file)),...jobs].filter(j=>!replaced.has(j.id));
    const token=JSON.stringify(jobs);
    if(lastTasks===token)return;
    lastTasks=token;$('rows').replaceChildren();
    if(!jobs.length)row('No downloads yet','Use Media or hover over a file');
    for(const j of jobs.slice().reverse()){
        if(j.phase==='interrupted'||j.recoverable){
            row('Interrupted · '+(j.bytes/1048576).toFixed(2)+' MB','Select the same file again to resume if unchanged');
            continue;
        }
        const pub=j.result?.publication;
        const frame=j.result?.tracks?.find(t=>t.width&&t.height);
        const size=frame?' · Saved '+frame.width+'×'+frame.height:'';
        const r=row((j.pick?'#'+j.pick.index+' · '+j.pick.label+' · ':'')+(pub?pub.site+' · '+pub.id+' · ':'')+(j.result?.name||j.kind),(j.error|| (j.result?.duplicate?'Already saved':j.resumed&&j.phase==='complete'?'Resumed':j.date?new Date(j.date).toLocaleString():j.phase))+size+' · '+(j.bytes/1048576).toFixed(2)+' MB'+(j.total?' / '+(j.total/1048576).toFixed(2):''));
        if(j.result){
            if(/[.](mp4|mov|webm|mkv)$/i.test(j.result.name)&&j.result.tracks.some(t=>t.type==='video')){
                button(r,'New STUDIO review',async()=>{await call('review-download',{jobId:j.id});await enter(false);});
            }
            button(r,'Finder',()=>call('show',{jobId:j.id}));
        }
        else if(!['failed','cancelled'].includes(j.phase))button(r,'Cancel',()=>call('cancel',{jobId:j.id}));
    }
}
$('jobs').onclick=guard(async()=>{savedDownloads=[];
    await panel('jobs','DOWNLOADS');
    const history=await call('downloadHistory');
    const state=await call('status');
    if(drawer!=='jobs')return;
    savedDownloads=history;renderJobs(state.jobs);});
async function saveMedia(ref,owner){
    if(!ref||owner!==tab)return;
    const result=await call('download',{tab,ref});
    if(result.variants)return choices(result.variants,owner);
    if(drawer)await dismiss();
    message('Added to downloads');
}
async function choices(items,owner){
    await panel('media','MEDIA');
    if(/^https:\/\/suno\.com\//.test($('url').value)&&!items.some(i=>i.label.startsWith('Suno export · '))){
        row('Suno · Download','Use Download in the song menu, then select the exported audio here.');
    }
    if(!items.some(x=>x.label.endsWith(' · Remux')))button(row('Gallery','Loaded items · choose quality and sign-in'),'Select…',()=>gallery(owner));
    if(!items.length)row('No available files','Play the video and check again. Protected streams are unavailable.');
    for(const item of items){
        const r=row(item.label,item.id==='publication'?'Public post':'');
        button(r,'↓ Download',()=>saveMedia(item.id,owner));
        if(item.id==='publication'&&/YouTube|TikTok/.test(item.label)){
            const lang=document.createElement('select');
            for(const l of ['en','fr','uk','ru'])lang.add(new Option(l,l));
            r.append(lang);button(r,'Captions',async()=>{await call('subtitles',{tab:owner,language:lang.value});await dismiss();});
        }
    }
}
$('link').onclick=guard(async()=>{
    const url=$('url').value.trim();
    await call('save-link',{url});
    message('Checking public post…');
    $('jobs').click();
});
$('scan').onclick=guard(async()=>{
    await scan();
    await choices(Array.from($('media').options).filter(o=>o.value).map(o=>({id:o.value,label:o.text})),tab);
});
$('save').onclick=guard(()=>saveMedia($('media').value,tab));
$('record').onclick=guard(()=>$('record').classList.contains('live')?call('stop',{jobId:job.id}):configureTake());
for(const a of ['cancel','show'])$(a).onclick=guard(()=>call(a,{jobId:job.id}));
setInterval(()=>update().catch(()=>{}),500);
function focusUrl(){
    window.focus();
    $('url').focus();$('url').select();
}
async function dismiss(){
    $('rows').replaceChildren();drawer='';lastTasks='';$('drawer').hidden=true;$('search').hidden=true;
    $('spaces').setAttribute('aria-pressed','false');
    await call('cover',{value:draft});
}
async function enter(show){
    if(!show&&drawer)await dismiss();
    if(show===active){if(show)focusUrl();return;}
    if(show)document.querySelectorAll('video,audio').forEach(v=>v.pause());
    await call('visible',{show});
    active=show;
    document.body.classList.toggle('web-mode',show);$('panel').hidden=!show;
    document.getElementById('workspace-select').value=show?'browser':'studio';
    $('toggle').textContent=show?'← Studio':'Browser';
    if(show){
        focusUrl();
        const failed=await call('restore');
        const state=await call('status');
        if(!$('url').value)$('url').value=state.tabs.find(t=>t.id===state.selected)?.url||'';
        if(failed)message('Could not restore '+failed+' tab(s)');
        key='';
    }
}
$('toggle').onclick=guard(()=>enter(!active));
window.studio.onBrowser?.(show=>guard(()=>enter(show))());
$('go').onclick=guard(async()=>{
    const url=$('url').value.trim();if(!url)return;
    $('url').blur();
    const existing=draft?undefined:tab;
    await dismiss();
    const result=await call('navigate',{tab:existing,url});
    draft=false;page='';key='';
    tab=result.tab;await call('select',{tab});
    await dismiss();
});
$('url').onkeydown=e=>{
    if(e.key==='Enter')$('go').click();
    if(e.key==='Escape'){if(draft)$('close').click();else{$('url').blur();key='';}}
};
$('new').onclick=guard(async()=>{
    draft=true;
    $('media').replaceChildren();$('url').value='';
    await dismiss();focusUrl();
});
$('close').onclick=guard(async()=>{
    if(!draft&&tab)await call('close',{tab});
    draft=false;key='';page='';await dismiss();
});
for(const a of ['back','forward','reload','mute','star'])$(a).onclick=guard(()=>call(a,{tab}));
for(const [id,delta] of [['minus',-1],['reset',0],['plus',1]])$(id).onclick=guard(()=>call('zoom',{tab,delta}));
function find(next=false,reverse=false){
    if(!$('query').value)$('matches').textContent='';
    return call('find',{tab,text:$('query').value,next,reverse});
}
$('find').onclick=guard(async()=>{
    await dismiss();$('search').hidden=false;$('query').focus();$('query').select();
});
$('query').oninput=guard(()=>find());
$('query').onkeydown=e=>{
    if(e.key==='Enter')$(e.shiftKey?'earlier':'later').click();
    if(e.key==='Escape')$('endfind').click();
};
$('earlier').onclick=guard(()=>find(true,true));
$('later').onclick=guard(()=>find(true));
$('endfind').onclick=guard(()=>{$('search').hidden=true;return call('find',{tab,text:''});});
function button(parent,label,handler){
    const b=document.createElement('button');b.textContent=label;b.onclick=guard(handler);parent.append(b);return b;
}
function row(title,subtitle){
    const r=document.createElement('div'),s=document.createElement('span'),sub=document.createElement('small');
    s.textContent=title;sub.textContent=subtitle;s.append(sub);r.append(s);$('rows').append(r);return r;
}
async function fill(name){
    if(!name)return;
    const items=name==='spaces'?await call('spaces'):(await call('library'))[name];
    if(drawer!==name)return;
    const token=JSON.stringify(items);
    if(lastTasks===token)return;
    lastTasks=token;$('rows').replaceChildren();
    if(!items.length){
        const p=document.createElement('p');
        p.textContent=name==='spaces'?'No background tasks. Tasks created with browser_space will appear here.':'No entries yet.';
        $('rows').append(p);
    }
    for(const entry of items){
        if(name==='spaces'){
            const {server,id,paused,tabs,label}=entry;
            const r=row(label,(paused?'Paused':'Running')+' · '+tabs.length+' tabs · '+entry.active+' jobs');
            const control=async(operation,tab)=>{await call('control',{operation,server,id,tab});await fill(name);};
            button(r,paused?'Resume':'Pause',()=>control(paused?'resume':'pause'));
            button(r,'Stop',()=>control('stop'));
            for(const t of tabs)button(row(t.url||'Loading…','Show pauses agent control'),'Show',()=>control('show',t.id));
        }else{
            const r=row(entry.title,entry.url);
            button(r,'Open',async()=>{draft=true;$('url').value=entry.url;$('go').click();});
        }
    }
}
for(const name of ['favorites','history','spaces'])$(name).onclick=guard(async()=>{
    if(drawer===name)return dismiss();
    await call('cover',{value:true});
    $('rows').replaceChildren();drawer=name;lastTasks='';$('drawer').hidden=false;$('search').hidden=true;
    $('spaces').setAttribute('aria-pressed',String(name==='spaces'));
    $('clear').hidden=name!=='history';
    $('heading').textContent=name==='spaces'?'AGENT WORKSPACES':name.toUpperCase();
    await fill(name);
});
$('dismiss').onclick=guard(dismiss);
$('clear').onclick=guard(async()=>{await call('clearHistory');await fill('history');});
setInterval(()=>{if(active&&drawer==='spaces')fill(drawer).catch(()=>message('Agent status unavailable'));},1300);
function shortcut(key){
    if(!active)return;
    if(key?.notice)return message(key.notice);
    if(typeof key==='object'){$('matches').textContent=key.total?key.found+'/'+key.total:'0';return;}
    if(key==='url')focusUrl();else $(key)?.click();
}
window.studio.onBrowserKey?.(shortcut);
document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&drawer==='keys')dismiss().catch(()=>{});
});
document.addEventListener('keydown',e=>{
    if(!active)return;
    if(e.code==='Escape'&&drawer){e.preventDefault();$('dismiss').click();return;}
    if(!e.metaKey||e.altKey||e.ctrlKey)return;
    const key={KeyT:'new',KeyL:'url',KeyW:'close',KeyF:'find',KeyD:'star',KeyR:'reload'}[e.code];
    if(key){e.preventDefault();shortcut(key);}
});

// Credentials are entered only in the trusted application panel. Browser
// content never receives this IPC interface. Saved secrets are never returned.
async function logins(op,data={}){
    const value=await call('logins',{op,tab,...data});
    if(value.error)throw Error(value.error.replaceAll('_',' '));
    return value;
}
function field(parent,id,type,placeholder,max){
    const input=document.createElement('input');
    input.type=type;input.id='web-'+id;input.placeholder=placeholder;
    input.setAttribute('aria-label',placeholder);input.maxLength=max;
    input.autocomplete='off';input.spellcheck=false;parent.append(input);
    return input;
}
function notice(text){
    const el=document.createElement('p');el.textContent=text;$('rows').append(el);
}
async function showLogins(){
    drawer='keys';lastTasks='';
    await call('cover',{value:true});
    $('drawer').hidden=false;$('clear').hidden=true;$('search').hidden=true;
    $('rows').replaceChildren();$('heading').textContent='PASSWORDS';
    const current=tab;
    const {items,form,never,grants,tasks,offer}=await logins('list');
    if(drawer!=='keys'||current!==tab)return;
    const origin=form?new URL(form.login).origin:null;
    const update=async(op,args)=>{await logins(op,args);await showLogins();};
    if(offer){
        const prompt=row(offer.label,'If sign-in succeeded, save for '+offer.origin);
        button(prompt,offer.update?'Update':'Save',()=>update('confirm'));
        button(prompt,'Discard',()=>update('discard'));
        button(prompt,'Never',()=>update('never'));
    }
    function edit(entry){
        $('rows').replaceChildren();
        const target={login:form.login,actionURL:form.action,id:entry?.id,tab:current};
        notice('Only enter a login for '+origin+'. Check this address before filling.');
        const group=row('','');group.firstChild.remove();group.className='login-fields';
        const label=field(group,'alias','text','Account nickname',60);
        const username=field(group,'username','text','Email or username',320);
        const password=field(group,'password','password','Password',2048);
        label.value=entry?.label||'';username.value=entry?.username||'';
        notice('Fill once lets you sign in on the site and decide whether to save afterwards.');
        const actions=row('','');actions.firstChild.remove();
        async function send(op){
            if(!password.value||!label.value.trim()||!username.value.trim())throw Error('Complete all fields');
            const args={...target,label:label.value,username:username.value,password:password.value};
            password.value='';
            await logins(op,args);
            if(op==='try')await dismiss();else await showLogins();
        }
        button(actions,'Fill once',()=>send('try'));
        button(actions,entry?'Update':'Save',()=>send('save'));
        button(actions,'Cancel',showLogins);
        label.focus();
    }
    if(origin){
        const head=row(origin,'Sign-in form · '+new URL(form.login).pathname);
        button(head,'Add login',()=>edit());
        if(!never.includes(origin))button(head,'Never',()=>update('never'));
    }else notice('Open a secure sign-in page to add or fill an account. Only standard HTTPS forms are supported.');
    if(!items.length)notice('No saved logins. Saved entries are encrypted on this Mac.');
    const matches=i=>i.login===form?.login&&i.action===form?.action;
    for(const entry of items.sort((a,b)=>Number(matches(b))-Number(matches(a)))){
        const id=entry.id;
        const line=row(entry.label,entry.origin+' · '+entry.username);
        if(matches(entry)){
            button(line,'Fill',async()=>{
                await logins('fill',{id,tab:current,login:form.login,actionURL:form.action});
                await dismiss();
            });
            button(line,'Edit',()=>edit(entry));
        }
        if(entry.delegable)button(line,'Agent access',()=>{
            $('rows').replaceChildren();
            notice(entry.label+' · '+entry.origin);
            notice('Choose a running task. Fill does not submit. Sign in allows a single form submission per use in a private view. The task receives only a nickname and status.');
            if(!tasks.length)notice('No running agent tasks. Create a browser_space first.');
            for(const task of tasks.filter(t=>!t.paused)){
                const r=row(task.label,task.id.slice(0,8));
                const permission=document.createElement('select');
                permission.add(new Option('Fill only','fill'));permission.add(new Option('Sign in','signIn'));
                const duration=document.createElement('select');
                duration.add(new Option('Once','once'));duration.add(new Option('Until task ends','task'));
                r.append(permission,duration);
                button(r,'Allow',()=>update('allow',{id,space:task.id,permission:permission.value,once:duration.value==='once'}));
            }
            button($('rows'),'Back',showLogins);
        });
        button(line,'Delete',()=>{
            line.replaceChildren();
            const text=document.createElement('span');text.textContent='Delete '+entry.label+' and revoke grants?';
            line.append(text);
            button(line,'Delete login',()=>update('delete',{id}));
            button(line,'Cancel',showLogins);
        });
        for(const g of grants.filter(g=>g.account===id)){
            const r=row(g.task,[g.permission==='fill'?'Fill':'Sign in',g.once?'once':'until task ends',g.state||'Ready'].join(' · '));
            if(g.state)button(r,'Show',()=>logins('show',{id:g.id}));
            button(r,'Revoke',()=>update('revoke',{id:g.id}));
        }
    }
    for(const value of never)button(row(value,'Suggestions disabled'),'Enable',()=>update('resetNever',{origin:value}));
}
$('keys').onclick=guard(showLogins);

async function gallery(owner){
    const {rows,origin}=await call('gallery',{tab:owner});
    if(tab!==owner||drawer!=='media')return;
    await panel('media','GALLERY');
    if(!rows.length){row('No direct files','Load more items or try Media for streams.');return;}
    const tools=row('Loaded items · '+rows.length,'Choose files in page order');
    const fields=[];
    const sync=()=>{
        const count=fields.filter(f=>f.box.checked).length;
        save.textContent='↓ Save '+count;save.disabled=!count;
        all.textContent=count===fields.length?'Clear':'Select all';
    };
    const all=button(tools,'Select all',async()=>{
        const value=!fields.every(f=>f.box.checked);
        for(const f of fields)f.box.checked=value;
        sync();
    });
    const auth=document.createElement('input');
    auth.type='checkbox';auth.setAttribute('aria-label','Use sign-in for this selection');
    const save=button(tools,'Save',async()=>{
        if(owner!==tab)return;
        save.disabled=true;
        try{
            const refs=fields.filter(f=>f.box.checked).map(f=>f.select.value);
            await call('gallery-save',{tab:owner,refs,auth:auth.checked});
            $('jobs').click();
        }finally{sync();}
    });
    if(rows.some(r=>r.choices.some(c=>c.same))){
        row('Use sign-in once · '+origin,'Only for this site. External files stay anonymous.').prepend(auth);
    }
    for(const entry of rows){
        const r=row('#'+entry.index+' · '+(entry.caption||entry.kind),'');
        r.title=entry.caption||entry.kind;
        const box=document.createElement('input'),select=document.createElement('select');
        box.type='checkbox';box.setAttribute('aria-label','Select item '+entry.index);
        select.setAttribute('aria-label','Quality for item '+entry.index);
        select.style.maxWidth='48%';
        for(const c of entry.choices)select.add(new Option(c.label,c.id));
        const update=()=>{
            const option=entry.choices[select.selectedIndex];
            r.querySelector('small').textContent=option.host+(option.same?'':' · No cookies');
        };
        r.prepend(box);r.append(select);
        box.onchange=sync;select.onchange=update;update();
        fields.push({box,select});
    }
    sync();
}

function hud(current){
    $('hud').hidden=!current;
    if(!current)return;
    const run=['paused','recording'].includes(current.phase);
    $('clock').textContent=(current.phase==='recording'?'● REC':current.phase.toUpperCase())+' '+(current.remaining||Math.floor(current.elapsed/60)+':'+String(current.elapsed%60).padStart(2,'0'));
    $('level').value=current.levels?.[0]||0;
    $('mic').hidden=current.levels?.[1]==null;$('mic').value=current.levels?.[1]||0;
    $('hold').disabled=$('mark').disabled=!run;
    $('hold').textContent=current.phase==='paused'?'Resume':'Pause';
    $('mark').textContent='+ Mark '+(current.markers?.length||0);
}
$('hold').onclick=guard(()=>call(job.phase==='paused'?'resumeRecord':'pauseRecord',{jobId:job.id}));
$('mark').onclick=guard(()=>call('mark',{jobId:job.id,label:'Marker '+(job.markers.length+1)}));
function takeField(title,hint,type,value,choices){
    const r=row(title,hint),control=document.createElement(choices?'select':'input');
    control.className='take-input';control.setAttribute('aria-label',title);
    if(choices)for(const [v,label] of choices)control.add(new Option(label,v));
    else control.type=type;
    if(type==='checkbox')control.checked=value;else control.value=value;
    r.append(control);return control;
}
function rectangle(text){
    if(!text.trim())return undefined;
    const values=text.trim().split(/[ ,]+/).map(x=>Number(x)/100);
    if(values.length!==4||values.some(n=>!Number.isFinite(n)))throw Error('Use four percentages');
    return values;
}
async function configureTake(){
    const owner=tab;
    await panel('capture','SCREENCAST');
    const node=(parent,tag,cls,text='')=>{
        const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el;
    };
    const box=node($('rows'),'section','rec-box');
    const top=node(box,'section','rec-top');
    const modes=node(top,'nav','rec-modes');
    const tools=node(top,'section','rec-tools');
    const status=node(box,'section','rec-status');
    const hint=node(status,'output','rec-hint');
    const settings=button(status,'Open Settings',()=>call('screenSettings'));
    const retry=button(status,'Refresh',()=>load(mode));
    const grid=node(box,'section','rec-grid');
    const stage=node(box,'section','rec-stage');
    const cropBar=node(box,'section','rec-status');
    cropBar.hidden=true;
    const caption=node(cropBar,'output','rec-hint','Drag on preview to crop');
    const reset=button(cropBar,'Full frame',()=>{crop.value='';redraw();});
    const options=node(box,'details','rec-options');
    node(options,'summary','','Options');
    let mode='tab',selected,seq=0,saving=false;
    const tabs=['Tab','Window','Screen'].map(label=>button(modes,label,()=>load(label.toLowerCase())));
    const image=document.createElement('canvas');image.className='take-preview';image.setAttribute('aria-label','Capture preview');image.hidden=true;
    let bitmap;
    stage.append(image);
    const quality=takeField('Maximum','Actual resolution depends on source size.',null,'1080p30',[['720p30','720p30'],['1080p30','1080p30'],['1080p60','1080p60 · Test'],['2160p30','4K30 · Test']]);
    const audio=takeField('Source audio','Capture sound from this tab only.','checkbox',true);
    const mic=takeField('Microphone','Separate microphone track.','checkbox',false);
    const pointer=takeField('Cursor & clicks','Highlight the pointer in the recording only.','checkbox',false);
    const monitor=takeField('Listen locally','Play tab audio through your speakers.','checkbox',false);
    const duration=takeField('Time limit','Seconds · 1–3600','number','600');
    const countdown=takeField('Countdown','Seconds · 0–10','number','3');
    const crop=takeField('Area','Left, top, width, height in % · blank for full frame','text','');
    crop.placeholder='0 0 100 100';
    const masks=takeField('Privacy masks','Source % · separate rectangles with /','text','');
    masks.placeholder='0 0 30 10 / 80 90 20 10';
    for(const input of [audio,mic]){
        const label=node(tools,'label','rec-switch');
        const old=input.parentElement;
        label.append(input,document.createTextNode(input===mic?'Mic':'Tab audio'));
        old.remove();
    }
    for(const input of [pointer,quality,duration,countdown,monitor,crop,masks])options.append(input.parentElement);
    const summary=options.querySelector('summary');
    function describe(){summary.textContent='Options · '+quality.value+' · '+duration.value+'s · '+countdown.value+'s delay';}
    options.oninput=describe;describe();
    const start=button(top,'● Record',async()=>{
        if(saving||!selected)return;
        saving=true;start.disabled=true;options.inert=true;tools.inert=true;grid.inert=true;modes.inert=true;retry.disabled=true;
        try{
            if(tab!==owner)throw Error('TAB_CHANGED');
            await call('record',{tab:owner,sourceId:selected.id,quality:quality.value,seconds:Number(duration.value),countdown:Number(countdown.value),
                pointer:pointer.checked,audio:audio.checked,systemAudio:!!selected.id&&audio.checked,microphone:mic.checked,monitor:monitor.checked,
                crop:rectangle(crop.value),masks:masks.value.split('/').filter(s=>s.trim()).map(rectangle)});
            await dismiss();
        }catch(e){failure(e);}
        finally{
            saving=false;start.disabled=!selected;options.inert=tools.inert=grid.inert=modes.inert=retry.disabled=false;
        }
    });
    start.className='take-live';start.title='Stop with ⌘⇧.';
    function failure(e){
        const code=e.message.split('Error: ').at(-1);
        settings.hidden=!code.includes('MAC_SCREEN_PERMISSION_REQUIRED');
        retry.hidden=false;
        hint.textContent=!settings.hidden?'Allow Screen Recording for TONFELD in System Settings, then reopen this Preview.':({
            FOCUS_BROWSER:'Click this window to activate TONFELD, then refresh.',
            NO_MAC_SOURCES:'No sources found. Open the window you want, then refresh.',
            PRIVATE_PAGE:'Recording is unavailable on private pages. Switch tabs.',
            SELECT_SOURCE_AGAIN:'Selection expired. Refresh and choose again.',
            MIC_PERMISSION_REQUIRED:'Allow Microphone in System Settings or turn Mic off.',
            MAC_SOURCE_FAILED:'Could not load Mac sources. Refresh to try again.',
            NOT_STARTED:'Recording cancelled.',
            TAB_CHANGED:'Tab changed. Close this panel and select Rec again.'
        }[code]||'Recording unavailable · '+code);
        if(['SELECT_SOURCE_AGAIN','TAB_CHANGED'].includes(code))selected=null;
    }
    function redraw(){
        if(!bitmap)return;
        const ctx=image.getContext('2d'),w=image.width,h=image.height;
        ctx.drawImage(bitmap,0,0);
        const area=rectangle(crop.value)||[0,0,1,1];
        for(const m of masks.value.split('/').filter(s=>s.trim()).map(rectangle)){
            ctx.fillStyle='#050505';ctx.fillRect(m[0]*w,m[1]*h,m[2]*w,m[3]*h);
        }
        caption.textContent=crop.value?'Area · '+area.slice(2).map(v=>Math.round(v*100)+'%').join(' × '):'Drag on preview to crop';
        reset.disabled=!crop.value;
        if(crop.value){
            ctx.fillStyle='rgba(0,0,0,.52)';
            ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(area[0]*w,area[1]*h,area[2]*w,area[3]*h);ctx.fill('evenodd');
        }
        ctx.strokeStyle='#8effc0';ctx.lineWidth=3;ctx.strokeRect(area[0]*w,area[1]*h,area[2]*w,area[3]*h);
    }
    crop.oninput=masks.oninput=()=>{try{redraw();}catch{}};
    let drag;
    const coords=e=>{
        const r=image.getBoundingClientRect();
        const unit=v=>Math.min(1000,Math.max(0,Math.round(v*1000)));
        return [unit((e.clientX-r.left)/r.width),unit((e.clientY-r.top)/r.height)];
    };
    image.onpointerdown=e=>{
        if(saving||e.button!==0||!e.isPrimary)return;
        image.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,from:coords(e),old:crop.value};
        start.disabled=true;
    };
    image.onpointermove=e=>{
        if(!drag||drag.id!==e.pointerId)return;
        const [x,y]=coords(e),[a,b]=drag.from;
        const w=Math.abs(x-a),h=Math.abs(y-b);
        crop.value=w<50||h<50?drag.old:[Math.min(x,a),Math.min(y,b),w,h].map(v=>v/10).join(' ');
        redraw();
    };
    image.onpointerup=e=>{
        if(drag?.id!==e.pointerId)return;
        image.onpointermove(e);drag=null;start.disabled=!selected||saving;
    };
    image.onlostpointercapture=()=>{
        if(!drag)return;
        crop.value=drag.old;drag=null;redraw();start.disabled=!selected||saving;
    };
    async function paint(source,canvas,n){
        if(!source.preview)return;
        const bytes=Uint8Array.from(atob(source.preview.split(',')[1]),c=>c.charCodeAt(0));
        const pic=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
        if(n!==seq||!box.isConnected||(canvas===image&&selected!==source)){pic.close();return;}
        canvas.width=pic.width;canvas.height=pic.height;
        if(canvas===image){bitmap?.close();bitmap=pic;redraw();image.hidden=cropBar.hidden=false;}
        else{canvas.getContext('2d').drawImage(pic,0,0);pic.close();}
    }
    async function choose(source,n,tile){
        if(n!==seq||saving)return;
        selected=source;crop.value=masks.value='';drag=null;image.hidden=cropBar.hidden=true;bitmap?.close();bitmap=null;
        for(const item of grid.children)item.setAttribute('aria-pressed',String(item===tile));
        start.disabled=false;
        hint.textContent=(source.name||'This tab')+' · Stop with ⌘⇧.';
        try{await paint(source,image,n);}catch{if(selected===source)hint.textContent='No preview · '+source.name;}
    }
    async function load(next){
        if(saving)return;
        const n=++seq,isTab=next==='tab';
        if(next!==mode){audio.checked=isTab;monitor.checked=false;}
        mode=next;
        tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent.toLowerCase()===mode)));
        audio.nextSibling.textContent=isTab?'Tab audio':'System audio';
        audio.parentNode.title=isTab?'This tab only':'May include other apps';
        monitor.parentNode.hidden=!isTab;
        selected=null;start.disabled=true;grid.replaceChildren();image.hidden=cropBar.hidden=settings.hidden=true;
        bitmap?.close();bitmap=null;retry.hidden=isTab;
        hint.textContent='Loading '+(isTab?'tab…':mode+'s…');
        try{
            const sources=await call('captureSources',{tab:owner,mode});
            if(n!==seq||!box.isConnected||drawer!=='capture')return;
            if(!sources.length)throw Error('NO_MAC_SOURCES');
            if(isTab)return choose(sources[0],n);
            hint.textContent='Select a '+mode+' below to enable Record.';
            for(const source of sources){
                const tile=button(grid,'',()=>choose(source,n,tile));
                tile.title=source.name;
                const canvas=node(tile,'canvas','');
                node(tile,'b','',source.name||mode);
                paint(source,canvas,n).catch(()=>{canvas.hidden=true;});
            }
        }catch(e){if(n===seq&&box.isConnected)failure(e);}
    }
    await load('tab');
}
async function takes(){
    await panel('takes','RECORDINGS');
    const entries=await call('takeLibrary'),pending=await call('pendingTakes');
    if(drawer!=='takes')return;
    button(row('WAV recordings','Copy an existing recording into this catalogue.'),'Add WAV',async()=>{if(await call('importWav'))await takes();});
    for(const item of pending)button(row('Interrupted recording',(item.bytes/1048576).toFixed(1)+' MB'),'Recover',async()=>{
        await call('recoverTake',{jobId:item.id});await takes();
    });
    for(const item of entries){
        const r=row(new Date(item.date).toLocaleString(),item.kind.toUpperCase()+' · '+Math.round(item.duration)+'s · '+item.markers+' markers');
        if(item.kind==='record'){
            const mp4=button(r,'MP4',async()=>{
                mp4.textContent='Cancel MP4';
                try{
                    const saved=await call('exportMP4',{jobId:item.id});
                    if(saved)message('MP4 saved');
                }finally{mp4.textContent='MP4';}
            });
            mp4.title='Save MP4 next to this recording';
        }
        if(item.kind==='record')button(r,'STUDIO',async()=>{await call('review-download',{jobId:item.id});await enter(false);});
        button(r,'Finder',()=>call('show',{jobId:item.id}));
    }
}
$('takes').onclick=guard(takes);
