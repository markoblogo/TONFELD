export const fxPresets=Object.freeze(['off','vhs','crt','both','film8','mono','rgb','tracking']);
export const formats={'16:9':[960,540],'9:16':[540,960],'1:1':[720,720]};
export const limits={zoom:[10,500,100],angle:[-360,360,0],x:[-100,100,0],y:[-100,100,0],
    left:[0,95,0],right:[0,95,0],top:[0,95,0],bottom:[0,95,0]};
export const neutral=Object.fromEntries(Object.entries(limits).map(([k,v])=>[k,v[2]]));
export const blank=()=>({ratio:'16:9',looks:{},cues:[]});
function check(ok,msg='Invalid composition'){if(!ok)throw Error(msg);}
export function pose(look,frame){
    const keys=look?.keys||[];
    if(!keys.length)return look?.base||neutral;
    const i=keys.findIndex(k=>k.frame>=frame);
    if(i<=0)return keys[i===0?0:keys.length-1].value;
    const a=keys[i-1],b=keys[i],t=(frame-a.frame)/(b.frame-a.frame);
    return Object.fromEntries(Object.keys(limits).map(k=>[k,a.value[k]+(b.value[k]-a.value[k])*t]));
}
export function change(scene,plan,cmd){
    const next=structuredClone(scene);
    const total=Math.max(0,...plan.clips.map(c=>c.at+c.end-c.start));
    const {action,id,at}=cmd;
    if(action==='fx'){
        const {preset,strength,text}=cmd;
        check(fxPresets.includes(preset)&&Number.isInteger(strength)&&
            strength>=0&&strength<=100&&typeof text==='boolean','Invalid FX');
        if(preset==='off')delete next.fx;
        else next.fx={preset,strength,text};
    }else if(action==='format'){
        check(Object.hasOwn(formats,cmd.ratio));next.ratio=cmd.ratio;
    }else if(action==='text'||action==='remove'||action==='srt'){
        if(action!=='srt'&&cmd.index!==-1){
            check(Number.isInteger(cmd.index)&&next.cues[cmd.index]);next.cues.splice(cmd.index,1);
        }
        const items=action==='remove'?[]:action==='srt'?cmd.cues:[cmd];
        check(Array.isArray(items)&&items.length+next.cues.length<=2000,'Caption limit');
        for(const {kind,start,end,text} of items){
            check(['title','subtitle'].includes(kind)&&typeof text==='string'&&text.trim()&&text.length<=300,'Check text');
            check(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&start<end&&end<=total,'Check frame range');
            check(!next.cues.some(v=>v.kind===kind&&v.start<end&&start<v.end),'Overlapping text on this lane');
            next.cues.push({kind,start,end,text:text.trim()});
        }
        next.cues.sort((a,b)=>a.start-b.start);
    }else{
        const c=plan.clips.find(v=>v.video&&v.id===id);
        check(c,'Select a picture');
        const look=next.looks[id]??={keys:[],base:{...neutral}};
        if(action==='fade'){
            check(['none','black','white'].includes(cmd.color)&&Number.isInteger(cmd.duration)&&cmd.duration>=1&&cmd.duration<=120);
            look.fade={color:cmd.color,duration:cmd.duration};
        }else if(action==='reset')delete next.looks[id];
        else{
            const frame=c.start+at-c.at;
            check(Number.isInteger(frame)&&frame>=c.start&&frame<c.end,'Seek inside selected clip');
            const value=cmd.value;
            if(action!=='drop'){
                for(const [k,[min,max]] of Object.entries(limits))
                    check(Number.isFinite(value[k])&&value[k]>=min&&value[k]<=max,'Check '+k);
                check(value.left+value.right<=95&&value.top+value.bottom<=95,'Leave at least 5% visible');
            }
            if(action==='base'){
                check(!look.keys.length,'Use a keyframe while animated');look.base=value;
            }else{
                check(action==='key'||action==='drop');
                look.keys=look.keys.filter(k=>k.frame!==frame);
                if(action==='key')look.keys.push({frame,value});
                check(look.keys.length<=256);
                look.keys.sort((a,b)=>a.frame-b.frame);
            }
        }
    }
    return next;
}
export function afterCut(scene,plan,cmd){
    const looks={...scene.looks};
    if(cmd.op==='split'&&looks[cmd.id]){
        const original=looks[cmd.id];
        looks[plan.next]={...original,fade:undefined};
    }
    for(const id of Object.keys(looks))if(!plan.clips.some(c=>c.video&&c.id===Number(id)))delete looks[id];
    return {...scene,looks};
}
export function parseSRT(raw,{num,den}){
    const time=s=>{
        const m=/^(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(s);
        check(m,'Invalid SRT time');
        return Math.round((+m[1]*3600 + +m[2]*60 + +m[3]+m[4]/1000)*num/den);
    };
    return raw.trim().split(/\r?\n[ \t]*\r?\n+/).map(block=>{
        const lines=block.split(/\r?\n/);
        if(/^\d+$/.test(lines[0]))lines.shift();
        const [start,end]=lines.shift().split(/\s*-->\s*/);
        return {kind:'subtitle',start:time(start),end:time(end),text:lines.join('\n')};
    });
}
export function opacity(scene,clips,c,t){
    const next=clips.find(v=>v.video&&v.at===c.at+c.end-c.start);
    for(const target of [c,next]){
        const fade=scene.looks[target?.id]?.fade;
        if(!fade||fade.color==='none')continue;
        const span=Math.min(fade.duration,Math.floor((c.end-c.start)/2));
        const distance=target===c?t-c.at:target.at-1-t;
        if(distance<span)return {color:fade.color,alpha:1-distance/span};
    }
}
export function paint(ctx,state,at,image,resolution=1,processFX=monitorFX,probe){
    const scene=state.scene,clips=state.plan.clips;
    const [w,h]=formats[scene.ratio].map(n=>n*resolution);
    if(ctx.canvas.width!==w||ctx.canvas.height!==h){ctx.canvas.width=w;ctx.canvas.height=h;}
    ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
    const c=clips.find(v=>v.video&&v.at<=at&&at<v.at+v.end-v.start);
    if(c&&image){
        const p=pose(scene.looks[c.id],c.start+at-c.at);
        const m=state.assets[c.asset];
        const ar=m.aspect||m.width/m.height;
        const iw=image.videoWidth||image.width||640,ih=image.videoHeight||image.height||360;
        const sw=Math.min(iw,ih*ar),sh=Math.min(ih,iw/ar);
        const cw=sw*(100-p.left-p.right)/100,ch=sh*(100-p.top-p.bottom)/100;
        const rad=p.angle*Math.PI/180,cos=Math.abs(Math.cos(rad)),sin=Math.abs(Math.sin(rad));
        const scale=p.zoom/100*Math.min(w/(cw*cos+ch*sin),h/(cw*sin+ch*cos));
        ctx.save();ctx.translate(w*(.5+p.x/100),h*(.5+p.y/100));ctx.rotate(rad);
        ctx.drawImage(image,(iw-sw)/2+sw*p.left/100,(ih-sh)/2+sh*p.top/100,cw,ch,
            -cw*scale/2,-ch*scale/2,cw*scale,ch*scale);
        ctx.restore();
        const dip=opacity(scene,clips,c,at);
        if(dip){ctx.fillStyle=dip.color;ctx.globalAlpha=dip.alpha;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;}
    }
    const fx=scene.fx;
    const titles=()=>drawTitles(ctx,scene,at,w,h,probe);
    if(!fx?.strength)return titles();
    if(fx.text)titles();
    const tick=Math.round(at*30*state.plan.den/state.plan.num);
    const result=processFX(ctx,w,h,fx,tick);
    if(fx.text)return result;
    return result?result.then(titles):titles();
}
function layoutCue(ctx,cue,w,h){
    const title=cue.kind==='title';
    let size=Math.round(Math.min(w,h)*(title?.085:.053)),lines;
    do{
        ctx.font=(title?'750 ':'600 ')+size+'px sans-serif';
        lines=[];
        for(const row of cue.text.split('\n')){
            let line='';
            for(const word of row.split(/\s+/)){
                const test=line?line+' '+word:word;
                if(line&&ctx.measureText(test).width>w*.88){lines.push(line);line=word;}else line=test;
            }
            lines.push(line);
        }
        if(lines.length*size*1.25<h*.34||size<=10)break;
        size-=2;
    }while(true);
    const height=size*1.25;
    const y=title?h*.43-height*(lines.length-1)/2:h*.9-height*(lines.length-1);
    return {size,lines,height,y};
}

export function drawTitles(ctx,scene,at,w,h,probe){
    for(const cue of scene.cues){
        if(at<cue.start||at>=cue.end)continue;
        let {lines,height,y}=layoutCue(ctx,cue,w,h);
        ctx.textAlign='center';ctx.textBaseline='middle';
        for(const line of lines){
            const width=Math.min(w*.88,ctx.measureText(line).width)+18;
            ctx.fillStyle='rgba(0,0,0,.72)';ctx.fillRect((w-width)/2,y-height/2,width,height);
            if(probe?.cue===cue&&probe.mask){
                const m=probe.mask;
                m.font=ctx.font;m.textAlign='center';m.textBaseline='middle';
                m.fillStyle='#fff';m.fillText(line,w/2,y,w*.88);
            }
            ctx.fillStyle='#fff';
            if(!(probe?.cue===cue&&probe.hide))ctx.fillText(line,w/2,y,w*.88);
            y+=height;
        }
    }
}

// Half-resolution monitor approximation. Export uses TV's original Metal pass.
function noise(x){
    x=Math.imul(x^(x>>>16),0x7feb352d);
    return ((x^(x>>>15))&65535)/65535-.5;
}
function monitorFX(ctx,w,h,fx,tick){
    const image=ctx.getImageData(0,0,w,h),dst=image.data,src=dst.slice();
    const mode=fxPresets.indexOf(fx.preset);
    const tape=mode===1||mode===3,crt=mode===2||mode===3||mode===5,mix=fx.strength/100;
    const shift=Math.round(w/210),tint=[1.09,.96,.81];
    const delay=Math.round(w/410);
    for(let y=0;y<h;y++){
        const v=(y+.5)/h,line=Math.floor(v*540)+tick*811;
        const band=v-(tick%240)/240+.12;
        const t=Math.min(1,Math.abs(band-Math.floor(band)-.5)/.023);
        const tear=1-t*t*(3-2*t);
        const dx=Math.round((noise(line)*(.65+14*tear)+Math.sin(v*17+tick*.1))*w/1080);
        const offset=v-(tick%120)/120+.2;
        const b=Math.min(1,Math.abs(offset-Math.floor(offset)-.5)/.075);
        const stripe=1-b*b*(3-2*b);
        const shear=Math.round(w*stripe*(.036+.018*noise(Math.floor(v*540)+tick)));
        const row=y*w*4;
        for(let x=0;x<w;x++){
            const i=row+x*4;
            const j=tape?row+4*Math.max(0,Math.min(w-1,x+dx)):i;
            const k=tape?Math.max(row,j-delay*4):j;
            const luma=tape?.68*(.299*(src[j]-src[k])+.587*(src[j+1]-src[k+1])+.114*(src[j+2]-src[k+2]))+
                255*noise(line*2111+x)*(.045+.17*tear):0;
            const gain=crt?(1-.12*(((x+.5)*2/w-1)**2+(2*v-1)**2))*(y%2?1.07:.79):1;
            const gray=.299*src[i]+.587*src[i+1]+.114*src[i+2];
            for(let c=0;c<3;c++){
                const grille=crt?((x+c)%3===1?.935:1.0325):1;
                let filtered=(.32*src[j+c]+.68*src[k+c]+luma)*gain*grille;
                if(mode===4)filtered=((src[i+c]*.73+gray*.27)*tint[c]+255*(.046+noise(y*4099+x+tick*69069)*.095))
                    *(1-.19*(((x+.5)*2/w-1)**2+(2*v-1)**2)+noise(tick)*.06);
                if(mode===5)filtered=gray*gain*grille;
                if(mode===6)filtered=src[row+4*Math.max(0,Math.min(w-1,x+(1-c)*shift))+c];
                if(mode===7)filtered=src[row+4*Math.min(w-1,x+shear)+c]+stripe*81.6*noise(x+y*2053+tick);
                dst[i+c]+=mix*(Math.max(0,Math.min(255,filtered))-dst[i+c]);
            }
        }
    }
    ctx.putImageData(image,0,0);
}

// Frame ranges are half-open. Cues are static within their range.
export function preflight(ctx,{scene,plan},inputs){
    const [width,height]=formats[scene.ratio].map(n=>n*2);
    const frames=plan.clips.reduce((n,c)=>Math.max(n,c.at+c.end-c.start),0);
    if(!frames)throw Error('Empty timeline');
    const findings=[],counts={},cache=new Map();
    let count=0;
    function warn(code,cue,metrics={}){
        counts[code]=(counts[code]||0)+1;
        count++;
        if(findings.length<100) findings.push({code,cue:cue.index,kind:cue.kind,start:cue.start,end:cue.end,
            samples:[...new Set([cue.start,Math.floor((cue.start+cue.end-1)/2),cue.end-1])],...metrics});
    }
    const blocked=inputs>48;
    if(blocked)warn('INPUT_LIMIT',{kind:'timeline',start:0,end:frames},{inputs,limit:48});
    for(const lane of ['video','audio']){
        const clips=plan.clips.filter(c=>c[lane]).sort((a,b)=>a.at-b.at);
        if(!clips.length&&lane==='audio')continue;
        let at=0;
        const gap=end=>warn(lane==='video'?'VIDEO_GAP':'AUDIO_GAP',{kind:lane,start:at,end});
        for(const clip of clips){
            if(clip.at>at)gap(clip.at);
            at=Math.max(at,clip.at+clip.end-clip.start);
        }
        if(at<frames)gap(frames);
    }
    const last={};
    for(const cue of scene.cues.map((c,index)=>({...c,index})).sort((a,b)=>a.start-b.start)){
        const key=cue.kind+'|'+cue.text;
        if(!cache.has(key)){
            const {lines,size,height:step,y}=layoutCue(ctx,cue,width,height);
            const longest=Math.max(1,...lines.map(line=>ctx.measureText(line).width));
            cache.set(key,{size,scale:Math.min(1,width*.88/longest),top:y-step/2,bottom:y+(lines.length-.5)*step});
        }
        const box=cache.get(key);
        if(box.scale<.75)warn('TEXT_SQUEEZE',cue,{scale:+box.scale.toFixed(3)});
        if(box.size<Math.min(width,height)*.02)warn('SMALL_TEXT',cue,{px:box.size});
        if(box.top<0||box.bottom>height)warn('OUTSIDE_FRAME',cue);
        if(!cue.text.trim())warn('EMPTY_TEXT',cue);
        const other=last[cue.kind==='title'?'subtitle':'title'];
        if(other&&other.end>cue.start&&box.top<other.bottom&&box.bottom>other.top)
            warn('TEXT_OVERLAP',{...cue,end:Math.min(cue.end,other.end)},{other:other.index});
        last[cue.kind]={...box,index:cue.index,end:cue.end};
    }
    return {schema:'tonfeld.video.preflight/1',scope:'timeline-and-text',inputs,verdict:blocked?'BLOCKED':count?'REVIEW':'PASS',
        width,height,frames,cues:scene.cues.length,layouts:cache.size,count,counts,findings,truncated:count>findings.length};
}
