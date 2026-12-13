const $=id=>document.getElementById('web-'+id);
const call=(action,args={})=>window.studio.command('browser',{action,...args});
let active=false,tab,job,key='',page='',busy=false,until=0;
function message(text){$('status').textContent=text;until=Date.now()+3200;}
function guard(fn){return async()=>{try{await fn();await update();}catch(e){message(e.message.split('Error: ').at(-1));}};}
async function scan(){
    const current=tab;
    $('media').replaceChildren();$('save').disabled=true;
    if(!current)return;
    const {items}=await call('snapshot',{tab});
    if(current!==tab)return;
    for(const i of items.filter(i=>i.kind==='media'))$('media').add(new Option(i.label,i.id));
    if(!$('media').length)$('media').add(new Option('No direct media',''));
    $('save').disabled=!$('media').value;
}
async function update(){
    if(!active||busy)return;
    busy=true;
    try{
        const s=await call('status');
        tab=s.selected;
        const t=s.tabs.find(x=>x.id===tab);
        const next=JSON.stringify([tab,s.tabs]);
        if(next!==key){
            key=next;$('tabs').replaceChildren();
            for(const x of s.tabs){
                const b=document.createElement('button');
                b.textContent=x.title||'Loading…';b.title=x.title;
                b.setAttribute('aria-pressed',String(x.id===tab));
                b.onclick=guard(()=>call('select',{tab:x.id}));$('tabs').append(b);
            }
            if(document.activeElement!==$('url'))$('url').value=t?.url||'';
            for(const a of ['back','forward','reload','close','scan'])$(a).disabled=!tab;
        }
        job=s.jobs.at(-1);
        const running=job && !['failed','complete','cancelled'].includes(job.phase);
        $('record').disabled=running?job.kind!=='record':!tab;
        $('record').textContent=running&&job.kind==='record'?'■ Stop':'● Rec';
        $('record').classList.toggle('live',!!running&&job.kind==='record');
        $('cancel').disabled=!running;$('show').disabled=!job?.result;
        $('save').disabled=!!running||!$('media').value;
        if(Date.now()>until)$('status').textContent=job?job.error||[job.kind,job.phase,running&&job.started!==null?job.elapsed+'s':'',(job.bytes/1048576).toFixed(1)+' MB'].join(' '):'Tab audio only';
        const k=tab+' '+t?.url+' '+t?.loading;
        if(t?.loading){page='';$('save').disabled=true;}
        if(k!==page&&!t?.loading){
            await scan();page=k;
            if(tab)setTimeout(()=>{if(active&&page===k&&!$('media').value)guard(scan)();},2200);
        }
    }finally{busy=false;}
}
$('toggle').onclick=guard(async()=>{
    if(!active)document.querySelectorAll('video,audio').forEach(v=>v.pause());
    await call('visible',{show:!active});active=!active;
    document.body.classList.toggle('web-mode',active);$('panel').hidden=!active;
    $('toggle').textContent=active?'← Studio':'Browser';
    if(active)$('url').focus();
});
$('go').onclick=guard(async()=>{
    let url=$('url').value.trim();if(!url)return;
    if(!url.includes('://'))url=(url.startsWith('127.0.0.1:')?'http://':'https://')+url;
    $('url').blur();await call('open',{url});page='';
});
$('url').onkeydown=e=>{if(e.key==='Enter')$('go').click();};
$('new').onclick=()=>{$('url').value='';$('url').focus();};
for(const a of ['back','forward','reload','close'])$(a).onclick=guard(async()=>{page='';await call(a,{tab});});
$('scan').onclick=guard(scan);
$('save').onclick=guard(async()=>{
    const ref=$('media').value;
    if(!ref)return;
    $('save').disabled=true;
    await call('download',{tab,ref});
    message('Downloading…');
});
$('record').onclick=guard(()=>$('record').classList.contains('live')?call('stop',{jobId:job.id}):call('record',{tab}));
for(const a of ['cancel','show'])$(a).onclick=guard(()=>call(a,{jobId:job.id}));
setInterval(()=>update().catch(()=>{}),500);
