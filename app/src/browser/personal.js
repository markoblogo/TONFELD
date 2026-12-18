'use strict';
const {check}=require('./policy');

// Use physical key codes in both the trusted panel and the page.
function shortcut(key){
    if(key.type!=='keyDown'||!key.meta||key.control)return;
    const c=key.code;
    if(key.alt)return !key.shift&&({ArrowLeft:'prev',ArrowRight:'next'})[c];
    if(key.shift)return ({KeyT:'undo',BracketLeft:'prev',BracketRight:'next',Equal:'plus'})[c];
    if(/^Digit[1-9]$/.test(c))return c;
    return {KeyT:'new',KeyL:'url',KeyW:'close',KeyF:'find',KeyD:'star',KeyR:'reload',
        Minus:'minus',Equal:'plus',Digit0:'reset',BracketLeft:'back',BracketRight:'forward'}[c];
}
function listen(wc,send,active){
    wc.on('before-input-event',(event,key)=>{
        const action=shortcut(key);
        if(!action||!active())return;
        event.preventDefault();
        if(!key.isAutoRepeat||['prev','next','minus','plus'].includes(action))send(action);
    });
}
function personal(Base){
    return class Personal extends Base{
        prepare(t){
            super.prepare(t);
            const {wc,id}=t;
            const active=()=>this.visible&&!this.covered&&this.selected===id&&this.tabs.has(id);
            listen(wc,this.shortcut,active);
            wc.on('context-menu',(event,p)=>{
                if(!active()||wc.isDestroyed())return;
                event.preventDefault();
                const {Menu,clipboard}=require('electron');
                const items=require('./context-actions').actions(this,t,p,clipboard);
                if(items.length)Menu.buildFromTemplate(items).popup({window:this.host});
            });
        }
        follow(t,url,background){
            if(this.closing||this.stopping||!this.tabs.has(t.id))return;
            this.open(url,false,background).then(()=>this.persist()).catch(e=>{
                this.shortcut({notice:e.message==='TAB_LIMIT'?'Tab limit reached. Close a tab to continue.':'Unable to open link'});
            });
        }
        status(){
            const s=super.status();
            for(const x of s.tabs){
                const t=this.tabs.get(x.id);
                x.audible=t.wc.isCurrentlyAudible();
                x.background=!!t.background;
            }
            s.previous=this.library.restore.length;
            s.undo=this.library.closed.length;
            s.searchProvider=require('./library').engines[this.library.engine]?.[0]||'DuckDuckGo';
            return s;
        }
        async command(p){
            const lib=this.library,a=p.action;
            if(a==='dailyMenu'||a==='importFavorites'){
                const tools=require('./daily-menu').tools(this,this.tabs.get(this.selected));
                if(a==='importFavorites')return (await tools.importFile())||0;
                require('electron').Menu.buildFromTemplate(tools.menu).popup({window:this.host});
                return true;
            }
            if(a==='library')return {history:lib.history,favorites:lib.favorites,restore:lib.restore.map(url=>({
                url,title:lib.history.find(i=>i.url===url)?.title||new URL(url).hostname,current:url===lib.selected
            }))};
            if(a==='clearHistory'){lib.clear(this.status().tabs);this.persist();return true}
            if(a==='forget'){lib.forget(p.group,p.url);this.persist();return true}
            if(a==='rename'){
                const item=lib.favorites.find(x=>x.url===p.url);
                check(item&&typeof p.title==='string'&&p.title.trim(),'ENTER_NAME');
                item.title=p.title.trim().slice(0,150);this.persist();return true;
            }
            if(a==='undo'||a==='resumeTab'){
                const url=a==='undo'?lib.closed[0]:p.url;
                check(url&&(a==='undo'||lib.restore.includes(url)),'NOTHING_TO_REOPEN');
                check(!this.reopening,'ALREADY_OPENING');
                this.reopening=true;
                try{
                    const id=await this.open(url);
                    if(a==='undo'){
                        const i=lib.closed.indexOf(url);
                        if(i!==-1)lib.closed.splice(i,1);
                    }
                    lib.forget('restore',url);this.persist();return {tab:id};
                }finally{this.reopening=false}
            }
            if(a==='tabMenu'){
                const t=this.tab(p.tab);
                const actions=[['select','Show Tab'],['mute',t.muted?'Unmute':'Mute'],
                    ['background',t.background?'Mute When Inactive':'Allow Background Audio'],['close','Close Tab']];
                if(this.library.closed.length)actions.push(['undo','Reopen Closed Tab']);
                require('electron').Menu.buildFromTemplate(actions.map(([action,label])=>({
                    label,click:()=>this.shortcut({action,tab:t.id})
                }))).popup({window:this.host});
                return true;
            }
            if(a==='background'){
                const t=this.tab(p.tab);t.background=!t.background;
                if(t.background)t.muted=false;
                this.layout();return true;
            }
            if(a==='close'){
                const t=this.tab(p.tab);
                if(!t.blocked&&!t.loginBlocked){
                    lib.remember(t.wc.getURL());
                    if(lib.closed.length&&lib.closed[0]===t.wc.getURL())lib.forget('restore',lib.closed[0]);
                }
            }
            return super.command(p);
        }
    };
}
module.exports={personal,listen,shortcut};
