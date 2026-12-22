'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
const tool=path.resolve(__dirname,'../../tonfeld-jobs');
const err=code=>Object.assign(Error(code),{code});
async function key(p){
 const s=await fs.lstat(p,{bigint:true});
 if(!s.isDirectory()||await fs.realpath(p)!==p)throw err('VOLUME_CHANGED');
 return s.dev+':'+s.ino;
}
async function run(...args){
 try{return (await exec(tool,args,{timeout:120000,killSignal:'SIGKILL'})).stdout}
 catch(e){const code=e.stderr?.trim();throw err(/^[A-Z_]+$/.test(code)?code:'UNCONFIRMED')}
}
async function pin(dir){
 const root=path.dirname(dir);
 return {root,rootId:await key(root),stage:path.basename(dir),stageId:await key(dir)};
}
async function publish(tx,dest){
 if(path.dirname(dest)!==tx.root)throw err('VOLUME_CHANGED');
 await run('publish',tx.root,tx.rootId,tx.stage,tx.stageId,path.basename(dest));
}
async function verifyTake(home,space,id){
 if(typeof space!=='string'||typeof id!=='string')throw err('TAKE_IDS_REQUIRED');
 return JSON.parse(await run('take',home,space,id));
}
async function writer(file,budget,job){
 const folder=path.dirname(file),signal=job.abort.signal;
 const args=['stream',folder,await key(folder),path.basename(file),String(Math.max(0,Math.floor(budget)))];
 signal.throwIfAborted();
 const child=spawn(tool,args,{stdio:['pipe','pipe','pipe']});
 let reason='',pending,closed=false,pos=0;
 const stop=()=>{if(!job.closing)child.kill('SIGKILL')};
 signal.addEventListener('abort',stop,{once:true});
 child.stderr.on('data',data=>{reason+=data.toString().slice(0,128)});
 child.stdin.on('error',()=>{});
 child.on('error',()=>{reason='WORKER_UNAVAILABLE'});
 const done=new Promise(resolve=>child.once('close',()=>{
  closed=true;signal.removeEventListener('abort',stop);
  pending?.reject(err(/^[A-Z_]+$/.test(reason.trim())?reason.trim():'WRITE_FAILED'));
  resolve();
 }));
 require('node:readline').createInterface({input:child.stdout}).on('line',line=>pending?.resolve(line));
 async function send(size,part){
  if(closed||pending)throw err('WRITE_FAILED');
  const h=Buffer.alloc(4);h.writeUInt32BE(size);
  const timer=setTimeout(()=>child.kill('SIGKILL'),15000);
  try{
   const reply=await new Promise((resolve,reject)=>{
    pending={resolve,reject};child.stdin.write(h);if(part)child.stdin.write(part);
   });
   const [count,hash]=reply.split(' ');
   pos=size===0xffffffff?0:pos+size;
   if(Number(count)!==pos)throw err('WRITE_FAILED');
   return hash;
  }finally{clearTimeout(timer);pending=null}
 }
 return {
  async append(chunk){if(chunk.length)await send(chunk.length,chunk)},
  reset:()=>send(0xffffffff),
  sync:()=>send(0),
  async close(){
   child.stdin.end();const timer=setTimeout(()=>child.kill('SIGKILL'),1000);
   try{await done}finally{clearTimeout(timer)}
  }
 };
}
module.exports={writer,pin,publish,verifyTake};
module.exports.scan=async root=>JSON.parse(await run('pending',root));
module.exports.flat=async(tx,file,dest,hash)=>{
 if(path.dirname(file)!==path.join(tx.root,tx.stage)||path.dirname(dest)!==tx.root)throw err('VOLUME_CHANGED');
 await run('flat',tx.root,tx.rootId,tx.stage,tx.stageId,path.basename(file),path.basename(dest),hash);
};
