const {app}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs');
// Run in a compatible Electron with TONFELD_QA_BUNDLE set to the preview app.
const path=require('node:path');
const bundle=process.env.TONFELD_QA_BUNDLE;
assert.ok(bundle && path.isAbsolute(bundle));
const root=fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tonfeld-library-')));
app.setActivationPolicy('prohibited');
app.setPath('userData',path.join(root,'profile'));
app.commandLine.appendSwitch('mute-audio');
const from=name=>require(path.join(bundle,'Contents/Resources/app.asar/src/main',name));
fs.mkdirSync(path.join(root,'matrix'));
for(const [file,format,codec] of [['01.AIF','aiff','pcm_s16be'],['02.AIFF','aiff','pcm_s16be'],['03.mp3','mp3','libmp3lame']]){
 require('node:child_process').execFileSync(path.join(bundle,'Contents/Resources/media/bin/ffmpeg'),
 ['-nostdin','-v','error','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1.6','-c:a',codec,'-f',format,path.join(root,'matrix',file)]);
}
const {LocalPlayer}=from('local_player'),{LibraryAudio}=from('library_audio'),{LocalCollection}=from('local_collection');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(check){for(let i=0;i<100;i++){if(check())return;await delay(60);}throw Error('timeout');}
app.whenReady().then(async()=>{
 const collection=new LocalCollection({directory:root+'/catalog',readMetadata:async()=>({metadata:{}})});
 await collection.load();
 await collection.update({folders:[root+'/matrix']});
 const restored=new LocalCollection({directory:root+'/catalog'});
 await restored.load();
 const p=new LocalPlayer({volume:0}), audio=new LibraryAudio(p,()=>{},console.error);
 p.on('audio',cmd=>audio.dispatch(cmd));
 p.setLibrary(restored.snapshot());
 try {
 assert.equal(p.availableQueue().length,3);
 await wait(()=>p.state.durationSec>0);
 console.log('restored',p.current.title,p.state);
 p.command({cmd:'playPause'});
 await wait(()=>p.state.playing&&p.state.positionSec>.12);
 p.pause();
 await wait(()=>audio.engine.enginePaused);
 p.command({cmd:'seek',valueSec:.7});
 await wait(()=>Math.abs(p.state.positionSec-.7)<.08);
 console.log('pause seek',p.state);
 p.command({cmd:'playPause'});
 await wait(()=>p.index===1&&p.state.playing&&p.state.positionSec>.05);
 console.log('EOF',p.current.title,p.state);
 p.command({cmd:'next'});
 assert.equal(p.index,2);assert.equal(audio.engine,null);
 p.command({cmd:'prev'});
 await wait(()=>p.state.playing&&p.state.positionSec>.05);
 console.log('return',p.current.title,p.state);
 }finally{audio.close()}
}).then(()=>{console.log('PASS',root);app.exit(0);}).catch(e=>{console.error(e);app.exit(1)});
