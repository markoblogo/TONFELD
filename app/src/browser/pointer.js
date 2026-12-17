'use strict';
const path=require('node:path');
const {spawn}=require('node:child_process');
const readline=require('node:readline');

function follow(source,job,recorder){
    let stopped=false,failed=false;
    const publish=point=>{
        if(stopped||recorder.isDestroyed()||job.phase==='paused')return;
        if(point&&(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite)))return;
        recorder.executeJavaScript('window.pointer('+JSON.stringify(point)+')').catch(()=>{failed=true;});
    };
    let close;
    if(job.surface){
        const id=job.macSource.id.split(':')[1];
        if(!/^\d+$/.test(id))throw Error('POINTER_UNAVAILABLE');
        const binary=require('electron').app.isPackaged?path.join(process.resourcesPath,'native/tonfeld-pointer'):path.resolve(__dirname,'../../native/bin/tonfeld-pointer');
        const child=spawn(binary,[job.surface,id],{stdio:['ignore','pipe','ignore']});
        child.on('error',()=>{failed=true;});
        child.on('exit',()=>{if(!stopped)failed=true;});
        const lines=readline.createInterface({input:child.stdout});
        lines.on('line',line=>{try{publish(JSON.parse(line));}catch{failed=true;}});
        close=()=>{lines.close();child.kill();};
    }else{
        const mouse=(_,m)=>{
            if(m.type==='mouseLeave')return publish(null);
            const {width,height}=job.view.getBounds();
            publish([m.x/width,m.y/height,Number(m.type==='mouseDown')]);
        };
        source.on('before-mouse-event',mouse);
        close=()=>source.removeListener('before-mouse-event',mouse);
    }
    return {publish,stop(){stopped=true;close();},check(){if(failed)throw Error('POINTER_UNAVAILABLE');}};
}
module.exports={follow};
