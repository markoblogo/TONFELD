'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const agent=process.env.TF_R6B_STUDIO==='1';
const top=agent?process.cwd():path.join(os.homedir(),'Library/Application Support','TONFELD R6-D Preview');
const id=p=>{const s=fs.lstatSync(p,{bigint:true});if(!s.isDirectory()||fs.realpathSync(p)!==p)throw Error('INVALID_VOLUME');return s.dev+':'+s.ino};
fs.mkdirSync(top,{recursive:true,mode:0o700});
const file=path.join(top,'storage.json');
if(!fs.existsSync(file)){
 const mount=!agent&&!process.env.TF_R6B_DATA&&fs.existsSync('/Volumes/Work')?'/Volumes/Work':top;
 const root=path.join(mount,agent?'Output':'TONFELD R6-D Data');
 const volume=id(mount);
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 const directory=id(root);
 if(!agent)for(const dir of ['Exports','TestExports','RestoreExports','Inbox','TestInbox'])fs.mkdirSync(path.join(root,dir),{recursive:true,mode:0o700});
 fs.writeFileSync(file,JSON.stringify({root,directory,mount,volume}),{mode:0o600,flag:'wx'});
}
module.exports=JSON.parse(fs.readFileSync(file,'utf8'));
