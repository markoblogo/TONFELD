const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),p=require('node:path'),os=require('node:os');
const {FileMedia,FileOpenQueue,pathsFromArguments}=require('../src/main/file_media');
test('direct files have exact-file grants and a transient queue, without a library folder',async t=>{
 const dir=await fs.realpath(await fs.mkdtemp(p.join(os.tmpdir(),'tonfeld-files-')));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=p.join(dir,'тест movie.mp4');await fs.writeFile(file,'media bytes');const m=new FileMedia();
 let selection;m.on('selection',value=>{selection=value});
 const opened=await m.open([file]);m.player.command({cmd:'shuffle'});assert.equal(selection.shuffle,true);assert.equal(opened[0].kind,'video');assert.equal(m.player.current.id,opened[0].id);assert.equal(m.player.library.roots.length,0);
 const response=await m.handle(new Request('ytmamp-media://file/'+opened[0].id,{headers:{range:'bytes=0-4'}}));assert.equal(response.status,206);assert.equal(await response.text(),'media');
 assert.equal((await m.handle(new Request('ytmamp-media://file/'+'a'.repeat(64)))).status,404);
 await fs.appendFile(file,'changed');assert.equal((await m.handle(new Request('ytmamp-media://file/'+opened[0].id))).status,409);
});
test('file delivery waits for readiness, serializes native opens and refuses an invalid batch atomically',async t=>{
 const q=new FileOpenQueue();const seen=[];q.add(['one.mp4']);assert.equal(seen.length,0);q.setReady(async files=>{seen.push(files);});await q.idle();assert.deepEqual(seen,[['one.mp4']]);
 q.add(['two.gif','three.wav']);await q.idle();assert.deepEqual(seen[1],['two.gif','three.wav']);
 const dir=await fs.realpath(await fs.mkdtemp(p.join(os.tmpdir(),'tonfeld-invalid-')));t.after(()=>fs.rm(dir,{force:true,recursive:true}));const m=new FileMedia();
 const file=p.join(dir,'safe.wav');await fs.writeFile(file,'audio');await assert.rejects(m.open([file,p.join(dir,'missing.mp4')]));assert.equal(m.player.current,null);
 assert.deepEqual(pathsFromArguments(['/App/Electron','--user-data-dir=/tmp/x','/movie.mp4','--studio','/动画.gif']),['/movie.mp4','/动画.gif']);
});
test('Finder metadata-only changes keep the selected file readable',async t=>{
 const dir=await fs.realpath(await fs.mkdtemp(p.join(os.tmpdir(),'tonfeld-finder-')));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=p.join(dir,'animation.gif');await fs.writeFile(file,'unchanged GIF bytes',{mode:0o600});const m=new FileMedia();const [record]=await m.open([file]);
 await new Promise(resolve=>setTimeout(resolve,20));await fs.chmod(file,0o644);
 assert.equal((await m.handle(new Request('ytmamp-media://file/'+record.id,{method:'HEAD'}))).status,200);
});
test('one OS delivery burst forms one ordered batch; later opens stay separate',async()=>{
 const batches=[],q=new FileOpenQueue({coalesceMs:15});q.setReady(async files=>batches.push(files));q.add(['/first.mp4']);await new Promise(r=>setTimeout(r,3));q.add(['/second.gif']);await q.idle();assert.deepEqual(batches,[['/first.mp4','/second.gif']]);q.add(['/third.mp3']);await q.idle();assert.deepEqual(batches[1],['/third.mp3']);
});
test('direct material reference is cheap and sleep/resume never restarts or loses position',async t=>{
 const dir=await fs.realpath(await fs.mkdtemp(p.join(os.tmpdir(),'tonfeld-sleep-')));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=p.join(dir,'movie.mp4');await fs.writeFile(file,'generated test media');const m=new FileMedia();await m.open([file]);const row=m.player.current;m.player.receive({id:row.id,revision:m.player.revision,positionSec:12.5,durationSec:60,playing:true});
 const before=m.reference();assert.equal(before.source.path,file);assert.equal(before.source.versionKind,'stat');assert.equal(before.capabilities.exactEvidence,false);m.suspend();assert.equal(m.player.state.playing,false);await m.resume();assert.equal(m.player.state.positionSec,12.5);assert.equal(m.player.state.playing,false);assert.equal(m.reference().source.version,before.source.version);
});
test('removed or changed current source pauses once and requires explicit reopening',async t=>{
 const dir=await fs.realpath(await fs.mkdtemp(p.join(os.tmpdir(),'tonfeld-change-')));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=p.join(dir,'sample.mp3');await fs.writeFile(file,'test media');const m=new FileMedia();await m.open([file]);let notices=0;m.on('notice',()=>notices++);const id=m.player.current.id;await fs.appendFile(file,' changed');assert.equal(await m.checkCurrent(),false);assert.equal(m.player.state.playing,false);assert.equal(m.player.command({cmd:'playPause'}),false);await m.checkCurrent();assert.equal(notices,1);await m.open([file]);assert.notEqual(m.player.current.id,id);await fs.unlink(file);assert.equal(await m.checkCurrent(),false);assert.equal(m.player.state.playing,false);
});
test('unavailable media releases its transport resource while preserving last known time',async t=>{
 const dir=await fs.realpath(await fs.mkdtemp(p.join(os.tmpdir(),'tonfeld-release-')));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=p.join(dir,'sample.mp4');await fs.writeFile(file,'test');const m=new FileMedia(),commands=[];m.on('audio',c=>commands.push(c));await m.open([file]);m.player.state={positionSec:9,durationSec:30,playing:true};await fs.unlink(file);await m.checkCurrent();assert.equal(commands.at(-1).action,'unload');assert.equal(m.reference().timeline.positionSec,9);assert.equal(m.reference().capabilities.play,false);
});
