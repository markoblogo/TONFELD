import {openPCM,scan,mix,rate,overview} from './audio_pcm.mjs';
const $=id=>document.getElementById('au-'+id);
const desk=document.getElementById('audio-desk'), canvas=$('grid'), scroll=$('scroll');
const g=canvas.getContext('2d'), sources=[], history=[], future=[];
let clips=[],selected=-1,head=0,range=null,loop=false,zoom=1,drag,context,run,loading=false;
const row=108, top=34;
const end=c=>c.at+c.end-c.start;
const duration=()=>Math.max(1,...clips.map(end));
const fmt=n=>new Date(Math.floor(n*1000/rate)).toISOString().slice(11,23);
const scale=()=>scroll.clientWidth*zoom/Math.max(duration(),rate);
const x=n=>n*scale()-scroll.scrollLeft;
const frame=e=>Math.max(0,Math.round((e.clientX-canvas.getBoundingClientRect().left+scroll.scrollLeft)/scale()));
const message=s=>$('status').textContent=s;
function snapshot(){return structuredClone({clips,selected,head,range});}
function checkpoint(before=snapshot()){
    history.push(before);
    if(history.length>80)history.shift();
    future.length=0;
    const retained=new Set([...clips,...history.flatMap(h=>h.clips)].map(c=>c.id));
    sources.forEach((s,id)=>{if(!retained.has(id))sources[id]=null;});
}
function restore(from,to){
    if(!from.length)return;
    stop();to.push(snapshot());
    ({clips,selected,head,range}=from.pop());
    draw();
}
function draw(){
    if(!desk.open)return;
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
        g.fillText((clip.lane+1)+'   '+src.file.name+'   '+Math.round(100*clip.gain)+'%',Math.max(left,0)+8,y+12);
        g.restore();g.fillStyle=color;
        const level=overview(src,scale()),p=level.peaks,unit=level.stride*scale();
        const origin=left-clip.start*scale();
        for(let j=Math.max(0,Math.floor((Math.max(0,left)-origin)/unit));j<level.ready/2;j++){
            const l=origin+j*unit;
            if(l>=Math.min(right,width))break;
            const a=Math.max(left,l),b=Math.min(right,l+unit);
            const hi=Math.max(-36,Math.min(36,p[j*2+1]*clip.gain*36/32768));
            const lo=Math.min(36,Math.max(-36,p[j*2]*clip.gain*36/32768));
            g.fillRect(a,y+64-hi,Math.max(1,b-a),Math.max(1,hi-lo));
        }
        if(i===selected){g.strokeStyle=color;g.strokeRect(left+.5,y+.5,right-left-1,row-6);}
    });
    g.restore();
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
    $('split').disabled=!c||head<=c.at||head>=end(c)||clips.length>=16;
    $('trim').disabled=!range||!c||range[1]<=c.at||range[0]>=end(c);
    $('remove').disabled=$('gain').disabled=!c;
    if(document.activeElement!==$('gain'))$('gain').value=Math.round((c?.gain??1)*100);
    $('level').textContent=$('gain').value+'%';
    $('undo').disabled=!history.length;$('redo').disabled=!future.length;
    $('open').disabled=loading||clips.length>=16;
}
function stop(){
    if(run){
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
        let pos=head,queued=0;
        async function fill(){
            if(run!==state)return;
            while(run===state && (!state.time||state.time+queued/rate<context.currentTime+.65)){
                if(pos>=b){if(!loop)break;pos=a;}
                const until=Math.min(pos+rate,b);
                const pair=await mix(clips,sources,pos,until);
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
    function fail(error){if(run===state){stop();message(error.message);}}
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
    const c=clips[selected],cut=c.start+head-c.at;
    clips.splice(selected+1,0,{...c,at:head,start:cut});
    c.end=cut;selected++;range=null;draw();
};
$('trim').onclick=()=>{
    stop();checkpoint();
    const c=clips[selected],a=Math.max(range[0],c.at),b=Math.min(range[1],end(c));
    c.end=c.start+b-c.at;c.start+=a-c.at;c.at=a;
    head=a;range=[a,b];draw();
};
$('remove').onclick=()=>{
    stop();checkpoint();clips.splice(selected,1);selected=clips.length-1;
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
            if(clips.length>=16)throw Error('16 clip limit');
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
};
function leave(){
    stop();
    context?.suspend();
    desk.close();
}
$('close').onclick=leave;
desk.oncancel=e=>{e.preventDefault();leave();};
scroll.onscroll=draw;
new ResizeObserver(draw).observe(scroll);
window.addEventListener('keydown',e=>{
    if(!desk.open)return;
    if(drag){e.preventDefault();e.stopImmediatePropagation();return;}
    const key=e.key.toLowerCase();
    const id=(e.metaKey||e.ctrlKey)?(key==='z'?(e.shiftKey?'redo':'undo'):null):
        ({' ':'play',s:'split',l:'loop',backspace:'remove',delete:'remove'})[key];
    if(id){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)$(id).click();}
},true);
