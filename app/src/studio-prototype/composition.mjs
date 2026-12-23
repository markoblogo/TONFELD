const fonts=['Helvetica Neue','Arial','Georgia','Times New Roman','Courier New','Menlo','Avenir Next','Impact'];
const sizes=[[3840,2160],[1920,1080],[1080,1920],[1080,1080],[1280,720]];
const request=(op,data={})=>window.studio.command('photo-edit',{op,...data});
const fresh=()=>({version:1,w:1920,h:1080,layers:[]});
const layer=(name,id=null)=>({name,id,x:0,y:0,w:800,h:240,opacity:100,visible:true,
    text:'Title',font:fonts[0],size:96,color:'#ffffff',bold:true,mask:[],enabled:true});
const valid=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
export const imageIds=layers=>[...new Set(layers.flatMap(l=>[l.id,l.matte]).filter(Boolean))];
function validate(p){
    const bad=()=>{throw Error('Invalid project or limits exceeded')};
    if(![1,2].includes(p?.version)||!Number.isInteger(p.w)||!Number.isInteger(p.h)||!valid(p.w,1,8192)||!valid(p.h,1,8192)||p.w*p.h>16000000||
        !Array.isArray(p.layers)||p.layers.length>24)bad();
    let points=0;
    for(const l of p.layers){
        if(!l||typeof l.name!=='string'||l.name.length>512||typeof l.text!=='string'||l.text.length>1000||
           !fonts.includes(l.font)||!/^#[0-9a-f]{6}$/i.test(l.color)||!valid(l.size,8,600)||
           !valid(l.x,-16384,16384)||!valid(l.y,-16384,16384)||!valid(l.w,1,16384)||!valid(l.h,1,16384)||
           !valid(l.opacity,0,100)||![l.visible,l.enabled,l.bold].every(b=>typeof b==='boolean')||
           !(l.id===null||typeof l.id==='string'&&/^[a-f0-9-]{36}$/.test(l.id))||!Array.isArray(l.mask))bad();
        if(l.matte!==undefined&&(p.version!==2||!l.id||typeof l.matte!=='string'||!/^[a-f0-9-]{36}$/.test(l.matte)))bad();
        if(l.keyColor!==undefined&&(!l.matte||typeof l.keyColor!=='string'||!/^#[0-9a-f]{6}$/i.test(l.keyColor)))bad();
        if(!valid(l.tolerance??0,0,180))bad();
        if(!valid(l.feather??0,0,12)||!valid(l.edge??0,-100,100))bad();
        for(const s of l.mask){
            if(!valid(s.r,.00001,1024)||typeof s.restore!=='boolean'||!Array.isArray(s.xy)||!s.xy.length||s.xy.length%2||
                (points+=s.xy.length)>100000||!s.xy.every(v=>valid(v,-16384,16384)))bad();
        }
    }
}
async function decode(p,assets){
    validate(p);
    const images=new Map();
    let pixels=0;
    try{
        for(const id of imageIds(p.layers)){
            if(!id||images.has(id))continue;
            const png=assets[id];
            if(typeof png!=='string'||!png.startsWith('iVBORw0KGgo'))throw Error('Missing PNG');
            const bytes=Uint8Array.fromBase64(png);
            const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
            const w=dv.getUint32(16),h=dv.getUint32(20);
            if(!w||!h||Math.max(w,h)>16384||(pixels+=w*h)>32000000)throw Error('Layer limit 32 MP total');
            const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
            images.set(id,img);
        }
        return images;
    }catch(e){images.forEach(i=>i.close());throw e;}
}
let receiver;
export async function receiveFrame(file){
    if(receiver)return receiver(file);
    return compose(file);
}
export async function compose(base){
    const d=document.createElement('dialog');
    d.id='pc';
    d.innerHTML=`
    <header><strong>PHOTO / LAYERS</strong><button id="pc-open">Open project</button><button id="pc-save">Save as…</button>
    <button id="pc-undo">Undo</button><button id="pc-redo">Redo</button>
    <select id="pc-format"><option>PNG</option><option>JPG</option></select><button id="pc-export">Export</button><select id="pc-duration" aria-label="Still seconds"><option value="1">1 s</option><option value="3" selected>3 s</option><option value="5">5 s</option><option value="10">10 s</option></select><button id="pc-send" title="Append to the current edit. Transparent areas become black.">→ Video</button><button id="pc-back">Back</button></header>
    <section><canvas id="pc-view"></canvas></section>
    <aside><b>YOUTUBE</b><div><select id="pc-template"><option>Cover · left</option><option>Cover · right</option><option>Headline · bottom</option></select><button id="pc-apply">Apply</button></div><button id="pc-bg">Backdrop</button><b>CANVAS</b><select id="pc-size"></select>
    <div><button id="pc-add">+ Photo</button><button id="pc-text">+ Text</button><button id="pc-grid">Auto grid</button></div>
    <select id="pc-stack" size="5"></select>
    <fieldset id="pc-tools">
    <div><button id="pc-up">↑</button><button id="pc-down">↓</button><button id="pc-hide">Hide</button><button id="pc-copy">Copy</button><button id="pc-delete">Delete</button></div>
    <label>Opacity <input id="pc-opacity" type="range" min="0" max="100"></label>
    <label>Width px <input id="pc-width" type="number" min="1" max="16384"></label>
    <article id="pc-type"><textarea maxlength="1000" id="pc-content" rows="3"></textarea>
    <select id="pc-font"></select><div><input id="pc-pt" type="number" min="8" max="600"><input id="pc-color" type="color"><button id="pc-bold">Bold</button></div></article>
    <button id="pc-cut">Remove background</button>
    <article id="pc-refine" hidden>
    <label>Feather <input id="pc-feather" type="range" min="0" max="12" step=".5"></label>
    <label>Edge bias <input id="pc-edge" type="range" min="-100" max="100"></label>
    <div><button id="pc-pick">Pick background</button><input id="pc-key" type="color" aria-label="Background colour"></div>
    <label>Remove similar <input id="pc-tolerance" type="range" min="0" max="180"></label>
    <button id="pc-original">Restore source</button></article> <b>MASK</b><select id="pc-mode"><option>Move layer</option><option>Brush · hide</option><option>Brush · reveal</option></select>
    <label>Brush px <input id="pc-brush" type="range" min="2" max="600" value="120"></label>
    <div><button id="pc-toggle">Disable mask</button><button id="pc-clear">Reset mask</button></div></fieldset></aside>
    <footer id="pc-status">Drag the selected layer · Auto grid arranges photos</footer>`;
    document.body.append(d);
    const $=k=>d.querySelector('#pc-'+k),canvas=$('view'),ctx=canvas.getContext('2d');
    const buffer=document.createElement('canvas'),mask=document.createElement('canvas');
    const msg=s=>$('status').textContent=s;
    let picking=false;
    let p=fresh(),images=new Map(),assets=Object.create(null),index=-1,undo=[],redo=[],drag,busy=false,saved=JSON.stringify(p);
    const selected=()=>p.layers[index];
    const dirty=()=>saved!==JSON.stringify(p);
    const discard=()=>!dirty()||confirm('Discard unsaved layer changes?');
    fonts.forEach(f=>$('font').add(new Option(f,f)));
    sizes.forEach(([w,h],i)=>$('size').add(new Option(w+' × '+h,i)));
    function render(){
        const {w,h}=p;
        if(canvas.width!==w||canvas.height!==h){
            for(const a of [canvas,buffer,mask]){a.width=w;a.height=h;}
        }
        const area=canvas.parentElement;
        const scale=Math.min((area.clientWidth-24)/w,(area.clientHeight-24)/h);
        canvas.style.width=w*scale+'px';canvas.style.height=h*scale+'px';
        paint(p,images,ctx,buffer,mask);
    }
    function sync(){
        index=Math.min(Math.max(index,0),p.layers.length-1);
        const l=selected();
        picking=false;
        $('tools').disabled=!l;
        $('bg').ariaPressed=String(!!p.backdrop);
        $('stack').replaceChildren(...p.layers.map((a,i)=>new Option((a.visible?'':'○ ')+(a.id?a.name:a.text.slice(0,28)||'Text'),i)).reverse());
        $('stack').value=index;
        $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
        const preset=sizes.findIndex(([w,h])=>w===p.w&&h===p.h);
        $('size').length=sizes.length;
        if(preset<0)$('size').add(new Option(p.w+' × '+p.h+' · custom','custom',false,true));
        else $('size').selectedIndex=preset;
        if(l){
            $('key').value=l.keyColor||'#000000';$('tolerance').value=l.tolerance||0;
            $('tolerance').disabled=!l.keyColor;
            $('refine').hidden=!l.matte;$('feather').value=l.feather??0;$('edge').value=l.edge??0;
            $('cut').disabled=!l.id||!!l.matte;$('hide').textContent=l.visible?'Hide':'Show';$('toggle').textContent=l.enabled?'Disable mask':'Enable mask';
            $('type').hidden=!!l.id;$('content').value=l.text;$('font').value=l.font;
            $('color').value=l.color;$('pt').value=l.size;$('width').value=Math.round(l.w);
            $('opacity').value=l.opacity;$('bold').ariaPressed=String(l.bold);
        }
        render();
    }
    function collect(){
        const used=new Set([p,...undo,...redo].flatMap(a=>imageIds(a.layers)));
        for(const [id,img] of images)if(!used.has(id)){img.close();images.delete(id);delete assets[id];}
    }
    const selections=new WeakMap();
    function commit(old){
        try{validate(p);}
        catch(e){p=old;msg(e.message);sync();return;}
        if(JSON.stringify(old)!==JSON.stringify(p)){
            undo.push(old);if(undo.length>32)undo.shift();redo=[];collect();
            msg('Unsaved · '+p.w+' × '+p.h);
        }
        sync();
    }
    const change=fn=>{const old=structuredClone(p);selections.set(old,index);fn(selected());commit(old);};
    const click=(key,fn)=>$(key).onclick=async()=>{
        if(busy||drag)return;
        busy=true;d.inert=true;
        try{await fn();}catch(e){msg(e.message);}finally{busy=false;d.inert=false;}
    };
    for(const [key,delta] of [['up',1],['down',-1]])click(key,()=>change(l=>{
        const to=index+delta;
        if(p.layers[to]){p.layers.splice(index,1);p.layers.splice(to,0,l);index=to;}
    }));
    for(const key of ['undo','redo'])click(key,()=>{
        const [from,to]=key==='undo'?[undo,redo]:[redo,undo];
        if(from.length){selections.set(p,index);to.push(p);p=from.pop();index=selections.get(p)??index;sync();msg(dirty()?'Unsaved':'Saved state');}
    });
    $('stack').onchange=()=>{index=+$('stack').value;$('mode').selectedIndex=0;sync();};
    $('size').onchange=()=>change(()=>{
        if($('size').value==='custom')return;
        const [w,h]=sizes[$('size').value],s=Math.min(w/p.w,h/p.h);
        for(const l of p.layers){
            l.x=(l.x-p.w/2)*s+w/2;l.y=(l.y-p.h/2)*s+h/2;
            l.w*=s;l.h*=s;l.size=Math.max(8,Math.min(600,l.size*s));
        }
        p.w=w;p.h=h;
    });
    click('bg',()=>change(()=>{p.backdrop=!p.backdrop;}));
    click('pick',()=>{picking=true;msg('Click a background colour in the selected layer · affects all matching pixels');});
    click('original',()=>change(l=>{delete l.matte;delete l.keyColor;delete l.tolerance;delete l.subject;delete l.feather;delete l.edge;}));
    click('cut',async()=>{
        const l=selected();
        if(!l?.id)return;
        msg('Separating subject locally…');
        const png=await request('cutout',{png:assets[l.id]});
        const id=crypto.randomUUID();
        const img=(await decode({...fresh(),layers:[layer('Subject',id)]},{[id]:png})).get(id);
        if([...images.values(),img].reduce((n,i)=>n+i.width*i.height,0)>32000000){
            img.close();throw Error('32 MP limit including undo · resize first');
        }
        assets[id]=png;images.set(id,img);
        change(a=>{p.version=2;a.matte=id;a.subject=true;a.enabled=true;});
        msg('Background removed · Brush reveal restores source detail');
    });
    click('apply',()=>change(()=>{
        cover(p,$('template').selectedIndex,push);
    }));
    click('grid',()=>change(()=>{
        grid(p);
    }));
    function push(l){index=p.layers.push(l)-1;$('mode').selectedIndex=0;}
    async function add(file,frame=false){
        if(!file)return;
        collect();
        if(p.layers.length>=24)throw Error('Maximum 24 layers');
        const id=crypto.randomUUID(),l=layer(file.name,id);
        const bitmap=(await decode({...fresh(),layers:[l]},{[id]:file.png})).get(id);
        if([...images.values(),bitmap].reduce((n,i)=>n+i.width*i.height,0)>32000000){
            bitmap.close();throw Error('32 MP including history · save and reopen first');
        }
        assets[id]=file.png;images.set(id,bitmap);
        l.w=bitmap.width;l.h=bitmap.height;
        change(()=>{
            if(frame){
                for(const other of p.layers){
                    other.x+=(l.w-p.w)/2;other.y+=(l.h-p.h)/2;
                }
                p.w=l.w;p.h=l.h;push(l);return;
            }
            if(!p.layers.length&&Math.max(l.w,l.h)<=8192){p.w=l.w;p.h=l.h;}
            fit(l,0,0,p.w,p.h);
            const firstPanel=p.layers.findIndex(a=>a.panel===true);
            if(firstPanel<0)push(l);
            else{index=firstPanel;p.layers.splice(index,0,l);$('mode').selectedIndex=0;}
        });
    }
    click('add',async()=>add(await request('layer')));
    click('text',()=>change(()=>{
        const l=layer('Text');l.w=p.w*.8;l.x=p.w*.1;l.y=p.h*.35;
        l.size=Math.max(8,Math.round(p.w/14));l.h=l.size*1.25;push(l);
    }));
    click('copy',()=>change(l=>push({...structuredClone(l),x:l.x+12,y:l.y+12})));
    click('delete',()=>change(()=>p.layers.splice(index,1)));
    click('hide',()=>change(l=>l.visible=!l.visible));
    click('bold',()=>change(l=>l.bold=!l.bold));
    click('toggle',()=>change(l=>l.enabled=!l.enabled));
    click('clear',()=>change(l=>l.mask=[]));
    for(const [key,prop] of Object.entries({key:'keyColor',tolerance:'tolerance',edge:'edge',feather:'feather',font:'font',pt:'size',content:'text',color:'color',opacity:'opacity',width:'w'})){
        const el=$(key);
        let old;
        el.oninput=()=>{
            old??=structuredClone(p);
            const l=selected(),v=el.type==='range'||el.type==='number'?+el.value:el.value;
            if(typeof v==='number'&&!valid(v,+el.min,+el.max))return;
            if(prop==='w'&&l.id)l.h*=v/l.w;
            l[prop]=v;
            if(!l.id)l.h=l.size*1.25*l.text.split('\n').length;
            render();
        };
        el.onchange=()=>{if(old){commit(old);old=null;}};
    }
    function point(e){
        const r=canvas.getBoundingClientRect();
        return [(e.clientX-r.left)*p.w/r.width,(e.clientY-r.top)*p.h/r.height];
    }
    canvas.onpointerdown=e=>{
        const l=selected(),mode=$('mode').selectedIndex;
        if(!l?.visible||drag||busy||e.button!==0)return;
        if(picking&&l.matte){
            const [x,y]=point(e),img=images.get(l.id);
            const sx=Math.floor((x-l.x)*img.width/l.w),sy=Math.floor((y-l.y)*img.height/l.h);
            if(sx<0||sy<0||sx>=img.width||sy>=img.height)return msg('Click inside the layer');
            const sampler=document.createElement('canvas').getContext('2d');
            sampler.drawImage(img,sx,sy,1,1,0,0,1,1);
            const rgb=sampler.getImageData(0,0,1,1).data.slice(0,3);
            change(a=>{
                a.keyColor='#'+Array.from(rgb,v=>v.toString(16).padStart(2,'0')).join('');
                a.tolerance=a.tolerance||55;a.enabled=true;
            });
            return;
        }
        canvas.setPointerCapture(e.pointerId);
        drag={old:structuredClone(p),start:point(e),mode,id:e.pointerId};
        if(mode){
            l.enabled=true;
            l.mask.push({restore:mode===2,r:+$('brush').value/l.w,xy:[]});
            canvas.onpointermove(e);
        }
    };
    canvas.onpointermove=e=>{
        if(drag?.id!==e.pointerId)return;
        const [x,y]=point(e),l=selected();
        if(drag.mode)l.mask.at(-1).xy.push((x-l.x)/l.w,(y-l.y)/l.w);
        else{
            l.x=drag.old.layers[index].x+x-drag.start[0];
            l.y=drag.old.layers[index].y+y-drag.start[1];
        }
        render();
    };
    canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
        if(drag?.id!==e.pointerId)return;
        const old=drag.old;drag=null;
        if(e.type==='pointercancel')p=old;
        commit(old);
    };
    click('save',async()=>{
        const embedded=Object.fromEntries(imageIds(p.layers).map(id=>[id,assets[id]]));
        const bytes=new TextEncoder().encode(JSON.stringify({project:p,assets:embedded}));
        const name=await request('compose-save',{ext:'tfphoto',bytes});
        if(name){saved=JSON.stringify(p);msg('Saved · '+name);}
    });
    click('open',async()=>{
        if(!discard())return;
        const raw=await request('project-open');if(!raw)return;
        const {project,assets:files}=JSON.parse(raw);
        const decoded=await decode(project,files);
        images.forEach(i=>i.close());images=decoded;assets=files;p=project;
        undo=[];redo=[];index=p.layers.length-1;saved=JSON.stringify(p);
        $('mode').selectedIndex=0;sync();msg('Project loaded');
    });
    click('export',async()=>{
        const ext=$('format').selectedIndex?'jpg':'png';
        const out=ext==='png'?canvas:buffer;
        if(out===buffer){
            const b=out.getContext('2d');b.fillStyle='white';b.fillRect(0,0,p.w,p.h);b.drawImage(canvas,0,0);
        }
        const blob=await new Promise(r=>out.toBlob(r,ext==='png'?'image/png':'image/jpeg',.95));
        const name=await request('compose-save',{ext,bytes:new Uint8Array(await blob.arrayBuffer())});
        if(name)msg('Exported · '+name+(dirty()?' · Project unsaved':''));
    });
    const observer=new ResizeObserver(()=>render());
    $('send').disabled=document.getElementById('video-edit').hidden;
    click('send',async()=>{
        if(!p.layers.length)return msg('Add a photo or title first');
        const b=buffer.getContext('2d');b.fillStyle='black';b.fillRect(0,0,p.w,p.h);b.drawImage(canvas,0,0);
        const blob=await new Promise(r=>buffer.toBlob(r,'image/png'));
        const {appendStill}=await import('./video_editor.mjs');
        await appendStill(new Uint8Array(await blob.arrayBuffer()),+$('duration').value);
        msg('Still added · transparency flattened on black');
    });
    receiver=async file=>{
        if(p.layers.length>=24)throw Error('Layer limit reached');
        await add(file,true);msg('Frame added at full size · Undo restores the previous canvas');
    };
    click('back',()=>{if(discard()){receiver=null;observer.disconnect();images.forEach(i=>i.close());d.close();d.remove();}});
    d.oncancel=e=>{e.preventDefault();$('back').click();};
    d.onkeydown=e=>{
        e.stopPropagation();
        if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!e.target.matches('input,textarea')){
            e.preventDefault();$(e.shiftKey?'redo':'undo').click();
        }
    };
    d.showModal();sync();observer.observe(canvas.parentElement);
    if(base){try{await add(base);undo=[];sync();}catch(e){msg(e.message);}}
}

export {layer,validate,fonts,fit};
    function fit(l,x,y,w,h){
        const scale=Math.min(w/l.w,h/l.h);
        l.w*=scale;l.h*=scale;l.x=x+(w-l.w)/2;l.y=y+(h-l.h)/2;
    }

export function cover(p,mode,push){
        const w=p.w===1280&&p.h===720?1280:3840,h=w*9/16;
        const scale=Math.max(w/p.w,h/p.h);
        for(const l of p.layers){
            l.x=(l.x-p.w/2)*scale+w/2;l.y=(l.y-p.h/2)*scale+h/2;
            l.w*=scale;l.h*=scale;l.size=Math.min(600,l.size*scale);
        }
        p.w=w;p.h=h;p.backdrop=true;
        const bottom=mode===2;
        for(const l of p.layers)if(l.id&&l.subject===true){
            fit(l,bottom?w*.15:mode===1?w*.025:w*.5,h*.03,bottom?w*.7:w*.475,bottom?h*.54:h*.94);
        }
        const x=mode===1?w*.53:w*.05,y=h*(bottom?.66:.24);
        const title=layer('Headline');
        Object.assign(title,{text:bottom?'YOUR HEADLINE':'YOUR\nHEADLINE',x,y,w:w*(bottom?.9:.42),
            size:w*(bottom?.078:.092),font:'Helvetica Neue',h:h*(bottom?.2:.45),panel:true});
        push(title);
        push({...layer('Tag'),text:'EPISODE 01',x,y:y-h*.085,w:w*.32,h:h*.08,size:w*.032,color:'#ffe265',panel:true});
}
export function grid(p){
        const photos=p.layers.filter(l=>l.id&&l.visible),n=photos.length;
        const cols=Math.max(1,Math.min(n,Math.round(Math.sqrt(n*p.w/p.h))));
        const w=p.w/cols,h=p.h/Math.ceil(n/cols);
        photos.forEach((l,i)=>fit(l,i%cols*w,Math.floor(i/cols)*h,w,h));
}
// Only bias partial coverage. Preserve opaque detail and fully transparent holes.
const refinements=new WeakMap();
function refined(image,{edge:bias=0,keyColor,tolerance=0}){
    if(!bias&&!tolerance)return image;
    const prev=refinements.get(image);
    if(prev?.bias===bias&&prev.keyColor===keyColor&&prev.tolerance===tolerance)return prev.canvas;
    const c=prev?.canvas||document.createElement('canvas');
    c.width=image.width;c.height=image.height;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,c.width,c.height),a=pixels.data;
    const lut=Uint8ClampedArray.from({length:256},(_,i)=>255*Math.pow(i/255,2**(-bias/50)));
    const key=keyColor&&[1,3,5].map(i=>parseInt(keyColor.slice(i,i+2),16));
    for(let i=3;i<a.length;i+=4){
        a[i]=lut[a[i]];
        if(key&&tolerance&&a[i]){
            // Penalise hue differences, especially across reds and greens of similar luminance.
            const dr=a[i-3]-key[0],dg=a[i-2]-key[1],db=a[i-1]-key[2];
            const distance=Math.sqrt(dr*dr+dg*dg+db*db+((dr-dg)**2+(dg-db)**2+(db-dr)**2)/3);
            const t=Math.max(0,Math.min(1,2*distance/tolerance-1));
            a[i]*=t*t*(3-2*t);
        }
    }
    ctx.putImageData(pixels,0,0);
    refinements.set(image,{bias,keyColor,tolerance,canvas:c});
    return c;
}
function paint(p,images,ctx,buffer,mask){
        const {w,h}=p;
        ctx.clearRect(0,0,w,h);
        if(p.backdrop===true){
            const gradient=ctx.createLinearGradient(0,0,w,h);
            gradient.addColorStop(0,'#132436');gradient.addColorStop(1,'#366667');
            ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
        }
        for(const l of p.layers){
            if(!l.visible)continue;
            const b=buffer.getContext('2d');
            b.clearRect(0,0,w,h);
            b.save();b.beginPath();b.rect(l.x,l.y,l.w,l.h);b.clip();
            if(l.id)b.drawImage(images.get(l.id),l.x,l.y,l.w,l.h);
            else{
                if(l.panel===true){
                    b.fillStyle='rgba(10,14,20,.82)';b.fillRect(l.x,l.y,l.w,l.h);
                    b.translate(l.w*.035,l.size*.08);
                }
                b.font=(l.bold?'bold ':'')+l.size+'px "'+l.font+'"';
                b.fillStyle=l.color;b.textBaseline='top';
                l.text.split('\n').forEach((line,i)=>b.fillText(line,l.x,l.y+i*l.size*1.25,l.panel===true?l.w*.925:l.w));
            }
            b.restore();
            if(l.enabled&&(l.matte||l.mask.length)){
                const m=mask.getContext('2d');
                m.save();m.clearRect(0,0,w,h);
                if(l.matte){
                    m.save();
                    if(l.feather)m.filter='blur('+l.feather+'px)';
                    m.drawImage(refined(images.get(l.matte),l),l.x,l.y,l.w,l.h);
                    m.restore();
                }else{m.fillStyle='white';m.fillRect(0,0,w,h);}
                m.translate(l.x,l.y);m.scale(l.w,l.w);m.lineCap=m.lineJoin='round';
                for(const {restore,r,xy} of l.mask){
                    m.globalCompositeOperation=restore?'source-over':'destination-out';
                    m.lineWidth=r;m.beginPath();m.moveTo(xy[0],xy[1]);
                    for(let i=2;i<xy.length;i+=2)m.lineTo(xy[i],xy[i+1]);
                    if(xy.length===2)m.lineTo(xy[0]+.000001,xy[1]);
                    m.stroke();
                }
                m.restore();b.save();b.globalCompositeOperation='destination-in';b.drawImage(mask,0,0);b.restore();
            }
            ctx.globalAlpha=l.opacity/100;ctx.drawImage(buffer,0,0);
        }
        ctx.globalAlpha=1;
    }

export async function raster({project,assets},ext){
    const images=await decode(project,assets);
    const [canvas,buffer,mask]=Array.from({length:3},()=>{
        const c=document.createElement('canvas');c.width=project.w;c.height=project.h;return c;
    });
    try{
        const ctx=canvas.getContext('2d');
        paint(project,images,ctx,buffer,mask);
        if(ext==='jpg'){
            ctx.globalCompositeOperation='destination-over';ctx.fillStyle='white';
            ctx.fillRect(0,0,canvas.width,canvas.height);
        }
        return canvas.toDataURL(ext==='jpg'?'image/jpeg':'image/png',.95).split(',')[1];
    }finally{images.forEach(i=>i.close());}
}
