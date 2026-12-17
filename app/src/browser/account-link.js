'use strict';
// Only public aliases and a finite set of actions cross this local channel.
// The browser owns the credential, form, session and every grant.
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const path=require('node:path');
const net=require('node:net');
const {check}=require('./policy');
function dir(){
    const d='/private/tmp/tonfeld-account-'+process.getuid();
    fs.mkdirSync(d,{recursive:true,mode:0o700});
    const st=fs.lstatSync(d);
    check(st.isDirectory()&&st.uid===process.getuid()&&!(st.mode&0o077)&&fs.realpathSync(d)===d,'CHANNEL_UNAVAILABLE');
    return d;
}
function listen(run){
    const sock=path.join(dir(),randomUUID()+'.sock');
    const server=net.createServer(client=>{
        let input='';
        client.on('error',()=>{});
        client.setTimeout(30000,()=>client.destroy());
        client.on('data',async buf=>{
            input+=buf;
            if(input.length>500)return client.destroy();
            if(!input.includes('\n'))return;
            client.pause();
            try{
                const {space,action,grant}=JSON.parse(input);
                const result=await run({space,action,grant});
                client.end(JSON.stringify(result));
            }catch{client.end('null');}
        });
    });
    server.on('error',()=>server.close());
    server.listen(sock);
    return server;
}
function call(file,data){
    return new Promise(resolve=>{
        const socket=net.createConnection(file);
        let text='';
        socket.on('error',()=>resolve(null));
        socket.setTimeout(25000,()=>socket.destroy(Error('TIMEOUT')));
        socket.on('connect',()=>socket.write(JSON.stringify(data)+'\n'));
        socket.on('data',buf=>{text+=buf;if(text.length>16384)socket.destroy(Error('LIMIT'));});
        socket.on('end',()=>{try{resolve(JSON.parse(text));}catch{resolve(null);}});
    });
}
async function request(data){
    const root=dir();
    const connections=fs.readdirSync(root).filter(n=>/^[a-f0-9-]{36}\.sock$/.test(n));
    const replies=await Promise.all(connections.map(name=>call(path.join(root,name),data)));
    if(data.action==='list')return replies.filter(Array.isArray).flat();
    const result=replies.find(Boolean);
    check(result,'GRANT_UNAVAILABLE');
    return result;
}
module.exports={request,listen};
