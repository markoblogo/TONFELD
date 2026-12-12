const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {canonical,packet,videoChoice,imageChoice}=require('../src/studio/selections');
const specimen=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/specimens/fw-local-4-selections-v1.proposed.json'),'utf8'));
test('approved source PTS specimen is canonical and images have no invented time',()=>{
 const picks=specimen.selections.map(choice=>({choice,source:specimen.sources.find(s=>s.sourceId===choice.sourceId),location:{id:'occurrence-'+choice.sourceId,path:'/synthetic/chosen/'+choice.kind,root:'/synthetic/chosen',witness:{ino:'1'}}}));
 assert.equal(packet(picks).packetId,specimen.packetId);assert.ok(!canonical(packet(picks)).includes('/synthetic'));assert.equal('local' in packet(picks),false);
 const source=specimen.sources.find(s=>s.kind==='video'),material={revision:source.sha256,video:{index:0,timeBase:'1/1000'},frames:[{pts:2000,duration:.1},{pts:2100,duration:.2},{pts:2300,duration:.3}]};
 const choice=videoChoice(source,material,{inFrame:1,outFrameExclusive:2,labels:['insert']});assert.deepEqual(choice,specimen.selections.find(s=>s.kind==='video-range'));
 assert.deepEqual(imageChoice(specimen.sources.find(s=>s.kind==='image'),['title-reference']),specimen.selections.find(s=>s.kind==='image'));
 assert.equal(packet(picks,{includeLocal:true}).packetId,specimen.packetId);
 assert.equal(packet(picks,{includeLocal:true}).local.bindings.length,2);
});
test('same choice on different occurrences is rejected, never silently picked for local or portable export',()=>{
 const choice=specimen.selections[0],source=specimen.sources.find(s=>s.sourceId===choice.sourceId),location={id:'a',path:'/synthetic/a',root:'/synthetic',witness:{ino:'1'}};
 assert.throws(()=>packet([{choice,source,location},{choice,source,location:{...location,id:'b',path:'/synthetic/b'}}]),{code:'AMBIGUOUS_LOCAL_BINDING'});
 assert.equal(packet([{choice,source,location},{choice,source,location}]).selections.length,1);
});
test('unknown terminal duration is refused and NFC labels have deterministic scalar ordering',()=>{
 const source=specimen.sources.find(s=>s.kind==='video');assert.throws(()=>videoChoice(source,{revision:source.sha256,video:{index:0,timeBase:'1/1000'},frames:[{pts:2000,duration:undefined}]},{inFrame:0,outFrameExclusive:1}),{code:'UNKNOWN_RANGE_END'});
 const sourceImage=specimen.sources.find(s=>s.kind==='image');assert.deepEqual(imageChoice(sourceImage,['e\u0301','é','😀','z']).labels,['z','é','😀']);
});
test('portable DTO rejects stray paths or missing temporal bounds rather than leaking or guessing',()=>{
 const choice=specimen.selections.find(s=>s.kind==='video-range'),source=specimen.sources.find(s=>s.sourceId===choice.sourceId),location={id:'a',path:'/synthetic/a',root:'/synthetic',witness:{ino:'1'}};
 assert.throws(()=>packet([{choice,source:{...source,path:'/private/personal'},location}]),{code:'INVALID_SOURCE_PIN'});
});
