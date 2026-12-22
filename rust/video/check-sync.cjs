// Run from a staged preview with the documented one-second 29.97 fps flash.mov.
const assert=require('node:assert/strict');
const path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const tool=name=>path.resolve('bin',name);
const edit=require(path.resolve('Sources/src/studio-prototype/video_session.cjs'))
    .session(()=>path.resolve('flash.mov'),tool);
async function decode(data,args){
    const job=exec(tool('ffmpeg'),['-v','error','-i','pipe:0',...args,'pipe:1'],{encoding:'buffer',timeout:5000});
    job.child.stdin.end(data);
    return (await job).stdout;
}
(async()=>{
    const s=await edit({op:'append'}),asset=s.plan.clips[0].asset;
    await edit({op:'proxy',asset});
    const o=await edit({op:'overview',asset});
    assert.equal(o.thumb.length,120*68*4*10);
    assert.ok(o.thumb[5*120*68*4]>200);
    assert.ok(Math.max(...o.peaks)>.6);
    await edit({op:'split',id:1,at:15});
    await edit({op:'move',id:2,at:18});
    for(const proxy of [true,false]){
        const {data}=await edit({op:'play',at:0,proxy});
        const pic=await decode(data,['-vf','scale=1:1','-pix_fmt','gray','-f','rawvideo']);
        const pcm=await decode(data,['-ac','1','-ar','48000','-f','s16le']);
        const flash=pic.findIndex(x=>x>200);
        let hit=0;
        while(hit<pcm.length/2&&Math.abs(pcm.readInt16LE(hit*2))<=5000)hit++;
        console.log({proxy,flash,hit,frames:pic.length,samples:pcm.length/2});
        assert.equal(pic.length,33);
        assert.equal(flash,18);
        assert.ok(Math.abs(hit-28829)<=8);
        assert.equal(pcm.length/2,52853);
    }
})().finally(edit.close);
