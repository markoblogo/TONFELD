const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { saveSettingsFile } = require('../main/settings_file');

const limit = 8 * 1024 * 1024;
const hash = data => createHash('sha256').update(data).digest('hex');
const identity = stat => [stat.dev, stat.ino, stat.birthtimeNs].join('/');
const stamp = stat => [identity(stat), stat.size, stat.mtimeNs, stat.ctimeNs].join('/');
const defaults = { font: 0, size: 20, wpm: 350, mode: 0 };
function settings(value = {}) {
    const valid = (key, min, max) => Number.isInteger(value[key]) && value[key] >= min && value[key] <= max ? value[key] : defaults[key];
    return { font: valid('font',0,2), size: valid('size',14,34), wpm: valid('wpm',100,1000), mode: valid('mode',0,2) };
}

class Shelf {
    constructor(file) {
        this.file = file;
        this.state = { books: {}, prefs: defaults };
        if (fs.existsSync(file)) {
            const data = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (!data.books || typeof data.books !== 'object' || Array.isArray(data.books)) throw Error('Invalid reader state');
            this.state = { ...data, prefs: settings(data.prefs || {}) };
        }
        this.entries = new Map();
    }
    async list(folder) {
        const root = folder ? await fs.promises.realpath(folder) : this.state.root;
        if (!root) return { files: [], prefs: this.state.prefs };
        const st = await fs.promises.lstat(root,{bigint:true});
        const id = identity(st);
        if (!st.isDirectory() || (!folder && id !== this.state.id)) throw Error('Folder unavailable. Choose it again.');
        const files = (await fs.promises.readdir(root,{withFileTypes:true}))
            .filter(f=>f.isFile() && !f.name.startsWith('.') && /\.(txt|md|markdown)$/i.test(f.name))
            .map(f=>f.name).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
        if (folder) {
            if (id !== this.state.id) delete this.state.last;
            Object.assign(this.state,{root,id});
            this.flush();
        }
        this.current = null;
        this.entries = new Map(files.map(name=>[hash(id+'\0'+name),name]));
        return { label:path.basename(root), prefs:this.state.prefs, last:this.state.last,
            files:Array.from(this.entries,([key,name])=>({key,name})) };
    }
    async read(key) {
        const name = this.entries.get(key);
        if (!name) throw Error('Choose a listed file.');
        const {root,id} = this.state;
        const check = async () => {
            const dir = await fs.promises.lstat(root,{bigint:true});
            if (!dir.isDirectory() || identity(dir)!==id || await fs.promises.realpath(root)!==root) throw Error('Folder changed. Choose it again.');
        };
        await check();
        const file = path.join(root,name);
        const handle = await fs.promises.open(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
        try {
            const st = await handle.stat({bigint:true});
            if (!st.isFile() || st.size>limit) throw Error('Choose a text file up to 8 MiB.');
            const bytes = Buffer.alloc(Number(st.size));
            let n=0;
            while (n<bytes.length) {
                const {bytesRead}=await handle.read(bytes,n,bytes.length-n,n);
                if (!bytesRead) throw Error('File changed. Reopen it.');
                n+=bytesRead;
            }
            await check();
            if (stamp(st)!==stamp(await fs.promises.lstat(file,{bigint:true}))) throw Error('File changed. Reopen it.');
            let text,encoding='UTF-8';
            try { text=new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
            catch {
                text=new TextDecoder('windows-1251').decode(bytes);
                if (!/[А-Яа-яЁёІіЇїЄєҐґ]{3}/u.test(text)) throw Error('Save this file as UTF-8.');
                encoding='Windows-1251';
            }
            if (!text.trim() || /[\x00-\x08\x0e-\x1f]/.test(text)) throw Error('Choose a non-empty text file.');
            const version=hash(bytes), old=this.state.books[key];
            this.current={key,version,length:text.length};
            this.state.last=key;
            return {key,version,text,encoding,changed:!!old && version!==old.version,
                position:old?.version===version ? old.position : 0,
                mark:old?.version===version ? old.mark : null};
        } finally { await handle.close(); }
    }
    save(data) {
        const current=this.current;
        if (!current || data.key!==current.key || data.version!==current.version) return;
        const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<current.length;
        if (!valid(data.position) || !(data.mark===null || valid(data.mark))) return;
        this.state.books[current.key]={version:current.version,position:data.position,mark:data.mark};
        this.state.prefs=settings(data);
        this.dirty=true;
    }
    flush() {
        saveSettingsFile(this.file,this.state);
        this.dirty=false;
    }
}
module.exports={Shelf};
