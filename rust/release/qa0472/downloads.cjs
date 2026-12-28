// Run from the assembled directory with PW and CH pointing at Playwright and Chromium.
const {chromium}=require(process.env.PW),assert=require('node:assert/strict'),fs=require('node:fs');
const {filename}=require(process.cwd()+'/Browser/src/browser/flat');
const receipt={publication:{id:'demo'},name:'original.mp3'};
for(const title of ['../test\\foo:\u202e','🎙'.repeat(120),'...',null]){
    const f=filename(receipt,'',title);
    assert.ok(f.endsWith(' [demo].mp3')&&Buffer.byteLength(f)<=240&&!/[\/\\:\u202e\ufffd]/.test(f));
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CH});
 try{
 const p=await browser.newPage({viewport:{width:890,height:520}});
 p.setDefaultTimeout(3500);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{
    const url='https://podcast.ru/e/demo';
    window.jobs=[];
    window.studio={onBrowserKey(){},onClosing(){},command:async(_,q)=>{
        switch(q.action){
        case 'status':return {selected:1,tabs:[{id:1,documentId:'doc',url,title:'Demo'}],jobs:window.jobs,downloads:{files:[],folder:'/test/Downloads'}};
        case 'snapshot':return {items:[{kind:'media',label:'Podcast · Audio',id:'episode-audio'},{kind:'media',label:'image/jpeg',id:'jpg'}]};
        case 'save-link':
            if(!q.format)return {provider:'Podcast.ru',episode:'demo',formats:['mp3','m4a']};
            window.jobs=[{id:'audio',tab:null,kind:'post',phase:'complete',bytes:400,result:{name:'Demo.mp3',file:'/test/Downloads/Demo.mp3'}}];
            return {jobId:'audio'};
        case 'downloadHistory':return window.ready?[{id:'picture',phase:'Saved',bytes:12,result:{name:'Cover.jpg'}}]:new Promise(()=>{});
        case 'show':window.shown=q.jobId;return true;
        default:return [];
        }
    }};
 });
 await p.route('**/*',r=>{
    const u=new URL(r.request().url()),name=u.pathname.slice(1);
    return u.origin==='https://localhost'&&/^[\w.-]+$/.test(name)&&fs.existsSync('Browser/panel/'+name)?r.fulfill({path:'Browser/panel/'+name}):r.abort();
 });
 await p.goto('https://localhost/index.html');
 await p.waitForFunction(()=>document.querySelector('#web-media').value==='episode-audio');
 await p.click('#web-save');
 await p.getByRole('button',{name:'↓ MP3'}).click();
 const rows=p.locator('#web-rows');
 await rows.getByText('Audio · Demo.mp3',{exact:false}).first().waitFor();
 await rows.getByText(/History unavailable/).waitFor();
 await p.click('#web-dismiss');
 await p.waitForFunction(()=>document.querySelector('#web-status').textContent.includes('Saved · Downloads / Demo.mp3'));
 await p.click('#web-show');
 assert.equal(await p.evaluate(()=>window.shown),'audio');
 await p.evaluate(()=>window.ready=true);
 await p.click('#web-jobs');
 await rows.getByText(/Image · Cover.jpg/).first().waitFor();
 await p.evaluate(()=>window.jobs=[{id:'audio',tab:null,kind:'post',phase:'failed',error:'DEMO_FAILURE'}]);
 await p.waitForFunction(()=>document.querySelector('#web-status').textContent.includes('Failed · DEMO_FAILURE'));
 assert.deepEqual(errors,[]);
 console.log('PASS safe names, audio choice, stalled history, saved path, Finder dispatch, image label, failure');
 }finally{await browser.close();}
})();
