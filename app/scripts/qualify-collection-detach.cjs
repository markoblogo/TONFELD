// Own disposable APFS image only. Backend I/O proof; render is mocked, not GUI proof.
const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const {StudioWorkspace}=require('../src/studio/workspace');
const root=process.env.TONFELD_COLLECTION_QA,source=process.env.TONFELD_COLLECTION_FIXTURE;
assert.ok(root&&p.isAbsolute(root)&&root.startsWith('/private/tmp/tonfeld-fw-local4/'));
assert.ok(source&&source.startsWith('/private/tmp/tonfeld-fw-local4/')&&source.endsWith('.mp4'));
(async()=>{let mounted=false,w;const chosen=p.join(root,'chosen'),mount=p.join(chosen,'mounted'),image=p.join(root,'qa.dmg');
 try{await fs.mkdir(root,{recursive:true});assert.equal(await fs.stat(image).catch(()=>null),null,'fresh disposable image required');await fs.mkdir(mount,{recursive:true});
  execFileSync('/usr/bin/hdiutil',['create','-size','64m','-fs','APFS','-volname','TF-FW4-QA',image],{stdio:'pipe'});
  execFileSync('/usr/bin/hdiutil',['attach','-nobrowse','-mountpoint',mount,image],{stdio:'pipe'});mounted=true;
  await fs.copyFile(source,p.join(mount,'A.mp4'));await fs.copyFile(source,p.join(chosen,'copy.mp4'));
  w=await StudioWorkspace.load({directory:p.join(root,'profile'),render:async q=>({actualTime:q.frame.time})});
  await w.chooseCollection(chosen,w.revision);const group=w.queryCollection({type:'video'});assert.equal(group.length,1);assert.equal(group[0].totalCopies,2);
  const pin=w.store.data.collection.entries.find(e=>e.path===p.join(mount,'A.mp4'));assert.ok(pin);
  await w.openCollection({locationId:pin.id,expectedRevision:w.revision});await w.seek({frameIndex:1,expectedRevision:w.revision});
  for(const edge of ['in','out'])await w.markCollection({edge,expectedRevision:w.revision});await w.addCollectionChoice({expectedRevision:w.revision});
  const ready=await w.exportCollection({includeLocal:true,expectedRevision:w.revision}),before=await fs.readFile(ready.file);
  execFileSync('/usr/bin/hdiutil',['detach',mount],{stdio:'pipe'});mounted=false;
  await assert.rejects(w.exportCollection({expectedRevision:w.revision}),{code:'SOURCE_UNAVAILABLE'});
  await assert.rejects(w.openCollection({locationId:pin.id,expectedRevision:w.revision}),{code:'SOURCE_UNAVAILABLE'});
  assert.deepEqual(await fs.readFile(ready.file),before);assert.equal(w.store.data.collection.selections[0].location.id,pin.id);await fs.access(p.join(chosen,'copy.mp4'));
  await fs.writeFile(p.join(root,'report.json'),JSON.stringify({schema:'tonfeld-fw-local4-detach/1',result:'pass',scope:'real disposable APFS detach; real ffprobe frame index; mocked render',checks:{twoExactCopies:true,sourceOnOwnMountedImage:true,detachRefusesExportAndPreview:true,noDuplicateFallback:true,readyPacketUnchanged:true}},null,2));
  console.log('FW_LOCAL4_DETACH PASS');
 }finally{await w?.close();if(mounted)execFileSync('/usr/bin/hdiutil',['detach',mount],{stdio:'pipe'});}
})().catch(error=>{console.error(error);process.exitCode=1;});
