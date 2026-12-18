'use strict';
// Dedicated Electron sessions. Never open a Chrome, personal Browser or task profile.
const fs=require('node:fs'),path=require('node:path');
const {address,check}=require('../../app/src/browser/policy');
const {post}=require('../../app/src/browser/posts');
const services=new Map([['https://www.youtube.com','youtube'],['https://www.tiktok.com','tiktok']]);
const base=path.resolve(__dirname,'../../..');
const profiles=path.join(base,'ServiceProfiles');
const locked=new Set(),configured=new WeakSet();
function target(input,approved) {
    const url=address(input,approved);
    check(services.has(url.origin),'SERVICE_DENIED');
    const item=post(input);
    check(item||url.pathname==='/'&&!url.search,'POST_OR_HOME_REQUIRED');
    return {origin:url.origin,url:item?.url||url.origin+'/',item};
}
function profile(origin) {
    check(services.has(origin),'SERVICE_DENIED');
    return path.join(profiles,services.get(origin));
}
function verify(p) {
    const s=fs.lstatSync(p);
    check(s.isDirectory()&&!s.isSymbolicLink()&&s.uid===process.getuid()&&!(s.mode&0o077)&&fs.realpathSync(p)===p,'PROFILE_DENIED');
}
function selected(origin) {
    const dir=profile(origin),marker=path.join(dir,'enabled');
    if(!fs.existsSync(marker))return null;
    verify(profiles);verify(dir);verify(path.join(dir,'data'));
    const st=fs.lstatSync(marker);
    check(st.isFile()&&st.nlink===1&&st.uid===process.getuid()&&!(st.mode&0o077)&&st.size<128&&fs.readFileSync(marker,'utf8')===origin,'SERVICE_DISABLED');
    return path.join(dir,'data');
}
function permits(origin,request) {
    try {
        const u=new URL(request.url);
        if(!['GET','HEAD'].includes(request.method)||u.protocol!=='https:'||u.port||u.username||u.password)return false;
        if(['media','webSocket','subFrame','object'].includes(request.resourceType))return false;
        if(origin==='https://www.tiktok.com'&&u.hostname.endsWith('.ttwstatic.com')&&['script','stylesheet'].includes(request.resourceType))return true;
        if(u.origin!==origin)return false;
        if(request.resourceType==='mainFrame')return u.pathname==='/'||!!post(u.href);
        return ['script','stylesheet','image','font','xhr'].includes(request.resourceType);
    } catch {return false;}
}
function configure(s,origin,dir,allowed) {
    if(!configured.has(s)){
        configured.add(s);
        s.setPermissionCheckHandler(()=>false);
        s.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
        s.setDevicePermissionHandler(()=>false);
        s.setDisplayMediaRequestHandler((_r,cb)=>cb({}));
        s.on('will-download',e=>e.preventDefault());
    }
    s.webRequest.onBeforeRequest((request,done)=>{
        let ok=false;
        try{ok=permits(origin,request)&&allowed().includes(origin)&&(!dir||selected(origin)===dir);}catch{}
        done({cancel:!ok});
    });
}
function snapshot(){
    const visible=q=>[...document.querySelectorAll(q)].some(x=>x.getClientRects().length);
    const yt=location.hostname==='www.youtube.com';
    const account=visible(yt?'ytd-masthead #avatar-btn':'[data-e2e="profile-icon"],[data-e2e="nav-profile"] img,[data-e2e="profile-avatar"]');
    const login=visible(yt?'ytd-masthead a[href*="accounts.google"]':'[data-e2e="top-login-button"],[data-e2e="nav-login-button"]');
    const canonical=document.querySelector('link[rel=canonical]')?.href||'';
    return {access:account&&!login?'ACCOUNT_CONTROL_VISIBLE':login?'SIGN_IN_VISIBLE':'UNKNOWN',
        canonical:canonical.slice(0,2048),title:document.title.slice(0,120),
        media:Array.from(document.querySelectorAll('video,audio')).slice(0,40).map(n=>({
            kind:n.localName,duration:Number.isFinite(n.duration)?n.duration:null,width:n.videoWidth,height:n.videoHeight
        }))};
}
async function inspect(input,allowed,signal) {
    const {origin,url,item}=target(input,allowed());
    const dir=selected(origin);
    check(!locked.size,'SERVICE_BUSY');
    locked.add(origin);
    let win,s,timer,abort;
    try{
        const {session,BrowserWindow}=require('electron');
        s=dir?session.fromPath(dir):session.fromPartition('tf-public-'+services.get(origin),{cache:false});
        configure(s,origin,dir,allowed);
        win=new BrowserWindow({show:false,webPreferences:{session:s,sandbox:true,contextIsolation:true,nodeIntegration:false,
            webSecurity:true,webviewTag:false,disableDialogs:true,autoplayPolicy:'document-user-activation-required'}});
        const wc=win.webContents;
        wc.setAudioMuted(true);wc.setWindowOpenHandler(()=>({action:'deny'}));
        wc.on('will-attach-webview',e=>e.preventDefault());
        let status=0;
        wc.on('did-navigate',(_e,_url,code)=>{status=code});
        const limit=new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error('SERVICE_TIMEOUT')),11000);
            abort=()=>reject(Error('CANCELLED'));
            signal?.addEventListener('abort',abort,{once:true});
            if(signal?.aborted)abort();
        });
        return await Promise.race([limit,(async()=>{
            try {await wc.loadURL(url);}
            catch(e){
                if(e.code!=='ERR_ABORTED'||e.url!=='https://www.youtube.com/?themeRefresh=1'||!wc.isLoadingMainFrame())throw Error('PAGE_UNAVAILABLE');
                await new Promise(resolve=>wc.once('did-finish-load',resolve));
            }
            await new Promise(resolve=>setTimeout(resolve,900));
            check(status>=200&&status<300&&new URL(wc.getURL()).origin===origin,'SERVICE_UNAVAILABLE');
            const r=await wc.executeJavaScriptInIsolatedWorld(1001,[{code:'('+snapshot.toString()+')()'}]);
            check(allowed().includes(origin)&&selected(origin)===dir,'SERVICE_DISABLED');
            const listed=post(r.canonical),landed=post(wc.getURL());
            r.mode=dir?'DEDICATED_PROFILE':'PUBLIC_ONLY';
            if(!dir&&r.access==='ACCOUNT_CONTROL_VISIBLE')r.access='UNKNOWN';
            r.canonical=listed&&new URL(listed.url).origin===origin?listed.url:undefined;
            if(item){
                r.postId=item.id;
                r.canonicalMatch=landed?.id!==item.id?'REDIRECT_OR_UNAVAILABLE':
                    !r.canonical?'UNKNOWN':listed.id===item.id?'ID_MATCH':'MISMATCH';
            }
            return r;
        })()]);
    }finally{
        clearTimeout(timer);if(abort)signal?.removeEventListener('abort',abort);
        try{
            if(win&&!win.isDestroyed())win.destroy();
            if(s){s.webRequest.onBeforeRequest((_d,done)=>done({cancel:true}));if(!dir)await s.clearStorageData();}
        }finally{locked.delete(origin);}
    }
}
module.exports={target,selected,permits,inspect,profile,verify,profiles};
