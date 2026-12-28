let leaving=false;
const $=id=>document.getElementById('web-'+id);
const call=(action,args={})=>window.studio.command('browser',{action,...args});
let draft=false,drawer='',lastTasks='',active=false,tab,job,key='',page='',busy=false,until=0;
function message(text){$('status').textContent=text;until=Date.now()+3200;}
function guard(fn){return async event=>{try{await fn(event);await update();}catch(e){await report(e);}};}
let ready,scanId=0,native;
let episodeURL,linkJob,historyRequest=0,historyNote='',lastState;
async function scan(){
    const current=tab,id=++scanId,currentPage=page;
    $('media').replaceChildren();$('save').disabled=true;
    if(!current||draft)return;
    const {items}=await call('snapshot',{tab});
    if(id!==scanId||current!==tab||currentPage!==page||draft||leaving)return false;
    episodeURL=items.some(i=>i.id==='episode-audio')?lastState?.tabs.find(x=>x.id===tab)?.url:null;
    for(const i of items.filter(i=>i.kind==='media'))$('media').add(new Option(i.label,i.id));
    if(!$('media').length)$('media').add(new Option('No direct media',''));
    $('save').disabled=!$('media').value;
    return true;
}
async function update(){ if (leaving) return;
    if(!active||busy)return;
    busy=true;
    try{
        const s=await call('status');if(s.notice)message(s.notice);
        if(tab!==s.selected&&['keys','media','capture'].includes(drawer))await dismiss();
        tab=s.selected;
        $('home').hidden=!!tab&&!draft;
        $('url').placeholder='Search '+(s.searchProvider||'DuckDuckGo')+' or enter an address';
        const t=s.tabs.find(x=>x.id===tab);
        $('resume').hidden=!s.previous;
        $('resume').textContent='Previous session · '+s.previous;
        $('tablist').textContent=(s.tabs.length||'')+' ▾';
        const next=JSON.stringify([tab,s.tabs]);
        if(next!==key){
            key=next;$('tabs').replaceChildren();
            for(const x of s.tabs){
                const b=document.createElement('button');
                b.textContent=(x.muted?'⊘ ':x.audible?'♫ ':'')+(x.title||'Loading…');
                b.title=(x.muted?'Muted · ':x.audible?'Playing audio · ':'')+x.title+'\n'+x.url;
                b.oncontextmenu=guard(e=>{e.preventDefault();return call('tabMenu',{tab:x.id})});
                b.onauxclick=guard(e=>{if(e.button===1)return tabAction('close',x.id)});
                b.setAttribute('aria-pressed',String(x.id===tab));
                b.onclick=guard(async()=>{draft=false;await dismiss();await call('select',{tab:x.id});key='';});$('tabs').append(b);
            }
            revealTabs();
            if(!draft&&document.activeElement!==$('url'))$('url').value=t?.url||'';
            for(const a of ['back','forward','reload','close','scan'])$(a).disabled=!tab;
        }
        for(const name of ['star','mute','minus','plus','reset','find','scan','back','forward','reload','record'])$(name).disabled=!t||draft;
        $('close').disabled=!draft&&!t;
        $('star').textContent=t?.star?'★':'☆';
        $('star').setAttribute('aria-pressed',String(!!t?.star));
        $('mute').textContent=t?.muted?'Unmute':'Mute';
        $('reset').textContent=(t?.zoom||100)+'%';
        job=s.jobs.find(j=>!['failed','complete','cancelled'].includes(j.phase))||s.jobs.findLast(j=>(linkJob&&j.id===linkJob.id&&linkJob.tab===tab&&linkJob.doc===t?.documentId)||j.tab===tab&&j.documentId===t?.documentId);
        native=s.downloads.files.find(f=>f.tab===tab&&f.documentId===t?.documentId&&f.started>(job?.started||0));
        if(native&&(!job||['complete','failed','cancelled'].includes(job.phase)))job=null;
        else native=null;
        const dest=job?.result?.file;
        const folder=native?.parent||dest?.split('/').at(-2)||s.downloads.folder.split('/').pop();
        const saved=dest||native?.phase==='complete';
        const locationLabel=saved?'Saved · '+folder+' / '+(native?.name||job.result.name):'Save to · '+folder;
        $('status').title=dest||native?.parent&&folder+' / '+native.name||s.downloads.folder;
        $('show').title=saved?'Show in Finder · '+$('status').title:'Show a completed download';
        const count=s.downloads.files.filter(f=>['starting','paused','downloading'].includes(f.phase)).length+
            s.jobs.filter(j=>j.kind!=='record'&&!['failed','cancelled','complete'].includes(j.phase)).length;
        $('jobs').textContent=count?'Queue · '+count:'Queue';
        lastState=s;
        if(drawer==='jobs')renderJobs(s.jobs,s.downloads);
        const running=job && !['failed','complete','cancelled'].includes(job.phase);
        const recording=running&&job.kind==='record'?job:null;
        hud(recording);recordingStatus(s,recording);
        $('record').disabled=running?job.kind!=='record'||job.phase==='finalizing':!tab||draft||t?.private;
        $('keys').textContent=t?.login==='save'?'Save login?':t?.login==='fill'?'Fill login':'Passwords';
        $('keys').classList.toggle('suggest',!!t?.login);

        $('record').textContent=running&&job.kind==='record'?'■ Stop':'● Rec';
        $('record').classList.toggle('live',!!running&&job.kind==='record');
        $('cancel').disabled=!running||!!recording;$('show').disabled=!saved;
        const waitForPage=t?.loading&&!t.mediaReady;
        $('save').disabled=!!draft||waitForPage||job?.kind==='record'&&running||!$('media').value;
        const failure={NO_WINDOW_FRAME:'No video. Show window and retry.',VIDEO_INPUT_STALLED:'Video stopped. Check window.',VIDEO_OUTPUT_STALLED:'Video encoding failed. Retry.'}[job?.error];
        if(saved)$('status').textContent=locationLabel;
        else if(native)$('status').textContent=native.phase+' · '+native.name;
        else if(failure||job?.error)$('status').textContent=failure||'Failed · '+(errors[job.error]||job.error);
        else if(Date.now()>until)$('status').textContent=s.saveError?'Could not save tabs':job?job.error||[job.kind,job.phase,job.total?Math.floor(100*job.bytes/job.total)+'%':job.result?.duplicate?'Already saved':job.elapsed?job.elapsed+'s':'',(job.bytes/1048576).toFixed(1)+' MB'].join(' '):locationLabel;
        const k=tab+' '+t?.url+' '+t?.documentId;
        if(!t)$('search').hidden=true;
        if(waitForPage){page='';$('save').disabled=true;}
        if(drawer==='media'&&k!==page)await dismiss();
        // Never hold the panel polling lock while waiting for a page renderer.
        const exportChanged=!drawer&&t?.exportReady&&t.exportReady!==ready;
        if(!draft&&t&&!waitForPage&&(exportChanged||k!==page)){
            page=k;
            if(exportChanged)ready=t.exportReady;
            scan().then(applied=>{
                if(!applied)return;
                if(exportChanged)message('Suno export ready · choose a format and save');
                const id=scanId;
                setTimeout(()=>{
                    if(active&&!drawer&&!draft&&id===scanId&&page===k&&!$('media').value)
                        scan().catch(()=>{});
                },2200);
            }).catch(()=>{}); // Manual Media scan still reports failures.
        }else if(!t||waitForPage||draft){
            ++scanId;page='';
        }
    }finally{busy=false;}
}
async function panel(name,title){
    await call('cover',{value:true});
    drawer=name;lastTasks='';$('rows').replaceChildren();$('drawer').hidden=false;
    $('clear').hidden=true;$('search').hidden=true;$('heading').textContent=title;
}
let savedDownloads=[];
function openMaterial(row,jobId,name,version){
    const variant=()=>version?.value||version||'original';
    if(!/\.(mp3|wav|flac|m4a|aac|ogg|opus|aiff?|mp4|m4v|mov|mkv|webm|avi|ts|mts|m2ts|wma|mka|ac3|mpg|mpeg|flv|wmv|ogv|3gp|vob|gif)$/i.test(name))return;
    const add=to=>{
        const item=button(row,to.toUpperCase(),async()=>{
            if(item.disabled)return;
            item.disabled=true;
            try{
                message('Checking file…');
                const reply=await call('handoff',{jobId,to,variant:variant()});
                message(reply.requested?'Sent to PLAYER':reply.duplicate?'Review reopened':'Opened in '+to.toUpperCase());
            }finally{item.disabled=false;}
        });
        item.title='Open in '+to.toUpperCase();
    };
    add('player');
    if(/\.(mp4|mov|webm|mkv)$/i.test(name))add('studio');
}
function fileSize(bytes){
    if(!Number.isFinite(bytes)||bytes<0)return 'Unknown size';
    if(bytes<1024)return bytes+' B';
    if(bytes<1048576)return (bytes/1024).toFixed(1)+' KB';
    return (bytes/1048576).toFixed(2)+' MB';
}
function progress(r,bytes,total){
    if(!(total>0))return;
    const bar=document.createElement('progress');
    bar.max=total;bar.value=bytes;bar.title=Math.floor(bytes*100/total)+'%';
    r.insertBefore(bar,r.children[1]||null);
}
function downloadControls(q,jobs){
    const folder=row('Save downloads to',q.folder.split('/').slice(-2).join('/')||'/');
    folder.title=q.folder;
    const choose=async reset=>{
        if(await call('chooseFolder',{reset}))$('jobs').click();
    };
    button(folder,'Choose…',()=>choose(false));
    if(q.custom)button(folder,'Default',()=>choose(true));
    const waiting=jobs.filter(j=>j.phase==='queued').length;
    const group=row('Media queue · '+waiting+' waiting',q.held?'New transfers are on hold':'Pause after the current file');
    button(group,q.held?'Resume queue':'Pause queue',()=>call('holdQueue',{value:!q.held}));
    if(waiting)button(group,'Cancel waiting',()=>call('cancelWaiting'));
}
function nativeRows(items){
    for(const f of items){
        const r=row(f.name,'File · '+f.phase+' · '+fileSize(f.bytes)+(f.parent?' · '+f.parent:''));
        const act=op=>call('nativeFile',{op,id:f.id});
        if(['starting','downloading','paused'].includes(f.phase)){
            progress(r,f.bytes,f.total);
            if(f.phase!=='starting')button(r,f.phase==='paused'?'Resume':'Pause',()=>act(f.phase==='paused'?'resume':'pause'));
            button(r,'Cancel',()=>act('cancel'));
        }else if(f.phase==='complete'){
            if(f.canOpen)openMaterial(r,f.id,f.name,'native');
            button(r,'Finder',()=>act('show'));
        }
    }
}
function renderJobs(jobs,q){
    const files=new Set(jobs.map(j=>j.result?.file).filter(Boolean));
    const recent=new Set(jobs.map(j=>j.id));
    const replaced=new Set(jobs.filter(j=>j.result||j.recoverable).map(j=>j.replaces).filter(Boolean));
    jobs=[...savedDownloads.filter(j=>!recent.has(j.id)&&!files.has(j.result?.file)),...jobs].filter(j=>!replaced.has(j.id));
    // Ignore recording meters and elapsed ticks that aren't drawn in Downloads.
    const token=JSON.stringify([jobs.map(({id,phase,bytes,total,error,result})=>
        [id,phase,bytes,total,error,result?.name,result?.file]),q,historyNote]);
    if(lastTasks===token)return;
    lastTasks=token;$('rows').replaceChildren();
    downloadControls(q,jobs);nativeRows(q.files.filter(f=>f.phase!=='complete'));
    if(historyNote)row(historyNote,'');
    if(!historyNote&&!jobs.length&&!q.files.length)row('No downloads yet','Use Media or hover over a file');
    for(const j of jobs.slice().reverse()){
        if(j.phase==='interrupted'||j.recoverable){
            row('Interrupted · '+fileSize(j.bytes),'Select the same file again to resume if unchanged');
            continue;
        }
        const pub=j.result?.publication;
        const frame=j.result?.tracks?.find(t=>t.width&&t.height);
        const size=frame?' · Saved '+frame.width+'×'+frame.height:'';
        const kind=/\.(jpe?g|png|gif|webp|avif)$/i.test(j.result?.name)?'Image · ':
            /\.(mp3|m4a|wav|flac|ogg)$/i.test(j.result?.name)?'Audio · ':'';
        const r=row(kind+(j.pick?'#'+j.pick.index+' · '+j.pick.label+' · ':'')+(pub?pub.site+' · '+pub.id+' · ':'')+(j.result?.name||j.kind),(errors[j.error]||j.error|| (j.result?.duplicate?'Already saved':j.resumed&&j.phase==='complete'?'Resumed':j.date?new Date(j.date).toLocaleString():j.phase))+size+' · '+fileSize(j.bytes)+(j.total?' / '+fileSize(j.total):''));
        if(!j.result)progress(r,j.bytes,j.total);
        if(j.result){
            openMaterial(r,j.id,j.result.name);
            button(r,'Finder',()=>call('show',{jobId:j.id}));
        }
        else if(j.kind!=='record'&&!['failed','cancelled'].includes(j.phase))button(r,'Cancel',()=>call('cancel',{jobId:j.id}));
    }
    nativeRows(q.files.filter(f=>f.phase==='complete'));
}
$('jobs').onclick=guard(async()=>{
    const request=++historyRequest;
    savedDownloads=[];
    historyNote='Loading download history…';
    $('status').textContent='Opening Downloads…';
    await panel('jobs','DOWNLOADS');
    if(request!==historyRequest||drawer!=='jobs')return;
    if(lastState)renderJobs(lastState.jobs,lastState.downloads);
    else row(historyNote,'');
    let timer;
    try{
        const history=await Promise.race([call('downloadHistory'),new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error('HISTORY_TIMEOUT')),1800);
        })]);
        if(request!==historyRequest||drawer!=='jobs')return;
        if(!Array.isArray(history))throw Error('INVALID_HISTORY');
        savedDownloads=history;historyNote='';
    }catch{
        if(request!==historyRequest||drawer!=='jobs')return;
        historyNote='History unavailable · Reopen Downloads to retry';
    }finally{clearTimeout(timer);}
    if(lastState)renderJobs(lastState.jobs,lastState.downloads);
    else{$('rows').replaceChildren();row(historyNote||'Waiting for download status…','');}
});
async function saveMedia(ref,owner){
    if(!ref||owner!==tab)return;
    if(ref==='episode-audio'){
        if(!episodeURL||episodeURL!==$('url').value.trim())throw Error('SCAN_AGAIN');
        return saveLink();
    }
    const result=await call('download',{tab,ref});
    if(result.variants)return choices(result.variants,owner);
    if(drawer)await dismiss();
    if(ref==='ig-all'&&result.jobs?.length){
        $('jobs').click();
        return;
    }
    message('Added to downloads');
}
async function choices(items,owner){
    await panel('media','MEDIA');
    if(/^https:\/\/suno\.com\//.test($('url').value)&&!items.some(i=>i.label.startsWith('Suno export · '))){
        row('Suno · Download','Use Download in the song menu, then select the exported audio here.');
    }
    if(!items.some(x=>x.label.endsWith(' · Remux')))button(row('Gallery · Original quality','Select files, quality and sign-in'),'Select…',()=>gallery(owner));
    if(!items.length)row('No available files','Play the video and check again. Protected streams are unavailable.');
    for(const item of items){
        const r=row(item.label,item.id==='publication'?'Public post':'');
        button(r,item.id==='episode-audio'?'Audio…':'↓ Download',()=>saveMedia(item.id,owner));
        if(item.id==='publication'&&/YouTube|TikTok/.test(item.label)){
            const lang=document.createElement('select');
            for(const l of ['en','fr','uk','ru'])lang.add(new Option(l,l));
            r.append(lang);button(r,'Captions',async()=>{await call('subtitles',{tab:owner,language:lang.value});await dismiss();});
        }
    }
}
$('link').onclick=guard(saveLink);
async function saveLink(){
    const url=$('url').value.trim();
    const owner={tab,doc:lastState?.tabs.find(x=>x.id===tab)?.documentId};
    const choice=await call('save-link',{url});
    if(choice?.episode){
        await panel('podcast','PODCAST');
        const r=row((choice.provider==='Podcast.ru'?'Podcast.ru':'YouTube Music')+' · '+choice.episode,'Single episode · Audio only');
        let busy=false;
        for(const format of choice.formats)button(r,'↓ '+format.toUpperCase(),async()=>{
            if(busy)return;
            busy=true;
            try{
                linkJob={...owner,id:(await call('save-link',{url,format})).jobId};
                if(drawer==='podcast')$('jobs').click();
            }catch(e){busy=false;throw e;}
        });
        return;
    }
    linkJob={...owner,id:choice?.jobId};
    message('Checking public post…');
    $('jobs').click();
}
$('scan').onclick=guard(async()=>{
    if(!await scan())return;
    await choices(Array.from($('media').options).filter(o=>o.value).map(o=>({id:o.value,label:o.text})),tab);
});
$('save').onclick=guard(()=>saveMedia($('media').value,tab));
$('record').onclick=guard(()=>$('record').classList.contains('live')?call('stop',{jobId:job.id}):configureTake());
for(const a of ['cancel','show'])$(a).onclick=guard(()=>a==='show'&&native?call('nativeFile',{op:'show',id:native.id}):call(a,{jobId:job.id}));
// Keep capture, export and visible controls responsive. Back off hidden idle panels.
let pollTimer;
window.studio.onClosing(()=>{leaving=true;clearTimeout(pollTimer);});
function schedulePoll(){
    clearTimeout(pollTimer);if(leaving)return;
    const live=job&&!['complete','failed','cancelled'].includes(job.phase);
    const delay=document.hidden&&!live&&!exportButton?3000:500;
    pollTimer=setTimeout(()=>update().catch(()=>{}).finally(schedulePoll),delay);
}
document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)update().catch(()=>{});
    schedulePoll();
});
setTimeout(schedulePoll,0);

function focusUrl(){
    window.focus();
    $('url').focus();$('url').select();
}
async function dismiss(){
    historyRequest++;
    hideMatches();closeSecondary();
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
    if(show){
        focusUrl();
        await sites(0);
        const failed=await call('restore');
        recoveryCount().catch(()=>{});
        const state=await call('status');
        if(!$('url').value)$('url').value=state.tabs.find(t=>t.id===state.selected)?.url||'';
        if(failed)message('Could not restore '+failed+' tab(s)');
        key='';
    }
}
window.studio.onBrowser?.(show=>guard(()=>enter(show))());
$('go').onclick=guard(async()=>{
    const url=$('url').value.trim();if(!url)return;
    $('url').blur();
    const existing=draft?undefined:tab;until=0;
    await dismiss();
    const result=await call('navigate',{tab:existing,url});
    draft=false;page='';key='';
    tab=result.tab;await call('select',{tab});
    await dismiss();
});
// Home data is local to the desktop profile. No remote thumbnails or lookups.
let bank=0,gridRequest=0,recentRequest=0,matches=[],cursor=-1,typed='';
const addressBox=$('url'),suggest=$('suggest');
function element(tag,text){
    const node=document.createElement(tag);node.textContent=text;return node;
}
function resetAdd(){
    $('addform').hidden=true;$('addform').reset();$('siteerror').textContent='';
}
async function sites(next=0,edit={}){
    const seq=++gridRequest;
    bank=next;resetAdd();$('grid').replaceChildren();
    $('bank').textContent=bank?'02':'01';
    $('more').setAttribute('aria-expanded',String(!!bank));
    const list=await call('sites',{bank,...edit});
    if(seq!==gridRequest)return;
    $('addsite').hidden=list.length>=8;
    const rows=list.length<=2?1:list.length<=6?2:3;
    let i=0;
    for(let n=0;n<rows&&i<list.length;n++){
        const row=element('div','');$('grid').append(row);
        const count=Math.ceil((list.length-i)/(rows-n));
        for(let j=0;j<count;j++){
            const item=list[i++],box=element('article',''),open=element('button',''),remove=element('button','×');
            const host=new URL(item.url).hostname.replace(/^www\./,'');
            open.className='site';open.title=item.url;
            open.append(element('span',Array.from(host)[0].toUpperCase()),element('b',item.title),element('small',host));
            open.onclick=()=>{addressBox.value=item.url;$('go').click();};
            remove.className='remove';remove.title='Remove '+item.title;remove.setAttribute('aria-label',remove.title);
            remove.onclick=guard(async()=>{const group=bank;await call('sites',{bank:group,remove:true,url:item.url});if(group===bank)await sites(group);});
            const refresh=element('button','↻');
            refresh.className='cover-refresh';refresh.title='Refresh preview';
            refresh.setAttribute('aria-label','Refresh preview for '+item.title);
            async function preview(force){
                refresh.disabled=true;
                try{
                    const src=await call('siteCover',{bank:next,url:item.url,refresh:force});
                    if(seq!==gridRequest||!open.isConnected)return;
                    if(!src){if(force)refresh.title='Preview unavailable · Retry';return;}
                    const img=document.createElement('img');img.alt='';img.src=src;
                    await img.decode();
                    if(seq!==gridRequest||!open.isConnected)return;
                    open.querySelector('img')?.remove();open.prepend(img);
                    open.classList.add('covered');refresh.title='Refresh preview';
                }catch{refresh.title='Preview unavailable · Retry';}
                finally{refresh.disabled=false;}
            }
            refresh.onclick=()=>preview(true);
            box.append(open,refresh,remove);row.append(box);
            preview(false);
        }
    }
}
$('more').onclick=guard(()=>sites(1-bank));
$('addsite').onclick=()=>{
    if(!$('addform').hidden)return resetAdd();
    $('addform').hidden=false;$('siteurl').focus();
};
$('canceladd').onclick=resetAdd;
$('addform').onsubmit=async e=>{
    e.preventDefault();
    const group=bank;
    try{
        await call('sites',{bank:group,url:$('siteurl').value,title:$('sitename').value});
        if(group===bank)await sites(group);
    }catch(error){$('siteerror').textContent=/SITE_EXISTS/.test(error.message)?'Already added':'Check the HTTPS address or try again';}
};
function closeSecondary(){
    resetAdd();
    if(bank)sites(0).catch(()=>{});
}
document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('#web-addform,#web-addsite,#web-more,#web-grid article'))closeSecondary();
},true);
window.addEventListener('blur',closeSecondary);
document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(bank||!$('addform').hidden)){
        e.preventDefault();e.stopImmediatePropagation();
        if(!$('addform').hidden)resetAdd();else closeSecondary();
    }
},true);
function hideMatches(){
    recentRequest++;matches=[];cursor=-1;
    addressBox.setAttribute('aria-expanded','false');addressBox.removeAttribute('aria-activedescendant');
    if(!suggest.hidden){suggest.hidden=true;suggest.replaceChildren();call('suggestHeight',{height:0}).catch(()=>{});}
}
function pick(index){
    cursor=index;
    [...suggest.children].forEach((el,i)=>el.setAttribute('aria-selected',String(index===i)));
    if(index>=0){
        addressBox.setAttribute('aria-activedescendant','web-match-'+index);
        const row=suggest.children[index];
        if(row.offsetTop<suggest.scrollTop)suggest.scrollTop=row.offsetTop;
        if(row.offsetTop+32>suggest.scrollTop+192)suggest.scrollTop=row.offsetTop+32-192;
    }else addressBox.removeAttribute('aria-activedescendant');
}
addressBox.setAttribute('role','combobox');addressBox.setAttribute('aria-controls','web-suggest');
addressBox.setAttribute('aria-autocomplete','list');addressBox.setAttribute('autocomplete','off');
function rank(item,q){
    const u=new URL(item.url),host=u.hostname.toLowerCase().replace(/^www\./,'');
    const title=item.title.toLowerCase();
    if(host===q||title===q)return 0;
    if(host.startsWith(q))return 1;
    if(title.startsWith(q))return 2;
    if(title.includes(q)||item.url.toLowerCase().includes(q))return 3;
    return 4;
}
let lookup=Promise.resolve();
addressBox.oninput=()=>{
    hideMatches();typed=addressBox.value.trim();
    const q=typed.toLowerCase(),seq=recentRequest;
    if(!q||/^(?:[a-z]+:(?!\/\/)|\/|!)/.test(q))return;
    lookup=call('recent').then(list=>{
        if(seq!==recentRequest||document.activeElement!==addressBox)return;
        matches=list.filter(x=>rank(x,q)<4).sort((a,b)=>rank(a,q)-rank(b,q));
        if(!matches.length)return;
        matches.forEach((item,i)=>{
            const b=element('button','');b.id='web-match-'+i;b.setAttribute('role','option');b.tabIndex=-1;
            b.append(element('b',item.title),element('span',item.url));
            b.onmousedown=e=>e.preventDefault();
            b.onclick=()=>{addressBox.value=item.url;hideMatches();$('go').click();};suggest.append(b);
        });
        suggest.hidden=false;suggest.scrollTop=0;addressBox.setAttribute('aria-expanded','true');
        pick(rank(matches[0],q)<=2&&!q.includes('.')&&!q.includes('://')?0:-1);
        return call('suggestHeight',{height:Math.min(192,matches.length*32)});
    }).catch(()=>{if(seq===recentRequest)hideMatches();});
};
addressBox.onblur=hideMatches;
addressBox.onkeydown=async e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){
        if(!suggest.hidden){hideMatches();return;}
        if(draft)$('close').click();else{addressBox.blur();key='';}return;
    }
    if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
    e.preventDefault();const seq=recentRequest;await lookup;
    if(seq!==recentRequest||document.activeElement!==addressBox)return;
    if(e.key==='Enter'){
        if(!e.shiftKey&&cursor>=0&&addressBox.value.trim()===typed)addressBox.value=matches[cursor].url;
        hideMatches();$('go').click();
    }else if(matches.length)pick(e.key==='ArrowDown'?Math.min(cursor+1,matches.length-1):Math.max(-1,cursor-1));
};
$('new').onclick=guard(async()=>{
    draft=true;await sites(0);
    $('media').replaceChildren();$('url').value='';
    await dismiss();focusUrl();
});
$('close').onclick=guard(async()=>{
    until=0;if(!draft&&tab)await call('close',{tab});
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
    if(name!=='spaces')return;
    const items=await call('spaces');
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
        }
    }
}
for(const name of ['spaces'])$(name).onclick=guard(async()=>{
    if(drawer===name)return dismiss();
    await call('cover',{value:true});
    $('rows').replaceChildren();drawer=name;lastTasks='';$('drawer').hidden=false;$('search').hidden=true;
    $('spaces').setAttribute('aria-pressed',String(name==='spaces'));
    $('clear').hidden=name!=='history';
    $('heading').textContent=name==='spaces'?'AGENT WORKSPACES':name.toUpperCase();
    await fill(name);
});
$('dismiss').onclick=guard(dismiss);
$('clear').onclick=guard(async()=>{await call('clearHistory');await showLibrary('history');});
setInterval(()=>{if(active&&drawer==='spaces')fill(drawer).catch(()=>message('Agent status unavailable'));},1300);
async function openExternalLink(url){
    draft=false;page='';key='';until=0;
    $('url').blur();
    await dismiss();
    await call('navigate',{url});
}
function shortcut(key){
    if(!active)return;
    if(key?.externalUrl)return guard(()=>openExternalLink(key.externalUrl))();
    if(key?.notice)return message(key.notice);
    if(key?.action)return guard(()=>tabAction(key.action,key.tab))();
    if(key==='undo')return guard(()=>tabAction('undo'))();
    if(typeof key==='string'&&/^(prev|next|Digit[1-9])$/.test(key))return guard(()=>cycle(key))();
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
});
const errors={
    UNSUPPORTED_PODCAST_HOST:'This podcast host is not supported yet',
    EPISODE_REQUIRED:'Paste a single YouTube Music /podcast/ or Podcast.ru /e/ link',
    EPISODE_UNAVAILABLE:'Episode unavailable publicly. Check the link or use the publisher’s feed.',
    PODCAST_TRACKS:'Expected one audio track without playable video',
    PODCAST_CODEC:'Audio codec does not match the selected format',
    PODCAST_DURATION:'Cannot verify audio duration',
    PODCAST_LENGTH_CHANGED:'Converted audio duration differs from the original',
    INVALID_PODCAST_AUDIO:'Audio verification failed. Nothing saved.',
    INVALID_AUDIO_FORMAT:'Choose M4A or MP3',
    PLAYER_UNAVAILABLE:'Keep both apps together',BUSY:'Finish the current task first',
    SOURCE_MISSING:'Source missing. Reconnect the drive.',INVALID_SOURCE:'File unavailable or moved',
    SESSION_LIMIT:'STUDIO session limit reached',LOW_SPACE:'Not enough space for a local copy',
    CANCELLED:'Review unchanged',UNTRUSTED_PEER:'Check the paired apps',
    MP4_CHANGED:'MP4 changed. Original kept.',MP4_ALREADY_EXISTS:'MP4 already exists. Check Finder.',
    MP4_VERIFY_FAILED:'Export verification failed',TAKE_CHANGED:'Recording changed. Check Finder.',
    RECORD_START_TIMEOUT:'Capture timed out. Check permissions.',BROWSER_BUSY:'Finish the current task first',
    LOW_DISK_SPACE:'Not enough free space',CAPTURE_PERMISSION_OR_TRACK_UNAVAILABLE:'Check capture permissions or audio input',
    FINISH_DOWNLOADS:'Finish or cancel downloads before changing folder',
    FOLDER_UNAVAILABLE:'Reconnect the drive or choose a new folder',
    SOURCE_CHANGED:'File moved or changed', DOWNLOAD_ENDED:'Download already ended',
    TAB_LIMIT:'Eight tabs open. Close one to continue.',
    NOTHING_TO_REOPEN:'No safe pages to reopen',
    ALREADY_OPENING:'Opening page…',PAGE_UNAVAILABLE:'Unable to load page. Try again.',
    CANNOT_SAVE_ADDRESS:'Local and sign-in pages cannot be saved',
    ADDRESS_DENIED:'This address is restricted',INVALID_URL:'Check the address',ENTER_NAME:'Enter a name'
};
function report(e){
    const reason=e.message.split('Error: ').at(-1);
    message(errors[reason]||reason);
    if(reason==='TAB_LIMIT')return tabsList().catch(()=>message(errors.TAB_LIMIT));
}
async function tabAction(action,id){
    until=0;
    if(action==='undo'||action==='resumeTab')await call(action,{url:id});
    else await call(action,{tab:id});
    if(['select','undo','resumeTab'].includes(action)){
        draft=false;$('url').blur();await dismiss();
    }
    key='';page='';
    if(drawer==='tablist')await tabsList();
}
async function tabsList(){
    await panel('tablist','OPEN TABS');
    const s=await call('status');
    if(drawer!=='tablist')return;
    if(s.tabs.length===8)row('Eight tabs open',draft?'Close one, then press Go to open your address.':'Close a tab to open another.');
    if(s.undo)button(row('Recently closed','⌘⇧T'),'Reopen',()=>tabAction('undo'));
    if(s.previous)button(row('Previous session',s.previous+' saved pages'),'Restore…',()=>showLibrary('restore'));
    for(const [i,t] of s.tabs.entries()){
        const r=row((t.id===s.selected?'● ':'')+(i+1)+' · '+(t.title||'Loading…'),t.url);
        for(const [action,label] of [['select','Show'],['mute',t.muted?'Unmute':'Mute'],
            ['background',t.background?'Audio on ✓':'Keep audio'],['close','×']]){
            const b=button(r,label,()=>tabAction(action,t.id));
            b.title=action==='background'?'Allow audio while this tab is in the background':action==='close'?'Close tab':label;
            b.setAttribute('aria-label',b.title);
        }
    }
    if(!s.tabs.length&&!s.undo&&!s.previous)row('No open tabs','Press ⌘T to open a page');
}
async function cycle(action){
    const {tabs,selected}=await call('status');
    const n=tabs.length,i=tabs.findIndex(x=>x.id===selected);
    const index=action.startsWith('Digit')?(action==='Digit9'?n-1:Number(action.at(-1))-1):(i+n+(action==='next'?1:-1))%n;
    if(tabs[index])await tabAction('select',tabs[index].id);
}
function revealTabs(){
    const b=$('tabs').querySelector('[aria-pressed=true]');
    if(b)b.scrollIntoView({block:'nearest',inline:'nearest'});
}
window.addEventListener('resize',revealTabs);
$('tools').onclick=guard(async()=>{
    if(drawer)await dismiss();
    await call('dailyMenu');
});
$('tablist').onclick=guard(()=>drawer==='tablist'?dismiss():tabsList());
$('resume').onclick=guard(()=>showLibrary('restore'));
async function showLibrary(name){
    await panel(name,name==='restore'?'PREVIOUS SESSION':name.toUpperCase());
    $('clear').hidden=name!=='history';
    if(name!=='restore'){
        const input=document.createElement('input');
        input.type='search';input.placeholder='Search '+name;input.className='library-filter';
        input.setAttribute('aria-label',input.placeholder);
        $('rows').append(input);input.focus();
        if(name==='favorites')button($('rows'),'Import Bookmarks…',async()=>{
            if(await call('importFavorites'))await showLibrary(name);
        });
        input.oninput=()=>{
            const term=input.value.trim().toLowerCase();
            for(const r of $('rows').querySelectorAll('div'))r.hidden=!r.querySelector('span')?.textContent.toLowerCase().includes(term);
        };
    }
    const items=(await call('library'))[name];
    if(drawer!==name)return;
    if(!items.length)row('No entries yet');
    for(const item of items){
        const r=row((item.current?'● ':'')+item.title,item.url);
        button(r,name==='restore'?'Restore':'Open',async()=>{
            if(name==='restore')await tabAction('resumeTab',item.url);
            else {draft=true;$('url').value=item.url;$('go').click();}
        });
        if(name==='favorites')button(r,'Rename',()=>{
            const input=document.createElement('input');input.value=item.title;input.maxLength=150;
            const save=async()=>{await call('rename',{url:item.url,title:input.value});await showLibrary(name)};
            r.replaceChildren(input);button(r,'Save',save);button(r,'Cancel',()=>showLibrary(name));
            input.onkeydown=guard(async e=>{if(e.key==='Enter')await save()});
            input.select();
        });
        button(r,name==='restore'?'Dismiss':'Remove',async()=>{
            await call('forget',{group:name,url:item.url});r.remove();
            if(!$('rows').querySelector('div'))row('No entries yet');
        });
    }
}
for(const name of ['history','favorites'])$(name).onclick=guard(()=>drawer===name?dismiss():showLibrary(name));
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
    const tools=row('Gallery · '+rows.length,'Available files in page order');
    const presets=row('Quality','Originals only skips files without a marked source.');
    const quality=document.createElement('select');
    quality.setAttribute('aria-label','Gallery quality');
    for(const [label,value] of [['Best available','best'],['Originals only','original'],['Current on page','current']])quality.add(new Option(label,value));
    presets.append(quality);
    const fields=[];
    const sync=()=>{
        const count=fields.filter(f=>f.box.checked).length;
        save.textContent='↓ Save '+count;save.disabled=!count;
        all.textContent=count&&count===fields.filter(f=>!f.box.disabled).length?'Clear':'Select all';
    };
    const all=button(tools,'Select all',async()=>{
        const value=!fields.every(f=>f.box.disabled||f.box.checked);
        for(const f of fields)f.box.checked=value&&!f.box.disabled;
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
        fields.push({box,select,entry,update});
    }
    quality.onchange=()=>{
        let skipped=0;
        for(const f of fields){
            const i=f.entry.choices.findIndex(c=>quality.value==='best'||(quality.value==='original'?c.original:c.current));
            f.box.disabled=i<0;f.select.disabled=i<0||quality.value!=='best';
            if(i<0){skipped++;f.box.checked=false;continue}
            f.select.selectedIndex=i;f.update();
        }
        presets.querySelector('small').textContent=skipped?skipped+' unavailable · skipped':'Available for every item';
        sync();
    };
    sync();
}

function hud(current){
    $('hud').hidden=!current;
    if(!current)return;
    const run=['paused','recording'].includes(current.phase);
    $('clock').textContent=(current.phase==='recording'?'● REC':current.phase.toUpperCase())+' '+(current.remaining||Math.floor(current.elapsed/60)+':'+String(current.elapsed%60).padStart(2,'0'));
    const source=current.meters?.source,mic=current.meters?.mic;
    $('source-label').textContent=source||(mic==null?'Silent':'');
    $('level').hidden=!source;
    $('level').value=current.levels?.[0]||0;
    const quiet=current.phase==='recording'&&current.elapsed>=2;
    if(quiet&&source&&current.peaks?.[0]===0)$('source-label').textContent=source+' · no signal';
    $('mic-label').textContent=quiet&&mic!=null&&current.peaks?.[1]===0?'Mic · no signal':'Mic';
    $('level').title=source+' peak · '+$('level').value+'%';
    $('mic-label').hidden=mic==null;
    $('mic').hidden=mic==null;$('mic').value=mic||0;
    $('mic').title='Mic peak · '+$('mic').value+'%';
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
    const muted=$('mute').textContent==='Unmute';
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
        hint.textContent=!settings.hidden?'Allow Screen Recording for TONFELD in System Settings, then reopen Browser.':({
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
        hint.textContent=(muted&&mode==='tab'?'Tab muted · check sound before recording. ':'')+(source.name||'This tab')+' · Stop with ⌘⇧.';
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
let watchedTake,exportButton;
async function recoveryCount(){
    const items=await call('pendingTakes');
    $('takes').textContent=items.length?'Recover · '+items.length:'Takes';
    $('takes').title=items.length?'Interrupted recordings available':'Recordings and recovery';
    return items;
}
function recordingStatus(s,current){
    if(exportButton&&s.exporting?.id===exportButton.id){
        exportButton.button.textContent='Cancel · '+s.exporting.percent+'%';
    }
    if(current)watchedTake=current.id;
    if(!watchedTake||current)return;
    const finished=s.jobs.find(j=>j.id===watchedTake);
    if(!finished)return;
    watchedTake=null;
    recoveryCount().catch(()=>{});
    if(finished.phase==='complete')message('Saved · Open Takes');
    if(finished.phase==='failed')message(errors[finished.error]||'Recording stopped · Check Takes');
    if(drawer==='takes')guard(takes)();
}
async function takes(){
    await panel('takes','RECORDINGS');
    const pending=await recoveryCount(),entries=await call('takeLibrary');
    if(drawer!=='takes')return;
    for(const item of pending){
        const r=row('Interrupted · '+(item.source||'Recording'),fileSize(item.bytes)+' · '+item.markers+(item.markers===1?' marker':' markers'));
        const recover=button(r,'Recover',async()=>{
            recover.disabled=true;recover.textContent='Recovering…';
            try{
                await call('recoverTake',{jobId:item.id});
                message('Recording recovered');
                await recoveryCount();
                if(drawer==='takes')await takes();
            }catch{
                r.querySelector('small').textContent='Recovery failed. Original fragments kept.';
            }finally{recover.disabled=false;recover.textContent='Recover';}
        });
    }
    for(const item of entries){
        const detail=[item.source&&item.source.toLowerCase()!==item.audio.toLowerCase()?item.source:'',item.size?.join('×'),item.audio,item.markers?item.markers+(item.markers===1?' marker':' markers'):'',fileSize(item.bytes)].filter(Boolean);
        const title=(item.recovered?'Recovered · ':'')+new Date(item.date).toLocaleString()+' · '+Number(item.duration).toFixed(1)+' s';
        const r=row(title,detail.join(' · '));
        r.title=detail.join(' · ');
        if(item.warning){
            const warning=document.createElement('small');warning.className='take-warning';
            warning.textContent=item.warning;r.querySelector('span').append(warning);
        }
        if(item.kind==='record'){
            const mp4=button(r,item.mp4?'Show MP4':'Export MP4',async()=>{
                if(exportButton){
                    if(exportButton.id!==item.id)return message('Another export is running');
                    await call('exportMP4',{jobId:item.id});
                    return;
                }
                exportButton={id:item.id,button:mp4};
                mp4.textContent='Cancel · 0%';
                try{
                    const saved=await call('exportMP4',{jobId:item.id});
                    if(saved&&!item.mp4&&drawer==='takes')await takes();
                    if(saved){message(item.mp4?'MP4 verified':'MP4 saved');item.mp4=true;}
                    else message('Export cancelled');
                }finally{
                    exportButton=null;mp4.textContent=item.mp4?'Show MP4':'Export MP4';
                }
            });
            if(exportButton?.id===item.id)exportButton.button=mp4;
            mp4.title='Verify or create MP4 next to the original';
        }
        let version;
        if(item.mp4){
            version=document.createElement('select');
            version.setAttribute('aria-label','Send recording format');
            version.add(new Option('WebM','original'));version.add(new Option('MP4','mp4'));
            r.append(version);
        }
        openMaterial(r,item.id,item.kind==='record'?'recording.webm':'recording.wav',version);
        button(r,'Finder',()=>call('show',{jobId:item.id}));
    }
    button(row('WAV recordings','Copy an existing recording into this catalogue.'),'Add WAV',async()=>{if(await call('importWav'))await takes();});
}
$('takes').onclick=guard(takes);
document.getElementById('peer-player').onclick=()=>window.studio.player().catch(e=>message(e.message));
for (const name of ['minimize','maximize','quit'])
    document.getElementById(name).onclick=()=>{
        if(name==='quit') leaving=true;
        return call(name).catch(e=>{leaving=false;message(e.message)});
    };
guard(()=>enter(true))();
