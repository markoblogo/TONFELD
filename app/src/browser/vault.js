'use strict';
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {saveSettingsFile}=require('../main/settings_file');
const {address,check}=require('./policy');

function site(raw){
    const u=address(raw);
    check(u.protocol==='https:' && !/(^|\.)accounts\.google\./i.test(u.hostname),'HTTPS_LOGIN_REQUIRED');
    return u.origin;
}
function loginPage(raw){
    const u=new URL(raw);
    return site(raw)+u.pathname;
}
function canDelegate(origin){
    const host=new URL(site(origin)).hostname;
    return !/(^|\.)(youtube\.com|youtu\.be|tiktok\.com|google\.[a-z.]+)$/i.test(host);
}
function details({id,label,origin,login,action,username}){
    return {id,label,origin,login,action,username};
}
class Vault {
    constructor(file,storage){
        this.file=file;this.storage=storage;
        this.queue=Promise.resolve();
    }
    async load(){
        check(await this.storage.isAsyncEncryptionAvailable(),'KEYCHAIN_UNAVAILABLE');
        let st;
        try{st=fs.lstatSync(this.file);}
        catch(error){
            if(error.code==='ENOENT')return {version:1,items:[],never:[]};
            throw Error('VAULT_UNAVAILABLE');
        }
        check(st.isFile()&&st.uid===process.getuid()&&st.nlink===1&&!(st.mode&0o077)&&st.size<=4194304,'VAULT_UNAVAILABLE');
        const {result}=await this.storage.decryptStringAsync(Buffer.from(JSON.parse(fs.readFileSync(this.file,'utf8')).payload,'base64'));
        const data=JSON.parse(result);
        check(data.version===1&&Array.isArray(data.items)&&Array.isArray(data.never),'VAULT_UNAVAILABLE');
        return data;
    }
    run(fn,write=false){
        const op=this.queue.then(async()=>{
            const data=await this.load();
            const value=fn(data);
            if(write){
                const encrypted=await this.storage.encryptStringAsync(JSON.stringify(data));
                check(encrypted.length>0&&encrypted.length<=4194304,'VAULT_SIZE');
                // Atomic sibling replacement, private mode, only ciphertext on disk.
                const envelope={payload:encrypted.toString('base64')};
                check(Buffer.byteLength(JSON.stringify(envelope,null,2))<=4194304,'VAULT_SIZE');
                const verified=await this.storage.decryptStringAsync(encrypted);
                check(verified.result===JSON.stringify(data),'VAULT_VERIFY_FAILED');
                saveSettingsFile(this.file,envelope);
            }
            return value;
        });
        this.queue=op.catch(()=>{});
        return op;
    }
    list(){return this.run(d=>({items:d.items.map(details),never:d.never}));}
    get(id){return this.run(d=>{
        const item=d.items.find(i=>i.id===id);check(item,'ACCOUNT_NOT_FOUND');return item;
    });}
    save(input){
        const {username,password,label,id}=input;
        check(typeof username==='string'&&username.trim()&&username.length<=320&&typeof password==='string'&&password.length&&password.length<=2048,'INVALID_LOGIN');
        check(typeof label==='string'&&label.trim()&&label.length<=60,'ACCOUNT_LABEL_REQUIRED');
        const origin=site(input.login),login=loginPage(input.login),action=loginPage(input.action);
        check(site(action)===origin,'ORIGIN_CHANGED');
        return this.run(d=>{
            const same=d.items.find(i=>i.origin===origin&&i.username===username);
            const old=d.items.find(i=>i.id===id);
            check(!id||old?.origin===origin,'ACCOUNT_NOT_FOUND');
            check(!same||same===old,'CHOOSE_UPDATE');
            const item={id:id||randomUUID(),label:label.trim(),username,password,origin,login,action};
            if(old)d.items[d.items.indexOf(old)]=item;else d.items.push(item);
            d.never=d.never.filter(o=>o!==origin);
            return details(item);
        },true);
    }
    delete(id){return this.run(d=>{d.items=d.items.filter(i=>i.id!==id);return true;},true);}
    never(origin,value){
        check(origin===site(origin),'INVALID_ORIGIN');
        return this.run(d=>{
            d.never=d.never.filter(o=>o!==origin);
            if(value)d.never.push(origin);
            return true;
        },true);
    }
}
module.exports={Vault,site,loginPage,canDelegate};
