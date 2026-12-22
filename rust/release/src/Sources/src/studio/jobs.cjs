'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const worker=path.resolve(__dirname,'../../tonfeld-jobs');
const review=(...args)=>require('./review.cjs').review(...args);
const pin=require('./work.cjs');
const error=code=>Object.assign(Error(code),{code});
const identities=new Map();
function location(directory){
 const base=path.join(require('node:os').homedir(),'Library/Application Support');
 for(const [suffix,folder] of [['Preview','Exports'],['QA','TestExports'],['Restore QA','RestoreExports']]){
  if(directory===path.join(base,'TONFELD R6-D '+suffix,'Sources/studio'))return path.join(pin.root,folder);
 }
 return path.join(directory,'exports');
}
async function key(p){
 const s=await fs.lstat(p,{bigint:true}).catch(()=>{throw error('VOLUME_CHANGED')});
 if(!s.isDirectory()||await fs.realpath(p)!==p)throw error('VOLUME_CHANGED');
 return s.dev+':'+s.ino;
}
async function check(p){
 if(!p.startsWith(pin.mount+'/')||await key(pin.mount)!==pin.volume||await key(pin.root)!==pin.directory)throw error('VOLUME_CHANGED');
 const id=await key(p);
 if(id.split(':')[0]!==pin.volume.split(':')[0]||identities.has(p)&&identities.get(p)!==id)throw error('VOLUME_CHANGED');
 identities.set(p,id);
 return id;
}
async function begin(root,prefix){
 const volume=await check(root);
 const staging=await fs.mkdtemp(path.join(root,prefix));
 const stageId=await key(staging);
 if(await check(root)!==volume)throw error('VOLUME_CHANGED');
 return {root,volume,staging,stageId};
}
async function commit(tx,dest,kind,raw,job){
 if(path.dirname(dest)!==tx.root||await check(tx.root)!==tx.volume)throw error('VOLUME_CHANGED');
 const hash=require('node:crypto').createHash('sha256').update(raw).digest('hex');
 try{
  job?.beforePublish?.({volume:tx.volume,stageId:tx.stageId,kind,hash,name:path.basename(dest)});
  await exec(worker,['commit',tx.root,tx.volume,path.basename(tx.staging),tx.stageId,path.basename(dest),kind,hash],{timeout:30000,killSignal:'SIGKILL'});
 }catch(e){const code=e.stderr?.trim();throw error(/^[A-Z_]+$/.test(code)?code:'COMMIT_UNCONFIRMED')}
 tx.done=true;
}
function recover(data){
 const rows=data.sessions.flatMap(s=>[s.job,s.comparison?.jobs?.A,s.comparison?.jobs?.B]);
 const indices=review('recover',{jobs:rows});
 for(const i of indices){
  const job=rows[i];job.phase='interrupted';delete job.directory;
  job.error={code:'INTERRUPTED',message:'Interrupted. Check saved files before retrying.'};
 }
 return indices.length;
}
module.exports={worker,review,location,begin,commit,check,recover};
