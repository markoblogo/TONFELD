'use strict';
const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {check,address}=require('../app/src/browser/policy');
const {consume}=require('./grants');
const {pageDom}=require('./page-dom');
const pages=new WeakMap();
const stepsWithRef=new Set(['click','select','check','fill','press','attach','openLink']);

function tracker(t){
    if(!pages.has(t)){
        const state={};
        const reset=()=>{state.seed=randomUUID();state.before=null;};
        reset();
        t.wc.on('did-start-navigation',(_e,_url,_inPlace,main)=>{if(main)reset();});
        pages.set(t,state);
    }
    return pages.get(t);
}
function changes(before,current){
    const prior=new Map(before.map(i=>[i.ref,JSON.stringify(i)]));
    const visible=new Set(current.map(i=>i.ref));
    return {items:current.filter(i=>prior.get(i.ref)!==JSON.stringify(i)),removed:before.filter(i=>!visible.has(i.ref)).map(i=>i.ref)};
}
function actions(z){
    const step={
        action:z.enum(['read','text','table','diff','wait','fill','select','check','click','press','scroll','openLink','navigate','attach']),
        ref:z.string().max(55).optional(),query:z.string().trim().min(1).max(200).optional(),
        role:z.string().trim().min(1).max(40).optional(),offset:z.number().int().min(0).max(2000000).optional(),
        limit:z.number().int().min(1).max(60).optional(),length:z.number().int().min(1).max(10000).optional(),
        delta:z.number().int().min(-4000).max(4000).optional(),value:z.string().max(4000).optional(),
        checked:z.boolean().optional(),grant:z.string().uuid().optional(),
        key:z.enum(['Enter','Escape','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End']).optional(),
        timeout:z.number().int().min(100).max(10000).optional(),absent:z.boolean().optional(),
        url:z.string().max(4096).optional()
    };
    return {...step,action:z.enum([...step.action.options,'batch']),steps:z.array(z.object(step).strict()).min(1).max(8).optional(),
        tab:z.string().uuid(),space:z.string().uuid().optional()};
}
async function execute({resolve,home},p){
    const engine=resolve(),t=engine.tab(p.tab),wc=t.wc,state=tracker(t);
    const active=()=>{
        check(resolve()===engine&&!wc.isDestroyed()&&engine.tabs.get(t.id)===t,'TAB_CLOSED');
    };
    // A renderer can stop responding while the worker still answers MCP pings.
    // Drop that tab on deadline so an abandoned batch cannot resume later.
    async function bounded(operation,ms){
        let timer;
        try{
            return await Promise.race([operation,new Promise((_,reject)=>{
                timer=setTimeout(()=>{
                    reject(Error('PAGE_TIMEOUT'));
                    if(engine.tabs.get(t.id)===t)engine.remove(t.id);
                },ms);
            })]);
        }finally{clearTimeout(timer)}
    }
    check(!state.busy,'PAGE_BUSY');
    state.busy=true;
    const run=async step=>{
        active();
        const seed=state.seed;
        const origin=address(wc.getURL(),t.origins).origin;
        const action=step.action;
        if(stepsWithRef.has(action))check(step.ref,'REFERENCE_REQUIRED');
        if(action==='fill'||action==='select')check(typeof step.value==='string','VALUE_REQUIRED');
        const dom=async args=>{
            active();
            check(seed===state.seed,'PAGE_CHANGED');
            const code='('+pageDom.toString()+')('+JSON.stringify(args)+','+JSON.stringify(seed)+')';
            const result=await bounded(wc.executeJavaScriptInIsolatedWorld(1012,[{code}],true),8000);
            active();
            if(result?.error)throw Error(result.error);
            check(result,'PAGE_UNAVAILABLE');
            return result;
        };
        if(action==='navigate'||action==='openLink'){
            const raw=action==='navigate'?step.url:(await dom({action:'link',ref:step.ref})).href;
            const url=address(raw,t.origins);
            if(!t.origins)check(url.protocol==='https:','PUBLIC_HTTPS_ONLY');
            check(!/(^|\.)accounts\.google\./i.test(url.hostname),'LOGIN_IN_BROWSER');
            if(action==='openLink'){
                const id=await engine.open(url.href,!t.origins);
                return {tab:id,origin:new URL(engine.tab(id).wc.getURL()).origin};
            }
            await bounded(wc.loadURL(url.href),15000);active();
            return {origin:new URL(wc.getURL()).origin,title:wc.getTitle().slice(0,160)};
        }
        if(action==='wait'){
            check(step.query||step.role,'QUERY_REQUIRED');
            const end=Date.now()+(step.timeout??3000);
            do{
                const result=await dom({...step,limit:1,offset:0});
                if(Boolean(result.items.length)!==!!step.absent)return {matched:!step.absent,item:result.items[0]};
                await delay(120);
            }while(Date.now()<end);
            throw Error('WAIT_TIMEOUT');
        }
        if(action==='attach'){
            check(t.origins?.includes(origin)&&step.grant&&step.ref,'GRANT_REQUIRED');
            const file=consume(home,step.grant,origin);
            return dom({action,ref:step.ref,file});
        }
        const refusal=action==='click'&&!t.origins&&origin==='https://consent.youtube.com'&&
            (await dom({...step,guestRefusal:'check'})).refusal;
        const disarm=refusal?require('../app/src/browser/policy').armRefusal(wc):null;
        let data;
        try{data=await dom(refusal?{...step,guestRefusal:true}:step)}
        catch(e){disarm?.();throw e}
        if(action==='click'&&data.point){
            for(const job of engine.jobs.values())if(job.tab===t.id)job.highlight?.(data.point);
            delete data.point;
        }
        if(['read','text','table','diff'].includes(action))check(seed===state.seed,'PAGE_CHANGED');
        if(['read','diff','table'].includes(action)){
            const key=JSON.stringify([action==='table',step.role,step.query,step.offset||0,step.limit||30]);
            const prior=state.before;
            state.before={key,items:data.items};
            if(action==='diff'){
                if(!prior||prior.key!==key)return {...data,reset:true};
                return {...data,...changes(prior.items,data.items),reset:false};
            }
        }
        return data;
    };
    try{
        if(p.action!=='batch')return await run(p);
        check(p.steps?.length,'STEPS_REQUIRED');
        const results=[];
        const seed=state.seed;
        for(const [index,step] of p.steps.entries()){
            try{
                check(state.seed===seed,'PAGE_CHANGED');
                check(!['navigate','openLink','attach','text','read','diff','table'].includes(step.action),'SINGLE_ACTION_REQUIRED');
                results.push(await run(step));
            }catch(e){return {ok:false,failedIndex:index,error:message(e),results};}
        }
        return {ok:true,results};
    }finally{state.busy=false;}
}
function message(e){return /^[A-Z_]+$/.test(e.message)?e.message:'PAGE_ACTION_FAILED';}
module.exports={actions,changes,execute,message};
