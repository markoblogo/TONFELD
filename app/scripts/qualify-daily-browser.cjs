'use strict';
// Isolated desktop tab test. No production profile or credentials.
const {app,BrowserWindow,Menu,nativeImage}=require('electron');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'browser412-')));
for(const k of ['userData','sessionData'])app.setPath(k,root);
app.setActivationPolicy('prohibited');
app.commandLine.appendSwitch('mute-audio');
const res=path.resolve(process.argv[2],'Contents/Resources');
for(const n of ['ffmpeg','ffprobe'])process.env['TONFELD_'+n.toUpperCase()]=path.join(res,'media/bin',n);
const base=path.join(res,'app.asar');
const mod=name=>require(path.join(base,name));
const server=http.createServer((req,response)=>{
 response.setHeader('content-type','text/html');
 response.end('<!doctype html><title>QA</title><body style="margin:0"><div style="background:red;height:100px"></div><div style="height:3800px">Hello</div><div style="background:blue;height:100px">End</div></body>');
});
async function run(){
 console.log(root);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const host=new BrowserWindow({show:false,width:1050,height:700});
 const Desktop=mod('stability').guarded(mod('src/browser/downloads').downloadable(mod('src/browser/personal').personal(mod('src/browser/desktop').Desktop)));
 const file=path.join(root,'library.json'),d=new Desktop({host,file,output:root,shortcut:k=>{if(k.notice)console.log(k.notice)}});
 d.opened=true;d.visible=true;
 const {tools}=mod('src/browser/daily-menu'),{Library}=mod('src/browser/library');
 const html=path.join(root,'export.html');
 fs.writeFileSync(html,'<DL><DT><A HREF="https://example.org/">Hello</A><DT><A HREF="https://example.org/">Duplicate</A></DL>');
 let output,ok=true;
 const ui={dialog:{showMessageBox:async()=>({response:ok?1:0}),showOpenDialog:async()=>({filePaths:[html]}),showSaveDialog:async()=>({filePath:output})}};
 const menu=tools(d,undefined,ui);
 Menu.buildFromTemplate(menu.menu);
 await menu.providers.find(p=>p.label.startsWith('Kagi')).click();
 assert.equal(new Library(file).engine,'kagi');
 await menu.importFile();await menu.importFile();
 assert.equal(new Library(file).favorites.length,1);
 const {ipcMain}=require('electron');
 const shell=new BrowserWindow({show:false,width:890,height:520,webPreferences:{preload:path.join(base,'browser-preload.js'),sandbox:true,contextIsolation:true}});
 let calls=0;
 ipcMain.handle('preview:browser',(e,p)=>{
  assert.equal(e.sender,shell.webContents);
  if(p.action==='restore')return 0;
  if(p.action==='visible')return true;
  if(p.action==='dailyMenu'){calls++;return true;}
  return d.command(p);
 });
 await shell.loadFile(path.join(base,'panel/index.html'));
 await new Promise(r=>setTimeout(r,350));
 const layout=await shell.webContents.executeJavaScript(`(()=>{
  const tools=document.getElementById('web-tools'),rect=tools.getBoundingClientRect();
  tools.click();
  return [rect.width,rect.x,document.documentElement.scrollWidth,innerWidth,document.getElementById('web-url').placeholder];
 })()`);
 await new Promise(r=>setTimeout(r,200));
 console.log('panel',layout,calls);
 assert.ok(layout[0]>0&&layout[1]>=0&&layout[2]<=layout[3]&&layout[4].includes('Kagi'));
 assert.equal(calls,1);
 shell.destroy();ipcMain.removeHandler('preview:browser');
 const id=await d.open('http://127.0.0.1:'+server.address().port+'/');
 const t=d.tab(id),wc=t.wc;
 for(const z of [1,1.25,0.8]){
  wc.setZoomFactor(z);
  await new Promise(r=>setTimeout(r,200));
  const size=await wc.executeJavaScript('scrollTo(0,200);[document.documentElement.clientWidth,document.documentElement.scrollHeight,devicePixelRatio,scrollY]');
  console.log('viewport',size);
  output=path.join(root,'page'+z+'.png');
  await tools(d,t,ui).capture();
  assert.ok(fs.existsSync(output),'missing png');
  const img=nativeImage.createFromPath(output),{width,height}=img.getSize();
  const color=y=>img.crop({x:100,y,width:1,height:1}).toBitmap().toString('hex');
  console.log('png',width,height,color(30),color(height-20));
  assert.equal(height,4000);const [b,g,r]=Buffer.from(color(30),'hex'),[b2,g2,r2]=Buffer.from(color(height-20),'hex');
  assert.ok(r>220&&b<65&&g<65&&b2>220&&r2<65&&g2<65);
  assert.equal(await wc.executeJavaScript('scrollY'),size[3]);assert.equal(wc.debugger.isAttached(),false);
 }
 if(process.argv.includes('--network')){
  const current=await d.open('https://www.iana.org/help/example-domains');
  const page=d.tab(current);
  d.library.language='fr';
  await new Promise(r=>setTimeout(r,350));
  const count=d.tabs.size;ok=false;
  await tools(d,page,ui).translate()();assert.equal(d.tabs.size,count);
  ok=true;await tools(d,page,ui).translate()();
  assert.equal(d.tabs.size,count+1);
  const target=d.tab().wc;
  const hostName=new URL(target.getURL()).hostname;
  assert.ok(hostName.endsWith('.translate.goog')||hostName==='consent.google.com');
  const {translatedSample}=mod('src/browser/daily');
  const french=text=>/domaines/i.test(text)&&/documentation|documentaires|documentations/i.test(text)&&/exemple/i.test(text);
  let translated=false;
  for(let i=0;i<10&&!translated;i++){
   await new Promise(r=>setTimeout(r,450));
   translated=french(await translatedSample(target,hostName));
  }
  console.log('page translation',hostName,translated?'French body confirmed':'body unverified');
  await d.command({action:'select',tab:current});
  await tools(d,page,ui).translate('Good morning')();
  await new Promise(r=>setTimeout(r,1400));
  console.log('selection',new URL(d.tab().wc.getURL()).hostname,await d.tab().wc.executeJavaScript("document.body.innerText.includes('Bonjour')"));
  await d.command({action:'select',tab:current});
  const alternate={dialog:{showMessageBox:async()=>({response:2})}};
  await tools(d,page,alternate).translate()();
  const alt=d.tab().wc;
  assert.equal(new URL(alt.getURL()).hostname,'translate.kagi.com');
  assert.ok(new URL(alt.getURL()).pathname.startsWith('/fr/'));
  let kagi=false;
  for(let i=0;i<12&&!kagi;i++){
   await new Promise(r=>setTimeout(r,450));
   kagi=french(await translatedSample(alt,'translate.kagi.com').catch(()=>''));
  }
  console.log('Kagi translation',kagi?'French body confirmed':'body unverified');
  await d.command({action:'select',tab:current});
  assert.ok((await translatedSample(page.wc)).includes('Example Domains'));
  assert.ok(translated&&kagi,'Page translation unverified in fresh profile');
  await menu.menu.find(m=>m.label==='Open Kagi').click();
  assert.equal(new URL(d.tab().wc.getURL()).hostname,'kagi.com');console.log('Kagi homepage OK');
 }
 await d.close();host.destroy();
}
setTimeout(()=>app.exit(2),32000).unref();
app.whenReady().then(run).then(()=>app.exit(0)).catch(e=>{console.error(e.stack.slice(0,480));app.exit(1)});
