'use strict';
const path = require('node:path');
const {promisify} = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const {extensions,TYPES} = require('./file_media');
const {lists,streamItem,readList,exportList} = require('./player_sources');

function mediaInfo(engine) {
    if (!engine?.loaded) throw Error('Start native playback in LOCAL first.');
    const {engine:s,output}=engine.statistics();
    const parts = [];
    if (s['file-format']) parts.push('Container  ·  '+s['file-format']);
    if (s['video-format']) parts.push('Video  ·  '+s['video-format']);
    if (s.width && s.height) parts.push(s.width+' × '+s.height+'  ·  '+output);
    const fps=s['container-fps']||s['estimated-vf-fps'];
    if (fps>0) parts.push(fps.toFixed(2)+' fps');
    if (s['audio-codec-name']) parts.push('Audio  ·  '+s['audio-codec-name']);
    if (s['audio-params/samplerate']) parts.push(s['audio-params/samplerate']+' Hz');
    if (s['audio-params/channel-count']) parts.push('Channels  ·  '+s['audio-params/channel-count']);
    if (s['video-format'] && Number.isFinite(s['frame-drop-count'])) parts.push('Dropped frames  ·  '+s['frame-drop-count']);
    return parts.join('\n') || 'No track information available.';
}

function sourceMenu({dialog,clipboard,owner,queue,openList,openStream,engine}) {
    const run = fn => () => fn().catch(error=>dialog.showMessageBox(owner(),{
        type:'error',message:'PLAYER',detail:error.code==='EEXIST' ?
            'Choose a new name. The existing file was left unchanged.' : error.message
    }));
    async function confirm(message,detail,action) {
        const {response}=await dialog.showMessageBox(owner(),{message,detail,buttons:['Cancel',action],cancelId:0,defaultId:0});
        return response===1;
    }
    const filters = [{name:'UTF-8 playlists',extensions:lists}];
    async function load() {
        const choice = await dialog.showOpenDialog(owner(),{title:'Open Local Playlist',properties:['openFile'],filters});
        if (choice.canceled) return;
        const paths = await readList(choice.filePaths[0]);
        if (await confirm('Replace the queue and play?',paths.length+' local entries. Only open playlists you trust. Duplicate paths play once.','Open'))
            await openList(paths);
    }
    async function save() {
        const choice = await dialog.showSaveDialog(owner(),{title:'Save Local Queue As',defaultPath:'Queue.m3u8',
            message:'Choose a new filename. The playlist includes absolute file paths.',filters});
        if (!choice.canceled) await exportList(choice.filePath,queue());
    }
    async function network() {
        const item=streamItem(clipboard.readText().trim());
        if (await confirm('Open stream from '+item.title+'?', 'Use the HTTP or HTTPS address copied to the clipboard. Your local queue will be kept.', 'Play'))
            await openStream(item);
    }
    async function change(ext) {
        const bundle=path.resolve(process.resourcesPath,'../..');
        if (bundle!=='/Applications/TONFELD.app') throw Error('Default file types can only be changed from TONFELD installed in Applications.');
        const helper=path.join(process.resourcesPath,'native/tonfeld-default-player');
        const invoke=async mode=>execFile(helper,[mode,bundle,ext],{timeout:60000}).catch(()=>{
            throw Error('macOS could not apply this file type. Use Finder → Get Info → Open with → Change All.');
        });
        const current=(await invoke('check')).stdout.trim();
        if (current===bundle) return dialog.showMessageBox(owner(),{message:'TONFELD is already the default for .'+ext});
        if (await confirm('Use TONFELD for .'+ext+' files?', 'Current app: '+(path.basename(current)||'Unknown')+'. This affects all files sharing this macOS type.', 'Change Default'))
            await invoke('set');
    }
    return [
        {label:'Open Network Stream from Clipboard…',accelerator:'CommandOrControl+Shift+O',click:run(network)},
        {label:'Open Playlist…',click:run(load)},
        {label:'Save Queue As…',click:run(save)},
        {label:'Media Information…',accelerator:'CommandOrControl+I',click:run(async()=>dialog.showMessageBox(owner(),{
            message:'Media Information',detail:mediaInfo(engine())
        }))},
        {label:'Default Player',submenu:['audio','video'].map(kind=>({
            label:kind==='audio'?'Audio':'Video & GIF',
            submenu:extensions.filter(ext=>TYPES[ext][0]===kind).sort().map(ext=>({label:ext.toUpperCase()+'…',click:run(()=>change(ext))}))
        }))}
    ];
}
module.exports={sourceMenu,mediaInfo};
