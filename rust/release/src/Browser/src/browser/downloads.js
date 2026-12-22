'use strict';
const fs=require('node:fs'),path=require('node:path');
const fsp=fs.promises;
const {check,randomUUID}=require('./policy');
const {saveSettingsFile}=require('../main/settings_file');

function safeName(raw){
    const value=path.basename(String(raw).replaceAll('\\','/')).normalize('NFC')
        .replace(/[\x00-\x1f\x7f:\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/^[. ]+|[. ]+$/g,'');
    if(!value)return 'download';
    return Buffer.byteLength(value)<=240?value:'download'+path.extname(value).slice(-16);
}
async function identity(file,directory=false){
    const stat=await fsp.lstat(file);
    check((directory?stat.isDirectory():stat.isFile())&&await fsp.realpath(file)===file,'SOURCE_CHANGED');
    return [stat.dev,stat.ino,...(directory?[]:[stat.size,stat.mtimeMs])].join('/');
}
class Downloads{
    constructor(owner,file){
        this.owner=owner;this.file=path.join(path.dirname(file),'browser-downloads.json');
        this.flat=[];this.active=new Map();this.recent=[];this.pending=new Set();this.waiters=new Set();
        this.held=false;
        try{
            const data=JSON.parse(fs.readFileSync(this.file,'utf8'));
            if(data.folder&&path.isAbsolute(data.folder)&&data.identity){
                this.custom=data.folder;this.identity=data.identity;
            }
            if(Array.isArray(data.flat))this.flat=data.flat.filter(r=>r&&typeof r.file==='string'&&typeof r.name==='string'&&
                /^[a-f0-9-]{36}$/.test(r.flatId)&&/^[a-f0-9]{64}$/.test(r.sha256)).slice(0,256);
            this.recent=data.recent.filter(x=>x.phase==='complete'&&typeof x.file==='string'&&path.isAbsolute(x.file)).slice(0,80);
        }catch(e){if(e.code!=='ENOENT')owner.notice='Download history unavailable'}
    }
    get folder(){return this.custom||this.owner.output}
    save(){
        saveSettingsFile(this.file,{flat:this.flat,folder:this.custom,identity:this.identity,recent:this.recent.filter(x=>x.phase==='complete').slice(0,80)});
    }
    async choose(dir,sequence){
        const folder=dir?await fsp.realpath(dir):null;
        const id=folder?await identity(folder,true):null;
        if(folder)await fsp.access(folder,fs.constants.W_OK);
        if(sequence!==undefined && sequence!==this.folderSequence)return;
        if(sequence===undefined)check(!this.active.size&&![...this.owner.jobs.values()].some(j=>!j.finished&&j.kind!=='record'),'FINISH_DOWNLOADS');
        this.folderSequence=(this.folderSequence||0)+1;
        const prev=[this.custom,this.identity];
        this.custom=folder;this.identity=id;
        try{this.save();this.owner.historyFiles?.clear()}catch(e){[this.custom,this.identity]=prev;throw e}
    }
    async target(){
        const folder=this.folder;
        if(this.custom){
            const id=await identity(folder,true).catch(()=>null);
            check(id===this.identity,'FOLDER_UNAVAILABLE');
        }
        return folder;
    }
    hold(value){
        this.held=value;
        if(!value)for(const resume of this.waiters)resume();
    }
    async wait(signal){
        signal.throwIfAborted();
        if(!this.held)return;
        await new Promise(resolve=>{
            const wake=()=>{this.waiters.delete(wake);signal.removeEventListener('abort',wake);resolve()};
            this.waiters.add(wake);signal.addEventListener('abort',wake,{once:true});
        });
        signal.throwIfAborted();
    }
    rows(){
        return [...this.active.values()].map(x=>x.row).concat(this.recent).map(({file,identity,mediaHash,...row})=>file?{...row,canOpen:!!mediaHash,parent:path.basename(path.dirname(file))}:row);
    }
    accept(item,wc){
        const d=this.owner,t=d.tabs.get(d.selected);
        if(d.closing||d.stopping||!d.visible||d.covered||!d.host.isFocused()||!wc||wc!==t?.wc||wc.isDestroyed()||(t.blocked&&!t.mediaAccess)||this.active.size>=6)return false;
        const name=safeName(item.getFilename()),id=randomUUID();
        // Chromium retains the system confirmation and overwrite prompt.
        item.setSaveDialogOptions({title:'Save file',defaultPath:path.join(this.folder,name)});
        const row={id,name,tab:t.id,documentId:t.documentId,started:Date.now(),phase:'starting',bytes:0,total:item.getTotalBytes()};
        this.active.set(id,{item,row});
        const progress=()=>{
            row.bytes=item.getReceivedBytes();row.total=item.getTotalBytes();
            row.phase=item.isPaused()?'paused':'downloading';
        };
        item.on('updated',progress);
        item.once('done',(_,state)=>{
            this.active.delete(id);
            row.bytes=item.getReceivedBytes();
            row.phase=state==='completed'?'checking':state;
            d.notice=state==='completed'?'Saved · '+name:state==='cancelled'?'Download cancelled':'Download interrupted';
            this.recent.unshift(row);this.recent.length=Math.min(80,this.recent.length);
            if(state!=='completed')return;
            const file=item.getSavePath();
            const sequence=this.folderSequence=(this.folderSequence||0)+1;
            const remember=this.choose(path.dirname(file),sequence).catch(()=>{d.notice='Could not remember save folder'});
            const task=fsp.realpath(path.dirname(file)).then(dir=>path.join(dir,path.basename(file))).then(async file=>{
                await remember;
                const key=await identity(file);
                const mediaHash=await require('../../materials').fingerprint(file,row.bytes);
                if(mediaHash&&await identity(file)===key)row.mediaHash=mediaHash;
                this.recent=this.recent.filter(x=>x===row||x.file!==file);
                Object.assign(row,{file,identity:key,name:path.basename(file),phase:'complete'});
                try{this.save()}catch{d.notice='File saved. Download history unavailable.'}
            }).catch(()=>{row.phase='unavailable'}).finally(()=>this.pending.delete(task));
            this.pending.add(task);
        });
        d.notice='Save file · '+name;
        return true;
    }
    async flush(){await Promise.all([...this.pending])}
    control(id,op){
        const target=this.active.get(id);
        check(target&&['pause','resume','cancel'].includes(op),'DOWNLOAD_ENDED');
        target.item[op]();
        if(op!=='cancel')target.row.phase=target.item.isPaused()?'paused':'downloading';
    }
    async locate(id){
        const row=this.recent.find(x=>x.id===id&&x.phase==='complete');
        check(row&&await identity(row.file).catch(()=>null)===row.identity,'SOURCE_CHANGED');
        return row.file;
    }
}
function downloadable(Base){
    return class extends Base{
        constructor(options){
            super(options);
            this.downloads=new Downloads(this,options.file);
        }
        acceptDownload(item,wc){
            try{
                if(this.downloads.accept(item,wc))return true;
                this.notice='Download blocked. Use the active tab.';
            }catch{this.notice='Cannot start download'}
            return false;
        }
        status(){
            const s=super.status(),q=this.downloads;
            if(q)s.downloads={folder:q.folder,custom:!!q.custom,held:q.held,files:q.rows()};
            return s;
        }
        async command(p){
            const q=this.downloads;
            switch(p.action){
                case 'chooseFolder':{
                    if(!p.reset){
                        const {filePaths,canceled}=await require('electron').dialog.showOpenDialog(this.host,{
                            title:'Save downloads to',properties:['openDirectory','createDirectory']});
                        if(canceled||!filePaths.length)return false;
                        await q.choose(filePaths[0]);
                    }else await q.choose(null);
                    return true;
                }
                case 'nativeFile':
                    if(p.op==='show')require('electron').shell.showItemInFolder(await q.locate(p.id));
                    else q.control(p.id,p.op);
                    return true;
                case 'holdQueue':q.hold(p.value===true);return true;
                case 'cancelWaiting':
                    for(const j of this.jobs.values())if(j.kind!=='record'&&!j.finished&&j.phase==='queued'){
                        j.abort.abort();j.phase='cancelled';
                    }
                    q.hold(false);return true;
            }
            return super.command(p);
        }
        async close(){
            for(const {item} of this.downloads.active.values())try{item.cancel()}catch{}
            this.downloads.hold(false);
            await Promise.all([super.close(),this.downloads.flush()]);
        }
    };
}
module.exports={downloadable,Downloads,safeName};
