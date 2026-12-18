const path = require('node:path');
const {fileKey} = require('./local_playlists');

class MediaQueue {
    constructor(lists,library,files,publish) {
        Object.assign(this,{lists,library,files,publish});
        this.serial=Promise.resolve();
        this.offline = new Set();
        for (const player of [library,files.player]) {
            let last = -1;
            player.on('progress',report=>{
                if (report.error || !report.playing || !report.durationSec || last===report.revision) return;
                last=report.revision;
                const current=player.current, id=current?.key || current?.id;
                if (!id || id.length!==64 || lists.warning || lists.data.recent[0]===id) return;
                try {
                    const recent=[id,...lists.data.recent.filter(x=>x!==id)].slice(0,50);
                    lists.save({...lists.data,recent},[{...current,id,durationSec:report.durationSec}]);
                    publish();
                } catch { files.emit('notice','Recent files could not be saved.'); }
            });
        }
    }
    run(task) {
        const result=this.serial.then(task);
        this.serial=result.catch(()=>{});
        return result;
    }
    get queue() { return this.lists.data.queue ?? this.library.queueIds; }
    catalog(extra=[]) {
        const {files,labels}=this.lists.data;
        return [...this.library.library.tracks,...Object.entries(files).map(([id,f])=>({
            ...f,id,...labels[id],title:path.basename(f.filePath),available:!this.offline.has(id)
        })),...extra];
    }
    snapshot() {
        const {files}=this.lists.data;
        const current=this.files.active ? this.files.player.current?.key : this.library.current?.id;
        return {...this.lists.snapshot(),queue:this.queue,current,
            opened:Object.entries(files).map(([id,f])=>({id,durationSec:this.lists.data.labels[id]?.durationSec || 0,title:path.basename(f.filePath),
                kind:/\.gif$/i.test(f.filePath)?'gif':require('./file_media').TYPES[path.extname(f.filePath).slice(1).toLowerCase()]?.[0],
                artist:path.extname(f.filePath).slice(1).toUpperCase(),available:!this.offline.has(id)}))};
    }
    async prepare(paths) {
        return (await this.files.prepare(paths)).map(row=>({...row,id:fileKey(row.filePath,row.signature)}));
    }
    async resolve(ids,tracks,keep) {
        if (ids.length>128) throw Error('A mixed queue can contain up to 128 files.');
        const known=new Map(tracks.map(row=>[row.id,row]));
        const current=keep && this.files.active && this.files.player.current;
        const rows=[];
        for (const key of ids) {
            if (current && current.key===key) { rows.push(current); continue; }
            const item=known.get(key);
            if (!item || (!item.signature && item.available===false)) continue;
            try {
                const [row]=await this.files.prepare([item.filePath]);
                if (row.filePath!==item.filePath || (item.signature && item.signature!==row.signature))
                    throw Error('Changed');
                this.offline.delete(key);
                rows.push({...row,key,title:item.title,artist:item.artist});
            } catch { this.offline.add(key); }
        }
        return rows;
    }
    async install(ids,extra=[],start=null,beforePlay) {
        const tracks=this.catalog(extra);
        const rows=await this.resolve(ids,tracks,start===null);
        const selected=start===null ? null : start ? rows.find(r=>r.key===start) : rows[0];
        if (start!==null && !selected) {
            this.publish();
            throw Error('File unavailable or changed. Reconnect the drive or open the file again.');
        }
        if (beforePlay) await beforePlay();
        if (selected) {
            this.files.player.shuffle=this.files.active?this.files.player.shuffle:this.library.shuffle;
            this.files.player.repeat=this.files.active?this.files.player.repeat:this.library.repeat;
        }
        if (this.lists.warning) {
            if (!extra.length || !selected) throw Error(this.lists.warning);
            this.files.install(rows,selected);
            this.files.emit('notice',this.lists.warning);
            return;
        }
        this.lists.queue(ids,tracks);
        this.library.queueMode='custom';
        this.library.queueIds=[...ids];
        if (selected) {
            this.library.pause();
            this.files.player.volume=this.library.volume;
        }
        if (selected || this.files.active) this.files.install(rows,selected);
        if (rows.length!==ids.length) this.files.emit('notice','Unavailable or changed files skipped.');
        this.publish();
    }
    async open(paths,beforePlay,replace=false) {
        const fresh=await this.prepare(paths);
        const previous=!replace && this.library.queueMode==='custom' ? this.queue : [];
        const opened=new Set(fresh.map(row=>row.id));
        const ids=[...previous.filter(id=>!opened.has(id)),...opened];
        await this.install(ids,fresh,fresh[0].id,beforePlay);
    }
}
module.exports={MediaQueue};

