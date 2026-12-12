const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {scan,groups,validateLocation}=require('../src/studio/collection');
const videoProbe=async()=>({streams:[{codec_type:'video',codec_name:'h264',index:0,time_base:'1/1000',width:320,height:180}],format:{format_name:'mov,mp4',duration:'1',start_time:'2.000000'}});
test('chosen synthetic tree groups exact duplicates; missing/replaced occurrence never follows another copy',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'tf-collection-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.writeFile(path.join(root,'one.mp4'),'synthetic bytes');await fs.copyFile(path.join(root,'one.mp4'),path.join(root,'two.mp4'));await fs.writeFile(path.join(root,'other.mp4'),'different bytes');await fs.symlink(path.join(root,'one.mp4'),path.join(root,'alias.mp4'));
 const list=await scan(root,{probe:videoProbe});assert.equal(list.entries.length,3);const dupe=groups(list).find(g=>g.locations.length===2);assert.ok(dupe);assert.equal(groups(list,{name:'two'}).length,1);assert.equal(groups(list,{minDurationSec:2}).length,0);
 const a=dupe.locations.find(x=>x.name==='one.mp4'),pin=list.entries.find(x=>x.id===a.id);await validateLocation(pin);await fs.rename(pin.path,pin.path+'.gone');await assert.rejects(validateLocation(pin),{code:'SOURCE_UNAVAILABLE'});await fs.copyFile(path.join(root,'two.mp4'),pin.path);await assert.rejects(validateLocation(pin),{code:'SOURCE_CHANGED'});assert.equal((await scan(root,{probe:videoProbe})).entries.find(e=>e.name==='one.mp4').sourceId,pin.sourceId);
});
test('nonzero container origin uses actual stream duration, not a fictional longer clip',async()=>{
 const {metadata}=require('../src/studio/collection');const data={streams:[{index:0,codec_type:'video',codec_name:'h264',width:320,height:180,time_base:'1/1000',duration_ts:700}],format:{format_name:'mov,mp4',start_time:'2.000000',duration:'2.700000'}};
 assert.equal(metadata(data,'a'.repeat(64),100).durationSec,.7);delete data.streams[0].duration_ts;assert.equal(metadata(data,'a'.repeat(64),100).durationSec,null);
});
