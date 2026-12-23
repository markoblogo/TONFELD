const $=id=>document.getElementById('ph-'+id);
const desk=document.getElementById('ph'),entry=document.getElementById('photo-edit');
const canvas=$('view'),ctx=canvas.getContext('2d');
const request=(op,data={})=>window.studio.command('photo-edit',{op,...data});
const message=text=>$('status').textContent=text;
const error=e=>message(e.message.replace(/^.*Error: /,''));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
let info,initial,edit,saved,image,timer,selection,drag,sliding;
let past=[],future=[],generation=0,busy=false,before=false,cropping=false;
const original=()=>({x:0,y:0,w:info.w,h:info.h,width:info.w,height:info.h,turns:0,
    exposure:0,brightness:0,contrast:1,saturation:1,warmth:0,filter:'Original'});
const geometry=e=>e.turns%2?[e.h,e.w]:[e.w,e.h];
function controls(){
    $('open').disabled=busy;
    $('close').disabled=busy;
    $('controls').disabled=!edit||busy||before;
    for(const id of ['undo','redo','reset','original'])$(id).disabled=busy||!edit||cropping||before;
    $('undo').disabled||=!past.length;
    $('redo').disabled||=!future.length;
    $('original').disabled=!edit||busy||cropping;
    $('original').setAttribute('aria-pressed',before);
    $('crop').textContent=cropping?'Apply':'Crop';
    $('cancel').hidden=!cropping;
    canvas.classList.toggle('crop',cropping);
    for(const field of $('controls').querySelectorAll('input,button,select')){
        field.disabled=cropping&&!['ph-crop','ph-ratio','ph-cancel'].includes(field.id);
    }
    $('export').disabled||=!image;
    if(!edit)return;
    for(const id of ['width','height'])$(id).value=edit[id];
    for(const input of $('sliders').querySelectorAll('input')){
        input.value=edit[input.name];
        input.previousElementSibling.textContent=Number(input.value).toFixed(2);
    }
    for(const b of $('filters').children)b.setAttribute('aria-pressed',edit.filter===b.textContent);
    $('size').textContent=edit.width+' × '+edit.height+' px';
}
function paint(){
    if(!image||!desk.open)return;
    const k=Math.max(.001,Math.min(($('stage').clientWidth-36)/image.width,($('stage').clientHeight-36)/image.height));
    canvas.width=Math.max(1,Math.round(image.width*k));canvas.height=Math.max(1,Math.round(image.height*k));
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    if(!cropping||!selection)return;
    const [w,h]=geometry(edit);
    const [x,y,a,b]=selection.map((v,i)=>v*(i%2?canvas.height/h:canvas.width/w));
    ctx.fillStyle='#0009';ctx.beginPath();ctx.rect(0,0,canvas.width,canvas.height);ctx.rect(x,y,a,b);ctx.fill('evenodd');
    ctx.strokeStyle='#b9f6b9';ctx.strokeRect(x,y,a,b);
    ctx.strokeStyle='#ffffff88';
    for(const n of [1/3,2/3]){
        ctx.beginPath();ctx.moveTo(x+a*n,y);ctx.lineTo(x+a*n,y+b);ctx.moveTo(x,y+b*n);ctx.lineTo(x+a,y+b*n);ctx.stroke();
    }
    message('Drag to crop · '+selection[2]+' × '+selection[3]+' px');
}
new ResizeObserver(paint).observe($('stage'));
function preview(delay=0){
    const token=++generation;
    clearTimeout(timer);
    timer=setTimeout(async()=>{
        const [width,height]=geometry(edit);
        const state=before?initial:cropping?{...edit,width,height}:edit;
        try{
            const bytes=await request('preview',{id:info.id,edit:state});
            if(!bytes||token!==generation)return;
            const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
            if(token!==generation){bitmap.close();return;}
            image?.close();image=bitmap;
            canvas.hidden=false;$('empty').hidden=true;
            message(before?'Original · click Original to return':state.filter+' · Preview');
            controls();paint();
        }catch(e){if(token===generation){image?.close();image=null;canvas.hidden=true;controls();error(e);}}
    },delay);
}
function change(next,old=edit){
    if(equal(next,old))return;
    past.push(old);if(past.length>100)past.shift();
    edit=next;future=[];controls();preview();
}
function history(from,to){
    if(!from.length||before||cropping||busy)return;
    to.push(edit);edit=from.pop();controls();preview();
}
$('undo').onclick=()=>history(past,future);
$('redo').onclick=()=>history(future,past);
$('reset').onclick=()=>change(initial);
$('original').onclick=()=>{before=!before;controls();preview();};
for(const [id,delta] of [['left',3],['right',1]])$(id).onclick=()=>change({...edit,turns:(edit.turns+delta)%4,width:edit.height,height:edit.width});
for(const id of ['width','height'])$(id).onchange=()=>{
    const n=Number($(id).value),other=id==='width'?'height':'width';
    const [w,h]=geometry(edit);
    const m=$('lock').checked?Math.max(1,Math.round(n*(id==='width'?h/w:w/h))):edit[other];
    if(!Number.isInteger(n)||n<1||Math.max(n,m)>16384||n*m>40000000){controls();return message('Limit: 16,384 px per side · 40 MP');}
    change({...edit,[id]:n,[other]:m});
};
for(const [name,min,max] of [['exposure',-5,5],['brightness',-1,1],['contrast',0,2],['saturation',0,2],['warmth',-1,1]]){
    const label=document.createElement('label'),input=document.createElement('input'),out=document.createElement('output');
    label.textContent=name[0].toUpperCase()+name.slice(1)+(name==='exposure'?' · EV':'');
    Object.assign(input,{type:'range',name,min,max,step:.01});
    input.oninput=()=>{
        sliding??=edit;edit={...edit,[name]:Number(input.value)};
        out.textContent=Number(input.value).toFixed(2);preview(95);
    };
    input.onchange=()=>{if(sliding)change(edit,sliding);sliding=null;};
    label.append(out,input);$('sliders').append(label);
}
for(const filter of ['Original','Mono','Noir','Chrome','Fade','Instant','Sepia']){
    const b=document.createElement('button');b.textContent=filter;
    b.onclick=()=>change({...edit,filter});$('filters').append(b);
}
function rect(x,y,u,v){
    let a=Math.abs(x-u),b=Math.abs(y-v);
    const [rw,rh]=$('ratio').value.split(':').map(Number);
    if(rw){a=Math.min(a,b*rw/rh);b=a*rh/rw;}
    return [x>u?x-a:x,y>v?y-b:y,a,b].map(Math.round);
}
function startCrop(){
    cropping=true;const [w,h]=geometry(edit);
    selection=rect(0,0,w,h);selection[0]=Math.floor((w-selection[2])/2);selection[1]=Math.floor((h-selection[3])/2);
    controls();preview();
}
$('ratio').onchange=startCrop;
$('crop').onclick=()=>{
    if(!cropping)return startCrop();
    const [x,y,w,h]=selection;
    if(!w||!h)return message('Drag a larger area');
    const [a,b,c,d]=[[x,y,w,h],[y,edit.h-x-w,h,w],[edit.w-x-w,edit.h-y-h,w,h],[edit.w-y-h,x,h,w]][edit.turns];
    cropping=false;drag=null;
    const next={...edit,x:edit.x+a,y:edit.y+b,w:c,h:d,width:w,height:h};
    if(equal(edit,next)){controls();preview();}else change(next);
};
$('cancel').onclick=()=>{cropping=false;drag=null;controls();preview();};
function point(e){
    const r=canvas.getBoundingClientRect();
    return geometry(edit).map((n,i)=>Math.round(n*Math.min(1,Math.max(0,i?(e.clientY-r.top)/r.height:(e.clientX-r.left)/r.width))));
}
canvas.onpointerdown=e=>{
    if(!cropping||busy)return;
    canvas.setPointerCapture(e.pointerId);drag=point(e);
};
canvas.onpointermove=e=>{if(drag){selection=rect(...drag,...point(e));paint();}};
canvas.onpointerup=e=>{canvas.onpointermove(e);drag=null;};
canvas.onpointercancel=()=>{drag=null;};
const discard=()=>!edit||equal(edit,saved)||confirm('Discard edits since your last export?');
$('open').onclick=async()=>{
    if(!discard())return;
    busy=true;controls();
    try{
        const result=await request('open');
        if(!result)return;
        info=result;initial=edit=saved=original();
        past=[];future=[];before=cropping=false;drag=sliding=null;
        $('file').textContent=info.name;$('ratio').value='0';$('lock').checked=true;
        image?.close();image=null;canvas.hidden=true;message('Opening…');preview();
    }catch(e){error(e);}finally{busy=false;controls();}
};
$('export').onclick=async()=>{
    busy=true;controls();message('Exporting…');
    try{
        const name=await request('export',{id:info.id,edit,format:$('type').value});
        if(name)saved=edit;
        message(name?'Saved · '+name:'Cancelled');
    }catch(e){error(e);}finally{busy=false;controls();}
};
$('close').onclick=async()=>{
    if(busy||!discard())return;
    ++generation;clearTimeout(timer);image?.close();
    info=initial=edit=saved=image=selection=drag=sliding=null;
    past=[];future=[];cropping=before=false;canvas.hidden=true;$('empty').hidden=false;
    $('file').textContent='No photo';$('size').textContent='';message('Ready');
    desk.close();await request('close');
};
desk.oncancel=e=>{e.preventDefault();if(cropping)$('cancel').click();else $('close').click();};
desk.onkeydown=e=>{
    e.stopPropagation();
    if(!(e.metaKey||e.ctrlKey))return;
    const id={z:e.shiftKey?'redo':'undo',s:'export',o:'open'}[e.key.toLowerCase()];
    if(id){e.preventDefault();$(id).click();}
};
entry.onclick=()=>{desk.showModal();controls();};
window.studio?.command('photo-ready').then(ok=>{entry.hidden=!ok;}).catch(()=>{});

import {compose} from './composition.mjs';
$('layers').onclick=async()=>{
    if(busy||cropping)return message('Finish the current operation first');
    busy=true;controls();
    try{await compose(info?await request('base',{id:info.id,edit}):null);}
    catch(e){error(e);}finally{busy=false;controls();}
};

$('batch').onclick=async()=>{
    if(busy)return;
    const d=document.createElement('dialog');
    d.id='pb';
    d.innerHTML=`<header><strong>PHOTO / BATCH</strong><button id="pb-close">Back</button></header>
    <div><select id="pb-ext"><option value="png">PNG · alpha</option><option value="jpg">JPEG · white</option></select>
    <select id="pb-limit"><option value="0">Original size</option><option>1280</option><option>1920</option><option>3840</option></select>
    <select id="pb-filter"><option>Original</option><option>Mono</option><option>Noir</option><option>Chrome</option><option>Fade</option><option>Instant</option><option>Sepia</option></select></div>
    <label><input id="pb-cut" type="checkbox"> Remove background locally</label>
    <p>Longest side in pixels · No enlargement · Originals stay intact</p>
    <button id="pb-new">Select files and output folder…</button>
    <p id="pb-state"></p><progress id="pb-progress" max="1" value="0"></progress>
    <ol id="pb-list"></ol><footer><button id="pb-run">Start / Resume</button><button id="pb-pause">Pause</button>
    <button id="pb-retry">Retry failed</button><button id="pb-folder">Finder</button><button id="pb-forget">Forget queue</button></footer>`;
    document.body.append(d);
    const el=k=>d.querySelector('#pb-'+k);
    let job,running=false,stop=false;
    function draw(){
        const items=job?.files||[],done=items.filter(f=>f.state==='done').length;
        el('state').textContent=job?done+' / '+items.length+' · '+job.folder+' · '+job.ext.toUpperCase()+' · '+(job.limit||'Full size')+' · '+job.filter+(job.cutout?' · Cutout':''):'No queue';
        if(job&&items.length>done){
            el('ext').value=job.ext;el('limit').value=job.limit;el('filter').value=job.filter;el('cut').checked=job.cutout;
        }
        el('progress').max=items.length||1;el('progress').value=done;
        el('list').replaceChildren(...items.map(f=>{
            const li=document.createElement('li');
            li.textContent=f.name+' → '+f.output+' · '+(f.error||f.state);return li;
        }));
        for(const k of ['new','ext','limit','filter','cut'])el(k).disabled=running||items.length>done;
        el('run').disabled=running||!items.some(f=>f.state==='pending');
        el('retry').disabled=running||!items.some(f=>f.state==='failed');
        el('pause').disabled=!running;el('close').disabled=running;
        el('forget').disabled=el('folder').disabled=running||!job;
    }
    async function act(key){
        if(running)return;
        running=true;stop=false;draw();
        let err;
        try{
            if(key==='forget'&&!confirm('Forget queue progress? Exported files stay on disk.'))return;
            if(key!=='run')job=await request('batch-'+key,{ext:el('ext').value,limit:+el('limit').value,
                cutout:el('cut').checked,filter:el('filter').value});
            if(key==='run'||key==='retry'){
                while(!stop&&job?.files.some(f=>f.state==='pending')){
                    el('state').textContent+=' · Processing '+job.files.find(f=>f.state==='pending').name;
                    job=await request('batch-step');draw();
                }
            }
        }catch(e){err=e.message;}
        finally{running=false;draw();if(err)el('state').textContent=err;}
    }
    for(const k of ['new','run','retry','forget','folder'])el(k).onclick=()=>act(k);
    el('pause').onclick=()=>{stop=true;el('state').textContent='Pausing after this file…';};
    el('close').onclick=()=>{if(!running){d.close();d.remove();}};
    d.oncancel=e=>{e.preventDefault();el('close').click();};
    d.onkeydown=e=>e.stopPropagation();
    d.showModal();await act('status');
};
