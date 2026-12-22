module.exports=async wc=>{

 const assert=require('node:assert/strict');
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const js=s=>wc.executeJavaScript(s,true);
 await wait(350);
 const {dialog,shell}=require('electron');
 const dir=process.cwd();
 dialog.showOpenDialog=async o=>({canceled:false,filePaths:[o.properties.includes('openFile')?dir+'/data/Input/tone.wav':dir]});
 shell.showItemInFolder=()=>{};
 console.log('OPEN',await js(`document.getElementById('audio-edit').click();window.$a=id=>document.getElementById('au-'+id);$a('status').textContent`));
 await wait(150);
 const click=async id=>{await js('$a("'+id+'").onclick()');console.log(id,await js("$a('status').textContent"))};
 const snap=async name=>{await wait(450);require('fs').writeFileSync(name+'.png',(await wc.capturePage()).toPNG())};
 const press=async id=>{
 const [x,y]=await js("(()=>{const r=$a('"+id+"').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()");
 for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,x,y,button:'left',clickCount:1});
 };
 await js(`Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
 const ac=new AudioContext({sampleRate:48000}),node=ac.createOscillator(),dest=ac.createMediaStreamDestination();
 node.frequency.value=1000;const gain=ac.createGain();gain.gain.value=.18;node.connect(gain).connect(dest);node.start();await ac.resume();return dest.stream;
 }});`);
 if(await js("$a('list').value.startsWith('draft-')")){
    await click('load');
    assert.equal(await js("$a('marks').options.length"),4);
    assert.equal(await js("$a('scope').options.length"),3);
    await click('save');await click('export');
    console.log('PASS recovery');return;
 }
 await js(`window.starts=[];const start=AudioBufferSourceNode.prototype.start;
 AudioBufferSourceNode.prototype.start=function(t,...args){
    starts.push({when:t,frames:this.buffer.length});
    return start.call(this,t,...args);
 };true;`);
 await click('open');await click('beats');
 assert.equal(await js("$a('marks').options.length"),4);
 await js("$a('marks').selectedIndex=1;$a('marks').onchange();$a('label').value='Verse';$a('label').onchange()");
 await click('overdub');await press('mic');
 for(let i=0;i<40&&!await js("$a('status').textContent.startsWith('Recording · 00:')");i++)await wait(100);
 await wait(920);await press('mic');
 for(let i=0;i<40&&!await js("$a('status').textContent.startsWith('Recorded')");i++)await wait(100);
 console.log('STOP',await js("$a('status').textContent"));
 const starts=await js('window.starts');
 console.log('backing',starts);
 assert.deepEqual(starts.map(s=>s.frames),[48000,24000]);
 assert.ok(Math.abs(starts[1].when-starts[0].when-1)<1e-6);
 assert.equal(await js("$a('draft').textContent"),'Autosaved');
 assert.equal(await js("$a('scope').options.length"),3);
 await snap('overdub');console.log('PASS overdub');
};
