const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
test('startup diagnostics are bounded and omit URLs, file paths and account material',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tonfeld-startup-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const {StartupDiagnostics}=require('../src/main/startup_diagnostics');const d=new StartupDiagnostics({directory:dir,version:'0.19.0'});
 for(let i=0;i<100;i++)d.record('load-failure',{errorCode:-2,loading:true,page:'blank',url:'https://private/?token=secret',path:'/private/account',token:'secret'});
 const raw=await fs.readFile(path.join(dir,'startup-diagnostics.json'),'utf8'),rows=JSON.parse(raw);assert.equal(rows.length,40);assert.equal(rows[39].errorCode,-2);assert.equal(raw.includes('secret'),false);assert.equal(raw.includes('/private/account'),false);
});
