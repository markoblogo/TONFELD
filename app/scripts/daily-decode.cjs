const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const [root,bundle]=process.argv.slice(2);
const out=path.join(root,'report.json');
const report=JSON.parse(fs.readFileSync(out));
app.setActivationPolicy('prohibited');
app.setPath('userData',path.join(root,'profile'));
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-features','HardwareMediaKeyHandling,MediaSessionService');
async function nativeCheck(file,video,row){
    const fromApp=name=>require(path.join(process.env.TONFELD_QA_MAIN||path.join(bundle,'Contents/Resources/app.asar/src/main'),name));
    const {NativeMedia}=fromApp('native_media.js');
    const {signature}=fromApp('file_media.js');
    let state={},pixels=false;
    const player=new NativeMedia({visible:()=>true,view:()=>{},report:v=>{state=v;},send:frame=>{
        pixels ||= frame.rgba.some(v=>v>0);setImmediate(()=>player.acknowledge(frame));
    }});
    const wait=async condition=>{
        for(let i=0;i<200;i++){
            if(state.error)throw Error(state.error);
            if(condition())return;
            await new Promise(r=>setTimeout(r,40));
        }
        throw Error('timeout '+condition.toString());
    };
    try{
        player.load({filePath:file,signature:signature(fs.statSync(file))},{id:'daily',revision:1,volume:0,muted:true});
        await wait(()=>state.durationSec>0);
        row.duration=state.durationSec;
        player.command({revision:1,action:'play'});
        await wait(()=>state.positionSec>.12&&(!video||pixels));
        row.advance=true;
        player.command({revision:1,action:'pause'});await wait(()=>!state.playing);
        row.paused=true;
        row.seeks=[];
        for(const target of (row.targets||[1])){
            player.command({revision:1,action:'seek',positionSec:target});
            await wait(()=>Math.abs(state.positionSec-target)<.16);
            row.seeks.push({target,actual:state.positionSec});
        }
    }finally{row.lastPositionSec=state.positionSec;row.eof=!!player.atEnd;player.close();}
}
async function browserCheck(data,type){
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    if(type==='image/gif'){
        const d=new ImageDecoder({data:bytes,type,preferAnimation:true});
        await d.tracks.ready;
        for(const frameIndex of [0,1]){const frame=await d.decode({frameIndex});frame.image.close();}
        d.close();return true;
    }
    const a=new Audio();a.muted=true;
    const url=URL.createObjectURL(new Blob([bytes],{type}));
    try{
        a.src=url;
        await Promise.race([a.play(),new Promise((_,reject)=>setTimeout(()=>reject(Error('timeout')),4000))]);
        await new Promise(r=>setTimeout(r,350));
        return a.currentTime>0.1;
    }finally{a.pause();URL.revokeObjectURL(url);}
}
app.whenReady().then(async()=>{
    const w=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    const page=path.join(root,'blank.html');
    fs.writeFileSync(page,'<!doctype html><title>Media QA</title>');
    await w.loadFile(page);
    const {AUDIO_TYPES}=require(path.join(bundle,'Contents/Resources/app.asar/src/main/local_library.js'));
    report.electron=process.versions.electron;
    report.adapter=process.env.TONFELD_QA_MAIN?'candidate':'installed';
    for(const row of report.rows){
        const f=path.join(root,row.file),audio=Object.hasOwn({mp3:1,wav:1,flac:1,m4a:1,aac:1,ogg:1,opus:1,aif:1,aiff:1,wma:1,mka:1,ac3:1},row.ext);
        if(audio||row.ext==='gif'){
            row.library=Object.hasOwn(AUDIO_TYPES,'.'+row.ext);
            const mime=AUDIO_TYPES['.'+row.ext]||(audio?'audio/aiff':'image/gif');
            const args=JSON.stringify([fs.readFileSync(f).toString('base64'),mime]);
            const ok=await w.webContents.executeJavaScript('('+browserCheck.toString()+')(...'+args+')',true).catch(e=>{row.browserError=e.message;return false;});
            if(audio)row.htmlAudio=ok;else row.playback=ok?'PASS':'FAIL';
        }
        if(row.ext!=='gif'){
            try{await nativeCheck(f,!audio,row);row.playback='PASS';}
            catch(e){row.playback='FAIL';row.reason=e.message.slice(0,120);}
        }
        fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(row.ext,row.playback,row.reason||'');
    }
    w.destroy();app.quit();
}).catch(e=>{console.error(e);app.exit(1);});
