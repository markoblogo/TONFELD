import {paint,pose,limits,parseSRT} from './video_composition.mjs';
const el=id=>document.getElementById(id);
const desk=el('vd'),line=el('vl'),g=line.getContext('2d'),monitor=el('vm').getContext('2d');
const request=data=>window.studio.command('video-edit',data);
let state,selected,head=0,zoom=1,scale,drag,busy=false,sequence=0,timer;
const end=c=>c.at+c.end-c.start;
const clips=()=>state.plan.clips;
const length=()=>Math.max(1,...clips().map(end));
const status=s=>el('vs').textContent=s;
const buttons=[...desk.querySelectorAll('[data-edit]')];
function draw(){
    const total=length(),p=state.plan;
    line.width=Math.min(16000,Math.floor(line.parentElement.clientWidth*zoom));
    scale=(line.width-60)/total;
    g.font='12px monospace';
    for(const [text,y] of [['V1',36],['A1',108]]){
        g.fillStyle='#192420';g.fillRect(48,y,line.width-48,65);
        g.fillStyle='#bdcebf';g.fillText(text,10,y+36);
    }
    const step=Math.max(1,Math.ceil(82/scale));
    for(let i=0;i<total;i+=step)g.fillText(i+' f',48+i*scale,21);
    for(const c of clips()){
        const x=48+(drag?.id===c.id?drag.at:c.at)*scale,w=(c.end-c.start)*scale;
        for(const [visible,y,color] of [[c.video,36,'#416583'],[c.audio,108,'#346957']]){
            if(!visible)continue;
            g.fillStyle=color;g.fillRect(x,y,w,65);
            g.strokeStyle=c.id===selected?'#f7d486':'#0b1412';g.strokeRect(x+.5,y+.5,w-1,64);
            g.save();g.beginPath();g.rect(x,y,w,65);g.clip();
            g.fillStyle='#fff';g.fillText((c.video&&c.audio?'↔ ':'')+state.assets[c.asset].name,x+9,y+22);
            renderStrip(c,x+1,y,w-2);g.restore();
        }
    }
    for(const cue of state.scene.cues){
        g.fillStyle=cue.kind==='title'?'#ffcd82':'#89d6ff';
        g.fillRect(48+cue.start*scale,cue.kind==='title'?24:30,(cue.end-cue.start)*scale,4);
    }
    for(const c of clips())if(c.video){
        g.fillStyle='#ffe794';
        for(const k of state.scene.looks[c.id]?.keys||[]){
            if(k.frame>=c.start&&k.frame<c.end)g.fillText('◆',44+(c.at+k.frame-c.start)*scale,97);
        }
    }
    g.fillStyle='#d5ffd9';g.fillRect(48+head*scale,27,2,152);
    el('vt').textContent=p.num?head+' / '+total+' f · '+(p.num/p.den).toFixed(3)+' fps':'Import MP4 or MOV';
    const c=clips().find(v=>v.id===selected);
    el('vcopy').textContent=copies.has(c?.asset)?(showProxy?'Proxy ✓':'Original'):'Build proxy';
    for(const b of buttons){
        const op=b.dataset.edit;
        b.disabled=['undo','redo'].includes(op)?!state[op]:!c||
            (['split','in','out'].includes(op)&&(head<=c.at||head>=end(c)))||
            (op==='unlink'&&!(c.audio&&c.video))||(op==='link'&&c.audio&&c.video);
    }
}
function refresh(){
    draw();
    const id=++sequence,at=head;
    clearTimeout(timer);
    syncPanel();
    paint(monitor,state,head,null);
    const c=clips().find(v=>v.video&&v.at<=at&&at<end(v));
    if(!c)return;
    timer=setTimeout(async()=>{
        try{
            const data=await request({op:'frame',id:c.id,at,proxy:showProxy});
            const bmp=await createImageBitmap(new Blob([data],{type:'image/jpeg'}));

            if(id===sequence)paint(monitor,state,at,bmp);
            bmp.close();
        }catch{if(id===sequence)status('Frame unavailable');}
    },90);
}
async function edit(op,at=head,details,extra={}){
    if(busy)return;
    stopPlayback();busy=true;
    let failed=false;
    try{
        const next=await request({op,id:selected,at,details,...extra});
        if(op==='photo-append')op='append';
        if(!next)return;
        state=next;
        if(['restore','relink','open','new','state','save'].includes(op))el('vname').value=state.name;
        if(['restore','relink','open','new'].includes(op)){
            head=0;selected=clips()[0]?.id;cueIndex=-1;
            strips.clear();copies.clear();
            const keys=Object.keys(state.assets);
            (async()=>{for(const key of keys)if(state.assets[key])await inspect(key);})().catch(()=>status('Timeline detail unavailable'));
        }
        el('vdraft').textContent=state.dirty?'Draft failed':state.revision?.startsWith('draft')?'Autosaved':state.revision?'Saved':'';
        if(['restore','relink','open','save','state','new'].includes(op))await versions();
        if(op==='compose'&&['text','remove','srt'].includes(details.action))cueIndex=-1;
        if(['undo','redo'].includes(op))cueIndex=-1;
        if(['append','split','unlink'].includes(op))selected=state.plan.next;
        if(!clips().some(c=>c.id===selected))selected=clips()[0]?.id;
        if(op==='link')selected=clips().find(c=>c.video&&c.at<=head&&end(c)>head)?.id??selected;
        if(op==='append'){
            const clip=clips().find(c=>c.id===selected);
            head=clip.at;
            const m=state.assets[clip.asset];
            const task=m.width*m.height>1280*720?makeProxy(clip.asset):Promise.resolve();
            task.then(()=>inspect(clip.asset)).catch(()=>status('Timeline detail unavailable'));
        }
        head=Math.min(length()-1,head);
        status(clips().length+' clips · '+state.audio.length+' audio regions');
        return true;
    }catch(e){failed=true;status(e.message.split('Error: ').pop());}
    finally{busy=false;if(state&&(!failed||op!=='compose'))refresh();}
}
line.onpointerdown=e=>{
    if(busy||!state)return;
    stopPlayback();
    const at=Math.floor((e.offsetX-48)/scale);
    const c=clips().find(v=>v.at<=at&&at<end(v)&&(e.offsetY>=108?v.audio:e.offsetY>=36&&v.video));
    if(c){
        selected=c.id;
        drag={id:c.id,x:e.clientX,from:c.at,at:c.at};
        line.setPointerCapture(e.pointerId);
    }
    head=Math.min(length()-1,Math.max(0,at));refresh();
};
line.onpointermove=e=>{
    if(!drag)return;
    drag.at=Math.max(0,drag.from+Math.round((e.clientX-drag.x)/scale));draw();
};
line.onpointerup=()=>{
    const d=drag;drag=null;
    if(d&&d.at!==d.from)return edit('move',d.at);
};
line.onlostpointercapture=()=>{if(drag){drag=null;draw();}};
desk.onkeydown=e=>{
    e.stopPropagation();
    if(!state||busy||drag||e.target.matches('input,textarea,select'))return;
    if(e.key==='Home'){e.preventDefault();stopPlayback();head=0;refresh();return;}
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)togglePlayback();return;}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')stopPlayback();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();head=Math.min(length()-1,Math.max(0,head+(e.key==='ArrowRight'?1:-1)));refresh();
    }else if(e.key.toLowerCase()==='s'&&!e.metaKey)edit('split');
    else if(e.key.toLowerCase()==='z'&&e.metaKey){e.preventDefault();edit(e.shiftKey?'redo':'undo');}
};
for(const b of buttons)b.onclick=()=>edit(b.dataset.edit);
el('vi').onclick=()=>edit('append');
el('vx').onclick=()=>desk.close();
el('vz').onclick=()=>{zoom=Math.max(1,zoom/2);draw();};
el('vp').onclick=()=>{zoom=Math.min(16,zoom*2);draw();};
window.addEventListener('resize',()=>{if(desk.open&&state)draw();});
if(window.studio?.command)window.studio.command('video-ready').then(ok=>{el('video-edit').hidden=!ok;}).catch(()=>{});
el('video-edit').onclick=()=>{desk.showModal();return edit('state');};

const strips=new Map(),copies=new Set(),player=document.createElement('video');
let playback,showProxy=true;
player.preload='auto';
player.id='vscreen';
player.hidden=true;
el('vm').after(player);
function renderStrip(c,x,y,w){
    const o=strips.get(c.asset);
    if(!o||w<6)return;
    const frames=state.assets[c.asset].frames;
    if(y===36){
        let edge=x;
        for(let i=0;i<o.tiles.length;i++){
            const start=Math.max(c.start,i*o.stride),end=Math.min(c.end,(i+1)*o.stride);
            if(end<=start)continue;
            const left=x+(start-c.start)*scale,right=x+(end-c.start)*scale;
            if(left<edge-0.1)continue;
            const width=Math.min(right-left,120);
            g.drawImage(o.tiles[i],left,y+27,width,35);
            edge=left+Math.max(width,28);
        }
    }else{
        const n=o.peaks.length/2;
        g.fillStyle='#b9ffcd';
        for(let i=0;i<w;i++){
            const start=Math.floor((c.start+i/scale)*n/frames);
            const stop=Math.min(n,Math.ceil((c.start+(i+1)/scale)*n/frames));
            let lo=0,hi=0;
            for(let j=start;j<stop;j++){
                lo=Math.min(lo,o.peaks[j*2]);hi=Math.max(hi,o.peaks[j*2+1]);
            }
            g.fillRect(x+i,y+44-hi*18,1,Math.max(1,(hi-lo)*18));
        }
    }
}
async function inspect(asset){
    const o=await request({op:'overview',asset});
    const tiles=[];
    for(let i=0;i<o.thumb.length;i+=120*68*4){
        const tile=document.createElement('canvas');
        tile.width=120;tile.height=68;
        tile.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(o.thumb.slice(i,i+120*68*4)),120,68),0,0);
        tiles.push(tile);
    }
    strips.set(asset,{tiles,stride:o.stride,peaks:o.peaks});
    draw();
}
async function makeProxy(asset){
    if(copies.has(asset)){
        showProxy=!showProxy;refresh();return;
    }
    el('vcopy').disabled=true;
    status('Building 720p proxy…');
    try{
        await request({op:'proxy',asset});
        copies.add(asset);showProxy=true;
        status('Proxy ready · original audio');
    }catch{status('Proxy unavailable · using original');}
    finally{el('vcopy').disabled=false;if(!playback&&desk.open)refresh();}
}
function stopPlayback(){
    if(!playback)return;
    if(playback.raf!=null)cancelAnimationFrame(playback.raf);
    if(playback.callback!=null)player.cancelVideoFrameCallback(playback.callback);
    playback.controls?.remove();
    playback=null;
    player.pause();player.hidden=true;el('vm').hidden=false;
    player.onended=player.onerror=player.ontimeupdate=null;
    player.removeAttribute('src');player.load();
    request({op:'stop'}).catch(()=>{});
    el('vplay').textContent='▶ Play';
    status('Stopped');
}
async function togglePlayback(correction,bypass=false){
    if(playback){stopPlayback();refresh();return;}
    if(!state||busy||drag||!clips().length)return;
    clearTimeout(timer);sequence++;
    const token=playback={};
    if(correction){
        const controls=token.controls=document.createElement('span');
        const apply=document.createElement('button'),cancel=document.createElement('button');
        apply.textContent='✓ Apply';cancel.textContent='× Cancel';
        apply.onclick=()=>edit('correct',head,correction);
        cancel.onclick=()=>{stopPlayback();refresh();};
        const ab=document.createElement('button'),start=head;
        ab.textContent=bypass?'▶ B After':'▶ A Before';
        ab.onclick=()=>{stopPlayback();head=start;togglePlayback(correction,!bypass);};
        controls.append(ab,apply,cancel);el('vplay').after(controls);
    }
    const fps=state.plan.num/state.plan.den;
    el('vplay').textContent='■ Stop';
    if(head===length()-1)head=0;
    const at=head;
    status('Preparing preview…');
    const fail=e=>{
        if(playback===token){
            const reason=player.error?.message||e.message;
            stopPlayback();status(reason||'Cannot play preview');
        }
    };
    try{
        const {id,last}=await request({op:'play',at,proxy:showProxy,details:bypass?undefined:correction});
        if(playback!==token)return;
        player.onerror=fail;
        player.src='/preview/'+id+'.webm';
        player.onended=()=>{
            if(playback!==token)return;
            stopPlayback();head=last-1;refresh();status('End of edit');
        };
        const present=time=>{
            if(playback!==token||player.readyState<2)return;
            const frame=Math.min(last-1,at+Math.round(time*fps));
            if(frame<=token.frame)return;
            head=token.frame=frame;
            paint(monitor,state,head,player);
            draw();
        };
        const show=(_,info)=>{
            if(playback!==token)return;
            token.last=performance.now();
            present(info.mediaTime);
            token.callback=player.requestVideoFrameCallback(show);
        };
        // A minimized or occluded window can suppress compositor callbacks.
        const fallback=()=>{
            if(playback!==token)return;
            if(performance.now()-(token.last??0)>Math.max(50,1500/fps))present(player.currentTime);
            token.raf=requestAnimationFrame(fallback);
        };
        player.ontimeupdate=()=>{if(performance.now()-(token.last??0)>50)present(player.currentTime);};
        fallback();
        await player.play();
        if(playback!==token)return;
        player.hidden=false;el('vm').hidden=false;
        status((correction?(bypass?'A Before · ':'B After · '):'Playing · ')+(showProxy&&copies.size?'proxy enabled':'original'));
        token.callback=player.requestVideoFrameCallback(show);
    }catch(e){fail(e);}
}
el('vplay').onclick=()=>togglePlayback();
el('vcopy').onclick=()=>{
    const c=clips().find(c=>c.id===selected);
    if(c){stopPlayback();return makeProxy(c.asset);}
};
desk.onclose=()=>{if(desk.open)return;delete desk.dataset.fromPhoto;el('vx').textContent='Back to review';stopPlayback();clearTimeout(timer);sequence++;};

let cueIndex=-1;
const fields={};
for(const [k,[min,max]] of Object.entries(limits)){
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent=({zoom:'Size',angle:'Turn',x:'X',y:'Y'})[k]||k;
    input.title=k==='angle'?'Rotation in degrees':k+' (%)';
    input.type='number';input.min=min;input.max=max;input.step='any';
    input.id='vp-'+k;
    fields[k]=input;label.append(input);el('vfields').append(label);
}
function tab(text){
    el('vpic').hidden=text;el('vwords').hidden=!text;
    el('vimage').setAttribute('aria-pressed',String(!text));
    el('vtext').setAttribute('aria-pressed',String(text));
}
tab(false);
el('vimage').onclick=()=>tab(false);
el('vtext').onclick=()=>{tab(true);syncPanel();};
const compose=(action,data={})=>edit('compose',head,{action,at:head,id:selected,...data});
function syncPanel(){
    const scene=state.scene,c=clips().find(c=>c.video&&c.id===selected);
    const look=scene.looks[selected],frame=c?head-c.at+c.start:0;
    el('vratio').value=scene.ratio;
    el('vfx').value=scene.fx?.preset??'off';
    el('vstrength').value=scene.fx?.strength??80;
    el('vfxtext').checked=!!scene.fx?.text;
    el('vstrength').disabled=el('vfxtext').disabled=!scene.fx;
    const value=pose(look,frame);
    for(const k in fields)fields[k].value=+value[k].toFixed(3);
    const keys=(look?.keys||[]).filter(k=>c&&k.frame>=c.start&&k.frame<c.end);
    el('vkeys').replaceChildren(new Option(keys.length+' keys',''),...keys.map(k=>new Option('◆ '+(k.frame-c.start+c.at)+' f',k.frame-c.start+c.at)));
    const inside=c&&head>=c.at&&head<end(c);
    el('vapply').disabled=!inside||!!look?.keys.length;
    el('vfill').disabled=el('vkey').disabled=!inside;
    el('vdrop').disabled=!inside||!keys.some(k=>k.frame===frame);
    el('vset').disabled=el('vreset').disabled=!c;
    el('vfade').value=look?.fade?.color||'none';el('vdur').value=look?.fade?.duration||6;
    el('vcues').replaceChildren(new Option('+ New text','-1'),...scene.cues.map((v,i)=>new Option(v.start+' · '+v.text.slice(0,25),i)));
    el('vcues').value=String(cueIndex);
    const cue=scene.cues[cueIndex];
    el('vremove').disabled=!cue;
    el('vwrite').textContent=cue?'Update':'Add';
    el('vbody').value=cue?.text||'';
    if(cue)el('vkind').value=cue.kind;
    el('vstart').value=cue?.start??head;
    el('vend').value=cue?.end??Math.min(length(),head+Math.round(state.plan.num/state.plan.den*2));
}
for(const id of ['vfx','vstrength','vfxtext'])el(id).onchange=()=>{
    if(!el('vstrength').value||!el('vstrength').validity.valid)return syncPanel();
    return compose('fx',{preset:el('vfx').value,strength:el('vstrength').valueAsNumber,text:el('vfxtext').checked});
};
el('vratio').onchange=e=>compose('format',{ratio:e.target.value});
el('vkeys').onchange=e=>{if(e.target.value!==''){stopPlayback();head=+e.target.value;refresh();}};
for(const [id,action] of Object.entries({vapply:'base',vkey:'key',vdrop:'drop',vreset:'reset'})){
    el(id).onclick=()=>compose(action,{value:Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.valueAsNumber]))});
}
el('vfill').onclick=()=>{
    const c=clips().find(v=>v.id===selected);
    const value={...pose(state.scene.looks[selected],c.start+head-c.at)};
    const ar=state.assets[c.asset].aspect*(100-value.left-value.right)/(100-value.top-value.bottom);
    const a=value.angle*Math.PI/180,cos=Math.abs(Math.cos(a)),sin=Math.abs(Math.sin(a));
    const r=monitor.canvas.width/monitor.canvas.height;
    const cover=Math.max((r*cos+sin)/ar,r*sin+cos);
    const fit=Math.min(r/(ar*cos+sin),1/(ar*sin+cos));
    value.zoom=Math.min(500,Math.ceil(100*cover/fit));value.x=value.y=0;
    return compose(state.scene.looks[selected]?.keys.length?'key':'base',{value});
};
el('vset').onclick=()=>compose('fade',{duration:el('vdur').valueAsNumber,color:el('vfade').value});
el('vcues').onchange=e=>{
    stopPlayback();cueIndex=+e.target.value;
    if(cueIndex>=0)head=Math.min(length()-1,state.scene.cues[cueIndex].start);
    refresh();
};
el('vwrite').onclick=()=>compose('text',{index:cueIndex,text:el('vbody').value,kind:el('vkind').value,
    start:el('vstart').valueAsNumber,end:el('vend').valueAsNumber});
el('vremove').onclick=()=>compose('remove',{index:cueIndex});
el('vimport').onclick=()=>el('vsrt').click();
el('vsrt').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';
    if(!f)return;
    try{
        if(f.size>1024*1024)throw Error('SRT exceeds 1 MiB');
        await compose('srt',{cues:parseSRT(await f.text(),state.plan)});
    }catch(error){status(error.message);}
};

async function versions(){
    const rows=await request({op:'list'});
    const list=el('vlist');
    list.replaceChildren(...rows.map(r=>new Option((r.draft?'Draft · ':'')+r.name+' · '+new Date(r.time).toLocaleString(),r.id)));
    el('vopen').disabled=!rows.length;
    list.onchange=()=>{el('vopen').textContent=list.value.startsWith('draft')?'Recover':'Open';};
    list.onchange();
}
el('vsave').onclick=()=>edit('save',head,null,{name:el('vname').value});
el('vnew').onclick=()=>edit('new');
el('vopen').onclick=()=>edit('open',head,null,{version:el('vlist').value});
function reviewText(report){
    const labels={AUDIO_LOW:'Low loudness',AUDIO_HIGH:'High loudness',AUDIO_PEAK:'True peak above limit',
        AUDIO_CLIP:'Full-scale samples',AUDIO_SILENT:'Silent track',AUDIO_SILENCE:'Silence',AUDIO_REMOVED:'Sound removed',
        AUDIO_TIMEOUT:'Audio timeout',AUDIO_DECODE:'Audio decode failed',AUDIO_METER:'Meter unavailable',
        AV_OFFSET:'A/V offset',AV_LENGTH:'A/V duration mismatch',LOW_CONTRAST:'Low subtitle contrast',NO_SUBTITLE_FRAME:'No picture behind subtitle',POSSIBLE_FREEZE:'Possible freeze',BLACK_FRAME:'Near-black frame',WHITE_FRAME:'Near-white frame',
        VISUAL_TIMEOUT:'Frame check timed out',VISUAL_DECODE:'Frame check failed',INPUT_LIMIT:'Too many media inputs (max 48)',VIDEO_GAP:'Black gap',AUDIO_GAP:'Audio gap',TEXT_SQUEEZE:'Compressed text',SMALL_TEXT:'Small text',OUTSIDE_FRAME:'Outside frame',EMPTY_TEXT:'Empty text',TEXT_OVERLAP:'Overlapping text'};
    const rows=report.findings.slice(0,8).map(f=>'F'+f.start+'–'+(f.end-1)+' · '+f.kind+' · '+labels[f.code]+
        (f.delayMs!=null?' · '+f.delayMs+' ms':f.px?' · '+f.px+' px':f.scale?' · '+Math.round(100*f.scale)+'% width':''));
    return ['Preflight · '+report.verdict+' · '+report.count+' warnings',...rows,
        ...(report.count>rows.length?['+'+(report.count-rows.length)+' more']:[])].join('\n');
}
async function showSheet(report){
    const sheet=report.visual?.sheet;
    if(!sheet&&!report.audio?.correction&&!report.audio?.dynamic)return;
    const dialog=document.createElement('dialog');
    dialog.className='contact-sheet';
    const close=document.createElement('button');
    close.textContent='×';close.setAttribute('aria-label','Close contact sheet');
    close.onclick=()=>dialog.close();
    const canvas=document.createElement('canvas');
    if(sheet){
    const bytes=Uint8Array.from(atob(sheet.base64),c=>c.charCodeAt(0));
    const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
    canvas.width=image.width;canvas.height=image.height;
    canvas.getContext('2d').drawImage(image,0,0);image.close();
    const freeze=report.visual.freeze;
    dialog.append(close,'CHECK  ·  '+report.verdict+'  ·  '+report.visual.checked+' FRAMES  ·  '+
        (freeze?.checked||0)+'/'+(freeze?.expected||0)+' VIDEO FRAMES · '+
        (report.visual.contrast?.checked||0)+' SUBS · MIN CONTRAST '+(report.visual.contrast?.minimum?.toFixed(2)??'–'),canvas);
    }else dialog.append(close,'CHECK · '+report.verdict);
    const a=report.audio;
    if(a){
        const row=document.createElement('div');
        row.textContent=a.status==='CHECKED'?
            'AUDIO  '+(a.integratedLUFS??'–')+' LUFS  ·  '+(a.truePeakDBTP??'–')+' dBTP  ·  CLIP '+a.clippedSampleFrames+
            '  ·  SILENCE '+a.silence.count+'  ·  A/V '+(a.sync.matchedFrames||a.sync.offsetFrames?a.sync.maxOffsetMs+' ms':'N/A'):
            'AUDIO  '+a.status.replaceAll('_',' ');
        dialog.append(row);
        for(const fix of [a.dynamic,a.correction]){
        if(fix&&report.verdict!=='BLOCKED'){
            const details={gainDb:fix.gainDb,align:fix.align,...(fix.limiter?{limiter:true}:{})};
            const bar=document.createElement('div'),preview=document.createElement('button'),apply=document.createElement('button');
            preview.textContent='▶ Preview';apply.textContent='✓ Apply';
            bar.className='audio-fix';
            const signed=x=>(x>0?'+':'')+x;
            bar.append((fix.limiter?'LIMIT −2 dB  ':'STATIC  ')+signed(fix.deltaDb)+' dB'+(fix.align?'  ·  '+signed(fix.shiftFrames)+' frames':'')+'  ·  ⌘Z Undo',preview,apply);
            preview.onclick=()=>{dialog.close();if(fix.align)head=0;togglePlayback(details);};
            apply.onclick=()=>{dialog.close();edit('correct',head,details);};
            dialog.append(bar);
        }
        }
    }
    for(const f of report.findings.filter(f=>f.code==='POSSIBLE_FREEZE')){
        const row=document.createElement('div');
        row.textContent='Possible freeze · F'+f.start+'–'+(f.end-1);
        dialog.append(row);
    }
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();
}
el('vcheck').onclick=async()=>{
    if(!state||busy||!clips().length)return;
    stopPlayback();busy=true;
    try{
        status('Checking video, subtitles and audio…');
        const report=await request({op:'preflight',contactSheet:true});
        if(report.count){head=report.findings[0].start;window.alert(reviewText(report));}
        await showSheet(report);
        status('Preflight · '+report.verdict+' · '+report.count+' warnings'+
            (report.visual?' · '+report.visual.checked+'/'+report.visual.selected+' frames checked':''));
    }catch(error){status(error.message);}
    finally{busy=false;refresh();}
};
el('vexport').onclick=async()=>{
    if(!state||busy||!clips().length)return;
    stopPlayback();busy=true;status('Rendering MP4…');
    try{
        let result=await request({op:'export'});
        if(result?.blocked){
            if(result.preflight.verdict==='BLOCKED'){status('Render blocked');window.alert(reviewText(result.preflight));return;}
            if(!window.confirm(reviewText(result.preflight)+'\n\nExport anyway?')){
                head=result.preflight.findings[0].start;status('Review timeline before export');return;
            }
            result=await request({op:'export',allowReview:true});
        }
        const aac=result?.encodedAudio;
        status(result?'Saved · QC '+(result.postflight?.verdict??'–')+' · '+(aac?'AAC '+aac.verdict+' · '+(aac.integratedLUFS??'–')+' LUFS · '+(aac.truePeakDBTP??'–')+' dBTP · ':'')+result.width+'×'+result.height+' · '+result.frames+' frames':'Cancelled');
    }catch(error){status(error.message);}
    finally{busy=false;refresh();}
};

el('vtransfer').onchange=async e=>{
    const op=e.target.value;e.target.value='';
    if(!op||busy)return;
    if(op!=='pack')return edit(op,head,null,{version:el('vlist').value});
    stopPlayback();busy=true;
    try{
        const result=await request({op});
        status(result?'Packaged · '+result.sources+' sources':'Cancelled');
    }catch(error){status(error.message);}
    finally{busy=false;}
};


export async function appendStill(bytes,seconds){
    if(busy)throw Error('Video is busy');
    if(desk.open)desk.close();
    desk.dataset.fromPhoto='yes';el('vx').textContent='Back to Photo';desk.showModal();
    if(!state)await edit('state');
    if(!await edit('photo-append',head,null,{bytes,seconds}))throw Error('Could not append still');
}
el('vphoto').onclick=async()=>{
    if(!state||busy)return;
    stopPlayback();
    const at=head,c=clips().find(v=>v.video&&v.at<=at&&at<end(v));
    if(!c)return status('Select a video frame');
    busy=true;clearTimeout(timer);sequence++;
    try{
        const data=await request({op:'frame',id:c.id,at,photo:true});
        const bmp=await createImageBitmap(new Blob([data],{type:'image/png'}));
        const frame=document.createElement('canvas');
        try{paint(frame.getContext('2d'),state,at,bmp,2);}finally{bmp.close();}
        const file={name:'Frame '+at,png:frame.toDataURL('image/png').split(',')[1]};
        const {receiveFrame}=await import('./composition.mjs');
        await receiveFrame(file);
        if(desk.dataset.fromPhoto==='yes')desk.close();
    }catch(e){status(e.message);}
    finally{busy=false;}
};
