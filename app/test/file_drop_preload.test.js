const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),p=require('node:path');
for(const name of ['main/preload.js','studio-prototype/preload.js'])test('OS-backed drops are bounded and path-free in the renderer: '+name,()=>{
 const events={},sent=[],classes=new Set();const electron={contextBridge:{exposeInMainWorld(){}},ipcRenderer:{on(){},send:(...v)=>sent.push(v)},webUtils:{getPathForFile:f=>f.nativePath||''}};
 const sandbox={require:n=>{assert.equal(n,'electron');return electron},window:{addEventListener:(n,fn)=>{events[n]=fn}},document:{documentElement:{classList:{add:n=>classes.add(n),remove:n=>classes.delete(n)}}}};
 vm.runInNewContext(fs.readFileSync(p.join(__dirname,'../src',name),'utf8'),sandbox);
 assert.equal(typeof events.drop,'function');let prevented=false;const event={preventDefault(){prevented=true},dataTransfer:{types:['Files'],files:[{nativePath:'/qa/фильм.mp4'},{nativePath:'/qa/audio.mp3'}]}};events.dragover(event);assert.equal(prevented,true);events.drop(event);assert.equal(sent[0][0],'file-media-drop');assert.deepEqual(Array.from(sent[0][1]),['/qa/фильм.mp4','/qa/audio.mp3']);assert.equal(classes.size,0);
 sent.length=0;events.drop({...event,dataTransfer:{types:['Files'],files:[{name:'/etc/passwd'}]}});assert.equal(sent.length,0);events.drop({...event,dataTransfer:{types:['text/uri-list'],files:[]}});assert.equal(sent.length,0);
});
