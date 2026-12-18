'use strict';
const {check,randomUUID,address}=require('../app/src/browser/policy');
const {content,mapBox}=require('../app/src/browser/geometry');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// Runs in an isolated world in each frame. No page script or page-provided selectors.
function inspect(point,area){
    const id=el=>{
        const ids=globalThis.tfCanvasIds??=new WeakMap();
        globalThis.tfCanvasSeq??=0;
        if(!ids.has(el))ids.set(el,++globalThis.tfCanvasSeq);
        return ids.get(el);
    };
    const rect=el=>{
        const r=el.getBoundingClientRect(),sx=r.width/el.offsetWidth,sy=r.height/el.offsetHeight;
        return {x:r.x+el.clientLeft*sx,y:r.y+el.clientTop*sy,width:el.clientWidth*sx,height:el.clientHeight*sy};
    };
    let slot=-1;
    if(parent!==window)for(let i=0;i<parent.length;i++)if(parent[i]===window){slot=i;break}
    const child=el=>{for(let i=0;i<frames.length;i++)if(frames[i]===el.contentWindow)return i;return -1};
    const items=Array.from(document.querySelectorAll('iframe,canvas')).slice(0,64)
        .filter(el=>el.clientWidth>1&&el.clientHeight>1&&getComputedStyle(el).visibility==='visible')
        .map(el=>({id:id(el),box:rect(el),slot:el.tagName==='IFRAME'?child(el):null,
            active:el===document.activeElement}));
    // Resolve the hit against the same layout snapshot used for the signature.
    const hit=point&&document.elementFromPoint(
        area?(point.x-area.x)*innerWidth/area.width:point.x,
        area?(point.y-area.y)*innerHeight/area.height:point.y);
    return {slot,items,hit:hit&&id(hit),viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scrollX,scrollY},
        privatePage:!!document.activeElement?.matches('input[type=password],input[autocomplete~="one-time-code" i],input[autocomplete~="new-password" i],input[name="otp" i]')};
}
// Runs only in the bound anonymous Canvas frame's isolated world. One
// requested code, trusted events only. No raw event or page text leaves it.
function observeHold(id,code,ms){
    const target=document.activeElement;
    if(!(target instanceof HTMLCanvasElement)||globalThis.tfCanvasIds?.get(target)!==id)return false;
    globalThis.tfHold?.close();
    const ctrl=new AbortController();
    const options={capture:true,signal:ctrl.signal};
    let down,span,timer;
    const close=()=>{ctrl.abort();clearTimeout(timer);delete globalThis.tfHold};
    const accept=e=>e.isTrusted&&e.target===target&&e.code===code&&!e.repeat;
    window.addEventListener('keydown',e=>{if(accept(e))down??=e.timeStamp},options);
    window.addEventListener('keyup',e=>{
        if(accept(e)&&down!==undefined){span=Math.round(e.timeStamp-down);ctrl.abort()}
    },options);
    globalThis.tfHold={close,read(){close();return span??null}};
    timer=setTimeout(close,ms+1000);
    return true;
}
async function scan(wc,point){
    const debug=wc.debugger,targets=[];
    const sessions=wc.tfSessions;
    const {frameTree}=await debug.sendCommand('Page.getFrameTree');
    let count=0;
    async function walk(f,area,chain,session,expected,focused=true){
        check(++count<=48,'FRAME_LIMIT');
        if(!/^https:\/\/|^http:\/\/127\.0\.0\.1:/.test(f.frame.url)||/accounts\.google\.|captcha/i.test(f.frame.url))return;
        const {executionContextId}=await debug.sendCommand('Page.createIsolatedWorld',{frameId:f.frame.id,worldName:'tonfeld-canvas'},session);
        const {result}=await debug.sendCommand('Runtime.evaluate',{
            expression:'('+inspect.toString()+')('+JSON.stringify(point??null)+','+JSON.stringify(area)+')',
            contextId:executionContextId,returnByValue:true},session);
        const data=result.value;
        check(data,'FRAME_UNAVAILABLE');
        if(expected!=null&&data.slot!==expected)return;
        if(data.privatePage)return;
        if(!area)area={x:0,y:0,...data.viewport};
        const sx=area.width/data.viewport.width,sy=area.height/data.viewport.height;
        for(const item of data.items){
            if(point&&data.hit!==item.id)continue;
            const r=item.box,box={x:area.x+r.x*sx,y:area.y+r.y*sy,width:r.width*sx,height:r.height*sy};
            const path=[...chain,[f.frame.id,f.frame.loaderId,data.viewport,item.id,box]];
            if(item.slot===null)targets.push({box,signature:JSON.stringify(path),focused:focused&&item.active,executionContextId,session,id:item.id});
            else {
                for(const child of f.childFrames||[])await walk(child,box,path,session,item.slot,focused&&item.active);
                for(const [sid,parent] of sessions)if(parent===session){
                    const sub=await debug.sendCommand('Page.getFrameTree',{},sid);
                    await walk(sub.frameTree,box,path,sid,item.slot,focused&&item.active);
                }
            }
        }
        return data.viewport;
    }
    const viewport=await walk(frameTree,null,[],undefined);
    check(viewport,'PRIVATE_PAGE');
    return {viewport,targets};
}
async function execute(resolve,p,signal,lock,onInput){
    const engine=resolve(),t=engine.tab(p.tab),wc=t.wc;
    check(!engine.host&&engine.space===p.space&&!t.partition.startsWith('persist:')&&!t.blocked,'AGENT_TAB_REQUIRED');
    if(p.action==='release'){await t.releaseCanvas?.();return {released:true}}
    check(!t.sequence||t.sequence===lock,'SEQUENCE_BUSY');
    if(p.action==='pointerUp'){check(t.canvas?.down?.type==='pointer','NOT_PRESSED');await t.canvas.down.release();return {released:true}}
    check(!t.canvasBusy,'CANVAS_BUSY');
    t.canvasBusy=true;
    let timer;
    try{
        return await Promise.race([run(),new Promise((_,reject)=>{timer=setTimeout(()=>{
            t.releaseCanvas?.();engine.remove(t.id);reject(Error('CANVAS_TIMEOUT'));
        },10000)})]);
    }finally{clearTimeout(timer);t.canvasBusy=false}
    async function run(){
        address(wc.getURL(),t.origins);
        const debug=wc.debugger;
        if(p.action==='bind'){
            // Refresh the geometries without cycling the debugger, focus or painting.
            const current=t.canvas;
            const reuse=current&&debug.isAttached()&&t.releasePaint;
            if(!reuse)await t.releaseCanvas?.();
            check(reuse||!debug.isAttached(),'TAB_BUSY');
            const s=reuse?current:(t.canvas={refs:new Map()});
            if(reuse){
                clearTimeout(s.timer);
                s.refs.clear();
                if(s.down)await s.down.release('RELEASED');
            }
            if(!reuse){
                const dispose=t.releaseCanvas=async()=>{
                    if(t.canvas!==s)return;
                    delete t.canvas;delete t.releaseCanvas;
                    clearTimeout(s.timer);
                    wc.removeListener('did-start-navigation',dispose);
                    if(s.down)await Promise.race([s.down.release().catch(()=>{}),pause(350)]);
                    if(!wc.isDestroyed()&&debug.isAttached())debug.detach();
                    if(s.listener)debug.removeListener('message',s.listener);
                    delete wc.tfSessions;
                    s.sleep?.();
                };
                wc.on('did-start-navigation',dispose);
                try{
                    if(!t.releasePaint)s.sleep=require('../app/src/browser/engine').wake(t);
                    debug.attach('1.3');
                    wc.tfSessions=new Map();
                    s.listener=(_e,name,params,parent)=>{
                        if(name==='Target.attachedToTarget'&&params.targetInfo.type==='iframe')wc.tfSessions.set(params.sessionId,parent||undefined);
                        if(name==='Target.detachedFromTarget')wc.tfSessions.delete(params.sessionId);
                    };
                    debug.on('message',s.listener);
                    await debug.sendCommand('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true,filter:[{type:'iframe'}]});
                    await debug.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
                    await pause(150);
                }catch(e){await dispose();throw e}
            }
            try{
                const dispose=t.releaseCanvas;
                check(dispose&&s===t.canvas,'STALE_TARGET');
                const {viewport,targets}=await scan(wc);
                const png=await engine.command({action:'screenshot',tab:p.tab});
                check(t.canvas===s&&!signal?.aborted,'STALE_TARGET');
                const bytes=Buffer.from(png,'base64');
                const shot={x:0,y:0,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
                const job=[...engine.jobs.values()].find(j=>j.tab===t.id&&!j.finished&&j.kind==='record');
                const c=job?.config,output=c?.fixed?content(c,c,viewport):job?.actual&&{x:0,y:0,width:job.actual.width,height:job.actual.height};
                s.timer=setTimeout(dispose,30000);
                return {viewport,shot,png,targets:targets.map(a=>{
                    const target=randomUUID();s.refs.set(target,a);
                    const b=a.box;
                    const clipped=b.x<0||b.y<0||b.x+b.width>viewport.width||b.y+b.height>viewport.height;
                    return {target,clipped,css:a.box,screenshot:mapBox(a.box,viewport,shot),
                        video:output?mapBox(a.box,viewport,output,c.crop||undefined):null};
                })};
            }catch(e){if(s===t.canvas)await t.releaseCanvas?.();throw e}
        }
        const s=t.canvas,ref=s?.refs.get(p.target);
        check(ref,'STALE_TARGET');
        const key=p.action==='keyHold';
        check(key?!!p.key:Number.isFinite(p.x)&&Number.isFinite(p.y),'INPUT_REQUIRED');
        check(!s.down||p.action==='pointerMove'&&s.down.type==='pointer'&&s.down.target===p.target,'INPUT_BUSY');
        const coord=(base,size,n)=>Math.floor(base+Math.min(size-1,n*size));
        const point={x:coord(ref.box.x,ref.box.width,p.x??.5),y:coord(ref.box.y,ref.box.height,p.y??.5)};
        const validate=async(at=point)=>{
            const {targets}=await scan(wc,at);
            check(resolve()===engine&&s===t.canvas&&!signal?.aborted,'STALE_TARGET');
            const hit=targets.find(a=>a.signature===ref.signature);
            check(hit,'STALE_TARGET');
            if(key)check(hit.focused,'CANVAS_FOCUS_REQUIRED');
            return hit;
        };
        let hit;
        try{hit=await validate()}catch(e){t.releaseCanvas?.();throw e}
        const measure=key&&!!lock;
        const evaluate=async expression=>{
            const {result}=await debug.sendCommand('Runtime.evaluate',{
                expression,contextId:hit.executionContextId,returnByValue:true
            },hit.session);
            return result.value;
        };
        if(measure){
            const args=JSON.stringify([hit.id,'Key'+p.key.toUpperCase(),p.ms]);
            const armed=await evaluate('('+observeHold.toString()+')(...'+args+')');
            check(armed&&t.canvas===s&&!signal?.aborted&&t.sequence===lock,'CANVAS_FOCUS_REQUIRED');
        }
        const mouse=(type,buttons,at)=>debug.sendCommand('Input.dispatchMouseEvent',{type,...at,button:buttons||type==='mouseReleased'?'left':'none',buttons,clickCount:type==='mouseMoved'?0:1});
        if(!key){
            if(p.action==='pointerMove')onInput?.();
            await mouse('mouseMoved',s.down?1:0,point);
            if(s.down)s.down.at=point;
            if(p.action==='pointerMove')return {point};
            await validate();
            for(const job of engine.jobs.values())if(job.tab===t.id&&!job.finished&&job.highlight){
                const viewport=JSON.parse(ref.signature)[0][2];
                job.highlight([point.x/viewport.width,point.y/viewport.height,1]);
            }
        }
        onInput?.();
        const letter=p.key?.toUpperCase();
        const keyboard=type=>debug.sendCommand('Input.dispatchKeyEvent',{type,key:letter.toLowerCase(),code:'Key'+letter,windowsVirtualKeyCode:letter.charCodeAt(0)});
        let finish,downAt,upAt,ackAt;
        const done=new Promise(r=>{finish=r});
        const held=s.down={type:key?'key':'pointer',at:point,target:p.target};
        const release=held.release=async reason=>{
            if(s.down!==held)return;
            delete s.down;clearTimeout(held.timeout);clearInterval(held.guard);
            signal?.removeEventListener('abort',cancel);
            try{
                check(!wc.isDestroyed()&&debug.isAttached(),'RELEASE_FAILED');
                upAt=performance.now();
                await (key?keyboard('keyUp'):mouse('mouseReleased',0,held.at));
                ackAt=performance.now();
            }
            catch(e){finish('RELEASE_FAILED');throw e}
            finish(reason)
        };
        const cancel=()=>release('CANCELLED').catch(()=>{});
        signal?.addEventListener('abort',cancel,{once:true});
        clearTimeout(s.timer);
        s.timer=setTimeout(t.releaseCanvas,30000);
        const ms=p.ms??(p.action==='pointerDown'?5000:100);

        let checking=false;
        held.guard=setInterval(async()=>{
            if(checking)return;
            checking=true;
            try{await validate(held.at)}catch{if(s.down===held)await release('STALE_TARGET').catch(()=>{})}
            finally{checking=false}
        },150);
        try{
            downAt=performance.now();
            held.timeout=setTimeout(()=>release('elapsed').catch(()=>{}),ms);
            await (key?keyboard('rawKeyDown'):mouse('mousePressed',1,point));
            if(t.canvas!==s||signal?.aborted)throw Error('CANCELLED');
            if(p.action==='pointerDown')return {point,autoReleaseMs:ms};
            const reason=await done;
            check(reason==='elapsed',reason||'RELEASED');
            const pageHoldMs=measure?await evaluate('globalThis.tfHold?.read()').catch(()=>null):null;
            return {released:true,ms,...(key?{
                ...(measure?{pageHoldMs:pageHoldMs??null,ackAt}:{}),
                dispatchMs:Math.round(upAt-downAt),releaseAckMs:Math.round(ackAt-upAt)
            }:{})};
        }catch(e){await release().catch(()=>{});throw e}
    }
}
module.exports={execute,scan};
