module.exports=async wc=>{
    const assert=require('node:assert/strict');
    const js=s=>wc.executeJavaScript(s,true);
    const run=s=>js('(()=>{const $=id=>document.getElementById(id);'+s+'})()');
    const click=id=>run("return $('"+id+"').onclick()");
    await new Promise(r=>setTimeout(r,350));
    const {dialog,shell}=require('electron');
    dialog.showOpenDialog=async o=>({filePaths:[process.cwd()+(o.properties.includes('openFile')?'/qa/Input/pattern.mov':'/qa')]});
    shell.showItemInFolder=file=>console.log('RESULT',file);
    await click('video-edit');
    if(!await run("return $('vlist').options.length")){
        await click('vi');
        await run("$('vtext').click();$('vbody').value='TONFELD';return $('vwrite').onclick()");
        await run("const s=$('vratio');s.value='9:16';return s.onchange({target:s})");
        assert.equal(await run("return $('vdraft').textContent"),'Autosaved');
        console.log('PASS draft');return;
    }
    await click('vopen');
    const s=await js("studio.command('video-edit',{op:'state'})");
    assert.equal(s.scene.ratio,'9:16');assert.equal(s.scene.cues[0].text,'TONFELD');
    await click('vsave');await click('vexport');
    console.log(await run("return $('vs').textContent"));
    assert.ok(await run("return $('vs').textContent.startsWith('Saved')"));
    console.log('PASS recovered export');
};
