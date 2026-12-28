const {chromium}=require(process.env.PW),assert=require('node:assert/strict'),fs=require('fs');
const thumb='data:image/jpeg;base64,'+fs.readFileSync(process.argv[2]).toString('base64');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CH});
 try{
 const p=await browser.newPage({viewport:{width:1095,height:800}});
 p.setDefaultTimeout(2800);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(thumb=>{
    const banks=[[],[]];
    window.studio={onBrowserKey(){},onClosing(){},command:async(_,q)=>{
        if(q.action==='status')return {tabs:[],jobs:[],downloads:{files:[],folder:'Downloads'}};
        if(q.action==='sites'){
            const b=banks[q.bank];
            if(q.remove)b.splice(b.findIndex(i=>i.url===q.url),1);
            else if(q.url)b.push({url:q.url,title:q.title});
            return b.slice();
        }
        if(q.action==='siteCover')return q.bank&&!q.refresh?null:thumb;
        return [];
    }};
 },thumb);
 await p.route('**/*',r=>{
    const u=new URL(r.request().url()),name=u.pathname.slice(1);
    return u.origin==='https://localhost'&&/^[\w.-]+$/.test(name)&&fs.existsSync('Browser/panel/'+name)?r.fulfill({path:'Browser/panel/'+name}):r.abort();
 });
 await p.goto('https://localhost/index.html');
 await p.click('#web-new');
 async function add(n){
    await p.click('#web-addsite');
    await p.fill('#web-siteurl',n?'https://example.com/'+n:'https://podcast.ru/e/8wGYgnf_95Q');
    await p.fill('#web-sitename',n?'Site '+n:'Sweet Plasma');
    await p.click('#web-addform button[type=submit]');
 }
 await add(0);
 await p.waitForSelector('.site.covered img');
 await p.locator('#web-home').screenshot({path:process.argv[3]});
 await p.click('#web-more');await add(1);
 assert.equal(await p.locator('.site span').innerText(),'E');
 await p.click('.cover-refresh');await p.waitForSelector('.site.covered img');
 await p.click('.remove');assert.equal(await p.locator('.site').count(),0);
 await p.click('#web-more');
 for(let i=1;i<8;i++)await add(i);
 await p.waitForFunction(()=>document.querySelectorAll('.site.covered').length===8);
 assert.ok(await p.isHidden('#web-addsite'));
 assert.deepEqual(errors,[]);
 console.log('PASS 1–8 cards, secondary bank, fallback, refresh and delete');
 }finally{await browser.close();}
})();
