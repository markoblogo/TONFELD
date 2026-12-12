// FW-LOCAL-4 portable identity. Local occurrences are deliberately outside packetId.
const {createHash}=require('node:crypto');
const {failure}=require('../studio-prototype/session');
const SCHEMA='tonfeld-selections/1';
function canonical(value){
 if(value===null||typeof value==='boolean')return JSON.stringify(value);
 if(typeof value==='string'){if(!value.isWellFormed())throw failure('INVALID_UNICODE');return JSON.stringify(value);}
 if(typeof value==='number'){if(!Number.isSafeInteger(value))throw failure('NON_INTEGER_IDENTITY');return String(Object.is(value,-0)?0:value);}
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 throw failure('INVALID_IDENTITY_VALUE');
}
const hash=value=>'sha256:'+createHash('sha256').update(canonical(value),'utf8').digest('hex');
function labels(input=[]){
 if(!Array.isArray(input)||input.length>32||input.some(s=>typeof s!=='string'||!s.trim()||s.length>80||/[\u0000-\u001f]/u.test(s)||!s.isWellFormed()))throw failure('INVALID_LABELS');
 return [...new Set(input.map(s=>s.trim().normalize('NFC')))].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)));
}
function keys(value,allowed){return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k));}
function sourceCheck(source){
 if(!keys(source,['sourceId','sha256','kind','bytes','video'])||!['image','video'].includes(source.kind)||!/^[a-f0-9]{64}$/.test(source.sha256)||source.sourceId!=='sha256:'+source.sha256||!Number.isSafeInteger(source.bytes)||source.bytes<1)throw failure('INVALID_SOURCE_PIN');
 if(source.kind==='image'&&'video'in source)throw failure('INVALID_SOURCE_PIN');
 if(source.kind==='video'){const v=source.video;if(!keys(v,['streamIndex','timeBase','timelineOrigin'])||!Number.isSafeInteger(v.streamIndex)||v.streamIndex<0||!/^\d+\/[1-9]\d*$/.test(v.timeBase)||v.timeBase.split('/').map(Number).some(n=>!Number.isSafeInteger(n)||n<=0))throw failure('INVALID_SOURCE_PIN');
  const o=v.timelineOrigin;if('timelineOrigin'in v&&(!keys(o,['unit','numerator','denominator'])||o.unit!=='seconds'||!Number.isSafeInteger(o.numerator)||!Number.isSafeInteger(o.denominator)||o.denominator<=0))throw failure('INVALID_SOURCE_PIN');
 }
 return source;
}
function finish(core,manualLabels){return {...core,labels:labels(manualLabels),selectionId:hash({schema:SCHEMA,...core})};}
function imageChoice(source,manualLabels=[]){sourceCheck(source);if(source.kind!=='image')throw failure('NOT_IMAGE');return finish({sourceId:source.sourceId,kind:'image'},manualLabels);}
function videoChoice(source,material,{inFrame,outFrameExclusive,labels:manualLabels=[]}){
 sourceCheck(source);
 if(source.kind!=='video'||material?.revision!==source.sha256||material.video?.index!==source.video.streamIndex||material.video.timeBase!==source.video.timeBase)throw failure('SOURCE_CHANGED');
 const frames=material.frames;
 if(!Array.isArray(frames)||!Number.isSafeInteger(inFrame)||!Number.isSafeInteger(outFrameExclusive)||inFrame<0||outFrameExclusive<=inFrame||outFrameExclusive>frames.length)throw failure('INVALID_SELECTION_RANGE');
 let out=frames[outFrameExclusive]?.pts;
 if(out===undefined){const last=frames.at(-1),[n,d]=source.video.timeBase.split('/').map(Number),ticks=last.duration*d/n,rounded=Math.round(ticks);if(!(rounded>0)||!Number.isSafeInteger(rounded)||Math.abs(ticks-rounded)>1e-6)throw failure('UNKNOWN_RANGE_END');out=last.pts+rounded;}
 const start=frames[inFrame].pts;if(!Number.isSafeInteger(start)||!Number.isSafeInteger(out)||out<=start)throw failure('INVALID_SELECTION_PTS');
 return finish({sourceId:source.sourceId,kind:'video-range',streamIndex:source.video.streamIndex,time:{unit:'source-pts',timeBase:source.video.timeBase,in:start,out,bounds:'[in,out)'},frames:{inFrame,outFrameExclusive}},manualLabels);
}
function packet(picks,{includeLocal=false}={}){
 if(!Array.isArray(picks)||!picks.length||picks.length>256||typeof includeLocal!=='boolean')throw failure('INVALID_SELECTIONS');
 const sources=new Map(),choices=new Map(),bindings=new Map();
 for(const pick of picks){
  const source=sourceCheck(pick.source),choice=pick.choice;
  if(!keys(choice,['sourceId','kind','labels','selectionId','time','frames','streamIndex'])||choice.sourceId!==source.sourceId)throw failure('INVALID_SELECTION');
  const {selectionId,labels:manualLabels,...core}=choice;
  if(selectionId!==hash({schema:SCHEMA,...core})||canonical(labels(manualLabels))!==canonical(manualLabels))throw failure('SELECTION_CHANGED');
  if(source.kind==='image'&&(core.kind!=='image'||'time'in core||'frames'in core||'streamIndex'in core))throw failure('IMAGE_HAS_TIME');
  if(source.kind==='video'&&(core.kind!=='video-range'||core.streamIndex!==source.video.streamIndex||core.time?.unit!=='source-pts'||core.time.timeBase!==source.video.timeBase||core.time.bounds!=='[in,out)'||!Number.isSafeInteger(core.time.in)||!Number.isSafeInteger(core.time.out)||core.time.out<=core.time.in||!keys(core.time,['unit','timeBase','in','out','bounds'])||!keys(core.frames,['inFrame','outFrameExclusive'])||!Number.isSafeInteger(core.frames.inFrame)||!Number.isSafeInteger(core.frames.outFrameExclusive)||core.frames.inFrame<0||core.frames.outFrameExclusive<=core.frames.inFrame))throw failure('INVALID_SELECTION_RANGE');
  if(sources.has(source.sourceId)&&canonical(sources.get(source.sourceId))!==canonical(source))throw failure('CONFLICTING_SOURCE');
  if(choices.has(selectionId)&&(bindings.get(selectionId).locationId!==pick.location?.id||canonical(choices.get(selectionId))!==canonical(choice)))throw failure('AMBIGUOUS_LOCAL_BINDING');
  if(!pick.location?.id||typeof pick.location.path!=='string'||!pick.location.path.startsWith('/')||typeof pick.location.root!=='string')throw failure('LOCAL_BINDING_REQUIRED');
  sources.set(source.sourceId,source);choices.set(selectionId,choice);
  bindings.set(selectionId,{selectionId,sourceId:source.sourceId,locationId:pick.location.id,path:pick.location.path,root:pick.location.root,witness:pick.location.witness});
 }
 const body={schema:SCHEMA,sources:[...sources.values()].sort((a,b)=>a.sourceId.localeCompare(b.sourceId)),selections:[...choices.values()].sort((a,b)=>a.selectionId.localeCompare(b.selectionId))};
 return {...body,packetId:hash(body),...(includeLocal?{local:{schema:'tonfeld-selections-local/1',bindings:[...bindings.values()].sort((a,b)=>a.selectionId.localeCompare(b.selectionId))}}:{})};
}
module.exports={SCHEMA,canonical,hash,labels,sourceCheck,videoChoice,imageChoice,packet};
