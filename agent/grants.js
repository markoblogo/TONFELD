'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {check,address}=require('../app/src/browser/policy');
const types={'.txt':'text/plain','.md':'text/markdown','.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.wav':'audio/wav'};
function folder(home,sub){
    const dir=path.join(home,sub);
    check(fs.realpathSync(dir)===dir,'INVALID_DIRECTORY');
    return dir;
}
function read(file,max){
    const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    try{
        const st=fs.fstatSync(fd);
        check(st.isFile()&&st.uid===process.getuid()&&st.nlink===1&&st.size>0&&st.size<=max,'INVALID_FILE');
        const buf=Buffer.alloc(st.size);
        check(fs.readSync(fd,buf,0,st.size,0)===st.size,'FILE_CHANGED');
        return buf;
    }finally{fs.closeSync(fd);}
}
function approvedFile(home,name){
    check(typeof name==='string'&&path.basename(name)===name&&!name.startsWith('.')&&name.length<=255,'INVALID_NAME');
    const mime=types[path.extname(name).toLowerCase()];
    check(mime,'UNSUPPORTED_FILE');
    const data=read(path.join(folder(home,'Input'),name),8*1024*1024);
    return {mime,data,sha:crypto.createHash('sha256').update(data).digest('hex')};
}
function grant(home,origin,name){
    check(address(origin).origin===origin,'INVALID_ORIGIN');
    const {sha}=approvedFile(home,name);
    const id=crypto.randomUUID();
    fs.mkdirSync(path.join(home,'AttachmentGrants'),{recursive:true,mode:0o700});
    const dir=folder(home,'AttachmentGrants');
    check(!(fs.statSync(dir).mode&0o077),'PRIVATE_DIRECTORY_REQUIRED');
    fs.writeFileSync(path.join(dir,id+'.json'),JSON.stringify({name,origin,sha,expires:Date.now()+600000}),{mode:0o600,flag:'wx'});
    return id;
}
function consume(home,id,origin){
    check(/^[0-9a-f-]{36}$/.test(id),'GRANT_REQUIRED');
    const dir=folder(home,'AttachmentGrants');
    check(!(fs.statSync(dir).mode&0o077),'PRIVATE_DIRECTORY_REQUIRED');
    const file=path.join(dir,id+'.json');
    const g=JSON.parse(read(file,4096));
    check(g.origin===origin&&Date.now()<g.expires,'GRANT_DENIED');
    const {mime,data,sha}=approvedFile(home,g.name);
    check(sha===g.sha,'FILE_CHANGED');
    // Only the process winning this atomic claim may deliver the bytes.
    fs.unlinkSync(file);
    return {name:g.name,origin,mime,data:data.toString('base64')};
}
module.exports={grant,consume};
