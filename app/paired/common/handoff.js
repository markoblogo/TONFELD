'use strict';
const fs=require('node:fs'), fsp=fs.promises, path=require('node:path');
const crypto=require('node:crypto'),net=require('node:net');
const {pipeline}=require('node:stream/promises');
const {setTimeout:wait}=require('node:timers/promises');
const {app}=require('electron');
const {target,activatePeer}=require('./launch');
const native=require(path.join(process.resourcesPath,'peer.node'));
const qa=process.argv.includes('--preview-test');
const dir='/private/tmp/tonfeld-pair-'+process.getuid()+(qa?'-qa':'');
const socket=dir+'/media.sock';
const videos=new Set(['mp4','mov','webm','mkv']);
const playable=new Set(require('./src/main/file_media').extensions);
const check=(v,code)=>{if(!v)throw Error(code)};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function secure(){
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const st=fs.lstatSync(dir);
    check(st.isDirectory()&&st.uid===process.getuid()&&!(st.mode&0o077)&&fs.realpathSync(dir)===dir,'UNSAFE_CHANNEL');
}
function verify(s){
    const fd=s._handle?.fd;
    check(Number.isInteger(fd)&&native.peer(fd,target)===1,'UNTRUSTED_PEER');
    return fd;
}
function line(s){
    return new Promise((ok,fail)=>{
        let text='';
        const stop=()=>fail(Error('DISCONNECTED'));
        s.once('close',stop);
        s.on('data',function read(chunk){
            text+=chunk;
            if(text.length>1024){fail(Error('BAD_PACKET'));s.destroy();return}
            if(!text.includes('\n'))return;
            s.pause();s.removeListener('data',read);s.off('close',stop);
            try{ok(JSON.parse(text))}catch{fail(Error('BAD_PACKET'))}
        });
        s.resume();
    });
}
function validate(m){
    check(m.version===1&&['player','studio'].includes(m.to)&&/^[a-f0-9]{64}$/.test(m.hash)&&
        /^[a-f0-9]{64}$/.test(m.artifact)&&m.request===sha(m.to+':'+m.artifact+':'+m.hash)&&
        typeof m.name==='string'&&/^[a-z0-9_-][a-z0-9_.-]{0,174}$/i.test(m.name)&&
        path.extname(m.name).slice(1).toLowerCase()===m.ext&&Number.isSafeInteger(m.size)&&m.size>0&&m.size<=16*1024**3&&
        (m.to==='studio'?videos:playable).has(m.ext),'INVALID_MATERIAL');
}
async function connect(){
    secure();
    for(let i=0;i<60;i++){
        const s=net.createConnection(socket);
        s.on('error',()=>s.destroy());
        if(await new Promise(ok=>{s.once('connect',()=>ok(true));s.once('error',()=>ok(false))}))return s;
        await wait(100);
    }
    throw Error('PLAYER_UNAVAILABLE');
}
async function send(browser,data){
    try{return await sendFile(browser,data)}
    catch(e){
        if(e.code==='ENOENT')throw Error('SOURCE_MISSING');
        if(!/^[A-Z_]{1,60}$/.test(e.message))throw Error('TRANSFER_FAILED');
        throw e;
    }
}
async function sendFile(browser,{jobId,to,variant}){
    const r=await require('./materials').resolve(browser,{jobId,variant});
    const name=r.key;
    const file=await fsp.open(r.file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    let s;
    try{
        const st=await file.stat();
        check(st.isFile()&&st.nlink===1&&st.size===r.bytes,'SOURCE_CHANGED');
        const m={version:1,to,artifact:sha(name),name:r.name,ext:path.extname(r.name).slice(1).toLowerCase(),hash:r.sha256,size:r.bytes};
        m.request=sha(to+':'+m.artifact+':'+m.hash);validate(m);
        check(await fsp.realpath(r.file)===r.file,'INVALID_SOURCE');
        await activatePeer();
        s=await connect();
        s.setTimeout(90000,()=>s.destroy());
        const fd=verify(s);
        check(native.transfer(fd,file.fd)===1,'SEND_FAILED');
        s.write(JSON.stringify(m)+'\n');
        const reply=await line(s);
        check(reply.ok&&reply.request===m.request,reply.error||'TRANSFER_FAILED');
        return {opened:true,duplicate:!!reply.duplicate};
    }finally{s?.destroy();await file.close()}
}
async function receiveFile(fd,m,signal){
    const root=path.join(app.getPath('userData'),'Materials');
    await fsp.mkdir(root,{recursive:true,mode:0o700});
    check(await fsp.realpath(root)===root,'UNSAFE_DIRECTORY');
    const dest=path.join(root,m.artifact);
    const name=m.name, file=path.join(dest,name);
    const tmp=await fsp.mkdtemp(path.join(root,'.pending-'));
    const hash=crypto.createHash('sha256');
    let bytes=0;
    try{
        const old=await fsp.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e});
        if(old){
            check(old.isDirectory()&&await fsp.realpath(file)===file,'SOURCE_CHANGED');
            const receipt=JSON.parse(await fsp.readFile(path.join(dest,'receipt.json'),'utf8'));
            check(receipt.hash===m.hash&&receipt.ext===m.ext,'SOURCE_CHANGED');
        }
        check(old||(await fsp.statfs(root).then(s=>s.bsize*s.bavail>m.size+256*1024**2)),'LOW_SPACE');
        const read=fs.createReadStream(null,{fd,autoClose:false,start:0,end:m.size,
            fs:{read:fs.read,close:(_unused,cb)=>cb(null)}});
        const save=old?new (require('node:stream').Writable)({write(_c,_e,cb){cb()}}):
            fs.createWriteStream(path.join(tmp,name),{flags:'wx',mode:0o600});
        read.on('data',chunk=>{hash.update(chunk);bytes+=chunk.length});
        await pipeline(read,save,{signal});
        check(bytes===m.size&&hash.digest('hex')===m.hash,'SOURCE_CHANGED');
        if(old){
            const stat=await fsp.lstat(file);
            check(stat.isFile()&&stat.nlink===1&&stat.size===m.size&&
                await require('./src/studio-prototype/session').digest(file,{signal})===m.hash,'SOURCE_CHANGED');
        }else{
            await fsp.writeFile(path.join(tmp,'receipt.json'),JSON.stringify({hash:m.hash,ext:m.ext}),{mode:0o600});
            signal.throwIfAborted();
            await fsp.rename(tmp,dest);
        }
        return file;
    }finally{await fsp.rm(tmp,{recursive:true,force:true})}
}
function listen(open){
    secure();
    if(fs.existsSync(socket)){
        check(fs.lstatSync(socket).isSocket(),'UNSAFE_CHANNEL');
        fs.unlinkSync(socket);
    }
    let busy=false;
    const server=net.createServer({pauseOnConnect:true},async s=>{
        s.on('error',()=>s.destroy());
        s.setTimeout(90000,()=>s.destroy());
        if(busy){s.end('{"error":"BUSY"}\n');return}
        busy=true;
        const cancel=new AbortController();
        s.once('close',()=>cancel.abort());
        let file=-1;
        try{
            const fd=verify(s);
            for(let i=0;i<200&&!s.destroyed;i++){
                file=native.transfer(fd);
                if(file!==-2)break;
                await wait(10);
            }
            check(file>=0,'INVALID_DESCRIPTOR');
            s.setTimeout(2000,()=>s.destroy());
            const m=await line(s);
            validate(m);
            s.setTimeout(90000,()=>s.destroy());
            const local=await receiveFile(file,m,cancel.signal);
            cancel.signal.throwIfAborted();
            const duplicate=await open(local,m,cancel.signal);
            s.end(JSON.stringify({ok:true,request:m.request,duplicate})+'\n');
        }catch(e){
            const error=/^[A-Z_]{1,60}$/.test(e.message)?e.message:'TRANSFER_FAILED';
            if(!s.destroyed)s.end(JSON.stringify({error})+'\n');
        }finally{
            if(file>=0)fs.close(file,()=>{});
            busy=false;
        }
    });
    server.on('error',()=>console.error('Handoff unavailable'));
    server.listen(socket);
    app.once('will-quit',()=>server.close());
}
module.exports={send,listen};
