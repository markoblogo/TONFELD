// Local Electron smoke test. Delay the first scan without touching a real profile.
const {app}=require('electron');
const path=require('node:path'), fs=require('node:fs'), http=require('node:http');
const assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tf-panel-'));
for(const k of ['userData','sessionData'])app.setPath(k,root);
app.setActivationPolicy('prohibited');
const res=path.resolve(process.argv[2],'Contents/Resources');
for(const k of ['ffmpeg','ffprobe'])process.env['TONFELD_'+k.toUpperCase()]=path.join(res,'media/bin',k);
const mod=k=>require(path.join(res,'app.asar',k));
const server=http.createServer((req,r)=>{
 r.writeHead(200,{'Content-Type':'text/html'});
 r.end('<title>Fixture '+req.url.slice(1)+'</title><p>Local</p>');
});
const sleep=n=>new Promise(r=>setTimeout(r,n));
async function waitFor(fn){
 for(let i=0;i<60;i++){if(await fn())return;await sleep(50);}
 throw Error('Timed out: '+fn);
}
let release,menu;
require('electron').Menu.prototype.popup=function(){menu=this.items.map(i=>i.label)};
const desktop=mod('src/browser/desktop').Desktop.prototype;
const command=desktop.command;
desktop.command=function(p){
 if(p.action==='snapshot'&&!release)return new Promise(resolve=>{release=resolve});
 return command.call(this,p);
};
app.once('browser-window-created',(_,win)=>{
 win.show=()=>{};
 const js=s=>win.webContents.executeJavaScript(s);
 const navigate=n=>js('studio.command(null,'+JSON.stringify({action:'navigate',url:'http://127.0.0.1:'+server.address().port+'/'+n})+')');
 const tabs='document.querySelectorAll("#web-tabs button")';
 win.webContents.once('did-finish-load',async()=>{
  try{
   await navigate(1);
   await waitFor(()=>release);
   await navigate(2);
   await waitFor(()=>js(tabs+'.length===2'));
   assert.equal(await js(tabs+'[0].dispatchEvent(new MouseEvent("contextmenu",{cancelable:true}))'),false);
   await waitFor(()=>menu?.some(label=>label.includes('Close')));
   await js(tabs+'[0].dispatchEvent(new MouseEvent("auxclick",{button:1}))');
   await waitFor(()=>js(tabs+'.length===1 && '+tabs+'[0].textContent.includes("Fixture 2")'));
   release({items:[{kind:'media',label:'STALE',id:'obsolete'}]});
   await sleep(120);
   assert.equal(await js('document.getElementById("web-media").textContent.includes("STALE")'),false);
   console.log('PASS delayed scan, tab switch, context menu dispatch, middle close, stale result');
   app.quit();
  }catch(e){console.error(e);app.exit(1)}
 });
});
app.on('will-quit',()=>server.close());
setTimeout(()=>app.exit(2),10000).unref();
server.listen(0,'127.0.0.1',()=>mod('browser-host.js'));
