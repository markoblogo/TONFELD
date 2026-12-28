const {chromium}=require(process.env.PW),assert=require('node:assert/strict'),fs=require('fs');
const dir='Sources/src/studio-prototype/';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CH});
 try{
 const p=await b.newPage({viewport:{width:1080,height:700}});
 p.setDefaultTimeout(2000);
 const errors=[],messages=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('dialog',async d=>{messages.push(d.message());await d.dismiss()});
 await p.addInitScript(sheet=>{
    const report={audio:{dynamic:{gainDb:0.6,deltaDb:0.6,limiter:true,align:false,shiftFrames:0},correction:{gainDb:-0.8,deltaDb:-0.8,align:false,shiftFrames:0},status:"CHECKED",integratedLUFS:-16.6,truePeakDBTP:-0.4,clippedSampleFrames:0,silence:{count:0},sync:{matchedFrames:9,maxOffsetMs:0}},count:2,visual:{checked:3,selected:3,sheet},verdict:'REVIEW',findings:[{code:'BLACK_FRAME',kind:'video',start:4,end:5},{code:'TEXT_SQUEEZE',kind:'title',start:0,end:6,scale:.6}]};
    window.studio={command:async(a,q)=>{
        if(a==='video-ready')return true;
        if(q.op==='play'){window.audition=q.details;return new Promise(()=>{});}
        if(q.op==='correct'){window.applied=q.details;return window.studio.command(a,{op:'state'});}
        if(q.op==='list')return [];
        if(q.op==='preflight')return report;
        if(q.op==='export')return {blocked:true,preflight:report};
        if(q.op==='state')return {scene:{ratio:'16:9',looks:{},cues:[]},assets:{a:{name:'demo'}},audio:[],plan:{num:30,den:1,clips:[{asset:'a',id:1,at:0,start:0,end:9,video:true}]}};
    }};
 },process.env.SHEET?{base64:fs.readFileSync(process.env.SHEET).toString('base64')}:null);
 await p.route('**/*',r=>{
    const name=new URL(r.request().url()).pathname.slice(1);
    if(name==='index.html')return r.fulfill({contentType:'text/html',body:fs.readFileSync(dir+name,'utf8').replace(/<script [^>]+><\/script>/g,'').replace('</body>','<script type="module" src="video_editor.mjs"></script></body>')});
    return /^[\w.-]+$/.test(name)&&fs.existsSync(dir+name)?r.fulfill({path:dir+name}):r.abort();
 });
 await p.goto('https://localhost/index.html');
 await p.evaluate(()=>document.getElementById('video-edit').click());
 await p.click('#vcheck');
 if(process.env.SHEET){
    const sheet=p.locator('dialog.contact-sheet canvas');
    await sheet.waitFor({state:'visible'});
    assert.ok(await sheet.evaluate(c=>c.width>100&&c.height>100));
    assert.match(await p.locator('dialog.contact-sheet').innerText(),/-16.6 LUFS.*-0.4 dBTP.*0 ms/);
    await p.locator('.audio-fix').first().getByText('Preview').click();
    assert.deepEqual(await p.evaluate(()=>window.audition),{gainDb:0.6,align:false,limiter:true});
    await p.getByText('A Before').click();
    assert.equal(await p.evaluate(()=>window.audition),undefined);
    await p.getByText('B After').click();
    assert.equal(await p.evaluate(()=>window.audition.limiter),true);
    await p.click('#vd button:has-text("Cancel")');
    assert.ok(!await p.evaluate(()=>window.applied));
    await p.click('#vcheck');
    await p.locator('.audio-fix').last().getByText('Apply').click();
    assert.deepEqual(await p.evaluate(()=>window.applied),{gainDb:-0.8,align:false});
 }
 await p.click('#vexport');
 assert.deepEqual(errors,[]);
 assert.equal(messages.length,process.env.SHEET?3:2);
 assert.ok(messages[0].includes('Near-black frame')&&messages[0].includes('Compressed text')&&messages.at(-1).includes('Export anyway'));
 console.log('PASS Check and cancel export on REVIEW');
 }finally{await b.close()}
})();
