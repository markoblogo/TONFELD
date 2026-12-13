// A bounded, explicitly granted folder; metadata lives in the existing StudioStore.
const fs=require('node:fs/promises'),path=require('node:path');
const {digest,failure,inside}=require('../studio-prototype/session');
const {probe:defaultProbe}=require('../studio-prototype/media');
const {hash,labels,packet}=require('./selections');
const EXT=/\.(mp4|m4v|mov|mkv|webm|avi|gif|png|jpe?g)$/iu;
const MAX_FILES=512,MAX_DEPTH=8;
const witness=s=>({dev:String(s.dev),ino:String(s.ino),size:String(s.size),mtimeNs:String(s.mtimeNs)});
const same=(a,b)=>['dev','ino','size','mtimeNs'].every(k=>a?.[k]===b?.[k]);
function origin(value){
 if(typeof value!=='string'||! /^-?\d+(?:\.\d{1,9})?$/.test(value))return;
 const negative=value.startsWith('-'),text=value.replace(/^-/,'');let [whole,fraction='']=text.split('.'),denominator=10**fraction.length,numerator=(Number(whole)*denominator+Number(fraction))*(negative?-1:1);
 if(!Number.isSafeInteger(numerator))return;let a=Math.abs(numerator),b=denominator;while(b)[a,b]=[b,a%b];const gcd=a||1;return {unit:'seconds',numerator:numerator/gcd,denominator:denominator/gcd};
}
function metadata(data,sha256,bytes){
 const stream=data.streams?.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic);if(!stream||!(stream.width>0)||!(stream.height>0))throw failure('UNSUPPORTED_MEDIA');
 const imageFormat=/^(png_pipe|jpeg_pipe|image2)$/u.test(data.format?.format_name||'');
 const image=imageFormat&&['png','mjpeg'].includes(stream.codec_name);
 const source={sourceId:'sha256:'+sha256,sha256,kind:image?'image':'video',bytes};
 if(image)return {source,width:stream.width,height:stream.height,mime:stream.codec_name==='png'?'image/png':'image/jpeg',durationSec:null};
 if(!Number.isSafeInteger(stream.index)||!/^\d+\/[1-9]\d*$/.test(stream.time_base||''))throw failure('UNSUPPORTED_TIMESTAMPS');
 const timelineOrigin=origin(data.format?.start_time);source.video={streamIndex:stream.index,timeBase:stream.time_base,...(timelineOrigin?{timelineOrigin}:{})};
 const [n,d]=stream.time_base.split('/').map(Number),ticks=Number(stream.duration_ts),streamDuration=Number(stream.duration);
 const duration=Number.isSafeInteger(ticks)&&ticks>0?ticks*n/d:Number.isFinite(streamDuration)&&streamDuration>0?streamDuration:Number(data.format?.start_time||0)===0?Number(data.format?.duration):NaN;return {source,width:stream.width,height:stream.height,mime:'video/mp4',durationSec:Number.isFinite(duration)&&duration>0?duration:null};
}
async function validateLocation(pin,{full=true}={}){
 try{
  if(await fs.realpath(pin.root)!==pin.root||await fs.realpath(pin.path)!==pin.path||!inside(pin.root,pin.path))throw failure('SOURCE_CHANGED');
  const root=await fs.lstat(pin.root,{bigint:true}),stat=await fs.lstat(pin.path,{bigint:true});
  if(!root.isDirectory()||!stat.isFile()||String(root.dev)!==pin.rootWitness.dev||String(root.ino)!==pin.rootWitness.ino||!same(pin.witness,witness(stat)))throw failure('SOURCE_CHANGED');
  await fs.access(pin.path,fs.constants.R_OK);
  if(full&&await digest(pin.path)!==pin.sha256)throw failure('SOURCE_CHANGED');
  const after=await fs.lstat(pin.path,{bigint:true});if(!same(pin.witness,witness(after)))throw failure('SOURCE_CHANGED');
  return true;
 }catch(error){if(['ENOENT','ENOTDIR','EACCES','EPERM'].includes(error.code))throw failure('SOURCE_UNAVAILABLE');throw error;}
}
async function scan(chosen,{probe=defaultProbe,signal,flat=false}={}){
 const root=await fs.realpath(chosen),stat=await fs.lstat(root,{bigint:true});if(!stat.isDirectory())throw failure('NOT_DIRECTORY');
 const rootWitness={dev:String(stat.dev),ino:String(stat.ino)},files=[],skipped=[];const active=()=>{if(signal?.aborted)throw failure('CANCELLED');};
 async function walk(folder,depth){
  active();const list=await fs.readdir(folder,{withFileTypes:true});list.sort((a,b)=>Buffer.compare(Buffer.from(a.name),Buffer.from(b.name)));
  for(const entry of list){active();const file=path.join(folder,entry.name);if(entry.name.startsWith('.'))continue;
   if(entry.isSymbolicLink()){skipped.push({name:entry.name,reason:'SYMLINK'});continue;}
   if(entry.isDirectory()){if(flat)continue;if(depth>=MAX_DEPTH)throw failure('COLLECTION_DEPTH_LIMIT');await walk(file,depth+1);}
   else if(entry.isFile()&&EXT.test(entry.name)){files.push(file);if(files.length>MAX_FILES)throw failure('COLLECTION_FILE_LIMIT');}
  }
 }
 await walk(root,0);const entries=[],cache=new Map();
 for(const file of files){active();const s=await fs.lstat(file,{bigint:true});if(!s.isFile()||!s.size||(flat&&s.nlink!==1n)||await fs.realpath(file)!==file)throw failure('SOURCE_CHANGED');
  const before=witness(s),sha256=await digest(file,{signal});active();let info,error;
  try{info=cache.get(sha256)||metadata(await probe(file,{signal}),sha256,Number(s.size));cache.set(sha256,info);}catch(e){if(e.code==='CANCELLED')throw e;error=e.code||'UNSUPPORTED_MEDIA';}active();
  const row={path:file,root,rootWitness,witness:before,sha256,sourceId:'sha256:'+sha256,name:path.basename(file),kind:info?.source.kind||(/\.(png|jpe?g)$/iu.test(file)?'image':'video'),status:error?'unsupported':'available',...(info||{}),...(error?{error}:{})};
  row.id=hash({root,path:file,witness:before,sha256});await validateLocation(row,{full:false});entries.push(row);
 }
 active();const final=await fs.lstat(root,{bigint:true});if(String(final.dev)!==rootWitness.dev||String(final.ino)!==rootWitness.ino)throw failure('SOURCE_CHANGED');
 active();return {schema:'tonfeld-collection/1',root,rootWitness,entries,labels:{},selections:[],skipped};
}
function groups(c,{name='',labels:requested=[],type='all',minDurationSec,maxDurationSec}={}){
 if(typeof name!=='string'||name.length>200||!['all','video','image'].includes(type)||[minDurationSec,maxDurationSec].some(v=>v!==undefined&&(!Number.isFinite(v)||v<0))||minDurationSec!==undefined&&maxDurationSec!==undefined&&minDurationSec>maxDurationSec)throw failure('INVALID_FILTER');
 const totals=new Map();for(const e of c?.entries||[])totals.set(e.sourceId,(totals.get(e.sourceId)||0)+1);
 const wanted=labels(requested),fold=s=>s.normalize('NFC').toLowerCase(),result=new Map();
 for(const row of c?.entries||[]){
  const tags=c.labels?.[row.sourceId]||[];
  if(type!=='all'&&row.kind!==type||name&&!fold(row.name).includes(fold(name))||wanted.some(t=>!tags.some(v=>fold(v)===fold(t)))||(minDurationSec!==undefined||maxDurationSec!==undefined)&&(row.kind!=='video'||!Number.isFinite(row.durationSec)||row.durationSec<(minDurationSec??0)||row.durationSec>(maxDurationSec??Infinity)))continue;
  if(!result.has(row.sourceId))result.set(row.sourceId,{sourceId:row.sourceId,kind:row.kind,totalCopies:totals.get(row.sourceId),labels:tags,durationSec:row.durationSec??null,locations:[]});
  result.get(row.sourceId).locations.push({id:row.id,name:row.name,status:row.status,...(row.error?{error:row.error}:{})});
 }
 return [...result.values()];
}
function validateStored(c){
 if(c?.schema!=='tonfeld-collection/1'||typeof c.root!=='string'||!path.isAbsolute(c.root)||!Array.isArray(c.entries)||c.entries.length>MAX_FILES||!Array.isArray(c.selections)||c.selections.length>256||!c.labels||typeof c.labels!=='object')throw failure('STORE_CORRUPT');
 for(const row of [...c.entries,...c.selections.map(s=>s.location)])if(!row||!/^sha256:[a-f0-9]{64}$/u.test(row.id)||typeof row.path!=='string'||!path.isAbsolute(row.path)||typeof row.root!=='string'||!inside(row.root,row.path)||row.sourceId!=='sha256:'+row.sha256||!row.rootWitness||!row.witness)throw failure('STORE_CORRUPT');
 if(Array.isArray(c.labels)||Object.keys(c.labels).length>4096||Object.keys(c.labels).some(k=>!/^sha256:[a-f0-9]{64}$/u.test(k)))throw failure('STORE_CORRUPT');
 for(const row of [...c.entries,...c.selections.map(s=>s.location)])if(row.id!==hash({root:row.root,path:row.path,witness:row.witness,sha256:row.sha256}))throw failure('STORE_CORRUPT');
 try{for(const tag of Object.values(c.labels))labels(tag);if(c.selections.length)packet(c.selections);}catch{throw failure('STORE_CORRUPT');}
}
module.exports={scan,groups,validateLocation,validateStored,metadata,witness,origin,MAX_FILES};
