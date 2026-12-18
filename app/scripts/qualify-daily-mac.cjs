// Run from app with node scripts/qualify-daily-mac.cjs. No files are opened in the owner's app.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const run=(bin,args)=>execFileSync(bin,args,{encoding:'utf8',timeout:120000}).trim();
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'tonfeld-daily-')));
const bundle=process.env.TONFELD_QA_BUNDLE || '/Applications/TONFELD.app';
const plist=path.join(bundle,'Contents/Info.plist');
const info=key=>JSON.parse(run('/usr/bin/plutil',['-extract',key,'json','-o','-',plist]));
const fixtures={mp3:'libmp3lame',wav:'pcm_s16le',flac:'flac',m4a:'aac',aac:'aac',ogg:'vorbis',opus:'libopus',aiff:'pcm_s16be',aif:'pcm_s16be',
    mp4:'libx264',m4v:'libx264',mov:'libx264',mkv:'libx264',webm:'libvpx-vp9',avi:'mpeg4',ts:'libx264',mts:'libx264',m2ts:'libx264',gif:'gif',
    wma:'wmav2',mka:'flac',ac3:'ac3',mpg:'mpeg2video',mpeg:'mpeg2video',flv:'flv',wmv:'wmv2',ogv:'libvpx','3gp':'libx264',vob:'mpeg2video'};
const extensions=Object.keys(fixtures);
const group=info('CFBundleDocumentTypes').find(x=>x.CFBundleTypeName==='TONFELD media');
assert.equal(group.CFBundleTypeRole,'Viewer');
assert.equal(group.LSHandlerRank,'Alternate');
for(const a of [group.CFBundleTypeExtensions,require('../src/main/file_media').extensions])
    assert.deepEqual([...a].sort(),[...extensions].sort());
console.log(root);
const files=extensions.map(ext=>{
    const f=path.join(root,'Проба 01.'+ext);
    const video=require('../src/main/file_media').TYPES[ext][0]==='video';
    const fmt={mts:'mpegts',m2ts:'mpegts',ts:'mpegts',m4v:'mp4',aif:'aiff'}[ext];
    run(path.join(bundle,'Contents/Resources/media/bin/ffmpeg'),['-nostdin','-v','error','-f','lavfi','-i',
        video?'testsrc2=size=160x90:rate=25:duration=2':'anoisesrc=duration=2:sample_rate=48000:amplitude=0.005',
        video?'-c:v':'-c:a',fixtures[ext],...(ext==='ogg'?['-ac','2','-strict','experimental']:[]),
        ...(fmt?['-f',fmt]:[]),f]);
    return f;
});
const swift=path.join(root,'handlers');
run('/usr/bin/swiftc',[path.join(__dirname,'mac-handlers.swift'),'-o',swift]);
const query=()=>JSON.parse(run(swift,[bundle,...files]));
const report={schema:'tonfeld-daily-mac/1',version:run('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw','-o','-',plist]),mac:run('/usr/bin/sw_vers',['-productVersion']),
    arch:process.arch,rows:query().map((row,i)=>({...row,codec:fixtures[row.ext],file:path.basename(files[i])}))};
const out=path.join(root,'report.json');
fs.writeFileSync(out,JSON.stringify(report,null,2));
execFileSync(process.env.TONFELD_QA_ELECTRON || require('electron'),[path.join(__dirname,'daily-decode.cjs'),root,bundle,'--user-data-dir='+path.join(root,'profile')],{timeout:240000,stdio:'inherit'});
const result=JSON.parse(fs.readFileSync(out));
const after=query();
result.handlersStable=after.every((r,i)=>['ext','offered','default','defaultKnown','uti'].every(k=>r[k]===report.rows[i][k]));
fs.writeFileSync(out,JSON.stringify(result,null,2));
console.table(result.rows.map(({ext,uti,offered,playback,library,htmlAudio})=>({ext,uti,offered,playback,library,htmlAudio})));
if(!result.handlersStable||result.rows.some(r=>!r.offered||r.playback!=='PASS'))process.exitCode=1;
