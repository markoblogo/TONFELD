'use strict';
const {setTimeout:sleep}=require('node:timers/promises');
const {randomUUID,check}=require('../app/src/browser/policy');
const canvas=require('./canvas');

function schema(z){
    const atMs=z.number().int().min(250),ms=z.number().int().min(1).max(5000);
    const x=z.number().min(0).max(1),y=x;
    return {space:z.string().uuid(),tab:z.string().uuid(),target:z.string().uuid(),
        quality:z.enum(['720p30','1080p30-fixed']).optional(),
        seconds:z.number().int().min(1).max(20),
        steps:z.array(z.discriminatedUnion('action',[
            z.object({action:z.literal('keyHold'),atMs,ms,key:z.string().regex(/^[A-Za-z]$/)}).strict(),
            z.object({action:z.literal('pointerHold'),atMs,ms,x,y}).strict(),
            z.object({action:z.literal('pointerMove'),atMs,x,y}).strict()
        ])).min(1).max(16)};
}
function validate(seconds,steps){
    let next=250;
    for(const step of steps){
        check(step.atMs>=next,'OVERLAPPING_STEPS');
        next=step.atMs+(step.ms||0)+150;
        check(next<=seconds*1000,'STEP_OUTSIDE_RECORDING');
    }
}
const identity=ref=>JSON.stringify(JSON.parse(ref.signature).map(([frame,loader,,id])=>[frame,loader,id]));
function holdWarning(event){
    if(event.action!=='keyHold')return;
    const within=ms=>Number.isFinite(ms)&&Math.abs(ms-event.ms)<=50;
    if(!within(event.dispatchMs)||!within(event.endMs-event.startMs))return 'KEY_HOLD_DRIFT';
    if(!Number.isFinite(event.pageHoldMs))return 'KEY_HOLD_UNVERIFIED';
    if(!within(event.pageHoldMs))return 'KEY_HOLD_DRIFT';
}
async function execute(resolve,p,signal){
    validate(p.seconds,p.steps);
    const engine=resolve(),t=engine.tab(p.tab),session=t.canvas;
    const ref=session?.refs.get(p.target);
    check(!engine.host&&engine.space===p.space&&ref,'STALE_TARGET');
    check(!t.sequence&&!t.canvasBusy&&!session.down,'CANVAS_BUSY');
    const lock=t.sequence=Symbol('sequence');
    const timeline={state:'starting',events:[]};
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel,{once:true});
    let job,watch;
    async function boundedScan(){
        let timeout;
        try{
            return await Promise.race([canvas.scan(t.wc),new Promise((_,reject)=>{
                timeout=setTimeout(()=>reject(Error('CANVAS_TIMEOUT')),2000);
            })]);
        }finally{clearTimeout(timeout)}
    }
    try{
        signal.throwIfAborted();
        // Reject stale user coordinates before allowing our own capture resize.
        const initial=await boundedScan();
        check(session===t.canvas&&initial.targets.some(a=>a.signature===ref.signature),'STALE_TARGET');
        signal.throwIfAborted();
        const {jobId}=await engine.command({action:'record',tab:p.tab,seconds:p.seconds,quality:p.quality??'1080p30-fixed',audio:false});
        job=engine.jobs.get(jobId);
        job.timeline=timeline;
        const stop=()=>{job.stop=true;cancel()};
        job.abort.signal.addEventListener('abort',stop,{once:true});
        const active=()=>!job.stop&&!job.finished&&!t.wc.isDestroyed()&&session===t.canvas&&t.sequence===lock;
        watch=setInterval(()=>{if(!active()||signal.aborted)stop()},25);
        try{
            const until=performance.now()+12000;
            while(!job.finished&&job.phase!=='recording'){
                check(performance.now()<until,'RECORD_START_TIMEOUT');
                await sleep(10,null,{signal:controller.signal});
            }
            check(active()&&job.phase==='recording','NOT_RECORDING');
            // Resize can change coordinates. Only reacquire the original canvas in the original document.
            const {viewport,targets}=await boundedScan();
            const match=targets.find(a=>identity(a)===identity(ref));
            check(match&&active(),'STALE_TARGET');
            const b=match.box;
            check(b.x>=0&&b.y>=0&&b.x+b.width<=viewport.width&&b.y+b.height<=viewport.height,'CLIPPED_TARGET');
            const target=randomUUID();
            session.refs.set(target,match);
            const elapsed=()=>Math.round(performance.now()-job.origin);
            timeline.state='running';
            for(const step of p.steps){
                job.nextKeyMs=step.action==='keyHold'?step.atMs:undefined;
                await sleep(Math.max(0,step.atMs-elapsed()),null,{signal:controller.signal});
                const start=()=>{
                    const now=elapsed();
                    check(active()&&job.phase==='recording'&&!controller.signal.aborted,'RECORDING_ENDED');
                    check(now-step.atMs<=125&&now+(step.ms||0)<p.seconds*1000-50,'MISSED_DEADLINE');
                    timeline.events.push({...step,startMs:now});
                };
                const input=await canvas.execute(resolve,{...step,space:p.space,tab:p.tab,target},controller.signal,lock,start);
                const event=timeline.events.at(-1);
                event.endMs=elapsed();
                if(step.action==='keyHold'){
                    // Timestamp the ACK, not the subsequent telemetry read.
                    event.endMs=Math.round(input.ackAt-job.origin);
                    event.pageHoldMs=input.pageHoldMs;
                    event.dispatchMs=input.dispatchMs;
                    event.releaseAckMs=input.releaseAckMs;
                    timeline.warning??=holdWarning(event);
                }
                check(active()&&job.phase==='recording'&&elapsed()<p.seconds*1000,'RECORDING_ENDED');
            }
            timeline.state='complete';
        }catch(e){
            timeline.state='interrupted';
            timeline.error=controller.signal.aborted?'CANCELLED':/^[A-Z_]+$/.test(e.message)?e.message:'SEQUENCE_FAILED';
            stop();
        }finally{
            delete job.nextKeyMs;
            clearInterval(watch);
            job.abort.signal.removeEventListener('abort',stop);
        }
        const onAbort=()=>{job.stop=true};
        signal.addEventListener('abort',onAbort,{once:true});
        try{await job.done}finally{signal.removeEventListener('abort',onAbort)}
        check(job.phase==='complete',job.error||'RECORDING_FAILED');
        return {jobId,ok:timeline.state==='complete'&&!job.result.recording.warning,result:job.result};
    }finally{
        cancel();clearInterval(watch);signal.removeEventListener('abort',cancel);
        if(t.sequence===lock)delete t.sequence;
    }
}
module.exports={execute,schema,validate,identity,holdWarning};
