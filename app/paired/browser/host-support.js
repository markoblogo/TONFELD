'use strict';
const {app}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path');
function supervise(win,desktop){
    const watcher=spawn(path.join(path.dirname(process.execPath),'quit-watch'),[],{stdio:['pipe','pipe','ignore']});
    let armed=false;
    desktop.watchdog='starting';
    function failed(){
        desktop.watchdog='offline';
        if(!armed)desktop.notice='Quit watchdog unavailable';
    }
    watcher.stdout.once('data',data=>{
        if(data.toString().trim()==='READY')desktop.watchdog='ready';
        else failed();
    });
    watcher.stdout.unref?.();
    watcher.on('error',failed);
    watcher.once('exit',failed);
    watcher.stdin.on('error',failed);
    watcher.unref();
    watcher.stdin.unref?.();
    const metrics=[];
    function sample(){
        const stats=app.getAppMetrics();
        const tabs=[...desktop.tabs.values()];
        const busy=desktop.extra.size||desktop.downloads.active.size||[...desktop.jobs.values()].some(j=>!j.finished);
        metrics.push({at:Date.now(),processes:stats.length,
            rssKiB:stats.reduce((n,x)=>n+(x.memory?.workingSetSize||0),0),
            cpu:stats.reduce((n,x)=>n+(x.cpu?.percentCPUUsage||0),0),
            tabs:tabs.length, busy:!!busy, watchdog:desktop.watchdog,
            hidden:tabs.filter(t=>!t.wc.isDestroyed()&&(!desktop.visible||desktop.covered||desktop.selected!==t.id)).length});
        if(metrics.length>12)metrics.shift();
    }
    const timer=setInterval(()=>{
        try{sample()}catch{}
        if(!desktop.downloads.active.size&&!desktop.downloads.pending.size)
            desktop.trim().catch(()=>{});
    },5000);
    timer.unref();
    const wc=win.webContents;
    let lastReload=0;
    wc.on('render-process-gone',()=>{
        if(desktop.stopping||win.isDestroyed())return;
        if(lastReload&&Date.now()-lastReload<30000){
            desktop.notice='Browser controls stopped. Restart Browser.';
            return;
        }
        lastReload=Date.now();
        desktop.covered=false;
        desktop.notice='Browser controls restored.';
        wc.reload();
    });
    return function arm(){
        clearInterval(timer);
        armed=true;
        if(!watcher.stdin.destroyed)watcher.stdin.end('Q');
        try {
            sample();
            require('node:fs').writeFileSync(path.join(app.getPath('userData'),'last-resources.json'),
                JSON.stringify(metrics),{mode:0o600});
        }catch{}
    };
}
module.exports={supervise};
