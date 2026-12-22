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
    if(action==='format'){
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
export function paint(ctx,state,at,image,resolution=1){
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
    for(const cue of scene.cues){
        if(at<cue.start||at>=cue.end)continue;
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
        ctx.textAlign='center';ctx.textBaseline='middle';
        const height=size*1.25;
        let y=title?h*.43-height*(lines.length-1)/2:h*.9-height*(lines.length-1);
        for(const line of lines){
            const width=Math.min(w*.88,ctx.measureText(line).width)+18;
            ctx.fillStyle='rgba(0,0,0,.72)';ctx.fillRect((w-width)/2,y-height/2,width,height);
            ctx.fillStyle='#fff';ctx.fillText(line,w/2,y,w*.88);y+=height;
        }
    }
}
