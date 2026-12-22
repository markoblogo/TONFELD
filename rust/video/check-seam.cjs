module.exports=async wc=>{
    const assert=require('node:assert/strict');
    const js=s=>wc.executeJavaScript(s,true);
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    await wait(300);
    require('electron').dialog.showOpenDialog=async()=>({filePaths:[process.cwd()+'/seam.mov']});
    await js("document.getElementById('video-edit').onclick()");
    await js("document.getElementById('vi').onclick()");
    await js(`window.v=document.querySelector('#vscreen');window.events=[];
        for(const e of ['waiting','playing','ended','stalled','emptied'])v.addEventListener(e,()=>events.push([e,v.currentTime]));
        v.defaultPlaybackRate=2;document.getElementById('vplay').onclick()`);
    for(let i=0;i<34&&!await js("events.some(e=>e[0]==='ended')");i++)await wait(200);
    const events=await js('events');
    console.log(JSON.stringify(events));
    assert.equal(events.filter(([e])=>e==='playing').length,1);
    assert.ok(events.some(([e,t])=>e==='ended'&&t>=10.75));
    assert.ok(!events.some(([e,t])=>['waiting','stalled'].includes(e)&&t>0));
    console.log('PASS seam');
};
