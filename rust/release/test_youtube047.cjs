'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const dir=path.resolve(process.argv[2]);
const desktop=fs.readFileSync(path.join(dir,'src/browser/desktop.js'),'utf8');
const {guarded,LIMIT}=require(path.join(dir,'stability.js'));
const page='https://www.youtube.com/watch?v=5t_wIcpYdA0';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('watch theme handoff stays on same URL and watch ID',async()=>{
    for(const url of [page,page+'&themeRefresh=1',page.replace('5t_wIcpYdA0','abcdefghijk'),'https://example.org/']){
        const wc=new EventEmitter(), tab={wc};
        const host=Object.create(guarded(class {},{...LIMIT,navigation:250}).prototype);
        wc.loadURL=async()=>{throw Object.assign(Error('aborted'),{code:'ERR_ABORTED',url:page})};
        wc.isLoadingMainFrame=()=>true;wc.isDestroyed=()=>false;wc.getURL=()=>url;
        const wait=host.loadPage(tab,page);
        await tick();
        wc.emit('did-fail-load',{},-3,'aborted',page+'&themeRefresh=1',true);
        wc.emit('did-finish-load');
        if(url.startsWith(page))await wait;else await assert.rejects(wait,/aborted/);
        assert.deepEqual(wc.eventNames(),[]);
    }
});

for(const mode of ['resume','escape','switch','seek','blur','private','ended','stale','user','background']){
    test('preroll / '+mode,async()=>{
        let timer,ad=false,watch='5t_wIcpYdA0';
        const bind=vm.runInNewContext(desktop.slice(desktop.indexOf('function videoCommand'),desktop.indexOf('class Desktop'))+'\nbindVideo',
            {require,URL,stored:s=>s,setTimeout:f=>(timer=f),clearTimeout:()=>timer=null});
        const wc=new EventEmitter(),tab={id:1,wc,partition:'persist:tonfeld-browser'};
        const row={url:page},host={library:{history:[row]},selected:1,persist(){}};
        const player={matches:()=>ad,closest:()=>({getAttribute:()=>watch})};
        const v={currentSrc:'blob:source',duration:131,currentTime:7,clientWidth:320,clientHeight:180,
            paused:true,checkVisibility:()=>true,seekable:{length:1,start:()=>0,end:()=>131},closest:()=>player};
        const document={visibilityState:'visible',querySelectorAll:()=>[v]};
        let location=new URL(page);
        wc.isDestroyed=()=>false;wc.getURL=()=>location.href;
        wc.executeJavaScriptInIsolatedWorld=async(_,a)=>vm.runInNewContext(a[0].code,{location,document,URL});
        bind(host,tab);
        const key=code=>wc.emit('before-input-event',{}, {type:'keyDown',alt:true,code});
        key('KeyM');await tick();assert.equal(row.position.seconds,7);
        location=new URL(page+'&list=demo');host.library.history.unshift({url:location.href});
        ad=true;v.currentSrc='blob:ad';v.currentTime=5;
        wc.emit('media-paused');await tick();assert.equal(row.position.seconds,7);
        key('KeyR');await tick();assert.equal(v.currentTime,5);assert(timer);
        if(mode==='escape')key('Escape');
        if(mode==='switch')wc.emit('did-start-navigation',{},'about:blank',false,true);
        if(mode==='seek')key('ArrowRight');
        if(mode==='blur')wc.emit('blur');
        if(mode==='private')tab.private=true;
        if(mode==='stale')watch='abcdefghijk';
        if(mode==='ended')v.duration=8;
        if(mode==='background')host.selected=2;
        ad=false;v.currentSrc='blob:fresh';v.currentTime=mode==='user'?16:0;
        timer?.();await tick();
        assert.equal(v.currentTime,mode==='resume'?7:mode==='user'?16:0);
        wc.emit('destroyed');
    });
}
