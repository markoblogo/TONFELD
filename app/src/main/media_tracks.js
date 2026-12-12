// Track choices belong to one open file. Never pass paths or subtitle data to the page.
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const clean = value => String(value || '').replace(/[\p{Cc}\p{Cf}&]/gu,' ').trim().slice(0,64);

async function readSubtitle(file) {
    const ext = path.extname(file).toLowerCase();
    if (!['.srt','.vtt'].includes(ext)) throw Error('format');
    const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const stat = await handle.stat();
        if (!stat.isFile() || !stat.size || stat.size > 2097152) throw Error('size');
        const bytes = Buffer.alloc(stat.size + 1);
        let offset = 0;
        while (offset < bytes.length) {
            const {bytesRead} = await handle.read(bytes, offset, bytes.length-offset);
            if (!bytesRead) break;
            offset += bytesRead;
        }
        if (offset !== stat.size) throw Error('changed');
        const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,offset)).replace(/\r\n?/g,'\n').trimEnd();
        if (text.includes('\0') || !(ext === '.vtt' ? /^WEBVTT(?:[ \t].*)?\n/ : /^(?:\d+\s*\n)?\d+:\d\d:\d\d[,.]\d+/).test(text)
            || !/^(?:\d+:)?\d\d:\d\d[.,]\d{3}\s+-->\s+(?:\d+:)?\d\d:\d\d[.,]\d{3}/m.test(text)) throw Error('format');
        return {text, label:clean(path.basename(file))};
    } finally { await handle.close(); }
}

class TrackSession {
    constructor() {
        this.external = new Map();
        this.choices = new Map();
    }
    change(player, key, value) {
        if (key === 'aid' || key === 'sid') {
            const type = key === 'aid' ? 'audio' : 'sub';
            if (!Number.isInteger(value) || (value !== 0 && !player.tracks().rows.some(t=>t.type===type && Number(t.id)===value))) throw Error('track');
        } else if (!['sub-delay','audio-delay'].includes(key) || !Number.isFinite(value) || Math.abs(value)>30) throw Error('delay');
        player.changeTrack(key,value);
        this.choices.set(key,value);
    }
    add(player, entry) {
        for (const [id,old] of this.external) {
            if (old.text === entry.text) return this.change(player,'sid',id);
        }
        if (this.external.size >= 8) throw Error('limit');
        player.changeTrack('subtitle',entry.text);
        const row = player.tracks().rows.find(t=>t.type==='sub' && t.external==='yes' && t.selected==='yes');
        if (!row) throw Error('load');
        this.external.set(Number(row.id),entry);
        this.choices.set('sid',Number(row.id));
    }
    restore(player) {
        for (const entry of this.external.values()) player.changeTrack('subtitle',entry.text);
        for (const [key,value] of this.choices) this.change(player,key,value);
    }
    menu(player, video, run, open) {
        const data = player.tracks(), items = [];
        for (const type of video ? ['audio','sub'] : ['audio']) {
            const audio = type === 'audio', key = audio ? 'aid' : 'sid';
            const rows = data.rows.filter(t=>t.type===type);
            if (!rows.length && audio) continue;
            const label = audio ? 'Audio' : 'Subtitles';
            const selected = rows.find(t=>t.selected==='yes');
            const choice = (title,id) => ({label:title,type:'radio',checked:(Number(selected?.id)||0)===id,
                click:()=>run(()=>this.change(player,key,id))});
            const submenu = [];
            if (video && rows.length) submenu.push(choice('Off',0));
            for (const t of rows) {
                const title = this.external.get(Number(t.id))?.label || clean(t.title);
                const name = [clean(t.lang).toUpperCase(),title,clean(t.codec),t.forced==='yes'?'Forced':''].filter(Boolean).join(' · ');
                submenu.push(choice(t.id+'  '+(name || label),Number(t.id)));
            }
            if (!audio) submenu.push({label:'Open SRT or WebVTT…',click:open});
            if (rows.length) {
                const property = type+'-delay', ms = Math.round(data[property]*1000);
                const adjust = (title,n) => ({label:title,enabled:Math.abs(n)<=30000,
                    click:()=>run(()=>this.change(player,property,n/1000))});
                submenu.push({type:'separator'},{label:'Sync  '+(ms>0?'+':'')+ms+' ms',submenu:[
                    adjust('Earlier  −500 ms',ms-500),adjust('Earlier  −50 ms',ms-50),
                    adjust('Reset',0),adjust('Later  +50 ms',ms+50),adjust('Later  +500 ms',ms+500)
                ]});
            }
            items.push({label,submenu});
        }
        return items;
    }
}
module.exports = {TrackSession,readSubtitle};

