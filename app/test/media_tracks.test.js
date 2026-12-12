const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {TrackSession,readSubtitle} = require('../src/main/media_tracks');
const mock = () => ({
    rows:[{type:'audio',id:'1',lang:'eng',selected:'yes'},{type:'sub',id:'1'}],
    calls:[],
    tracks(){return {rows:this.rows,'audio-delay':0,'sub-delay':0};},
    changeTrack(key,value){
        this.calls.push([key,value]);
        if (key==='subtitle') this.rows.push({type:'sub',id:'2',external:'yes',selected:'yes'});
    }
});
test('File scoped track choices reject wrong ids, unexpected keys and unbounded delays',()=>{
    const s = new TrackSession(), p = mock();
    for(const args of [['aid',2],['sid',-1],['sub-delay',NaN],['audio-delay',31],['command',0]]) {
        assert.throws(()=>s.change(p,...args));
    }
    assert.equal(p.calls.length,0);
    const audio = s.menu(p,false,fn=>fn(),()=>{});
    assert.equal(audio.length,1);
    assert.ok(!audio[0].submenu.some(item=>item.label==='Off'));
});
test('External duplicate reuses track and fallback restores Off after adding text',()=>{
    const s = new TrackSession(), p = mock();
    const entry = {label:'a.srt',text:'subtitle'};
    s.add(p,entry);
    s.add(p,entry);
    s.change(p,'sid',0);
    s.change(p,'audio-delay',-.05);
    assert.equal(p.rows.length,3);
    const next = mock();
    s.restore(next);
    assert.deepEqual(next.calls,[['subtitle','subtitle'],['sid',0],['audio-delay',-.05]]);
    assert.equal(new TrackSession().external.size,0);
});
test('Only bounded local UTF-8 subtitle files are read',async t=>{
    const dir=await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'tf-subs-'));
    t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    const file=dir+'/test.vtt';
    await fs.writeFile(file,'\ufeffWEBVTT\r\n\r\n00:01.000 --> 00:02.000\r\nКадр');
    assert.equal((await readSubtitle(file)).label,'test.vtt');
    await fs.symlink(file,dir+'/link.vtt');
    await assert.rejects(readSubtitle(dir+'/link.vtt'));
    for(const bad of ['WEBVTT\n\nNo cues',Buffer.from([255]),Buffer.alloc(2097153)]) {
        await fs.writeFile(file,bad);
        await assert.rejects(readSubtitle(file));
    }
});
