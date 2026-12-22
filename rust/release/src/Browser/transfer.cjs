'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const {randomUUID}=require('node:crypto');
const studio=path.resolve(__dirname,'../Sources/src/studio');
const jobs=require(path.join(studio,'jobs.cjs'));
const pin=require(path.join(studio,'work.cjs'));
const inbox=path.join(pin.root,process.env.TF_R3K_QA==='1'?'TestInbox':'Inbox');
async function receive(r){
 const ext=path.extname(r.name).slice(1).toLowerCase();
 if(!/^[a-f0-9]{64}$/.test(r.sha256)||!['mov','mp4','mkv','webm'].includes(ext))throw Error('INVALID_VIDEO');
 const key=await jobs.check(inbox);
 await exec(jobs.worker,['receive',inbox,key,r.file,r.sha256,ext],{timeout:120000,killSignal:'SIGKILL'});
 return r.sha256+'.'+ext;
}
async function open(w,name){
 if(!/^[a-f0-9]{64}\.(mov|mp4|mkv|webm)$/.test(name))throw Error('INVALID_NAME');
 await jobs.check(inbox);
 const file=path.join(inbox,name),hash=name.slice(0,64);
 if(await fs.realpath(file)!==file||await require(path.join(studio,'../studio-prototype/session')).digest(file)!==hash)throw Error('SOURCE_CHANGED');
 const found=w.store.data.sessions.find(s=>s.source?.file===file&&s.source.revision===hash&&!s.comparison&&!s.binding);
 if(found){
  if(found.id!==w.record.id)await w.selectSession({id:found.id,expectedRevision:w.revision});
  if(!w.material)await w.restore();
 }else{
  await w.createSession({title:'Browser · '+hash.slice(0,10),expectedRevision:w.revision});
  await w.grantRoot(inbox);
  await w.open(file);
 }
 if(w.material?.revision!==hash)throw Error('SOURCE_CHANGED');
 return {duplicate:!!found};
}
async function send(browser,data){
 if(data.to==='player')return require('./player.cjs').deliver(await require('./materials').resolve(browser,data),require('./launch').target);
 if(data.to!=='studio')throw Error('INVALID_TARGET');
 const name=await receive(await require('./materials').resolve(browser,data));
 const id=randomUUID(),ack=path.join(inbox,'.ack-'+id);
 const child=require('node:child_process').spawn(process.execPath,[path.resolve(__dirname,'../Sources'),'--source-studio','--preview-test'],{env:{...process.env,TF_R4D_REQUEST:JSON.stringify({name,id})},detached:true,stdio:'ignore'});
 let failed=false;child.once('error',()=>{failed=true});child.unref();
 for(let i=0;i<150&&!failed;i++){
  await new Promise(r=>setTimeout(r,100));
  const result=await fs.readFile(ack,'utf8').catch(()=>null);
  if(!result)continue;
  await fs.unlink(ack);
  if(result==='new'||result==='duplicate')return {duplicate:result==='duplicate'};
  throw Error('STUDIO_UNAVAILABLE');
 }
 throw Error('HANDOFF_UNCONFIRMED');
}
async function handle(controller,req){
 if(!req||!/^[a-f0-9-]{36}$/.test(req.id))return;
 await jobs.check(inbox);
 let result='failed';
 try{
  const c=await controller;
  if(!c||c.workspace.busy)throw Error('BUSY');
  const r=await open(c.workspace,req.name);
  c.window.show();result=r.duplicate?'duplicate':'new';
 }finally{
  await jobs.check(inbox);
  await fs.writeFile(path.join(inbox,'.ack-'+req.id),result,{flag:'wx',mode:0o600});
 }
}
module.exports={open,receive,send,handle,inbox};
