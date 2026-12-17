const test=require('node:test');
const assert=require('node:assert/strict');
const {control,settings,elapsed,scan,journal}=require('../src/browser/take');
test('MCP stays tab only and validates normalized masks and crop',()=>{
    for(const bad of [{sourceId:'screen:1'},{microphone:true},{systemAudio:true},{quality:'4k'},{crop:[0,0,0,1]},{masks:[[.9,0,.2,1]]},{countdown:11}])
        assert.throws(()=>settings(bad,false));
    assert.equal(settings({quality:'2160p30'},false).width,3840);
    assert.equal(settings({quality:'1080p60'},false).fps,60);
    assert.equal(settings({microphone:true},true).mic,true);
});
test('clock excludes pauses, validated markers and state transitions',()=>{
    const j={kind:'record',phase:'paused',pauseAt:5100,origin:100,pausedMs:700,markers:[],abort:new AbortController()};
    assert.equal(elapsed(j,10000),4300);
    assert.equal(control(j,'mark',' Cut ').ms,4300);
    assert.throws(()=>control(j,'mark','\n'));
    assert.throws(()=>control(j,'pauseRecord'));
    control(j,'resumeRecord');assert.throws(()=>control(j,'resumeRecord'));
    control(j,'stop');assert.throws(()=>control(j,'mark','late'));
});
test('unfinished takes exclude active writers and symlinks',async t=>{
    const fs=require('node:fs/promises'),p=require('node:path');
    const root=await fs.realpath(await fs.mkdtemp(p.join(require('node:os').tmpdir(),'tf-take-')));
    t.after(()=>fs.rm(root,{recursive:true,force:true}));
    const dir=await fs.mkdtemp(p.join(root,'.partial-')),job={id:require('node:crypto').randomUUID(),config:{mic:false},markers:[]};
    const part=p.join(dir,'capture.partial.webm');
    await fs.writeFile(part,'abc');await journal(dir,job);
    assert.equal((await scan(root)).length,0);
    await journal(dir,job,true);assert.equal((await scan(root)).length,1);
    await fs.unlink(part);await fs.symlink(p.join(dir,'pending.json'),part);
    assert.equal((await scan(root)).length,0);
});
test('fixed Full HD is opt-in for agent tabs only',()=>{
    const quality='1080p30-fixed';
    const c=settings({quality,videoDelayMs:70,masks:[[0,0,.1,.1]]},false);
    assert.deepEqual([c.fixed,c.width,c.height,c.fps,c.videoDelayMs],[true,1920,1080,30,70]);
    assert.throws(()=>settings({quality},true),/INVALID_QUALITY/);
    assert.throws(()=>settings({quality,microphone:true},false));
    assert.equal(settings({quality:'1080p30',fixed:true},false).fixed,undefined);
});
test('fixed output flags short containers while respecting manual stop',()=>{
    const {durationWarning}=require('../src/browser/take');
    assert.equal(durationWarning(4,4477,1.532),'SHORT_CAPTURE');
    assert.equal(durationWarning(4,4472,2.94),'SHORT_CAPTURE');
    assert.equal(durationWarning(4,4303,4.175,{tags:{DURATION:'00:00:04.010000000'}}),undefined);
    assert.equal(durationWarning(60,2000,1.96,{duration:'1.96'}),undefined);
    assert.equal(durationWarning(4,4250,4.232,{tags:{DURATION:'00:00:02.319000000'}},70),'SHORT_VIDEO');
    assert.equal(durationWarning(5,5000,null),'DURATION_UNKNOWN');
});
