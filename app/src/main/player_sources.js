'use strict';
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const {fileURLToPath} = require('node:url');
const {randomBytes} = require('node:crypto');
const {extensions} = require('./file_media');
const lists = ['m3u','m3u8','pls'];
const ext = file => path.extname(file).slice(1).toLowerCase();
const maximum = 1024 * 1024;

function streamItem(input) {
    if (typeof input !== 'string' || input.length > 4096 ||
        !/^https?:\/\//i.test(input) || /[\s\x00-\x1f\\]/.test(input))
        throw Error('Copy a direct HTTP or HTTPS media URL first.');
    const url = new URL(input);
    if (url.username || url.password) throw Error('Use an address without embedded credentials.');
    const row = {id:'stream-'+randomBytes(16).toString('hex'),title:url.host,
        artist:'Network stream',kind:'video',available:true};
    // Keep signed addresses out of catalog snapshots, recent files and IPC.
    Object.defineProperty(row,'stream',{value:url.href});
    return row;
}

function parseList(file, text) {
    if (!lists.includes(ext(file)) || /[\0]/.test(text)) throw Error('Invalid playlist.');
    const lines = text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean);
    let entries;
    if (ext(file)==='pls') {
        if (!/^\[playlist\]$/i.test(lines[0])) throw Error('Invalid PLS header.');
        const indexed = new Map();
        for (const line of lines.slice(1)) {
            const match = /^File(\d+)\s*=\s*(.+)$/i.exec(line);
            if (!match) continue;
            const key = Number(match[1]);
            if (!Number.isSafeInteger(key) || key<1 || indexed.has(key)) throw Error('Invalid PLS index.');
            indexed.set(key,match[2]);
        }
        entries = [...indexed].sort(([a],[b])=>a-b).map(([,value])=>value);
    } else {
        if (lines.some(s=>/^#EXT-X-/i.test(s))) throw Error('For HLS use Open Network Stream with a direct URL.');
        entries = lines.filter(s=>!s.startsWith('#'));
    }
    if (!entries.length || entries.length>128) throw Error('Choose a playlist of 1–128 local files.');
    return entries.map(value=>{
        if (/^file:/i.test(value)) value=fileURLToPath(value);
        if (/^[a-z][a-z0-9+.-]*:|^[/\\]{2}|[\r\n\0]/i.test(value) || !extensions.includes(ext(value)))
            throw Error('Only local media is allowed. Open streams separately.');
        return path.resolve(path.dirname(file),value);
    });
}

async function readList(file) {
    const handle = await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try {
        const stat = await handle.stat();
        if (!stat.isFile() || !stat.size || stat.size>maximum) throw Error('Choose a playlist up to 1 MiB.');
        const bytes = Buffer.alloc(stat.size);
        if ((await handle.read(bytes)).bytesRead!==stat.size) throw Error('Playlist changed.');
        return parseList(file,new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    } finally { await handle.close(); }
}

function serializeList(file, paths) {
    if (!lists.includes(ext(file)) || !paths.length || paths.length>128 ||
        paths.some(p=>!path.isAbsolute(p) || /[\r\n\0]/.test(p) || !extensions.includes(ext(p))))
        throw Error('Export 1–128 local media files to M3U, M3U8 or PLS.');
    const lines = ext(file)==='pls'
        ? ['[playlist]',...paths.map((p,i)=>'File'+(i+1)+'='+p),'NumberOfEntries='+paths.length,'Version=2']
        : ['#EXTM3U',...paths];
    return lines.join('\n')+'\n';
}
async function exportList(file,queue) {
    const byId = new Map(queue.catalog().map(item=>[item.id,item.filePath]));
    const paths = queue.queue.map(id=>byId.get(id));
    if (paths.some(p=>!p)) throw Error('Some queue items are unavailable.');
    await fs.writeFile(file,serializeList(file,paths),{flag:'wx',mode:0o600});
}
module.exports={lists,ext,streamItem,parseList,readList,serializeList,exportList};
