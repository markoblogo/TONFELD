'use strict';
const fs=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const {randomUUID}=require('node:crypto');
const {check}=require('./policy');

// One registry per MCP connection. A task may share anonymous state only inside
// its own space. The legacy browser_tab interface keeps per-tab isolation.
class Spaces {
    constructor(create){this.create=create;this.items=new Map();}
    add(label){
        check(this.items.size<8,'SPACE_LIMIT');
        const id=randomUUID();
        this.items.set(id,{id,label:label?.trim().slice(0,48)||'Task '+(this.items.size+1),engine:this.create(id),paused:false});
        return {space:id};
    }
    get(id){const task=this.items.get(id);check(task,'UNKNOWN_SPACE');return task;}
    engine(id){
        const t=this.get(id);
        check(!t.paused,'SPACE_PAUSED');
        return t.engine;
    }
    list(){
        return Array.from(this.items.values(),({id,label,engine,paused})=>{
            const {tabs,jobs}=engine.status();
            return {id,label,paused,tabs:tabs.map(t=>({id:t.id,url:t.url})),active:jobs.filter(j=>!['complete','failed','cancelled'].includes(j.phase)).length};
        });
    }
    async control({action,id,tab}){
        if(action==='list')return this.list();
        const t=this.get(id);
        if(action==='stop'){
            this.items.delete(id);
            await t.engine.close();
            return true;
        }
        check(['pause','resume','show'].includes(action),'UNKNOWN_ACTION');
        const chosen=action==='show'?t.engine.tab(tab):null;
        if(action!=='resume')for(const job of t.engine.jobs?.values()||[])if(job.kind==='record'&&!job.finished)job.stop=true;
        t.paused=action!=='resume';
        for(const entry of t.engine.tabs.values()){
            if(t.paused)await entry.releaseCanvas?.();
            if(entry!==chosen&&entry.view.isVisible())entry.view.hide();
            if(t.paused)entry.wc.setAudioMuted(true);
        }
        if(chosen){
            chosen.releasePaint?.();
            chosen.view.show();
            chosen.wc.focus();
        }
        return true;
    }
    async close(){await Promise.all([...this.items.keys()].map(id=>this.control({action:'stop',id})));}
}

// Local owner-only control channel. No navigation, credentials, page text or
// script evaluation can be requested over it.
function directory(){
    const root='/private/tmp/tonfeld-spaces-'+process.getuid();
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    const st=fs.lstatSync(root);
    check(st.isDirectory()&&st.uid===process.getuid()&&!(st.mode&0o077)&&fs.realpathSync(root)===root,'UNSAFE_DIRECTORY');
    return root;
}
const isSocket=name=>/^[a-f0-9-]{36}\.sock$/.test(name);
function serve(current){
    const file=path.join(directory(),randomUUID()+'.sock');
    const server=net.createServer(socket=>{
        socket.setTimeout(1500,()=>socket.destroy());
        socket.on('error',()=>{});
        let data='';
        socket.on('data',async chunk=>{
            data+=chunk;
            if(data.length>800)return socket.destroy();
            if(!data.includes('\n'))return;
            socket.pause();
            try{
                const result=await current().control(JSON.parse(data));
                socket.end(JSON.stringify(result));
            }catch{socket.end('null');}
        });
    });
    server.on('error',()=>server.close());
    server.listen(file);
    return server;
}
function request(server,command){
    return new Promise((resolve,reject)=>{
        check(isSocket(server),'INVALID_SPACE');
        const socket=net.createConnection(path.join(directory(),server));
        let data='';
        socket.setTimeout(2000,()=>socket.destroy(Error('TIMEOUT')));
        socket.on('error',reject);
        socket.on('connect',()=>socket.write(JSON.stringify(command)+'\n'));
        socket.on('data',chunk=>{
            data+=chunk;
            if(data.length>65536)socket.destroy(Error('LIMIT'));
        });
        socket.on('end',()=>{try{resolve(JSON.parse(data));}catch(e){reject(e);}});
    });
}
async function dashboard(data){
    if(data.action==='spaces'){
        const names=fs.readdirSync(directory()).filter(isSocket);
        return (await Promise.all(names.map(async server=>{
            try{return (await request(server,{action:'list'})).map(t=>({...t,server}));}
            catch{return [];}
        }))).flat();
    }
    const {server,id,tab,operation}=data;
    check(['pause','resume','stop','show'].includes(operation),'INVALID_ACTION');
    check(await request(server,{action:operation,id,tab})===true,'SPACE_UNAVAILABLE');
    return true;
}
module.exports={Spaces,serve,dashboard};
