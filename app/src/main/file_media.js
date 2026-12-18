const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const p=require('node:path');
const {randomBytes}=require('node:crypto');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
const {LocalPlayer}=require('./local_player');
const {parseRange}=require('./local_media');
const TYPES={mp3:['audio','audio/mpeg'],wav:['audio','audio/wav'],flac:['audio','audio/flac'],m4a:['audio','audio/mp4'],aac:['audio','audio/aac'],ogg:['audio','audio/ogg'],opus:['audio','audio/ogg'],aiff:['audio','audio/aiff'],aif:['audio','audio/aiff'],
 mp4:['video','video/mp4'],m4v:['video','video/mp4'],mov:['video','video/quicktime'],mkv:['video','video/x-matroska'],webm:['video','video/webm'],avi:['video','video/x-msvideo'],ts:['video','video/mp2t'],mts:['video','video/mp2t'],m2ts:['video','video/mp2t'],
 'wma':['audio','audio/x-ms-wma'],
 'mka':['audio','audio/x-matroska'],
 'ac3':['audio','audio/ac3'],
 'mpg':['video','video/mpeg'],
 'mpeg':['video','video/mpeg'],
 'flv':['video','video/x-flv'],
 'wmv':['video','video/x-ms-wmv'],
 'ogv':['video','video/ogg'],
 '3gp':['video','video/3gpp'],
 'vob':['video','video/mpeg'],
 gif:['video','image/gif']};
const extensions=Object.keys(TYPES),MAX_FILES=128;
const fail=(code,message=code)=>Object.assign(new Error(message),{code});
// Finder updates last-used xattrs after delivery: ctime is not a content timestamp.
const signature=s=>[s.dev,s.ino,s.size,s.mtimeMs].join(':');
function pathsFromArguments(args){return args.filter(a=>typeof a==='string'&&p.isAbsolute(a)&&TYPES[p.extname(a).slice(1).toLowerCase()]);}
class FileOpenQueue{
 constructor({onError=()=>{},coalesceMs=40}={}){this.pending=[];this.onError=onError;this.coalesceMs=coalesceMs;this.running=null;this.timer=null;this.handler=null;}
 add(files){if(!Array.isArray(files)||!files.length||files.length>MAX_FILES||this.pending.length+files.length>MAX_FILES)throw fail('TOO_MANY_FILES','Open up to 128 audio, video or GIF files at a time.');this.pending.push(...files);this.drain();}
 setReady(handler){this.handler=handler;this.drain();}
 drain(){if(this.running||this.timer||!this.handler||!this.pending.length)return;this.timer=setTimeout(()=>{this.timer=null;const batch=this.pending.splice(0);this.running=Promise.resolve().then(()=>this.handler(batch)).catch(this.onError).finally(()=>{this.running=null;this.drain();});},this.coalesceMs);}
 async idle(){while(this.running||this.timer){if(this.running)await this.running;else await new Promise(resolve=>setTimeout(resolve,this.coalesceMs+1));}}
}
class FileMedia extends EventEmitter{
 constructor({volume=0.5}={}){
  super();this.active=false;this.records=new Map();this.player=new LocalPlayer({volume});
  this.player.on('audio',command=>{const current=this.records.get(command.id);this.emit('audio',command.action==='load'?{...command,url:'ytmamp-media://file/'+command.id,mediaType:current.kind,renderType:current.ext==='gif'?'gif':'media',name:current.title}:command);});
  for(const name of ['track','state','volume','selection'])this.player.on(name,value=>this.emit(name,value));
 }
 async prepare(files){
  if(!Array.isArray(files)||!files.length||files.length>MAX_FILES)throw fail('INVALID_FILES');
  const rows=[];
  for(const file of files){
   if(typeof file!=='string'||file.length>4096||!p.isAbsolute(file))throw fail('INVALID_PATH');
   const real=await fs.realpath(file),ext=p.extname(real).slice(1).toLowerCase(),type=TYPES[ext];
   if(!type)throw fail('UNSUPPORTED_FILE_TYPE','Choose an audio, video or GIF file.');
   const stat=await fs.stat(real);if(!stat.isFile()||!stat.size)throw fail('INVALID_MEDIA_FILE');await fs.access(real,constants.R_OK);
   if(!rows.some(r=>r.filePath===real))rows.push({id:randomBytes(32).toString('hex'),filePath:real,title:p.basename(real),artist:'Opened file',kind:type[0],mime:type[1],ext,signature:signature(stat),size:stat.size,available:true});
  }
  return rows;
 }
 async open(files,{beforePlay}={}){
  const rows=await this.prepare(files);
  const paths=new Set(rows.map(r=>r.filePath));
  const retained=[...this.records.values()].filter(r=>!paths.has(r.filePath));
  if(retained.length+rows.length>MAX_FILES)throw fail('TOO_MANY_FILES','The temporary file queue is full.');
  await beforePlay?.();
  this.records=new Map([...retained,...rows].map(r=>[r.id,r]));this.active=true;
  this.player.setLibrary({name:'Opened files',root:'',roots:[],tracks:[...this.records.values()]},rows[0].id);
  this.player.command({cmd:'playPause'});return rows;
 }
 // Reordering a live queue must not restart the decoder or change its token.
 install(rows, selected) {
  const player=this.player, current=player.current;
  const tracks=[...rows];
  if(!selected && current && !tracks.includes(current)) tracks.push(current);
  this.records=new Map(tracks.map(r=>[r.id,r]));
  this.active=true;
  player.queueMode='custom';
  player.queueIds=rows.map(r=>r.id);
  player.setLibrary({name:'Opened files',root:'',roots:[],tracks},selected?.id,{preservePlayback:!selected});
  if(selected)player.command({cmd:'playPause'});
 }
 reference(){
  const item=this.player.current;if(!this.active||!item||!item.filePath)return null;
  return {schema:'tonfeld-media-reference/1',source:{kind:'local-file',id:item.id,path:item.filePath,versionKind:'stat',version:item.signature},timeline:{unit:'seconds',positionSec:this.player.state.positionSec,durationSec:this.player.state.durationSec},capabilities:{play:item.available!==false,pause:true,seek:item.available!==false,video:item.kind==='video',exactEvidence:false}};
 }
 async checkCurrent(){
  const item=this.player.current,revision=this.player.revision;if(!this.active||!item||item.stream)return true;if(item.available===false)return false;
  try{const real=await fs.realpath(item.filePath),stat=await fs.stat(item.filePath);await fs.access(item.filePath,constants.R_OK);if(real!==item.filePath||!stat.isFile()||signature(stat)!==item.signature)throw fail('SOURCE_CHANGED');return true;}
  catch(error){
   if(!this.active||this.player.current!==item||this.player.revision!==revision)return true;
   item.available=false;this.player.pause();this.emit('audio',{action:'unload',revision:this.player.revision});this.emit('notice',error.code==='SOURCE_CHANGED'?'This file changed on disk. Open it again to play the new version.':'This file is unavailable. Reconnect the drive or open it again.');return false;
  }
 }
 suspend(){if(!this.active||!this.player.current)return;this.suspended={id:this.player.current.id,revision:this.player.revision,timeSec:this.player.state.positionSec};this.player.pause();}
 async resume(){const saved=this.suspended;this.suspended=null;if(!await this.checkCurrent())return false;if(saved&&this.player.current?.id===saved.id&&this.player.revision===saved.revision)this.player.command({cmd:'seek',valueSec:saved.timeSec});return true;}
 deactivate(){this.player.pause();this.emit('audio',{action:'unload',revision:this.player.revision});this.active=false;}
 async handle(request){
  let handle;
  try{
   const url=new URL(request.url);if(url.protocol!=='ytmamp-media:'||url.hostname!=='file'||!/^\/[a-f0-9]{64}$/.test(url.pathname)||url.search||url.port||url.username||url.password)return new Response(null,{status:404});
   if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
   const item=this.records.get(url.pathname.slice(1));if(!item)return new Response(null,{status:404});
   if(await fs.realpath(item.filePath)!==item.filePath)return new Response(null,{status:409});
   handle=await fs.open(item.filePath,constants.O_RDONLY|(constants.O_NOFOLLOW||0));const stat=await handle.stat();
   if(!stat.isFile()||signature(stat)!==item.signature){await handle.close();return new Response(null,{status:409});}
   const range=parseRange(request.headers.get('range'),stat.size),headers={'content-type':item.mime,'accept-ranges':'bytes','cache-control':'no-store'};
   if(!range){await handle.close();return new Response(null,{status:416,headers:{...headers,'content-range':'bytes */'+stat.size}});}
   headers['content-length']=String(range.end-range.start+1);if(range.partial)headers['content-range']=`bytes ${range.start}-${range.end}/${stat.size}`;
   if(request.method==='HEAD'){await handle.close();return new Response(null,{status:range.partial?206:200,headers});}
   const stream=handle.createReadStream({start:range.start,end:range.end,autoClose:true});const abort=()=>stream.destroy();request.signal?.addEventListener('abort',abort,{once:true});stream.once('close',()=>request.signal?.removeEventListener('abort',abort));if(request.signal?.aborted)stream.destroy();
   return new Response(Readable.toWeb(stream),{status:range.partial?206:200,headers});
  }catch(e){await handle?.close().catch(()=>{});return new Response(null,{status:e.code==='ENOENT'?404:409});}
 }
}
module.exports={TYPES,FileMedia,FileOpenQueue,pathsFromArguments,extensions,signature};
