'use strict';
const fs=require('node:fs'),path=require('node:path'),{app}=require('electron');
const root=fs.realpathSync(process.env.HOME);
if(path.dirname(root)!==fs.realpathSync(__dirname)||!/^session\.[a-zA-Z0-9]+$/.test(path.basename(root)))throw Error('Use isolated run.sh');
app.setPath('appData',path.join(root,'Library/Application Support'));
app.setPath('downloads',path.join(root,'Downloads'));
app.commandLine.appendSwitch('mute-audio');
if(require('crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname,'board.node'))).digest('hex')!=='BOARD_SHA256_AT_STAGE')throw Error('Unexpected QA addon')
const board=require('./board.node'),{clipboard,BrowserWindow}=require('electron'),assert=require('node:assert/strict')
const sha=f=>require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const wait=n=>new Promise(r=>setTimeout(r,n))
const tag=process.env.QA_TAG||'solo1',base=process.env.QA_BASE
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base)&&Object.keys(require('./cases.json')).some(k=>tag===k+'1'))
const url=base+'/'+tag+'/review.html',src=path.join(__dirname,'smoke',tag)
const report={tag,copies:[],files:[]}
const folder=path.join(root,'Library/Application Support/TONFELD R6-D Preview/Browser')
fs.mkdirSync(folder,{recursive:true})
let ended=false
function finish(error){
 if(ended)return;ended=true
 report.unchanged=board.unchanged();report.error=error||null
 fs.writeFileSync(path.join(root,'evidence.json'),JSON.stringify(report,null,2))
 console.log(JSON.stringify(report));app.quit()
}
setTimeout(()=>finish('timeout'),33000).unref()
setImmediate(()=>app.emit('open-url',{preventDefault(){}},url))
app.on('web-contents-created',(_,wc)=>wc.on('did-finish-load',async()=>{
 if(wc.getURL()!==url)return
 const run=code=>wc.executeJavaScript(code,true)
 try{
 BrowserWindow.getAllWindows()[0].focus();wc.focus();await wait(450)
 assert.equal(board.read(),'')
 assert(board.unchanged())
 const variants=JSON.parse(fs.readFileSync(path.join(src,'delivery.json'))).variants, pub=variants.map(v=>v.publication), labels=[], expected=[];for(const v of variants){if(!v.publication)continue;const a=v.publication;if(v.platform==='youtube'){labels.push('Primary title','Description','Playlist','Tags');expected.push(a.titles[0],a.description,a.tags)}else{labels.push('Caption','First comment');expected.push(a.caption,a.first_comment)}}
 const measured=await run(`(async()=>{
    const fields=[...document.querySelectorAll('[data-field]')]
    const labels=fields.map(f=>f.dataset.field)
    const playlist=fields.find(f=>f.dataset.field==='Playlist')
    const controls=[...document.querySelectorAll('[data-copy]')]
    const players=[]
    for(const v of document.querySelectorAll('video')){
        const seek=t=>new Promise(resolve=>{v.addEventListener('seeked',resolve,{once:true});v.currentTime=t})
        const delay=n=>new Promise(r=>setTimeout(r,n))
        const ac=new AudioContext(), node=ac.createMediaElementSource(v), meter=ac.createAnalyser()
        node.connect(meter);meter.connect(ac.destination);await ac.resume()
        await v.play();await delay(220)
        const m={width:v.videoWidth,height:v.videoHeight,frames:v.getVideoPlaybackQuality().totalVideoFrames,time:v.currentTime,src:v.getAttribute('src')}
        const samples=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(samples);m.peak=Math.max(...samples.map(Math.abs))
        v.pause();m.paused=v.paused
        await seek(2);m.forward=v.currentTime
        await seek(.5);m.backward=v.currentTime
        await v.play();await delay(200);m.resumed=v.currentTime
        m.independent=[...document.querySelectorAll('video')].every(other=>other===v||other.paused)
        v.pause();await ac.close();players.push(m)
    }
    return {players,labels,playlist:playlist?.querySelector('strong').textContent,plain:!playlist?.querySelector('button,a'),
      bindings:controls.every(b=>b.dataset.copy===b.closest('section').querySelector('pre').id)}
 })()`)
 assert.deepEqual(measured.labels,labels)
 assert(measured.plain&&measured.bindings)
 if(variants[0].playlist)assert.equal(measured.playlist,variants[0].playlist.name)
 assert.equal(measured.players.length,pub.length)
 for(const [i,v] of measured.players.entries()){
   assert(v.frames>0&&v.time>0&&v.paused&&v.forward===2&&v.backward===.5&&v.resumed>.5&&v.independent)
   assert.equal(v.src,variants[i].files.video)
   assert(v.peak>0.005,'No decoded signal '+v.peak)
 }
 report.players=measured.players;report.layout=[]
 wc.debugger.attach()
 try{
  for(const width of [390,1440]){
   await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false})
   await wait(140)
   const check=await run("[innerWidth,document.documentElement.scrollWidth,[...document.querySelectorAll('pre,.copy,.stage,a[download]')].every(el=>el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1)]")
   assert.deepEqual(check,[width,width,true]);report.layout.push(width)
  }
  await wc.debugger.sendCommand('Emulation.clearDeviceMetricsOverride')
 }finally{wc.debugger.detach()}
 await wait(180)
 assert.equal(await run("document.querySelectorAll('[data-copy]').length"),expected.length)
 for(const [i,text] of expected.entries()){
  const info=await run(`(async()=>{
    const b=document.querySelectorAll('[data-copy]')[${i}]
    const native=Function.prototype.toString.call(navigator.clipboard.writeText).includes('[native code]')
    if(!native||!document.hasFocus())throw Error('not native or no focus')
    let fallback=false;document.addEventListener('copy',()=>{fallback=true},{once:true});b.click()
    for(let i=0;i<35&&!b.dataset.copied;i++)await new Promise(r=>setTimeout(r,25))
    return [fallback,b.dataset.copied,b.parentElement.querySelector('.copy-status').textContent]
  })()`)
  const fallback=info.shift();assert.deepEqual(info,['true','Copied to clipboard'])
  if(board.read()!==text||!board.unchanged())throw Error('pasteboard mismatch')
  report.copies.push({i,fallback})
 }
 console.log('COPY OK',tag,report.copies.length)
 if(process.env.ONLY_COPY)return finish()
 const files=await run("[...document.querySelectorAll('a[download]')].map(a=>new URL(a.href).pathname.split('/').pop())")
 assert.deepEqual(files,variants.flatMap(v=>['video','cover','subtitles'].map(k=>v.files[k]).filter(Boolean)))
 for(const [i,name] of files.entries()){
  const done=new Promise(resolve=>wc.session.once('will-download',(evt,item,origin)=>{
    if(evt.defaultPrevented||origin!==wc||item.getFilename()!==name){evt.preventDefault();return resolve(null)}
    console.log('DIALOG',name,process.pid)
    item.once('done',(_,state)=>resolve(state==='completed'?item.getSavePath():null))
  }))
  await run("document.querySelectorAll('a[download]')["+i+"].click()")
  const out=await done
  assert(out&&path.basename(out)===name&&fs.realpathSync(out).startsWith(root+'/'))
  assert.equal(sha(out),sha(path.join(src,name)))
  report.files.push({name,sha:sha(out)});await wait(250)
 }
 finish()
 }catch(err){console.log(err.stack.slice(0,320));finish('failed')}
}))
