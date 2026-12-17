'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {check}=require('./policy');
const {digest}=require('../studio-prototype/session');

// Use only the caller's two opaque identifiers. Never follow a path supplied by a receipt.
async function verifyTake(home,space,jobId){
    const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
    check(uuid.test(space)&&uuid.test(jobId),'TAKE_IDS_REQUIRED');
    const dir=path.join(home,'Output','Browser',space,'record-'+jobId);
    const file=path.join(dir,'recording.webm'),source=path.join(dir,'source.json');
    for(const p of [file,source]){
        const st=await fs.lstat(p);
        check(st.isFile()&&await fs.realpath(p)===p&&st.uid===process.getuid()&&st.nlink===1,'INVALID_TAKE');
        if(p===source)check(st.size<1024*1024,'INVALID_TAKE');
    }
    const r=JSON.parse(await fs.readFile(source,'utf8'));
    check(r.schema==='tonfeld-browser/1'&&r.kind==='record'&&r.name==='recording.webm','INVALID_TAKE');
    const bytes=(await fs.stat(file)).size;
    check(bytes>0&&bytes===r.bytes&&await digest(file)===r.sha256,'TAKE_CHANGED');
    return {space,jobId,file,bytes,sha256:r.sha256};
}
module.exports={verifyTake};
