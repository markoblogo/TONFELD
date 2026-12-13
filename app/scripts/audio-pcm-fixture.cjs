const fs=require('fs'),p=require('path'),assert=require('assert/strict');
const from=name=>require(process.cwd()+'/src/main/'+name);
const {binding,NativeMedia}=from('native_media');
const {normalize}=from('audio_profile');
const {FileMedia}=from('file_media');
const {LocalPlayer}=from('local_player');
const {LibraryAudio}=from('library_audio');
require.cache[binding]={exports:require('./test.node'),loaded:true};
const path=x=>p.join(__dirname,x);
async function run(name,files,profile,library=false){
 const out=process.env.TF_TEST_PCM=path(name+'.raw');
 const f=new FileMedia({volume:1}),player=library?new LocalPlayer({volume:1}):f.player;
 let n,err,loads=0,ended=false,ids=[];
 player.on('progress',r=>{if(r.error)err=r.error;if(r.ended&&player.index===files.length-1)ended=true;});
 player.on('audio',c=>{if(c.action==='load')ids.push(player.index)});
 if(library){
  const audio=new LibraryAudio(player,()=>{},console.error);
  audio.profile=normalize(profile);
  player.on('audio',c=>{audio.dispatch(c);if(audio.engine!==n)loads++;n=audio.engine});
  player.setLibrary({tracks:files.map(x=>{const filePath=path(x),s=fs.statSync(filePath);return {filePath,root:__dirname,id:x,size:s.size,mtimeMs:s.mtimeMs}})});
  player.command({cmd:'playPause'});
 }else{
  n=new NativeMedia({transport:player,profile:normalize(profile),visible:()=>false,view:()=>{},report:r=>player.receive(r)});
  f.on('audio',c=>{if(c.action==='load'){if(n.chain.adopt(c))return;loads++;n.load(f.records.get(c.id),c)}else n.command(c)});
  await f.open(files.map(path));
 }
 for(let i=0;i<300&&!ended&&!err;i++)await new Promise(r=>setTimeout(r,10));
 n?.close();
 console.log(name,{ids,loads,ended,err,bytes:fs.existsSync(out)&&fs.statSync(out).size});
 assert.ok(!err&&ended&&loads===1);
}
(async()=>{
 for(const library of [false,true])await run(library?'library':'direct',['a.wav','b.wav'],{gapless:true},library);
 await run('flac',['a.flac','b.flac'],{gapless:true});
 await run('mixed',['a.wav','c.wav'],{gapless:true});
 await run('track',['a.flac','b.flac'],{gapless:true,gain:'track'});
 await run('album',['a.flac'],{gain:'album'});
 await run('eq',['a.wav','b.wav'],{gapless:true,eq:true,preset:'Bass'});
 await run('boost',['b.flac'],{gain:'track',eq:true,preset:'Bass'});
 await run("nopeak",["nopeak.flac"],{gain:"track"});
 await run("three",["a.wav","b.wav","a.flac"],{gapless:true});
 await run("mp3",["a.mp3","b.mp3"],{gapless:true});
 await run("maxeq",["b.flac"],{gain:"track",eq:true,preset:"Custom",custom:Array(10).fill(6)});
})().catch(e=>{console.error(e);process.exitCode=1});
