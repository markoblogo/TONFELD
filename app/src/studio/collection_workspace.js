const fs=require('node:fs/promises'),path=require('node:path');
const {StudioSession,digest,failure}=require('../studio-prototype/session');
const {inspectMedia,probe}=require('../studio-prototype/media');
const {scan,groups,validateLocation,metadata}=require('./collection');
const {canonical,labels,videoChoice,imageChoice,packet}=require('./selections');
const {atomic}=require('./store');
module.exports={
 collectionState(){
  const c=this.store.data.collection;if(!c)return this.collectionScanController?{scanning:true,folderName:'Checking folder',groups:[],skipped:0,preview:null,draft:null,selections:[],lastExport:null,error:null}:null;
  const pin=this.record.collectionLocation,preview=this.record.id===c.sessionId&&pin&&c.entries.some(e=>e.id===pin.id)&&(pin.kind==='image'?!this.record.source&&!this.engine.material:this.record.source?.file===pin.path&&this.material?.revision===pin.sha256)?{locationId:pin.id,sourceId:pin.sourceId,name:pin.name,kind:pin.kind,width:pin.width,height:pin.height,error:this.engine.sourceError||null}:null;
  return {scanning:!!this.collectionScanController,folderName:path.basename(c.root),groups:groups(c),skipped:c.skipped.length,preview,draft:c.draft||null,selections:c.selections.map(p=>({id:p.choice.selectionId,kind:p.choice.kind,name:p.location.name,labels:p.choice.labels,time:p.choice.time||null})),lastExport:c.lastExport?{packetId:c.lastExport.packetId,sha256:c.lastExport.sha256,includeLocal:c.lastExport.includeLocal}:null,error:this.collectionError||null};
 },
 collectionCommit(change){const data=structuredClone(this.store.data);change(data.collection,data);data.generation++;this.store.save(data);this.collectionError=null;},
 async chooseCollection(folder,expectedRevision=this.revision){
  this.check(expectedRevision);return this.exclusive(async()=>{this.collectionScanController=new AbortController();try{const next=await scan(folder,{flat:this.options.flatCollection,probe:this.options.collectionProbe||probe,signal:this.collectionScanController.signal});this.collectionCommit((old,data)=>{data.collection={...next,labels:old?.labels||{},selections:old?.selections||[],sessionId:old?.sessionId||null,lastExport:old?.lastExport||null,draft:null};});}catch(error){if(error.code==='ABORT_ERR')throw failure('CANCELLED');throw error;}finally{this.collectionScanController=null;}}).then(()=>this.state());
 },
 cancelCollectionScan(){this.collectionScanController?.abort();return true;},
 queryCollection(filter){if(!this.store.data.collection)throw failure('COLLECTION_REQUIRED');return groups(this.store.data.collection,filter);},
 setCollectionLabels({sourceId,labels:input,expectedRevision}){this.check(expectedRevision);if(!this.store.data.collection?.entries.some(e=>e.sourceId===sourceId))throw failure('UNKNOWN_SOURCE');const tag=labels(input);this.collectionCommit(c=>{c.labels[sourceId]=tag;});return this.state();},
 async collectionPhoto(pin){
  await validateLocation(pin);if(!(pin.width>0&&pin.height>0)||pin.width>16384||pin.height>16384||pin.width*pin.height>67108864)throw failure('UNSUPPORTED_IMAGE_GEOMETRY');
  const source={material:{id:pin.id.slice(7),revision:pin.sha256,file:pin.path,name:pin.name,mime:pin.mime,image:{width:pin.width,height:pin.height}},validateSource:async()=>{await validateLocation(pin);source.material.signature=await this.engine.signature(pin.path);}};
  await source.validateSource();return source;
 },
 async restoreCollectionImage(pin){this.collectionImage=await this.collectionPhoto(pin);try{const result=await this.options.render({image:true,material:this.collectionImage.material});if(result.image!==true)throw failure('IMAGE_NOT_CONFIRMED');}catch(error){this.collectionImage=null;throw error;}},
 async openCollection({locationId,expectedRevision}){
  this.check(expectedRevision);const pin=structuredClone(this.store.data.collection?.entries.find(e=>e.id===locationId));if(!pin)throw failure('UNKNOWN_LOCATION');if(pin.status!=='available'||!pin.source)throw failure('UNSUPPORTED_MEDIA');
  return this.exclusive(async()=>{
   await validateLocation(pin);this.flushPreview();const previous=this.engine;let candidate;
   try{
    if(pin.kind==='image'){candidate=await this.collectionPhoto(pin);this.pendingMediaEngine=candidate;const result=await this.options.render({image:true,material:candidate.material});if(result.image!==true)throw failure('IMAGE_NOT_CONFIRMED');}
    else{candidate=new StudioSession({root:pin.root,output:path.join(this.directory,'exports'),inspectMedia:this.options.inspectMedia,render:this.options.render});candidate.allowedFile=pin.path;this.pendingMediaEngine=candidate;await candidate.open(pin.path);if(candidate.material.revision!==pin.sha256)throw failure('SOURCE_CHANGED');}
    await validateLocation(pin);
    this.collectionCommit((c,data)=>{
     let record=data.sessions.find(s=>s.id===c.sessionId);
     if(!record){if(data.sessions.length>=50)throw failure('SESSION_LIMIT');record=this.store.newSession('Collection preview',pin.root);data.sessions.push(record);c.sessionId=record.id;}
     data.activeId=record.id;record.root=pin.root;record.scope='file';record.collectionLocation=pin;record.range=null;record.job=null;record.binding=null;record.revision++;
     if(pin.kind==='video'){record.source={file:pin.path,revision:pin.sha256,summary:candidate.state().material};if(!record.versions.some(v=>v.revision===pin.sha256))record.versions.push({...record.source});record.versions=record.versions.slice(-100);record.position=candidate.position;}
     else{record.source=null;record.position=null;}
     c.draft={locationId:pin.id};
    });
    this.makeEngine();if(pin.kind==='image')this.collectionImage=candidate;else{this.engine=candidate;candidate.id=this.record.id;}
   }catch(error){this.engine=previous;this.collectionImage=null;this.collectionError=error.code||'PREVIEW_FAILED';await this.options.clear?.();throw error;}finally{this.pendingMediaEngine=null;}
  }).then(()=>this.state());
 },
 async markCollection({edge,expectedRevision}){
  this.check(expectedRevision);if(!['in','out'].includes(edge))throw failure('INVALID_EDGE');const pin=this.record.collectionLocation,c=this.store.data.collection;
  if(!pin||pin.kind!=='video'||this.collectionState()?.preview?.locationId!==pin.id||this.record.id!==c?.sessionId||c.draft?.locationId!==pin.id)throw failure('VIDEO_SELECTION_REQUIRED');
  return this.exclusive(async()=>{await validateLocation(pin);await this.engine.validateSource(true);if(this.engine.position?.mode!=='confirmed-still')throw failure('EXACT_FRAME_REQUIRED');const index=this.engine.position.frameIndex;this.collectionCommit(c=>{if(edge==='in'){c.draft.inFrame=index;if(c.draft.outFrameExclusive<=index)delete c.draft.outFrameExclusive;}else{if(c.draft.inFrame===undefined||index+1<=c.draft.inFrame)throw failure('INVALID_SELECTION_RANGE');c.draft.outFrameExclusive=index+1;}});}).then(()=>this.state());
 },
 async addCollectionChoice({expectedRevision}){
  this.check(expectedRevision);const c=this.store.data.collection,pin=this.record.collectionLocation;if(!pin||this.collectionState()?.preview?.locationId!==pin.id||this.record.id!==c?.sessionId||!c.entries.some(e=>e.id===pin.id))throw failure('COLLECTION_PREVIEW_REQUIRED');
  return this.exclusive(async()=>{await validateLocation(pin);let choice;
   if(pin.kind==='image'){if(!this.collectionImage)throw failure('IMAGE_NOT_CONFIRMED');choice=imageChoice(pin.source,c.labels[pin.sourceId]||[]);}
   else{await this.engine.validateSource(true);if(this.engine.position?.mode!=='confirmed-still'||c.draft?.locationId!==pin.id)throw failure('EXACT_FRAME_REQUIRED');choice=videoChoice(pin.source,this.material,{...c.draft,labels:c.labels[pin.sourceId]||[]});}
   const existing=c.selections.find(p=>p.choice.selectionId===choice.selectionId);if(existing&&existing.location.id!==pin.id)throw failure('AMBIGUOUS_LOCAL_BINDING','Remove the saved choice before choosing another occurrence.');
   if(existing&&canonical(existing.choice)===canonical(choice))return;if(!existing&&c.selections.length>=256)throw failure('SELECTION_LIMIT');
   this.collectionCommit(c=>{const pick={source:pin.source,choice,location:pin};const index=c.selections.findIndex(p=>p.choice.selectionId===choice.selectionId);if(index<0)c.selections.push(pick);else c.selections[index]=pick;});
  }).then(()=>this.state());
 },
 removeCollectionChoice({id,expectedRevision}){this.check(expectedRevision);if(!this.store.data.collection?.selections.some(p=>p.choice.selectionId===id))throw failure('UNKNOWN_SELECTION');this.collectionCommit(c=>{c.selections=c.selections.filter(p=>p.choice.selectionId!==id);});return this.state();},
 async validateCollectionPicks(picks){
  const cache=new Map();
  for(const pick of picks){await validateLocation(pick.location);const key=pick.location.id;
   if(!cache.has(key)){const info=metadata(await (this.options.collectionProbe||probe)(pick.location.path),pick.location.sha256,Number(pick.location.witness.size));if(canonical(info.source)!==canonical(pick.source))throw failure('SOURCE_CHANGED');
    cache.set(key,pick.source.kind==='video'?await (this.options.inspectMedia||inspectMedia)(pick.location.path):null);await validateLocation(pick.location);}
   const expected=pick.source.kind==='image'?imageChoice(pick.source,pick.choice.labels):videoChoice(pick.source,{...cache.get(key),revision:pick.source.sha256},{...pick.choice.frames,labels:pick.choice.labels});
   if(canonical(expected)!==canonical(pick.choice))throw failure('SELECTION_CHANGED');
  }
 },
 async exportCollection({selectionIds,includeLocal=false,expectedRevision}){
  this.check(expectedRevision);const c=this.store.data.collection;if(!c)throw failure('COLLECTION_REQUIRED');
  if(selectionIds!==undefined&&(!Array.isArray(selectionIds)||!selectionIds.length||new Set(selectionIds).size!==selectionIds.length||selectionIds.some(id=>!c.selections.some(p=>p.choice.selectionId===id))))throw failure('INVALID_SELECTIONS');
  const picks=c.selections.filter(p=>selectionIds===undefined||selectionIds.includes(p.choice.selectionId));
  return this.exclusive(async()=>{await this.validateCollectionPicks(picks);const value=packet(picks,{includeLocal}),text=canonical(value)+'\n';const root=path.join(await fs.realpath(this.directory),'exports');await fs.mkdir(root,{recursive:true,mode:0o700});if(await fs.realpath(root)!==path.resolve(root))throw failure('INVALID_OUTPUT');
   const file=path.join(root,'selections-'+value.packetId.slice(7)+(includeLocal?'.local':'')+'.json');let reused=false;
   try{const stat=await fs.lstat(file);if(!stat.isFile()||stat.size!==Buffer.byteLength(text)||await fs.readFile(file,'utf8')!==text)throw failure('OUTPUT_CHANGED');reused=true;}catch(error){if(error.code!=='ENOENT')throw error;}
   for(const p of picks)await validateLocation(p.location,{full:false});if(!reused)atomic(file,text);const sha256=await digest(file);
   this.collectionCommit(c=>{c.lastExport={packetId:value.packetId,sha256,includeLocal,file,selectionIds:picks.map(p=>p.choice.selectionId)};});return {packet:value,file,sha256,reused};
  });
 },
 async verifyCollectionExport(){const last=this.store.data.collection?.lastExport;if(!last)throw failure('NO_SELECTION_EXPORT');const picks=this.store.data.collection.selections.filter(p=>last.selectionIds.includes(p.choice.selectionId));if(picks.length!==last.selectionIds.length)throw failure('SELECTION_CHANGED');await this.validateCollectionPicks(picks);if(await digest(last.file)!==last.sha256)throw failure('OUTPUT_CHANGED');return last.file;},
 inspectCollection({expectedRevision}){this.check(expectedRevision);const pin=this.record.collectionLocation;if(!pin||pin.kind!=='video'||this.material?.revision!==pin.sha256)throw failure('VIDEO_SELECTION_REQUIRED');const d=this.store.data.collection.draft,frames=this.material.frames;let indices=[this.engine.position?.frameIndex];if(Number.isSafeInteger(d?.inFrame)&&Number.isSafeInteger(d?.outFrameExclusive))indices=[d.inFrame,Math.floor((d.inFrame+d.outFrameExclusive-1)/2),d.outFrameExclusive-1];const timesSec=[...new Set(indices)].map(i=>frames[i]?.time);return this.beginInspection({expectedRevision,expectedMaterialRevision:pin.sha256,timesSec});}
};
