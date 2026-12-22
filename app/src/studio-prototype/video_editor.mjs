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
    monitor.clearRect(0,0,640,360);
    const c=clips().find(v=>v.video&&v.at<=at&&at<end(v));
    if(!c)return;
    timer=setTimeout(async()=>{
        try{
            const data=await request({op:'frame',id:c.id,at,proxy:showProxy});
            const bmp=await createImageBitmap(new Blob([data],{type:'image/jpeg'}));
            const k=Math.min(640/bmp.width,360/bmp.height);
            if(id===sequence)monitor.drawImage(bmp,(640-bmp.width*k)/2,(360-bmp.height*k)/2,bmp.width*k,bmp.height*k);
            bmp.close();
        }catch{if(id===sequence)status('Frame unavailable');}
    },90);
}
async function edit(op,at=head){
    if(busy)return;
    stopPlayback();busy=true;
    try{
        const next=await request({op,id:selected,at});
        if(!next)return;
        state=next;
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
    }catch(e){status(e.message.split('Error: ').pop());}
    finally{busy=false;if(state)refresh();}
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
    if(!state||busy||drag)return;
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
    playback=null;
    player.pause();player.hidden=true;el('vm').hidden=false;
    player.onended=player.onerror=null;
    player.removeAttribute('src');player.load();
    request({op:'stop'}).catch(()=>{});
    el('vplay').textContent='▶ Play';
    status('Stopped');
}
async function togglePlayback(){
    if(playback){stopPlayback();refresh();return;}
    if(!state||busy||drag||!clips().length)return;
    clearTimeout(timer);sequence++;
    const token=playback={};
    const fps=state.plan.num/state.plan.den;
    el('vplay').textContent='■ Stop';
    if(head===length()-1)head=0;
    async function chunk(at){
        status('Preparing preview…');
        try{
            const {data,last}=await request({op:'play',at,proxy:showProxy});
            if(playback!==token)return;
            const url=URL.createObjectURL(new Blob([data],{type:'video/webm'}));
            player.src=url;
            player.onended=()=>{
                if(playback!==token)return;
                if(last<length())chunk(last);
                else{stopPlayback();head=last-1;refresh();status('End of edit');}
            };
            const show=(_,info)=>{
                if(playback!==token||player.src!==url)return;
                head=Math.min(last-1,at+Math.round(info.mediaTime*fps));

                draw();
                player.requestVideoFrameCallback(show);
            };
            try{
                await player.play();
                if(playback===token){
                    player.hidden=false;el('vm').hidden=true;
                    status('Playing · '+(showProxy&&copies.size?'proxy enabled':'original'));
                    player.requestVideoFrameCallback(show);
                }
            }finally{URL.revokeObjectURL(url);}
        }catch(e){if(playback===token){stopPlayback();status(e.message);}}
    }
    await chunk(head);
}
el('vplay').onclick=togglePlayback;
el('vcopy').onclick=()=>{
    const c=clips().find(c=>c.id===selected);
    if(c){stopPlayback();return makeProxy(c.asset);}
};
desk.onclose=()=>{stopPlayback();clearTimeout(timer);sequence++;};
