'use strict';
// Desktop-only. The remote browser and MCP never receive a filesystem resolver.
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const path=require('node:path');
const {fileURLToPath,pathToFileURL}=require('node:url');
const scheme='tf-html';
const maxBytes=16*1024*1024;
function candidate(input){
    return typeof input==='string' && /^(?:file:|\/|~\/)/i.test(input.trim());
}
function parse(input){
    if(!candidate(input))throw Error('LOCAL_HTML_ONLY');
    let file=input.trim();
    if(/^file:/i.test(file)){
        const url=new URL(file);
        if(url.host || url.search)throw Error('LOCAL_HTML_ONLY');
        file=fileURLToPath(url);
    }else if(file.startsWith('~/'))file=path.join(require('node:os').homedir(),file.slice(2));
    if(!path.isAbsolute(file)||file.startsWith('//')||!/\.html?$/i.test(file)||/[\0\r\n]/.test(file))throw Error('LOCAL_HTML_ONLY');
    return file;
}
async function document(input){
    const file=parse(input);
    const fh=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
        const st=await fh.stat();
        if(!st.isFile()||st.size>maxBytes)throw Error('LOCAL_HTML_LIMIT');
        const bytes=Buffer.alloc(st.size);
        let offset=0;
        while(offset<bytes.length){
            const {bytesRead}=await fh.read(bytes,offset,bytes.length-offset,offset);
            if(!bytesRead)throw Error('FILE_CHANGED');
            offset+=bytesRead;
        }
        const end=await fh.stat();
        if(st.size!==end.size||st.ctimeMs!==end.ctimeMs)throw Error('FILE_CHANGED');
        // A different document replacing the same path cannot read the previous draft.
        const key=createHash('sha256').update(file).update('\0').update(bytes).digest('hex');
        return {key,bytes,file,url:scheme+'://'+key+'/index.html'};
    }finally{await fh.close();}
}
function register(protocol){
    protocol.registerSchemesAsPrivileged([{scheme,privileges:{standard:true,secure:true}}]);
}
function isolate(ses,doc,tab,desktop){
    const wc=tab.wc;
    const allowed=u=>u.split('#')[0]===doc.url;
    ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    ses.setPermissionCheckHandler(()=>false);
    ses.setDevicePermissionHandler(()=>false);
    ses.setDisplayMediaRequestHandler((_r,cb)=>cb({}));
    ses.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!(allowed(d.url)&&d.method==='GET'&&d.resourceType==='mainFrame')&&!/^(data|blob):/.test(d.url)}));
    ses.protocol.handle(scheme,r=>{
        if(!allowed(r.url)||r.method!=='GET')return new Response(null,{status:403});
        return new Response(doc.bytes,{headers:{
            'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
            'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
        }});
    });
    const download=(event,item,source)=>{
        if(source!==wc||desktop.selected!==tab.id||!desktop.visible||desktop.covered||
           !item.getURL().startsWith('blob:'+new URL(doc.url).protocol+'//'+new URL(doc.url).hostname+'/')||
           !/\.(json|txt|csv)$/i.test(item.getFilename())){event.preventDefault();return;}
        item.setSaveDialogOptions({title:'Save local export',defaultPath:path.basename(item.getFilename())});
    };
    ses.on('will-download',download);
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('will-navigate',(e,url)=>{if(!allowed(url))e.preventDefault();});
    wc.on('will-attach-webview',e=>e.preventDefault());
    wc.on('will-prevent-unload',e=>e.preventDefault());
    wc.once('destroyed',()=>{
        ses.off('will-download',download);
        ses.protocol.unhandle(scheme);
    });
}
async function openLocal(desktop,raw){
    const {session,WebContentsView}=require('electron');
    const doc=await document(raw);
    if(!desktop.host||desktop.host.isDestroyed()||desktop.stopping||desktop.closing)throw Error('BROWSER_CLOSED');
    const partition='persist:local-html-'+doc.key;
    for(const t of desktop.tabs.values())if(t.partition===partition){
        desktop.selected=t.id;desktop.layout();return t.id;
    }
    if(desktop.tabs.size>=8)throw Error('TAB_LIMIT');
    const ses=session.fromPartition(partition,{cache:false});
    const view=new WebContentsView({webPreferences:{session:ses,sandbox:true,contextIsolation:true,
        nodeIntegration:false,webSecurity:true,webviewTag:false,allowRunningInsecureContent:false}});
    const wc=view.webContents,id=randomUUID();
    const tab={id,wc,view,partition,wcSession:ses,origins:[],localUrl:pathToFileURL(doc.file).href,documentId:randomUUID()};
    try{
        isolate(ses,doc,tab,desktop);
        require('./src/browser/personal').listen(wc,desktop.shortcut,()=>desktop.visible&&desktop.selected===id&&!desktop.covered);
        desktop.tabs.set(id,tab);desktop.selected=id;
        desktop.host.contentView.addChildView(view);desktop.layout();
        await wc.loadURL(doc.url);
        if(!desktop.tabs.has(id))throw Error('TAB_CLOSED');
        return id;
    }catch(error){
        if(desktop.tabs.has(id))desktop.remove(id);
        else if(!wc.isDestroyed())wc.close();
        throw error;
    }
}
module.exports={candidate,parse,document,register,openLocal};
