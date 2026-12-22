'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {pin}=require('./native.cjs');
const marker='.restore-owner-v1';
const allowed=new Set([marker,'capture.partial.webm','microphone.partial.webm','recording.webm','source.json']);
async function claim(dir){
 const tx=await pin(dir);
 await fs.writeFile(path.join(dir,marker),JSON.stringify({pid:process.pid,...tx}),{flag:'wx',mode:0o600});
 return tx;
}
async function clean(dir,owned){
 const tx=await pin(dir);
 if(!/^\.restore-[a-zA-Z0-9]{6}$/.test(tx.stage))return;
 const names=await fs.readdir(dir);
 if(!names.includes(marker))return;
 for(const name of names){
  if(!allowed.has(name))return;
  const s=await fs.lstat(path.join(dir,name));
  if(!s.isFile()||s.nlink!==1||s.uid!==process.getuid()||(name===marker&&s.size>4096))return;
 }
 const data=JSON.parse(await fs.readFile(path.join(dir,marker),'utf8'));
 if(Object.keys(tx).some(k=>data[k]!==tx[k]||(owned&&owned[k]!==tx[k])))return;
 if(!Number.isSafeInteger(data.pid)||data.pid<=0)return;
 if(owned){if(data.pid!==process.pid)return}
 else try{process.kill(data.pid,0);return}catch(e){if(e.code!=='ESRCH')return}
 for(const name of [...names.filter(n=>n!==marker),marker]){
  const now=await pin(dir);
  if(now.stageId!==tx.stageId||now.rootId!==tx.rootId)return;
  await fs.unlink(path.join(dir,name));
 }
 await fs.rmdir(dir);
}
async function sweep(root){
 for(const e of await fs.readdir(root,{withFileTypes:true}))
  if(e.isDirectory()&&e.name.startsWith('.restore-'))await clean(path.join(root,e.name)).catch(()=>{});
}
module.exports={claim,clean,sweep,marker};
