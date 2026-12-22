module.exports=async wc=>{
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const js=s=>wc.executeJavaScript(s,true);
 await wait(350);
 console.log('OPEN',await js(`document.getElementById('audio-edit').getBoundingClientRect().width`));
 await js(`(async()=>{
 window.$a=id=>document.getElementById('au-'+id);
 document.getElementById('audio-edit').click();
 const files=new DataTransfer();
 for(let i=0;i<2;i++){
 const bytes=new Uint8Array(44+96000*4),v=new DataView(bytes.buffer);
 const text=(p,str)=>bytes.set(new TextEncoder().encode(str),p);
 text(0,'RIFF');v.setUint32(4,bytes.length-8,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);
 for(const [p,n] of [[20,1],[22,2],[32,4],[34,16]])v.setUint16(p,n,true);
 v.setUint32(24,48000,true);v.setUint32(28,192000,true);text(36,'data');v.setUint32(40,bytes.length-44,true);
 for(let j=0;j<96000;j++)v.setInt16(44+4*j,22000*Math.cos(j*.05)*Math.exp(-(j%12000)/8000),true);
 files.items.add(new File([bytes],i?'Music.wav':'Voice.wav'));
 }
 $a('files').files=files.files;
 await $a('files').onchange({target:$a('files')});
 })()`);
 const rect=await js("$a('grid').getBoundingClientRect().toJSON()");
 console.log(rect,await js("$a('status').textContent"));
 async function gesture(a,b,y){
 for(const [type,p] of [['mouseDown',a],['mouseMove',b],['mouseUp',b]]){
 wc.sendInputEvent({type,x:Math.round(rect.x+p*rect.width),y:Math.round(rect.y+y),button:'left',clickCount:1,modifiers:['leftButton']});await wait(45);
 }}
 const click=id=>js("$a('"+id+"').click()");
 const status=async()=>console.log(await js("[$a('range').textContent,$a('clock').textContent,$a('split').disabled,$a('play').textContent]"));
 const assert=require('node:assert/strict');
 const range=()=>js("$a('range').textContent");
 await gesture(.1,.3,155);await status();assert.match(await range(),/00:00:00.40/);
 await gesture(.31,.52,195);await status();
 const selection=await range();assert.match(selection,/samples/);
 await click('trim');assert.ok(await js("$a('undo').disabled===false"));
 await click('undo');assert.equal(await range(),selection);
 await click('loop');await click('play');await wait(680);await status();
 assert.equal(await js("$a('play').innerText.includes('PAUSE')||$a('play').textContent.includes('Pause')"),true);
 const time=await js("$a('clock').textContent");
 assert.ok(time>='00:00:00.740'&&time<'00:00:01.247');await click('play');
 await click('split');await status();const cut=await range();assert.match(cut,/Clip/);
 await click('undo');assert.equal(await range(),selection);await click('redo');assert.equal(await range(),cut);
 await click('remove');await click('undo');assert.equal(await range(),cut);
 await click('plus');await wait(150);
 require('fs').writeFileSync('desk.png',(await wc.capturePage()).toPNG());
 assert.ok(await js("$a('space').offsetWidth>$a('grid').offsetWidth"));
 await click('play');await wait(100);await click('close');await wait(100);
 assert.ok(await js("!document.getElementById('audio-desk').open"));
 await js("document.getElementById('audio-edit').click()");
 assert.equal(await range(),cut);assert.match(await js("$a('play').textContent"),/Play/);
 await click('close');console.log('PASS editing');
 console.log('CLOSED',await js("!document.getElementById('audio-desk').open"));
};
