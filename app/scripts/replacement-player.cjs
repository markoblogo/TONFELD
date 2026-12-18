// 0.41.10 QA. Silent short clips, two audio tracks, embedded SRT and external VTT.
const {app}=require('electron'),fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict');
const root=fs.realpathSync(fs.mkdtempSync(p.join(require('os').tmpdir(),'tf-play-')));
for(const k of ['userData','sessionData'])app.setPath(k,root);
app.setActivationPolicy('prohibited');
app.commandLine.appendSwitch('mute-audio');
const base=p.resolve(process.argv[2],'Contents/Resources/app.asar/src/main'),data=fs.realpathSync(process.argv[3]);
const mod=name=>require(p.join(base,name));
const {NativeMedia}=mod('native_media'),{FileMedia}=mod('file_media');
const {readList,exportList}=mod('player_sources');
const {MediaQueue}=mod('media_queue'),{LocalPlayer}=mod('local_player'),{LocalPlaylists}=mod('local_playlists');
const files=new FileMedia({volume:0});
const make=()=>new MediaQueue(new LocalPlaylists({directory:root}),new LocalPlayer(),files,()=>{});
const q=make();
async function test(){
 const paths=await readList(p.join(data,'list.m3u8'));
 await q.open(paths,undefined,true);
 await exportList(p.join(root,'queue.pls'),q);
 assert.deepEqual(await readList(p.join(root,'queue.pls')),paths);
 assert.deepEqual(make().queue,q.queue);
 console.log('playlist + restart PASS');
 const [wide,tall,dual]=await files.prepare(['youtube.mp4','tiktok.mp4','Дубль 1.mkv'].map(x=>p.join(data,x)));
 let state,pixels;
 const player=new NativeMedia({visible:()=>true,view:()=>{},report:v=>state=v,send:f=>{
     if(f.rgba.some((v,i)=>i%4!==3 && v>48))pixels++;
     setImmediate(()=>player.acknowledge(f));
 }});
 async function wait(fn,label){
  for(let i=0;i<80;i++){
   if(state?.error)throw Error(state.error);
   if(fn())return;
   await new Promise(r=>setTimeout(r,35));
  }
  throw Error('timeout '+label);
 }
 let revision=0;
 try{
  for(const item of [wide,tall,dual]){
   state=null;pixels=0;
   player.load(item,{id:item.id,mediaType:'video',revision:++revision,volume:0,muted:true,autoplay:true});
   await wait(()=>state?.positionSec>.1&&pixels>1,'play');
   assert.deepEqual([player.width,player.height],item===tall?[1080,1920]:[1920,1080]);
   player.command({action:'pause',revision});
   await wait(()=>!state.playing,'pause');
   player.command({action:'seek',revision,positionSec:1.5});
   await wait(()=>Math.abs(state.positionSec-1.5)<.1,'seek');
   console.log(item.ext,player.width,player.height,'frames',pixels,'seek',state.positionSec);
  }
  const tracks=()=>player.player.tracks().rows;
  assert.equal(tracks().filter(x=>x.type==='audio').length,2);
  const select=(key,id)=>player.tracks.change(player.player,key,Number(id));
  for (const track of tracks().filter(x=>x.type==='audio').reverse()){
   select('aid',track.id);
   await wait(()=>tracks().some(x=>x.type==='audio'&&x.id===track.id&&x.selected==='yes'),'aid');
   console.log('audio',track.lang,track.id,'PASS');
  }
  select('sid',tracks().find(x=>x.type==='sub').id);
  await wait(()=>tracks().some(x=>x.type==='sub'&&x.selected==='yes'),'embedded');
  player.tracks.add(player.player,await mod('media_tracks').readSubtitle(p.join(data,'qa.vtt')));
  assert.ok(tracks().some(x=>x.type==='sub'&&x.external==='yes'&&x.selected==='yes'));
  select('sid',0);
  await wait(()=>!tracks().some(x=>x.type==='sub'&&x.selected==='yes'),'disable subs');
  console.log('embedded, external, disable PASS');
 }finally{player.close();}
}
app.whenReady().then(test).then(()=>app.exit(0)).catch(e=>{console.error(e.stack.slice(0,440));app.exit(1)});
