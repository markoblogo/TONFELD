'use strict';
const {safeStorage,session,BrowserWindow}=require('electron');
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {Vault,site,loginPage,canDelegate}=require('./vault');
const {check,secure}=require('./policy');
const {dashboard}=require('./spaces');
const {listen}=require('./account-link');
const preload=path.join(__dirname,'login-preload.js');

function observe(t,onChange){
    const wc=t.wc;
    function reset(){
        t.form=null;t.known=false;t.loginBlocked=true;t.blocked=true;
        onChange?.();
    }
    reset();
    wc.on('did-start-navigation',(_e,_url,inPlace,main)=>{if(main&&!inPlace)reset();});
    wc.ipc.on('tf-login-state',(e,info)=>{
        if(wc.isDestroyed()||e.senderFrame!==wc.mainFrame)return;
        t.known=true;t.loginBlocked=info.blocked;
        t.blocked=onChange ? (info.mediaBlocked??info.blocked) : info.blocked;t.form=null;
        if(info.login){
            try{
                if(loginPage(wc.getURL())===info.login&&site(info.action)===site(info.login))
                    t.form={login:info.login,action:info.action,submit:info.submit};
            }catch{}
        }
        onChange?.();
    });
}
function fill(t,item,submit=false){
    const wc=t.wc;
    check(!wc.isDestroyed()&&t.form?.login===item.login&&t.form.action===item.action&&
        loginPage(wc.getURL())===item.login&&(!submit||t.form.submit),'FORM_CHANGED');
    const nonce=randomUUID();
    return new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>finish('OWNER_REQUIRED'),3500);
        const handler=(event,p)=>{
            if(!wc.isDestroyed()&&event.senderFrame===wc.mainFrame&&p.nonce===nonce)finish(p.state);
        };
        function finish(value){
            clearTimeout(timeout);
            if(!wc.isDestroyed())wc.ipc.off('tf-login-result',handler);
            if(['FILLED','SUBMIT_REQUESTED'].includes(value))resolve(value);
            else reject(Error('OWNER_REQUIRED'));
        }
        wc.ipc.on('tf-login-result',handler);
        wc.send('tf-use-login',{login:item.login,action:item.action,username:item.username,password:item.password,nonce,submit});
    });
}

class Logins{
    constructor(owner,file){
        this.owner=owner;
        this.vault=new Vault(file,safeStorage);
        this.grants=new Map();
        this.never=new Set();
        this.loaded=false;
    }
    observe(t){
        observe(t,()=>{
            // Do not access Keychain at startup or on ordinary browsing.
            if(t.form&&!this.loaded&&!this.loading){
                this.loading=this.vault.list().then(data=>{
                    this.never=new Set(data.never);this.loaded=true;
                }).catch(()=>{}).finally(()=>{this.loading=null;});
            }
            if(t.blocked){
                for(const job of this.owner.jobs.values())
                    if(job.tab===t.id&&job.kind==='record'&&!job.finished)job.abort.abort();
            }
            if(t.known&&!t.loginBlocked&&t.pending){
                try{t.offer=site(t.wc.getURL())===t.pending.origin;}catch{t.offer=false;}
                if(!t.offer)this.discard(t);
            }
        });
        t.wc.once('destroyed',()=>this.discard(t));
    }
    discard(t){clearTimeout(t.expire);t.pending=null;t.offer=false;}
    async active(grant){
        const tasks=await dashboard({action:'spaces'});
        const task=tasks.find(s=>s.id===grant.space&&s.server===grant.server);
        if(!task||this.grants.get(grant.id)!==grant){this.revoke(grant.id);throw Error('GRANT_UNAVAILABLE');}
        check(!task.paused,'SPACE_PAUSED');
    }
    revoke(id){
        const g=this.grants.get(id);
        if(!g)return;
        this.grants.delete(id);
        if(g.t&&!g.t.wc.isDestroyed())g.t.view.destroy();
        g.t?.ses.clearStorageData().catch(()=>{});
        if(!this.grants.size){clearInterval(this.clock);this.link?.close();this.link=null;}
    }
    revokeAccount(account){
        for(const g of this.grants.values())if(g.account===account)this.revoke(g.id);
    }
    async grant(item,p){
        check(canDelegate(item.origin),'READ_ONLY_SERVICE');
        check(['fill','signIn'].includes(p.permission),'INVALID_PERMISSION');
        const task=(await dashboard({action:'spaces'})).find(t=>t.id===p.space&&!t.paused);
        check(task&&!this.owner.closing,'SPACE_UNAVAILABLE');
        for(const g of this.grants.values())if(g.account===item.id&&g.space===task.id)this.revoke(g.id);
        check(!this.owner.closing,'BROWSER_CLOSED');
        const g={id:randomUUID(),account:item.id,label:item.label,origin:item.origin,space:task.id,
            server:task.server,task:task.label,permission:p.permission,once:p.once!==false,used:false};
        this.grants.set(g.id,g);
        if(!this.link){
            this.link=listen(data=>this.use(data));
            this.clock=setInterval(()=>{for(const g of this.grants.values())this.active(g).catch(()=>{});},1500);
        }
        return true;
    }
    // The agent never gets an ordinary browser_tab handle to this view.
    privateView(g){
        const ses=session.fromPartition('delegated-'+g.id);
        const target={post:null};
        secure(ses,[g.origin],true,target);
        const view=new BrowserWindow({show:false,width:780,height:560,title:g.origin,webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,
            preload,disableDialogs:true,backgroundThrottling:false,webSecurity:true}});
        const wc=view.webContents;
        wc.setAudioMuted(true);
        wc.setWindowOpenHandler(()=>({action:'deny'}));
        wc.on('will-attach-webview',e=>e.preventDefault());
        wc.on('will-prevent-unload',e=>e.preventDefault());
        view.on('close',event=>{if(this.grants.has(g.id)){event.preventDefault();view.hide();}});
        const t={wc,ses,view,target};
        observe(t);return t;
    }
    async use({action,space,grant}){
        if(action==='list'){
            const rows=[];
            for(const g of this.grants.values())if(g.space===space){
                await this.active(g);
                rows.push({grant:g.id,alias:g.label,origin:g.origin,permission:g.permission,used:g.used});
            }
            return rows;
        }
        const g=this.grants.get(grant);
        if(!g||g.space!==space)return null;
        await this.active(g);
        if(action==='status')return {state:g.state||'READY'};
        if(action==='close'){this.revoke(g.id);return {state:'CLOSED'};}
        check(action==='fill'||action==='signIn','INVALID_ACTION');
        check(!g.busy&&(!g.once||!g.used)&&action===g.permission,'GRANT_DENIED');
        g.busy=true;
        try{
            const item=await this.vault.get(g.account);
            await this.active(g);
            check(item.origin===g.origin,'ORIGIN_CHANGED');
            const t=g.t ||= this.privateView(g);
            if(t.known&&!t.blocked&&g.state==='RETURNED'&&site(t.wc.getURL())===g.origin)return {state:'RETURNED'};
            g.state='OPENING';
            let timeout;
            try{
                await Promise.race([t.wc.loadURL(item.login),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('TIMEOUT')),12000);})]);
            }finally{clearTimeout(timeout);}
            for(let i=0;i<20&&!t.form;i++)await delay(100);
            await this.active(g);
            check(t.form,'OWNER_REQUIRED');
            const submit=action==='signIn';
            g.used=true;
            if(submit)t.target.post={url:item.action,expires:Date.now()+3500};
            g.state=await fill(t,item,submit);
            if(submit){
                for(let i=0;i<35;i++){
                    await delay(120);
                    if(t.known&&!t.blocked&&!t.wc.isLoading()&&site(t.wc.getURL())===g.origin){g.state='RETURNED';break;}
                }
                if(g.state!=='RETURNED')g.state='OWNER_REQUIRED';
            }
            await this.active(g);
            return {state:g.state};
        }catch{
            if(g.t&&!g.t.wc.isDestroyed())g.t.wc.stop();
            g.state='OWNER_REQUIRED';return {state:g.state};
        }finally{if(g.t)g.t.target.post=null;g.busy=false;}
    }
    async command(p){
        const op=p.op;
        if(op==='list'){
            const {items,never}=await this.vault.list();
            for(const item of items)item.delegable=canDelegate(item.origin);
            this.never=new Set(never);this.loaded=true;
            const t=this.owner.tabs.get(this.owner.selected);
            const grants=[...this.grants.values()].map(({id,account,task,permission,state,once})=>({id,account,task,permission,state,once}));
            return {items,never,grants,form:t?.form||null,offer:t?.offer?{label:t.pending.label,origin:t.pending.origin,update:!!t.pending.id}:null,tasks:await dashboard({action:'spaces'})};
        }
        if(op==='delete'){this.revokeAccount(p.id);return this.vault.delete(p.id);}
        if(op==='show'){
            const g=this.grants.get(p.id);
            check(g?.t&&!g.t.wc.isDestroyed(),'NO_SESSION');
            await this.active(g);
            g.t.view.show();return true;
        }
        if(op==='revoke'){this.revoke(p.id);return true;}
        if(op==='allow'){
            check(this.owner.visible&&this.owner.covered,'OPEN_PASSWORDS');
            return this.grant(await this.vault.get(p.id),p);
        }
        if(op==='resetNever'){this.never.delete(p.origin);return this.vault.never(p.origin,false);}
        const t=this.owner.tab(p.tab);
        check(t.id===this.owner.selected&&this.owner.visible,'TAB_CHANGED');
        if(op==='discard'){this.discard(t);return true;}
        const origin=site(t.wc.getURL());
        if(op==='never'){
            this.discard(t);this.never.add(origin);
            return this.vault.never(origin,true);
        }
        if(op==='confirm'){
            check(t.offer&&t.pending?.origin===origin,'NO_PENDING_LOGIN');
            const item=t.pending;
            this.discard(t);
            if(item.id)this.revokeAccount(item.id);
            return this.vault.save(item);
        }
        check(t.form&&t.form.login===p.login&&t.form.action===p.actionURL,'FORM_CHANGED');
        if(op==='fill'){
            const item=await this.vault.get(p.id);
            check(t.id===this.owner.selected&&this.owner.visible,'TAB_CHANGED');
            return fill(t,item);
        }
        check(['save','try'].includes(op),'INVALID_ACTION');
        const item={origin,login:t.form.login,action:t.form.action,label:p.label,username:p.username,password:p.password,id:p.id};
        check(item.label?.trim()&&item.username?.trim()&&item.password,'INVALID_LOGIN');
        if(op==='try'){
            await fill(t,item);this.discard(t);
            if(!this.never.has(origin)&&!t.wc.isDestroyed()){
                t.pending=item;t.expire=setTimeout(()=>this.discard(t),120000);
            }
            return true;
        }
        if(item.id)this.revokeAccount(item.id);
        const saved=await this.vault.save(item);
        this.never.delete(origin);this.discard(t);
        return saved;
    }
    close(){
        for(const t of this.owner.tabs.values())this.discard(t);
        for(const id of this.grants.keys())this.revoke(id);
    }
}
module.exports={Logins,preload};
