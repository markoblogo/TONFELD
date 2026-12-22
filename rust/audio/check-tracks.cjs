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
 await click('open');
 await press('mic');
 for(let i=0;i<30&&!await js("$a('status').textContent.startsWith('Recording · 00:')");i++)await wait(100);
 await wait(850);console.log('REC',await js("$a('status').textContent"));
 await press('mic');
 for(let i=0;i<30&&!await js("$a('status').textContent.startsWith('Recorded')");i++)await wait(100);
 console.log('STOP',await js("$a('status').textContent"));
 assert.equal(await js("$a('scope').options.length"),3);
 await js("$a('scope').value='1';$a('scope').onchange();$a('preset').value='voice';$a('preset').onchange()");
 await click('panel');await snap('tracks');await click('save');
 await click('analysis');await wait(400);console.log('FFT',await js("$a('peak').textContent"));await snap('spectrogram');
 await js("$a('mode').value='plot';$a('mode').onchange()");await snap('plot');
 assert.match(await js("$a('peak').textContent"),/Peak (999|1000)/);
 await click('done');await click('load');await click('export');
 await js("$a('scope').value='0';$a('scope').onchange()");
 assert.equal(await js("$a('bypass').textContent"),'FX off');
 await click('analysis');assert.match(await js("$a('peak').textContent"),/Peak (439|440)/);await click('done');
 console.log('PASS E');await click('close');
};
