import {openPCM,scan,mix,rate,overview,amplitude,splitPCM} from './audio_pcm.mjs';
const full=()=>clips.length>=256||new Set(clips.map(c=>c.id)).size>=16;
const $=id=>document.getElementById('au-'+id);
const desk=document.getElementById('audio-desk'), canvas=$('grid'), scroll=$('scroll');
const g=canvas.getContext('2d'), sources=[], history=[], future=[];
let markers=[],bpm=120,draft=crypto.randomUUID(),revision=0,overdub=false;
let fx={enabled:false},lanes={},mic=null;
let clips=[],selected=-1,head=0,range=null,loop=false,zoom=1,drag,context,run,loading=false;
const row=108, top=34;
const end=c=>c.at+c.end-c.start;
const duration=()=>Math.max(1,...clips.map(end));
const fmt=n=>new Date(Math.floor(n*1000/rate)).toISOString().slice(11,23);
const scale=()=>scroll.clientWidth*zoom/Math.max(duration(),rate);
const x=n=>n*scale()-scroll.scrollLeft;
const frame=e=>Math.max(0,Math.round((e.clientX-canvas.getBoundingClientRect().left+scroll.scrollLeft)/scale()));
const message=s=>$('status').textContent=s;
function snapshot(){return structuredClone({markers,bpm,draft,fx,lanes,clips,selected,head,range,name:$('name').value});}
function checkpoint(before=snapshot(),save=true){
    if(save)queueMicrotask(autosave);
    history.push(before);
    if(history.length>80)history.shift();
    future.length=0;
    const retained=new Set([...clips,...history.flatMap(h=>h.clips)].map(c=>c.id));
    sources.forEach((s,id)=>{if(!retained.has(id))sources[id]=null;});
}
function restore(from,to){
    if(!from.length)return;
    stop();to.push(snapshot());
    const state=from.pop();
    $('name').value=state.name;
    ({markers,bpm,draft,fx,lanes,clips,selected,head,range}=state);syncFX();refreshMarkers();autosave();
    draw();
}
function draw(){
    if(!desk.open)return;
    if(native)updateScope();
    const c=clips[selected], width=scroll.clientWidth,height=scroll.clientHeight;
    $('space').style.width=Math.ceil(Math.max(duration(),rate)*scale())+'px';
    $('space').style.height=top+row*Math.max(1,...clips.map(c=>c.lane+1))+'px';
    const ratio=window.devicePixelRatio||1;
    if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){
        canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
    }
    g.setTransform(ratio,0,0,ratio,0,0);
    g.clearRect(0,0,width,height);
    g.font='12px monospace';g.textBaseline='middle';
    if(!clips.length){
        g.fillStyle='#b9f6b9';g.fillText('Add a WAV to begin',24,80);
    }
    const step=[.001,.005,.01,.05,.1,.25,.5,1,2,5,10,30,60,120,300,600,1800,3600,7200].find(v=>v*rate*scale()>110)||10800;
    for(let n=Math.floor(scroll.scrollLeft/(step*rate*scale()))*step*rate;x(n)<width;n+=step*rate){
        g.fillStyle='#26312e';g.fillRect(x(n),top,1,height);
        g.fillStyle='#b1beb9';g.fillText(fmt(n),x(n)+5,17);
    }
    g.save();g.beginPath();g.rect(0,top,width,height);g.clip();
    clips.forEach((clip,i)=>{
        const src=sources[clip.id],left=x(clip.at),right=x(end(clip));
        const y=top+row*clip.lane-scroll.scrollTop;
        if(right<0||left>width||y>height||y+row<top)return;
        const color=clip.lane%2?'#9acbf4':'#aff2ba';
        g.fillStyle=clip.lane%2?'#172936':'#162c22';g.fillRect(left,y,right-left,row-5);
        g.fillStyle=i===selected?color:'#35423e';g.fillRect(left,y,right-left,24);
        g.save();g.beginPath();g.rect(left,y,right-left,24);g.clip();
        g.fillStyle=i===selected?'#101918':'#eee';
        g.fillText((clip.lane+1)+(lanes[clip.lane]?.enabled?' FX   ':'   ')+src.file.name+'   '+Math.round(100*clip.gain)+'%',Math.max(left,0)+8,y+12);
        g.restore();g.fillStyle=color;
        const level=overview(src,scale()),p=level.peaks,unit=level.stride*scale();
        const origin=left-clip.start*scale();
        for(let j=Math.max(0,Math.floor((Math.max(0,left)-origin)/unit));j<level.ready/2;j++){
            const l=origin+j*unit;
            if(l>=Math.min(right,width))break;
            const a=Math.max(left,l),b=Math.min(right,l+unit);
            const gain=amplitude(clip,Math.max(0,Math.floor((a-left)/scale())));
            const hi=Math.max(-36,Math.min(36,p[j*2+1]*gain*36/32768));
            const lo=Math.min(36,Math.max(-36,p[j*2]*gain*36/32768));
            g.fillRect(a,y+64-hi,Math.max(1,b-a),Math.max(1,hi-lo));
        }
        if(i===selected){g.strokeStyle=color;g.strokeRect(left+.5,y+.5,right-left-1,row-6);}
    });
    g.restore();
    for(const [index,m] of markers.entries()){
        const pos=x(m.at);
        if(pos<0||pos>width)continue;
        g.fillStyle='#ffcb71';g.fillRect(pos,top-9,1,height-top+9);
        g.fillRect(pos-3,top-9,7,7);
        if(String(index)===$('marks').value)g.fillText(m.label,pos+6,top-6);
    }
    if(range){
        g.fillStyle='#ffc56036';g.fillRect(x(range[0]),0,x(range[1])-x(range[0]),height);
        g.fillStyle='#ffc560';for(const n of range)g.fillRect(x(n),0,1,height);
    }
    g.fillStyle='#fff';g.fillRect(Math.min(width-1,x(head)),0,1.5,height);
    $('clock').textContent=fmt(head);
    $('range').textContent=range?fmt(range[0])+' — '+fmt(range[1])+' · '+(range[1]-range[0])+' samples':c?'Clip '+fmt(c.at)+' — '+fmt(end(c)):'No clip selected';
    $('play').textContent=run?'Ⅱ Pause':'▶ Play';
    $('play').disabled=!clips.length;
    $('loop').setAttribute('aria-pressed',String(loop));
    $('split').disabled=!c||head<=c.at||head>=end(c)||clips.length>=256;
    $('trim').disabled=!range||!c||range[1]<=c.at||range[0]>=end(c);
    $('remove').disabled=$('gain').disabled=!c;
    if(document.activeElement!==$('gain'))$('gain').value=Math.round((c?.gain??1)*100);
    $('level').textContent=$('gain').value+'%';
    $('undo').disabled=!history.length;$('redo').disabled=!future.length;
    $('open').disabled=loading||full()||!!mic;
    $('overdub').disabled=!!mic||!clips.length||loading;
    $('mark').disabled=$('beats').disabled=!clips.length||markers.length>=256;
    $('mic').disabled=loading||!!mic?.stopping||(!mic&&full());
    $('analysis').disabled=loading||!clips.length;
    $('save').disabled=$('export').disabled=loading||!clips.length||clips.some(c=>!sources[c.id].meta);
    $('load').disabled=loading||!$('list').value;
    for(const [id,key] of [['in','fadeIn'],['out','fadeOut']]){
        $(id).disabled=!c;
        if(document.activeElement!==$(id))$(id).value=Math.round((c?.[key]||0)/48);
    }
}
function stop(){
    if(run){
        if(run.preparing){
            request('cancel-preview').catch(()=>{});
            syncFX();
        }
        clearTimeout(run.timer);
        for(const node of run.nodes)node.stop();
        run=null;
    }
    draw();
}
async function play(){
    if(run)return stop();
    if(!clips.length)return;
    const [a,b]=range||[0,duration()];
    if(head<a||head>=b)head=a;
    const state=run={nodes:new Set(),first:head};
    try{
        context??=new AudioContext({sampleRate:rate});
        await context.resume();
        if(run!==state)return;
        let material=sources,timeline=clips;
        if(wet()){
            draw();
            $('meter').textContent='Preparing processed mix…';
            state.preparing=true;
            const result=await request('preview',{project:project()});
            state.preparing=false;
            if(run!==state)return;
            material=[{file:pcmFile(result),offset:0,channels:2}];
            timeline=[{at:0,start:0,end:result.frames,id:0,gain:1}];
            showMeter(result);
        }
        let pos=head,queued=0;
        async function fill(){
            if(run!==state)return;
            while(run===state && (!state.time||state.time+queued/rate<context.currentTime+.65)){
                if(pos>=b){if(!loop)break;pos=a;}
                const until=Math.min(pos+rate,b);
                const pair=await mix(timeline,material,pos,until);
                if(run!==state)return;
                const buf=context.createBuffer(2,until-pos,rate);
                pair.forEach((arr,i)=>buf.copyToChannel(arr,i));
                const node=context.createBufferSource();
                node.buffer=buf;node.connect(context.destination);
                node.onended=()=>state.nodes.delete(node);
                state.nodes.add(node);
                state.time??=context.currentTime+.05;
                if(state.time+queued/rate<context.currentTime)throw Error('Playback stopped · source too slow');
                node.loop=loop&&pos===a&&until===b;
                node.start(state.time+queued/rate);
                queued+=until-pos;pos=until;
                if(node.loop)return;
            }
            if(pos<b||loop)state.timer=setTimeout(()=>fill().catch(fail),120);
        }
        function tick(){
            if(run!==state)return;
            const n=state.first+Math.max(0,Math.floor((context.currentTime-state.time)*rate));
            if(!loop&&n>=b){head=b;stop();return;}
            head=n>=b?a+(n-a)%(b-a):n;
            if(x(head)>scroll.clientWidth||x(head)<0)scroll.scrollLeft=head*scale();
            draw();requestAnimationFrame(tick);
        }
        await fill();tick();
    }catch(error){fail(error);}
    function fail(error){if(run===state){stop();syncFX();message(error.message);}}
}
function hit(e){
    const y=e.clientY-canvas.getBoundingClientRect().top;
    const laneY=y-top+scroll.scrollTop, t=Math.min(duration(),frame(e));
    const i=y<top?-1:clips.findLastIndex(c=>c.lane===Math.floor(laneY/row)&&t>=c.at&&t<end(c));
    return {i,t,move:i>=0&&laneY%row<24};
}
canvas.onpointerdown=e=>{
    if(e.button||drag)return;
    stop();const {i,t,move}=hit(e);
    const before=snapshot();
    if(i>=0)selected=i;
    drag={before,t,move,id:e.pointerId,unit:scale(),left:e.clientX};
    if(!move){head=t;range=null;}
    canvas.setPointerCapture(e.pointerId);draw();
};
canvas.onpointermove=e=>{
    if(!drag){canvas.style.cursor=hit(e).move?'grab':'crosshair';return;}
    if(e.pointerId!==drag.id)return;
    if(drag.move){
        const c=clips[selected],base=drag.before.clips[selected];
        const at=Math.min(rate*12*3600-(c.end-c.start),Math.max(0,base.at+Math.round((e.clientX-drag.left)/drag.unit)));
        if(!clips.some(other=>other!==c&&other.lane===c.lane&&other.at<at+c.end-c.start&&end(other)>at)){
            c.at=at;head=at;range=null;
        }
    }else{
        const t=Math.min(duration(),frame(e));
        range=t===drag.t?null:[Math.min(t,drag.t),Math.max(t,drag.t)];
        head=range?.[0]??t;
    }
    draw();
};
canvas.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(drag.move&&clips[selected].at!==drag.before.clips[selected].at)checkpoint(drag.before);
    drag=null;draw();
};
canvas.onlostpointercapture=()=>{
    if(drag){({clips,selected,range,head}=drag.before);drag=null;draw();}
};
$('split').onclick=()=>{
    stop();checkpoint();
    clips.splice(selected,1,...splitPCM(clips[selected],head));
    selected++;range=null;draw();
};
$('trim').onclick=()=>{
    stop();checkpoint();
    const c=clips[selected],a=Math.max(range[0],c.at),b=Math.min(range[1],end(c));
    c.left=(c.left||0)+a-c.at;c.right=(c.right||0)+end(c)-b;
    c.end=c.start+b-c.at;c.start+=a-c.at;c.at=a;
    head=a;range=[a,b];draw();
};
$('remove').onclick=()=>{
    stop();checkpoint();clips.splice(selected,1);selected=clips.length-1;
    for(const lane of Object.keys(lanes))if(!clips.some(c=>c.lane===Number(lane)))delete lanes[lane];
    range=null;head=Math.min(head,duration());draw();
};
$('gain').onpointerdown=()=>stop();
$('gain').onblur=draw;
$('gain').onchange=()=>{
    const v=Number($('gain').value);stop();checkpoint();clips[selected].gain=v/100;draw();
};
$('undo').onclick=()=>restore(history,future);
$('redo').onclick=()=>restore(future,history);
$('play').onclick=play;
$('loop').onclick=()=>{const playing=!!run;stop();loop=!loop;draw();if(playing)play();};
function resize(value){
    zoom=Math.max(1,Math.min(value,8192));draw();
    scroll.scrollLeft=head*scale()-scroll.clientWidth/2;
}
$('plus').onclick=()=>resize(zoom*2);
$('minus').onclick=()=>resize(zoom/2);
$('fit').onclick=()=>resize(1);
$('open').onclick=()=>$('files').click();
$('files').onchange=async e=>{
    const files=[...e.target.files];e.target.value='';
    if(loading)return;
    stop();loading=true;draw();
    try{
        for(const file of files){
            if(full())throw Error('16 sources or 256 clips');
            const src=await openPCM(file);
            stop();checkpoint();
            const lane=Math.max(-1,...clips.map(c=>c.lane))+1;
            clips.push({lane,id:sources.push(src)-1,at:0,start:0,end:src.frames,gain:1});
            selected=clips.length-1;head=0;range=null;
            scroll.scrollTop=lane*row;draw();
            let last=0;
            await scan(src,p=>{
                if(performance.now()-last>100||p===1){
                    last=performance.now();message(file.name+' · '+Math.round(p*100)+'%');draw();
                }
                return sources.includes(src);
            });
        }
    }catch(err){message(err.message);}
    finally{loading=false;draw();}
};
document.getElementById('audio-edit').onclick=()=>{
    document.getElementById('preview').pause();
    desk.showModal();draw();canvas.focus();
    if(native&&!loading)versions().catch(e=>message(e.message));
};
function leave(){
    if(mic){finishMic(mic);return;}
    stop();
    context?.suspend();
    desk.close();
}
$('close').onclick=leave;
desk.oncancel=e=>{e.preventDefault();leave();};
scroll.onscroll=draw;
new ResizeObserver(draw).observe(scroll);
window.addEventListener('keydown',e=>{
    if(!desk.open||loading||mic||$('analyzer')?.open)return;
    if(e.target.matches('input,select'))return;
    if(drag){e.preventDefault();e.stopImmediatePropagation();return;}
    const key=e.key.toLowerCase();
    const id=(e.metaKey||e.ctrlKey)?(key==='z'?(e.shiftKey?'redo':'undo'):null):
        ({' ':'play',s:'split',l:'loop',m:'mark',backspace:'remove',delete:'remove'})[key];
    if(id){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)$(id).click();}
},true);

const native=!!window.studio?.command;
const request=(action,data={})=>window.studio.command('audio-project',{action,...data});
for(const [id,key,other] of [['in','fadeIn','fadeOut'],['out','fadeOut','fadeIn']]){
    $(id).onchange=()=>{
        const c=clips[selected],frames=Math.max(0,Math.round(Number($(id).value)*48));
        stop();checkpoint();
        c.left=c.right=0;
        c[key]=Math.min(frames,c.end-c.start);
        c[other]=Math.min(c[other]||0,c.end-c.start-c[key]);
        $(id).blur();draw();
    };
}
function project(){
    const ids=[...new Set(clips.map(c=>c.id))];
    const tracks=Object.entries(lanes).map(([lane,fx])=>({lane:Number(lane),fx})).filter(t=>clips.some(c=>c.lane===t.lane));
    return {schema:'tonfeld-audio/1',markers,bpm,cursor:head,fx,tracks,name:$('name').value.trim()||'Mix',
        sources:ids.map(i=>sources[i].meta),range,
        clips:clips.map(c=>({...c,id:ids.indexOf(c.id)}))};
}
async function versions(id){
    const rows=await request('list');
    $('list').replaceChildren(...rows.map(r=>new Option((r.draft?'Draft · ':'')+r.name+' · '+new Date(r.time??Number(r.id.slice(0,13))).toLocaleString(),r.id)));
    if(id)$('list').value=id;
    $('list').onchange=()=>{$('load').textContent=$('list').value.startsWith('draft-')?'Recover':'Open';};
    $('list').onchange();
    if(!clips.length&&rows[0]?.draft)message('Autosaved edit available · Recover to review');
    draw();
}
async function job(label,fn){
    if(loading)return;
    stop();loading=true;message(label);draw();
    for(const child of desk.children)if(!child.contains($('close')))child.inert=true;
    try{await fn();}catch(e){message(e.message);}
    finally{loading=false;for(const child of desk.children)child.inert=false;draw();}
}
function pcmFile(meta){
    return {name:meta.name,slice:(offset,end)=>({arrayBuffer:async()=>{
        const bytes=await request('read',{key:meta.key,offset,count:end-offset});
        return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    }})};
}
async function source(meta){
    const file=pcmFile(meta);
    const stride=Math.max(256,2**Math.ceil(Math.log2(meta.frames/200000)));
    const src={file,meta,channels:2,frames:meta.frames,offset:0,stride,ready:0,
        peaks:new Int16Array(2*Math.ceil(meta.frames/stride))};
    let last=0;
    await scan(src,p=>{
        if(performance.now()-last>150){last=performance.now();message(meta.name+' · '+Math.round(p*100)+'%');}
        return true;
    });
    return src;
}
$('project').hidden=!native;
if(native){
    $('open').textContent='＋ Add audio';
    message('WAV · FLAC · MP3 · M4A · AAC · OGG · Opus · AIFF · AUP3');
    $('open').onclick=()=>job('Importing…',async()=>{
        const meta=await request('add',{empty:clips.length===0});
        if(!meta)return message('Cancelled');
        if(meta.schema==='tonfeld-audio/1'){
            if(clips.length)throw Error('Open AUP3 in an empty timeline to protect your current edit');
            return loadAudioProject(meta,'aup3');
        }
        const src=await source(meta);
        stop();checkpoint();
        const lane=Math.max(-1,...clips.map(c=>c.lane))+1;
        clips.push({lane,id:sources.push(src)-1,at:0,start:0,end:src.frames,gain:1});
        selected=clips.length-1;head=0;range=null;
        message(meta.name);draw();scroll.scrollTop=lane*row;
    });
    $('save').onclick=()=>job('Saving…',async()=>{
        const id=await request('save',{project:project()});
        await versions(id);message('Version saved on this Mac');
    });
    $('load').onclick=()=>job('Opening…',async()=>{
        const id=$('list').value;
        await loadAudioProject(await request('open',{id}),id);
    });
    async function loadAudioProject(p,id){
        const loaded=[];
        for(const meta of p.sources)loaded.push(await source(meta));
        stop();checkpoint(snapshot(),false);
        draft=crypto.randomUUID();
        revision++;
        markers=p.markers||[];bpm=p.bpm||120;refreshMarkers();
        $('draft').textContent=id==='aup3'?'Imported · Save version':id.startsWith('draft-')?'Recovered · Save version':'Saved version';
        const offset=sources.length;
        sources.push(...loaded);
        clips=p.clips.map(c=>({...c,id:c.id+offset}));
        lanes=Object.fromEntries((p.tracks||[]).map(t=>[t.lane,t.fx]));
        $('scope').value='';fx=p.fx??{enabled:false};syncFX();
        $('name').value=p.name;range=p.range||null;head=Math.min(p.cursor??range?.[0]??0,duration());
        selected=0;scroll.scrollTop=0;resize(1);message('Opened '+p.name);
    }
    $('export').onclick=()=>job('Exporting mix…',async()=>{
        const r=await request('export',{project:project(),format:$('format').value});
        if(r&&r.peak!==undefined)showMeter(r);
        message(r?(r.clipped?'Clipping: '+r.clipped+' samples · ':'Saved · ')+r.output:'Cancelled');
        $('status').title=$('status').textContent;
    });
}

const presets={
    flat:{enabled:false},
    voice:{enabled:true,cut:80,noise:8,floor:-50,deEss:.25,eq:[0,-2,0,2,1],threshold:-18,ratio:3,target:-16,ceiling:-1},
    podcast:{enabled:true,cut:70,noise:5,floor:-55,deEss:.35,eq:[1,-1,0,1,0],threshold:-20,ratio:4,target:-16,ceiling:-1.5},
    music:{enabled:true,eq:[0,0,0,0,0],target:-14,ceiling:-1}
};
const controls=[];
function updateFX(next){
    const wasPlaying=!!run;
    stop();checkpoint();
    if($('scope').value==='')fx=next;else lanes[$('scope').value]=next;
    syncFX();draw();
    if(wasPlaying)play();
}
function wet(){return fx.enabled||clips.some(c=>lanes[c.lane]?.enabled);}
function targetFX(){return $('scope').value===''?fx:lanes[$('scope').value]||{enabled:false};}
function updateScope(){
    const scope=$('scope'),ids=[...new Set(clips.map(c=>c.lane))].sort((a,b)=>a-b);
    const key=ids.join(',');
    if(scope.dataset.lanes===key)return;
    const old=scope.value;
    scope.dataset.lanes=key;
    scope.replaceChildren(new Option('Master',''),...ids.map(id=>new Option('Track '+(id+1),id)));
    if(old!==''&&ids.includes(Number(old)))scope.value=old;
    syncFX();
}
function syncFX(){
    if(!native)return;
    const fx=targetFX();
    $('preset').value=Object.keys(presets).find(k=>JSON.stringify(presets[k])===JSON.stringify(fx))||'custom';
    $('bypass').textContent=fx.enabled?'FX on':'FX off';
    $('bypass').setAttribute('aria-pressed',String(!!fx.enabled));
    $('meter').textContent=wet()?'Play to hear processed mix':'Original mix';
    for(const refresh of controls)refresh();
}
function showMeter(r){
    const peak=r.peak>0?(20*Math.log10(r.peak)).toFixed(1):'−∞';
    const level=r.inputLUFS===null?'LUFS unavailable · ':r.inputLUFS===undefined?'':
        'Before gain '+r.inputLUFS+' LUFS · '+(r.gainDb>=0?'+':'')+r.gainDb.toFixed(1)+' dB · ';
    $('meter').textContent=level+'Peak '+peak+' dBFS'+(r.clipped?' · Clipped '+r.clipped:'');
}
function control(group,key,title,min,max,step,initial,optional=false){
    const row=document.createElement('label'),slider=document.createElement('input'),value=document.createElement('output');
    const band=typeof key==='number';
    slider.type='range';slider.min=min;slider.max=max;slider.step=step;
    slider.id='au-fx-'+key;
    slider.setAttribute('aria-label',title);
    row.append(title,slider,value);$(group).append(row);
    const display=()=>{value.textContent=optional&&Number(slider.value)===min?'Off':slider.value;};
    slider.oninput=display;
    slider.onchange=()=>{
        const fx=targetFX(),n=Number(slider.value),next={...fx,enabled:true};
        if(band){next.eq=[...(fx.eq||[0,0,0,0,0])];next.eq[key]=n;}
        else if(optional&&n===min)delete next[key];
        else next[key]=n;
        updateFX(next);
    };
    controls.push(()=>{const fx=targetFX();slider.value=(band?fx.eq?.[key]:fx[key])??initial;display();});
}
if(native){
    $('effects').hidden=false;
    $('panel').onclick=()=>{
        $('rack').hidden=!$('rack').hidden;
        $('panel').setAttribute('aria-expanded',String(!$('rack').hidden));
        $('panel').textContent=$('rack').hidden?'FX ▸':'FX ▾';
    };
    $('preset').onchange=()=>updateFX(structuredClone(presets[$('preset').value]));
    $('scope').onchange=syncFX;
    $('bypass').onclick=()=>updateFX({...targetFX(),enabled:!targetFX().enabled});
    control('voice','cut','Cut Hz',0,180,20,0);
    control('voice','noise','Noise dB',0,24,1,0);
    control('voice','floor','Floor dB',-75,-25,1,-50);
    control('voice','deEss','De-ess',0,1,.05,0);
    ['100 Hz','300 Hz','1 kHz','3 kHz','10 kHz'].forEach((label,i)=>control('eq',i,label,-12,12,1,0));
    control('comp','threshold','Start dB',-48,0,1,-18);
    control('comp','ratio','Ratio',1,12,.5,1);
    control('master','target','LUFS',-31,-10,1,-31,true);
    control('master','ceiling','Limit dB',-12.5,0,.5,-12.5,true);
    syncFX();
}

async function analyze(){
    const scope=$('scope').value,p=project();
    let timeline=clips,material=sources;
    if(scope!==''){
        const lane=Number(scope);
        timeline=clips.filter(c=>c.lane===lane);
        p.clips=p.clips.filter(c=>c.lane===lane);
        p.fx={enabled:false};p.tracks=p.tracks.filter(t=>t.lane===lane);
        p.range=null;
    }
    const last=Math.max(...timeline.map(end));
    const a=range?.[0]??(head>=last?0:head),b=Math.min(range?.[1]??last,last,a+rate*30);
    if(b-a<64)throw Error('Select audio on this track');
    if(p.fx.enabled||p.tracks.some(t=>t.fx.enabled)){
        const result=await request('preview',{project:p});
        material=[{file:pcmFile(result),offset:0,channels:2}];
        timeline=[{at:0,start:0,end:result.frames,id:0,gain:1}];
    }
    const pair=[new Float32Array(b-a),new Float32Array(b-a)];
    for(let i=a;i<b;i+=rate){
        const part=await mix(timeline,material,i,Math.min(i+rate,b));
        part.forEach((v,j)=>pair[j].set(v,i-a));
    }
    const {spectrum,plot}=await import('./audio_spectrum.mjs');
    const render=()=>{
        const data=spectrum(pair,Number($('size').value));
        plot($('graph'),data,a,b,$('mode').value);
        const peak=data.hz===null?'Silence':'Peak '+data.hz.toFixed(1)+' Hz · '+data.level.toFixed(1)+' dBFS';
        $('peak').textContent=peak+' · Hann · '+(rate/data.n).toFixed(2)+' Hz/bin · '+($('mode').value==='map'?'Hz · −96 to 0 dBFS':'dBFS');
    };
    $('title').textContent=$('scope').selectedOptions[0].text+' · '+fmt(a)+' — '+fmt(b);
    $('size').onchange=$('mode').onchange=render;
    $('analyzer').onclose=()=>{
        $('size').onchange=$('mode').onchange=$('graph').onpointermove=null;
    };
    render();message('Analysis complete');
    if(desk.open)$('analyzer').showModal();
}
$('analysis').onclick=()=>job('Analyzing…',analyze);
if(native){
    $('done').onclick=()=>$('analyzer').close();
    $('mic').hidden=false;
    $('mic').onclick=e=>{
        if(mic)return finishMic(mic);
        if(e.isTrusted&&!loading&&!full())startMic();
    };
}
function lockMic(on){
    for(const child of desk.children)if(!child.contains($('mic')))child.inert=on;
    $('close').disabled=on;
    $('mic').setAttribute('aria-pressed',String(on));
    $('mic').textContent=on?'■ Stop':'● Record';
    $('input').hidden=!on;
    $('input').value=0;
    draw();
}
async function startMic(){
    stop();
    const take=mic={backing:overdub&&clips.length>0,at:head,tail:Promise.resolve(),pending:0,frames:0};
    lockMic(true);message('Waiting for microphone…');
    try{
        if(take.backing){
            if(head>=duration())throw Error('Place the cursor inside the backing track');
            message('Preparing backing mix…');
            take.backing=await backing(take);
            if(take.stopping)return;
        }
        await request('mic-start');
        if(take.stopping)return;
        take.stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{
            channelCount:1,autoGainControl:false,noiseSuppression:false,echoCancellation:false
        }});
        if(take.stopping){take.stream.getTracks().forEach(t=>t.stop());return;}
        const ctx=take.ctx=new AudioContext({sampleRate:rate});
        await ctx.audioWorklet.addModule('./audio_capture.mjs');
        await ctx.resume();
        if(take.stopping)return;
        const startFrame=Math.ceil(ctx.currentTime*rate/128)*128+4096;
        const node=take.node=new AudioWorkletNode(ctx,'tonfeld-capture',{processorOptions:{startFrame}});
        take.done=new Promise(resolve=>{
            node.port.onmessage=({data})=>{
                if(data===null)return resolve();
                if(take.error||take.sealed)return;
                if(++take.pending>16){take.error=Error('Recording stopped · disk too slow');finishMic(take);return;}
                let peak=0;for(const x of data)peak=Math.max(peak,Math.abs(x));
                $('input').value=peak/32768;
                take.frames+=data.length/2;
                head=take.at+take.frames;
                draw();
                message('Recording · '+fmt(take.frames)+(peak>=32767?' · Clipping':''));
                take.tail=take.tail.then(()=>request('mic-data',{samples:data}))
                    .catch(e=>{take.error=e;finishMic(take);}).finally(()=>take.pending--);
            };
        });
        take.stream.getAudioTracks()[0].onended=()=>finishMic(take);
        message('Recording · waiting for samples…');
        take.input=ctx.createMediaStreamSource(take.stream);
        take.input.connect(node).connect(ctx.destination);
        if(take.backing)take.backing(ctx,startFrame/rate);
    }catch(error){take.error=error;await finishMic(take);}
}
async function finishMic(take){
    if(take.stopping||take!==mic)return;
    take.stopping=true;
    clearTimeout(take.timer);
    if(take.backing===true)request('cancel-preview').catch(()=>{});
    head=take.at;
    $('overdub').disabled=!!mic||!clips.length||loading;
    $('mark').disabled=$('beats').disabled=!clips.length||markers.length>=256;
    $('mic').disabled=true;
    try{
        if(take.node)take.node.port.postMessage('flush');
        take.stream?.getTracks().forEach(t=>t.stop());
        if(take.done)await Promise.race([take.done,new Promise(resolve=>setTimeout(resolve,700))]);
        take.sealed=true;
        await take.ctx?.close();
        await take.tail;head=take.at;
        if(!take.frames){await request('mic-discard');message(take.error?.message||'No audio captured');return;}
        const meta=await request('mic-stop');
        message('Building waveform…');
        const src=await source(meta);
        checkpoint();
        const lane=Math.max(-1,...clips.map(c=>c.lane))+1;
        clips.push({lane,id:sources.push(src)-1,at:take.at,start:0,end:src.frames,gain:1});
        selected=clips.length-1;head=take.at;range=null;
        draw();scroll.scrollTop=lane*row;
        message((take.error?'Partial recording · ':'Recorded ')+fmt(src.frames));
    }catch(error){
        await request('mic-discard').catch(()=>{});
        message(error.message);
    }finally{mic=null;lockMic(false);}
}

async function autosave(){
    if(!native||!clips.length||clips.some(c=>!sources[c.id]?.meta))return;
    const token=++revision;
    $('draft').textContent='Saving draft…';
    try{
        await request('autosave',{draft,project:project()});
        if(token===revision)$('draft').textContent='Autosaved';
    }catch(error){
        if(token===revision){$('draft').textContent='Draft failed';message(error.message);}
    }
}
function refreshMarkers(selectedAt=markers[0]?.at){
    markers.sort((a,b)=>a.at-b.at);
    $('marks').replaceChildren(...markers.map((m,i)=>new Option(fmt(m.at)+' · '+m.label,i)));
    const index=markers.findIndex(m=>m.at===selectedAt);
    $('marks').selectedIndex=Math.max(index,0);
    $('label').value=markers[$('marks').selectedIndex]?.label||'';
    $('label').disabled=$('unmark').disabled=!markers.length;
    $('bpm').value=bpm;
}
if(native){
    $('cues').hidden=false;
    $('overdub').hidden=false;
    $('overdub').onclick=()=>{
        overdub=!overdub;
        $('overdub').setAttribute('aria-pressed',String(overdub));
        message(overdub?'Use headphones · backing starts at cursor':'Record input only');
    };
    $('name').onchange=autosave;
    $('mark').onclick=()=>{
        const at=Math.min(head,duration());
        if(!markers.some(m=>m.at===at)){
            checkpoint();markers.push({at,label:'Cue '+(markers.length+1)});
        }
        refreshMarkers(at);draw();
    };
    $('marks').onchange=()=>{
        const cue=markers[$('marks').selectedIndex];
        if(!cue)return;
        stop();head=Math.min(duration(),cue.at);range=null;
        $('label').value=cue.label;resize(zoom);
    };
    $('label').onchange=()=>{
        const m=markers[$('marks').selectedIndex];
        if(!m)return;
        checkpoint();m.label=$('label').value.trim()||'Cue';refreshMarkers(m.at);draw();
    };
    $('unmark').onclick=()=>{
        checkpoint();markers.splice($('marks').selectedIndex,1);refreshMarkers();draw();
    };
    $('bpm').onchange=()=>{
        checkpoint();bpm=Math.max(30,Math.min(300,Number($('bpm').value)||120));$('bpm').value=bpm;
    };
    $('beats').onclick=()=>{
        const [start,last]=range||[head,duration()];
        if(last<=start)return message('Choose a range for beats');
        const used=new Set(markers.map(m=>m.at));
        checkpoint();
        for(let i=0;;i++){
            const at=start+Math.round(i*60*rate/bpm);
            if(at>=last)break;
            if(markers.length>=256){message('Marker limit · 256');break;}
            if(!used.has(at))markers.push({at,label:'Beat '+(i+1)});
        }
        refreshMarkers(start);draw();
    };
    refreshMarkers();
}

// Prepare the first block before asking for the mic. Both nodes use the same render clock.
async function backing(take){
    let timeline=clips,material=sources;
    const last=duration();
    if(wet()){
        const result=await request('preview',{project:project()});
        timeline=[{at:0,start:0,end:result.frames,id:0,gain:1}];
        material=[{file:pcmFile(result),offset:0,channels:2}];
    }
    let pos=take.at;
    const read=()=>mix(timeline,material,pos,Math.min(pos+rate,last));
    const first=await read();
    return (ctx,start)=>{
        async function schedule(pair){
            if(take.stopping)return;
            const buf=ctx.createBuffer(2,pair[0].length,rate);
            pair.forEach((v,i)=>buf.copyToChannel(v,i));
            const node=ctx.createBufferSource();
            node.buffer=buf;node.connect(ctx.destination);
            const when=start+(pos-take.at)/rate;
            if(when<ctx.currentTime)throw Error('Backing underrun');
            node.start(when);
            pos+=buf.length;
            if(pos<last){
                take.timer=setTimeout(()=>read().then(schedule).catch(fail),
                    Math.max(0,(start+(pos-take.at)/rate-ctx.currentTime-.65)*1000));
            }
        }
        function fail(e){take.error=e;finishMic(take);}
        schedule(first).catch(fail);
    };
}
