'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const digest=raw=>require('node:crypto').createHash('sha256').update(raw).digest('hex');
const jobs=require('./jobs.cjs');
function attach(w){
 const job=w.engine.job;
 job.beforePublish=proof=>w.commit(record=>{
  if(record.job?.id!==job.id)throw Object.assign(Error('SESSION_CONFLICT'),{code:'SESSION_CONFLICT'});
  record.job.phase='committing';
  record.job.proof=proof;
  if(record.comparison)record.comparison.jobs[record.comparison.activeSide]=record.job;
 },false);
}
async function recover(w){
 const root=jobs.location(w.directory);
 const data=structuredClone(w.store.data);
 let dirty=false;
 for(const session of data.sessions){
  const pair=session.comparison;
  for(const job of [session.job,pair?.jobs?.A,pair?.jobs?.B]){
   if(job?.phase!=='interrupted'||!job.proof)continue;
   const {name,kind,stageId,volume,hash}=job.proof;
   const inspection=kind==='inspection';
   if(inspection?!/^inspection-[a-f0-9]{64}$/.test(name):kind!=='range'||name!==job.id||!/^[a-f0-9-]{36}$/.test(name))continue;
   try{
    if(await jobs.check(root)!==volume)continue;
    await exec(jobs.worker,['verify',root,volume,name,stageId,name,kind,hash],{timeout:10000,killSignal:'SIGKILL'});
    const directory=path.join(root,name);
    const raw=await fs.readFile(path.join(directory,inspection?'manifest.json':'receipt.json'));
    if(digest(raw)!==hash)continue;
    const receipt=JSON.parse(raw);
    if(inspection&&'inspection-'+receipt.inspectionId!==name)continue;
    Object.assign(job,{phase:'complete',progress:1,directory,receipt});
    if(inspection)Object.assign(job,{kind,manifestSha256:hash});
    delete job.proof;delete job.error;dirty=true;
   }catch(e){job.error={code:'COMMIT_UNCONFIRMED',message:'Check output volume and files before retrying.'};dirty=true}
  }
 }
 if(dirty)w.store.save(data);
 return w;
}
module.exports={attach,recover};
