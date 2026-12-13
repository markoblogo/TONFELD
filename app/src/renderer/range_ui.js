(()=>{
    const api=window.electronAPI, get=id=>document.getElementById(id);
    const bar=get('progress-bar'),strip=get('range-strip'),fill=get('range-fill');
    const left=get('range-in'),right=get('range-out'),tools=get('range-tools');
    const tip=get('range-preview'),canvas=tip.querySelector('canvas'),label=tip.querySelector('span');
    const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
    const time=n=>{
        const ms=Math.round(n*1000);
        return Math.floor(ms/60000)+':'+((ms%60000)/1000).toFixed(3).padStart(6,'0');
    };
    let state=null, drag=null, timer, serial=0, generation=0,local=true;
    function hide() {
        clearTimeout(timer);
        serial++;
        if(!tip.hidden && state?.video)api.playerRange({ref:state.ref,action:'leave'});
        tip.hidden=true;
        canvas.hidden=true;
    }
    function preview(t,x,edge='') {
        if(!state || !local)return;
        const rect=bar.getBoundingClientRect();
        const video=state.video && innerHeight-rect.bottom>=106;
        tip.hidden=false;
        tip.style.top=(video?rect.bottom+3:Math.max(0,rect.top-32))+'px';
        label.textContent=edge+time(t);
        const width=video?154:tip.offsetWidth;
        tip.style.left=clamp(x-width/2,2,innerWidth-width-2)+'px';
        const ticket=++serial;
        clearTimeout(timer);
        if(!video){canvas.hidden=true;return;}
        timer=setTimeout(async()=>{
            const pixels=await api.playerRange({ref:state.ref,action:'thumbnail',time:t});
            if(ticket!==serial)return;
            if(pixels?.length!==160*90*4){canvas.hidden=true;return;}
            canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels),160,90),0,0);
            canvas.hidden=false;
        },115);
    }
    function paint(s) {
        tools.hidden=!s;
        strip.hidden=s?.start==null;
        if(!s)return;
        const ready=s.end!=null;
        get('mark-in').disabled=s.busy;
        get('mark-out').disabled=s.busy || s.start==null;
        get('loop-range').disabled=s.busy || !ready;
        get('loop-range').setAttribute('aria-pressed',String(s.loop));
        get('loop-range').title=s.loop?'Stop range loop':'Loop selection';
        if(strip.hidden)return;
        const percent=n=>clamp(n/s.duration*100,0,100)+'%';
        fill.hidden=right.hidden=!ready;
        fill.style.left=percent(s.start);
        fill.style.right=percent(s.duration-(s.end??s.start));
        for(const [handle,value] of [[left,s.start],[right,s.end]]) {
            if(value==null)continue;
            handle.disabled=s.busy;
            handle.style.left=percent(value);
            handle.setAttribute('aria-valuenow',String(value));
            handle.setAttribute('aria-valuetext',time(value));
            handle.setAttribute('aria-valuemin','0');
            handle.setAttribute('aria-valuemax',String(s.duration));
        }
    }
    async function sync(action='state',values={}) {
        const ticket=++generation;
        const next=local?await api.playerRange({action,ref:state?.ref,...values}):null;
        if(ticket!==generation)return;
        if(state?.ref!==next?.ref || (drag && next?.busy)) {drag=null;hide();}
        state=next;
        if(!drag)paint(state);
    }
    function reset() {generation++; hide();drag=null;state=null;paint(null);}
    function cancel() {drag=null;hide();paint(state);}
    function change(next,edge,t) {
        if(edge==='start')next.start=clamp(t,0,Math.max(0,(next.end??next.duration)-.001));
        else next.end=clamp(t,next.start+.001,next.duration);
        paint(next);
    }
    function commit(next) {return sync('drag',{start:next.start,end:next.end});}
    for(const [button,action] of [['mark-in','in'],['mark-out','out'],['loop-range','loop']])
        get(button).onclick=()=>sync(action);
    for(const [handle,edge] of [[left,'start'],[right,'end']]){
        const title=edge==='start'?'In · ':'Out · ';
        handle.onpointerdown=e=>{
            if(!state || state.busy || e.button!==0 || drag)return;
            e.preventDefault();
            handle.setPointerCapture(e.pointerId);
            drag={id:e.pointerId,x:e.clientX,initial:state[edge],next:{...state}};
            preview(state[edge],e.clientX,title);
        };
        handle.onpointermove=e=>{
            if(!state)return;
            if(drag && drag.id===e.pointerId) {
                const delta=(e.clientX-drag.x)*state.duration/Math.max(1,bar.getBoundingClientRect().width-4);
                change(drag.next,edge,drag.initial+delta);
            }
            preview((drag?.next??state)[edge],e.clientX,title);
        };
        handle.onpointerup=e=>{
            if(!drag || drag.id!==e.pointerId)return;
            const {initial,next}=drag;
            drag=null;hide();
            if(initial!==next[edge])commit(next);
        };
        handle.onlostpointercapture=()=>{if(drag)cancel();};
        handle.onpointerleave=()=>{if(!drag)hide();};
        handle.onkeydown=e=>{
            if(!state || !['ArrowLeft','ArrowRight'].includes(e.key))return;
            e.preventDefault();e.stopPropagation();
            const next={...state};
            change(next,edge,next[edge]+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?1:.1));
            commit(next);
        };
    }
    bar.addEventListener('pointermove',e=>{
        if(!state?.video || drag || e.buttons)return;
        const rect=bar.getBoundingClientRect();
        preview(state.duration*clamp((e.clientX-rect.left-2)/(rect.width-4),0,1),e.clientX);
    });
    bar.addEventListener('pointerleave',hide);
    bar.addEventListener('pointerdown',hide);
    window.addEventListener('blur',cancel);
    window.addEventListener('keydown',e=>{if(drag && e.key==='Escape'){e.stopPropagation();cancel();}},true);
    api.onRangeChanged(()=>sync());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else sync();});
    api.onSourceChange(value=>{local=value==='local';reset();if(local)sync();});
    const load=c=>{if(['load','unload'].includes(c.action)){reset();sync();}};
    api.onLocalAudioCommand(load);
    api.onDirectMediaCommand(load);
    api.onStateUpdate(s=>{if(local && s?.durationSec>0 && (!state || Math.abs(state.duration-s.durationSec)>.05))sync();});
    sync();
})();
