// Private local playback state. Keep paths, titles and queue IDs out of the profile.
const fs = require('node:fs');
const path = require('node:path');
const {createHash,randomUUID} = require('node:crypto');
const {signature} = require('./file_media');
const keyFor = (file,version) => createHash('sha256').update(file+'\0'+version).digest('hex');
const valid = n => Number.isSafeInteger(n) && n >= 0;
const stamp = ms => {
    const pad = n => String(n).padStart(2,'0');
    return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(pad).join(':')+'.'+String(ms%1000).padStart(3,'0');
};

class PlaybackPlaces {
    constructor(directory, notice) {
        this.file = path.join(directory,'playback-places.json');
        this.notice = notice;
        this.data = {version:1,resume:true,files:{}};
        this.sessions = new WeakMap();
        try {
            if (fs.statSync(this.file).size > 4194304) throw Error();
            const data = JSON.parse(fs.readFileSync(this.file,'utf8'));
            if (data.version!==1 || typeof data.resume!=='boolean' || !data.files || Array.isArray(data.files) ||
                typeof data.files!=='object' || Object.keys(data.files).length>1000) throw Error();
            for (const [k,v] of Object.entries(data.files)) {
                if (!/^[a-f0-9]{64}$/.test(k) || !valid(v.position) || !Array.isArray(v.marks) ||
                    v.marks.length>128 || !v.marks.every(valid)) throw Error();
            }
            this.data = data;
        } catch (e) {
            if (e.code!=='ENOENT') this.blocked = true;
        }
    }
    flush() {
        clearTimeout(this.timer);
        this.timer = null;
        if (!this.dirty || this.blocked) return;
        const tmp = this.file+'.'+randomUUID();
        try {
            fs.writeFileSync(tmp,JSON.stringify(this.data),{flag:'wx',mode:0o600});
            fs.renameSync(tmp,this.file);
            this.dirty = false;
        } catch {
            try { fs.unlinkSync(tmp); } catch {}
            this.notice('Playback position and bookmarks could not be saved.');
        }
    }
    save(now=false) {
        this.dirty = true;
        if (now) this.flush();
        else if (!this.timer) this.timer = setTimeout(()=>this.flush(),5000);
    }
    attach(player) {
        player.hasResume=(file,version)=>this.data.resume && !this.blocked &&
            this.data.files[keyFor(file,version)]?.position>=3000;
        player.on('audio',command=>{
            if (command.action==='load' || command.action==='unload') {
                this.flush();
                this.sessions.delete(player);
                const item = player.current;
                if (command.action==='unload' || !item?.filePath) return;
                const s = {revision:command.revision, id:item.id, first:true, gif:item.ext==='gif'};
                this.sessions.set(player,s);
                if (item.signature) s.key = keyFor(item.filePath,item.signature);
                else fs.promises.stat(item.filePath).then(stat=>{
                    if (this.sessions.get(player)!==s || stat.size!==item.size || stat.mtimeMs!==item.mtimeMs) return;
                    s.key = keyFor(item.filePath,signature(stat));
                    if (s.pending) this.progress(player,s.pending);
                }).catch(()=>{});
                return;
            }
            const s = this.sessions.get(player);
            if (!s || s.revision!==command.revision) return;
            if (command.action==='stop') {
                s.first=false;
                s.stopped=true;
                this.position(s,0,true);
            }
            if (command.action==='play') s.stopped=false;
            if (command.action==='seek') {
                s.first=false;
                s.stopped=false;
                s.target=command.positionSec;
                s.deadline=Date.now()+3000;
            }
        });
        player.on('progress',report=>this.progress(player,report));
    }
    entry(key) {
        const files = this.data.files;
        if (!files[key] && Object.keys(files).length>=1000) {
            const oldest = Object.keys(files).find(k=>!files[k].marks.length);
            if (!oldest) return null;
            delete files[oldest];
        }
        return files[key] ||= {marks:[],position:0};
    }
    position(s,value,now) {
        if (!s.key || this.blocked || s.gif || !this.data.resume) return;
        if ((this.data.files[s.key]?.position || 0)===value) return;
        const entry = this.entry(s.key);
        if (!entry) return;
        entry.position=value;
        if (!value && !entry.marks.length) delete this.data.files[s.key];
        this.save(now);
    }
    progress(player,report) {
        const s=this.sessions.get(player);
        if (!s || s.revision!==report.revision || s.id!==report.id || s.stopped || s.gif ||
            this.blocked || !this.data.resume || report.error || !report.durationSec || player.current?.available===false) return;
        if (!s.key) { s.pending=report; return; }
        const {durationSec:d,positionSec:t}=report;
        if (report.ended) { s.first=false; this.position(s,0,true); return; }
        if (s.first) {
            s.first=false;
            const saved=this.data.files[s.key]?.position/1000;
            if (saved>=3 && saved<d-2) {
                player.command({cmd:'seek',valueSec:saved});
                this.notice('Resumed at '+stamp(Math.round(saved*1000)));
                return;
            }
        }
        if (s.target!=null && Math.abs(t-s.target)>.5 && Date.now()<s.deadline) return;
        s.target=null;
        this.position(s,t>=3 && t<d-2 ? Math.round(t*1000) : 0,false);
        if (s.playing && !report.playing) this.flush();
        s.playing=report.playing;
    }
    menu(player,chapters,validSelection,action) {
        const s=this.sessions.get(player);
        const t=Math.round(player.state.positionSec*1000), end=player.state.durationSec*1000;
        const jump=ms=>{ if (validSelection()) player.command({cmd:'seek',valueSec:ms/1000}); };
        const items=[];
        const list=chapters.filter(c=>Number.isFinite(c.time)&&c.time>=0 && c.time*1000<end)
            .map(c=>({ms:Math.round(c.time*1000),title:String(c.title||'').replace(/[\p{Cc}\p{Cf}&]/gu,' ').trim().slice(0,70)}))
            .sort((a,b)=>a.ms-b.ms);
        const current=list.findLastIndex(c=>c.ms<=t);
        if (list.length) {
            items.push({label:'Chapters',submenu:list.map((c,i)=>({
                label:stamp(c.ms)+'  '+(c.title || 'Chapter '+(i+1)),type:'radio',checked:i===current,click:()=>jump(c.ms)
            }))});
            for (const [label,index,code] of [['Previous Chapter',current-1,'previousChapter'],['Next Chapter',current+1,'nextChapter']]) {
                const chapter=list[index];
                const click=()=>{ if (chapter) jump(chapter.ms); };
                if (action===code) click();
                items.push({label,enabled:!!chapter,click});
            }
            items.push({type:'separator'});
        }
        const ready=!!s?.key && s.revision===player.revision && end>0 && !this.blocked;
        const marks=ready ? this.data.files[s.key]?.marks || [] : [];
        const change=(ms,remove)=>{
            if (!validSelection() || !ready || s!==this.sessions.get(player)) return;
            const entry=this.entry(s.key);
            if (!entry || (!remove && entry.marks.length>=128)) return this.notice('Bookmark limit reached.');
            if (remove) entry.marks=entry.marks.filter(m=>m!==ms);
            else {
                if (entry.marks.includes(ms)) return this.notice('Already bookmarked at '+stamp(ms));
                entry.marks.push(ms);
                entry.marks.sort((a,b)=>a-b);
            }
            if (!entry.marks.length && !entry.position) delete this.data.files[s.key];
            this.save(true);
            if (!this.dirty) this.notice((remove?'Removed bookmark at ':'Bookmarked at ')+stamp(ms));
        };
        if (action==='bookmark' && ready && t<end) change(t,false);
        const links=remove=>marks.map(ms=>({label:stamp(ms),click:()=>remove?change(ms,true):jump(ms)}));
        items.push({label:this.blocked?'Bookmarks unavailable · check profile':'Add Bookmark Here',enabled:ready && t<end,
            accelerator:'B',registerAccelerator:false,click:()=>change(t,false)});
        if (marks.length) items.push({label:'Bookmarks ('+marks.length+')',submenu:links(false)},
            {label:'Remove Bookmark',submenu:links(true)});
        items.push({type:'separator'},{label:'Start from Beginning',enabled:end>0,click:()=>{
            if (!validSelection()) return;
            if (s) this.position(s,0,true);
            jump(0);
        }});
        if (!s?.gif) items.push({label:'Remember Playback Positions',type:'checkbox',enabled:!this.blocked,
            checked:this.data.resume,click:()=>{
                if (!validSelection()) return;
                this.data.resume=!this.data.resume;
                this.save(true);
            }});
        return items;
    }
}
module.exports={PlaybackPlaces};

