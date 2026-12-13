(()=>{
    const api=window.electronAPI, $=id=>document.getElementById(id);
    const panel=$('eq-rack'), toggle=$('eq-toggle'), inputs=[];
    let state, noticeTimer, native=false, peaks=null, last=0;
    const history=[];
    const db=x=>x>0?'+'+x:String(x);
    const norm=x=>Math.min(1,Math.max(0,(x+60)/60));
    function notice(text){
        clearTimeout(noticeTimer);
        $('eq-message').textContent=text;
        noticeTimer=setTimeout(()=>{$('eq-message').textContent='';},3500);
    }
    function send(action,value){
        return api.audioRack({action,value}).then(render).catch(()=>notice('Audio control unavailable'));
    }
    function surface(id){
        const c=$(id), w=c.clientWidth,h=c.clientHeight,d=window.devicePixelRatio||1;
        if(!w||!h)return null;
        if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){
            c.width=Math.round(w*d);c.height=Math.round(h*d);
        }
        const g=c.getContext('2d');
        g.setTransform(d,0,0,d,0,0);
        g.clearRect(0,0,w,h);
        return {g,w,h};
    }
    function plot(){
        const c=surface('eq-plot');if(!c)return;
        const {g,w,h}=c;
        const green=state.eq?'#73ff8d':'#89948b';
        const pts=inputs.map((el,i)=>[(i+.5)*w/10,h/2-Number(el.value)*(h-6)/12]);
        g.strokeStyle='#213126';g.lineWidth=.75;
        g.beginPath();
        for(const [x] of pts){g.moveTo(x,0);g.lineTo(x,h);}
        for(let i=0;i<5;i++){const y=3+i*(h-6)/4;g.moveTo(0,y);g.lineTo(w,y);}
        g.stroke();
        g.strokeStyle=green;g.lineWidth=1.3;
        g.beginPath();g.moveTo(0,pts[0][1]);
        for(const [x,y] of pts)g.lineTo(x,y);
        g.lineTo(w,pts.at(-1)[1]);g.stroke();
        g.lineTo(w,h);g.lineTo(0,h);g.fillStyle=green+'22';g.fill();
        g.fillStyle=green;
        for(const [x,y] of pts)g.fillRect(x-1.6,y-1.6,3.2,3.2);
    }
    function band(hz){
        const label=document.createElement('label'),input=document.createElement('input');
        const readout=document.createElement('output');
        input.type='range';input.min=-6;input.max=6;input.step=1;
        input.setAttribute('aria-label',hz+' Hz');
        input.setAttribute('aria-orientation','vertical');
        input.title=hz+' Hz · Double-click to reset';
        input.oninput=()=>{
            readout.value=db(+input.value);
            input.setAttribute('aria-valuetext',readout.value+' dB');plot();
        };
        input.onchange=()=>send('curve',inputs.map(x=>+x.value));
        input.ondblclick=()=>{input.value=0;input.oninput();input.onchange();};
        label.append(readout,input,hz>=1000?hz/1000+'k':String(hz));
        $('eq-bands').append(label);inputs.push(input);
    }
    function render(data){
        if(!data)return;
        state=data;
        panel.hidden=!state.visible;
        toggle.setAttribute('aria-expanded',String(state.visible));
        if(!state.visible)return;
        if(!inputs.length){
            state.bands.forEach(band);
            for(const preset of state.presets)$('eq-preset').add(new Option(preset,preset));
        }
        panel.dataset.bypass=String(!state.eq);
        $('eq-enable').setAttribute('aria-pressed',String(state.eq));
        $('eq-gapless').setAttribute('aria-pressed',String(state.gapless));
        $('eq-preset').value=state.preset;
        $('eq-gain').value=state.gain;
        $('eq-device').replaceChildren(...state.devices.map(d=>new Option(d.label,d.id)));
        $('eq-device').value=state.output;
        inputs.forEach((x,i)=>{
            x.value=state.curve[i];
            x.previousElementSibling.value=db(+x.value);
            x.setAttribute('aria-valuetext',db(+x.value)+' dB');
        });
        if(state.message)notice(state.message);
        plot();meter();
    }
    toggle.onclick=()=>send('visible',panel.hidden);
    $('eq-close').onclick=()=>send('visible',false);
    $('eq-enable').onclick=()=>send('eq',!state.eq);
    $('eq-gapless').onclick=()=>send('gapless',!state.gapless);
    $('eq-preset').onchange=e=>send('preset',e.target.value);
    $('eq-gain').onchange=e=>send('gain',e.target.value);
    $('eq-device').onchange=e=>send('output',e.target.value);
    $('eq-flat').onclick=()=>send('preset','Flat');
    $('eq-refresh').onclick=()=>send('refresh');
    panel.addEventListener('keydown',e=>{if(e.key==='Escape'){send('visible',false);toggle.focus();}});
    window.addEventListener('resize',()=>{if(!panel.hidden)plot();});
    api.onAudioRack(render);
    function reset(command){
        if(!['load','unload'].includes(command.action))return;
        native=command.action==='load'&&command.backend==='mpv';
        history.length=0;peaks=null;
    }
    api.onDirectMediaCommand(reset);
    api.onLocalAudioCommand(reset);
    api.onAudioPeaks(data=>{
        if(!native)return;
        peaks=Number.isFinite(data?.[0])?[data[0],data[1]??data[0]]:null;
        last=performance.now();
        if(peaks)history.push(peaks.map(norm));
        else history.length=0;
        if(history.length>70)history.shift();
    });
    function meter(){
        if(panel.hidden||document.hidden)return;
        const c=surface('eq-meter');if(!c)return;
        const {g,w,h}=c, levels=native?(performance.now()-last<400?peaks:null):window.localPeaks();
        g.font='8px monospace';g.textBaseline='middle';
        for(let i=0;i<2;i++){
            const y=h*(.25+i*.5),level=levels?.[i]??-90;
            g.fillStyle='#b7d2bd';
            g.fillText(i?'R':'L',3,y);
            g.fillText(level<=-90?'—':db(Math.round(level)),w-21,y);
            const count=Math.floor((w-40)/5);
            for(let k=0;k<count;k++){
                g.fillStyle=k>=norm(level)*count?'#18291e':k/count>.96?'#ff785a':k/count>.85?'#ffca62':'#6bf989';
                g.fillRect(13+k*5,y-2.5,4,5);
            }
        }
        $('eq-meter').dataset.level=levels?levels.map(x=>x.toFixed(1)).join(','):'idle';
    }
    setInterval(meter,50);
    window.drawPeakHistory=(g,c,playing)=>{
        if(!native)return false;
        g.fillStyle='#000';g.fillRect(0,0,c.width,c.height);
        g.fillStyle='#275433';g.fillRect(0,19,140,1);
        if(playing&&performance.now()-last<400){
            history.forEach(([l,r],i)=>{
                const x=140-2*(history.length-i);
                g.fillStyle='#64fa81';g.fillRect(x,19-l*17,1,l*17);
                g.fillStyle='#42b879';g.fillRect(x,21,1,r*17);
            });
        }
        return true;
    };
})();
