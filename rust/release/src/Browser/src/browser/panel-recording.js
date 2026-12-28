'use strict';
// Local opt-in. The desktop creates this private directory. No page data or real job ids.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {randomUUID}=require('node:crypto');

function announce(stop,root=path.join(os.homedir(),'Library/Application Support/TONFELD-OS/panel-recordings')){
    let watcher, published=false, sent=false;
    const name=randomUUID()+'.json';
    const file=path.join(root,name),request=file+'.stop';
    function cleanup(){
        watcher?.close();
        if(!published)return;
        published=false;
        for(const target of [file,request]){try{fs.unlinkSync(target)}catch{}}
    }
    try{
        const st=fs.lstatSync(root);
        if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077)!==0)return;
        watcher=fs.watch(root,{persistent:false},(_event,changed)=>{
            if(!published||sent||(changed&&changed!==name+'.stop'))return;
            try{
                const msg=fs.lstatSync(request);
                if(msg.isFile()&&msg.uid===st.uid&&msg.size===0){sent=true;stop();}
            }catch{}
        });
        watcher.on('error',cleanup);
        fs.writeFileSync(file+".tmp",JSON.stringify({pid:process.pid,started:Date.now()}),{flag:'wx',mode:0o600});
        try{fs.renameSync(file+".tmp",file)}catch(err){fs.unlinkSync(file+".tmp");throw err}
        published=true;
        return cleanup;
    }catch{cleanup()}
}
module.exports={announce};
