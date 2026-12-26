'use strict';
const fs = require('node:fs');
const path = require('node:path');
const LIMIT = Object.freeze({navigation:15000, scan:4000, hung:4000, finalize:5000, cancel:2000, cache:256*1024*1024});
function navigationLimits(args){
    return args.includes('--preview-test')&&args.includes('--short-navigation-test')
        ?{...LIMIT,navigation:1300}:LIMIT;
}
function bounded(promise, ms, expire) {
    let timer;
    return Promise.race([
        Promise.resolve(promise),
        new Promise((_,reject)=>{
            timer=setTimeout(()=>{
                reject(Error('DEADLINE_EXCEEDED'));
                try { expire?.(); } catch {}
            },ms);
        })
    ]).finally(()=>clearTimeout(timer));
}
function jobsOf(d) {return [...d.jobs.values()].filter(j=>!j.finished)}
function recordOf(d,id) {return jobsOf(d).some(j=>j.kind==='record' && j.tab===id)}
function throttle(tab,recording) {
    const wc=tab.wc;
    if(wc.isDestroyed())return;
    const enabled=!(recording || wc.isCurrentlyAudible());
    if(tab.eco!==enabled){wc.setBackgroundThrottling(enabled);tab.eco=enabled;}
}
class Journal {
    constructor(dir) {
        this.file=path.join(dir,'browser-health.json');
        this.previous=null;
        try {
            const value=JSON.parse(fs.readFileSync(this.file,'utf8'));
            if(value.schema===1 && Array.isArray(value.jobs))this.previous=value;
        }catch(e){if(e.code!=='ENOENT')this.invalid=true}
    }
    write(state,d) {
        let jobs=jobsOf(d).map(j=>({id:j.id,kind:j.kind,phase:j.phase})).slice(0,48);
        if(d.mp4)jobs.push({id:d.mp4.id,kind:'mp4',phase:'exporting'});
        if(state==='closing')this.closingJobs=jobs;
        if(state==='interrupted')jobs=this.closingJobs||jobs;
        const data={schema:1,state,jobs,at:Date.now()};
        const tmp=this.file+'.tmp-'+process.pid;
        fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx'});
        fs.renameSync(tmp,this.file);
    }
}
async function shutdown(d,limits=LIMIT,stopTools=()=>{}) {
    const active=jobsOf(d);
    for(const j of active)j.closing=true;
    const pending=Promise.allSettled([Promise.resolve().then(()=>d.close()),...d.extra]);
    try {
        const results=await bounded(pending,limits.finalize);
        if(results.some(r=>r.status==='rejected')||active.some(j=>j.recoverable||j.kind==='record'&&j.phase!=='complete'))
            return 'interrupted';
        return 'clean';
    } catch {
        for(const j of active)if(!j.finished){j.stop=true;j.abort?.abort()}
        d.mp4?.controller.abort();
        stopTools();
        try {await bounded(pending,limits.cancel)}catch{}
        return 'interrupted';
    }
}
function guarded(Desktop,limits=LIMIT) {
    return class PreviewDesktop extends Desktop {
        constructor(opts){
            super(opts);
            this.extra=new Set();
            this.health=new Journal(path.dirname(opts.file));
            const previous=this.health.previous;
            this.lastExit=previous?.state || 'new';
            this.notice=this.health.invalid?'Recovery log unavailable':
                previous&&previous.state!=='clean'?'Browser interrupted. Check History, Queue and Takes.':'';
            if(previous&&previous.state!=='clean'){
                try {fs.copyFileSync(this.health.file,path.join(path.dirname(opts.file),'last-interruption.json'))}catch{}
            }
            this.checkpoint();
        }
        checkpoint(state='running'){
            if(this.stopping&&state==='running')return;
            try {this.health.write(state,this)}catch{this.notice='Recovery log unavailable'}
        }
        status(){
            const s=super.status();
            return {...s,notice:this.notice,previousExit:this.lastExit};
        }
        watch(tab){
            const wc=tab.wc;
            let load,hung;
            const clearLoad=()=>clearTimeout(load);
            const clearHung=()=>clearTimeout(hung);
            tab.release=()=>{clearLoad();clearHung()};
            const live=()=>this.tabs.get(tab.id)===tab && !this.stopping;
            const discard=reason=>{
                if(!live())return;
                this.notice=reason;
                if(!tab.blocked&&!tab.loginBlocked&&tab.lastVisit){
                    this.library.remember(tab.lastVisit);
                    if(this.library.closed.length)this.notice+=' Try ⌘⇧T.';
                }
                this.remove(tab.id);
                this.persist();
            };
            const balance=()=>{if(live())throttle(tab,recordOf(this,tab.id))};
            wc.on('audio-state-changed',balance);
            wc.on('did-start-loading',()=>{
                clearLoad();
                load=setTimeout(()=>{
                    if(!live()||wc.isDestroyed()||!wc.isLoading())return;
                    this.notice='Page timed out. Retry from History.';
                    wc.stop();
                },limits.navigation);
            });
            wc.on('did-stop-loading',clearLoad);
            wc.on('unresponsive',()=>{
                if(!live()||hung)return;
                hung=setTimeout(()=>discard('Tab stopped responding. Reopen from History.'),limits.hung);
            });
            wc.on('responsive',()=>{clearHung();hung=null});
            wc.on('render-process-gone',()=>discard('Tab closed unexpectedly. Reopen from History.'));
            wc.once('destroyed',()=>{tab.release();discard('Tab closed unexpectedly.')});
            throttle(tab,false);
        }
        prepare(tab){super.prepare(tab);this.watch(tab)}
        remove(id){this.tabs.get(id)?.release?.();super.remove(id)}
        async loadPage(tab,url){
            const token=Symbol();
            tab.navigation=token;
            // YouTube replaces the initial home or watch document while loadURL is pending.
            // Keep the original deadline and wait for the real successor, never retry.
            const wc=tab.wc;
            let detach;
            const navigation=wc.loadURL(url).catch(error=>{
                const home='https://www.youtube.com/';
                const base=url==='https://youtube.com/'?home:url;
                const watch=base.startsWith(home+'watch?')&&/^[\w-]{11}$/.test(new URL(base).searchParams.get('v')||'');
                const refresh=base+(watch?'&':'?')+'themeRefresh=1';
                if(error.code!=='ERR_ABORTED'||(!watch&&base!==home)||
                    !(error.url===refresh||watch&&error.url===base)||
                    tab.navigation!==token||wc.isDestroyed()||!wc.isLoadingMainFrame())throw error;
                return new Promise((resolve,reject)=>{
                    const finish=()=>[refresh,base].includes(wc.getURL())?resolve():reject(error);
                    const fail=()=>reject(error);
                    const failed=(_event,code,_message,failedUrl,main)=>{
                        if(!main)return;
                        if(watch&&code===-3&&[refresh,base].includes(failedUrl)&&tab.navigation===token)return;
                        fail();
                    };
                    wc.once('did-finish-load',finish);
                    wc.once('destroyed',fail);
                    wc.on('did-fail-load',failed);
                    detach=()=>{
                        wc.off('did-finish-load',finish);
                        wc.off('destroyed',fail);
                        wc.off('did-fail-load',failed);
                    };
                });
            });
            try {
                await bounded(navigation,limits.navigation,()=>{
                    if(tab.navigation===token&&!tab.wc.isDestroyed())tab.wc.stop();
                });
            }catch(e){
                if(tab.navigation!==token)return;
                if(e.message==='DEADLINE_EXCEEDED')this.notice='Page timed out. Please retry.';
                throw e;
            }finally{detach?.()}
        }
        start(...args){
            if(this.stopping)throw Error('CLOSING');
            if(this.extra.size||this.mp4)throw Error('EXPORT_BUSY');
            const result=super.start(...args);
            const job=this.jobs.get(result.jobId);
            if(!job.watched){
                job.watched=true;
                // Bound individual transfers too, including a stalled response with no EOF.
                let timeout;
                const budget=(job.seconds+60)*1000;
                const arm=()=>{
                    if(job.phase==='queued')return void(timeout=setTimeout(arm,1000));
                    timeout=setTimeout(()=>{
                        if(job.finished)return;
                        job.closing=true;
                        job.abort.abort();
                        this.notice='Task timed out. Check Queue or Takes.';
                    },budget);
                };
                arm();
                const tab=this.tabs.get(job.tab);
                if(job.kind==='record'&&tab)throttle(tab,true);
                this.checkpoint();
                const done=()=>{
                    clearTimeout(timeout);
                    if(tab&&this.tabs.has(tab.id))throttle(tab,recordOf(this,tab.id));
                    this.checkpoint();
                };
                job.done.then(done,done).catch(()=>{});
            }
            return result;
        }
        async command(p){
            if(this.stopping)throw Error('CLOSING');
            if(p.action==='snapshot')return bounded(super.command(p),limits.scan??LIMIT.scan);
            if(p.action==='status'){
                const s=this.status();this.notice='';return s;
            }
            if(p.action!=='exportMP4'&&p.action!=='recoverTake')return super.command(p);
            if(!this.mp4 && (this.extra.size||jobsOf(this).length))throw Error('BROWSER_BUSY');
            const task=super.command(p);
            this.extra.add(task);
            this.checkpoint();
            try{return await task}finally{this.extra.delete(task);this.checkpoint()}
        }
        async trim(){
            if(this.stopping||this.extra.size||jobsOf(this).length||this.tabs.size)return;
            const s=this.sessions.get('persist:tonfeld-browser');
            if(!s||this.trimming)return;
            this.trimming=true;
            try{
                if(await s.getCacheSize()>limits.cache&&!this.tabs.size&&!this.stopping&&!jobsOf(this).length&&!this.extra.size)
                    await s.clearCache();
            }finally{this.trimming=false}
        }
        async finish(){
            this.stopping=true;
            this.checkpoint('closing');
            try{this.persist()}catch{}
            for(const t of this.tabs.values())t.release?.();
            const state=await shutdown(this,limits,()=>require('./src/studio-prototype/media').stopAll());
            this.checkpoint(state);
            return state;
        }
    };
}
module.exports={navigationLimits,guarded,bounded,shutdown,throttle,Journal,LIMIT};
