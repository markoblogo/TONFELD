// Real root window + native libmpv + Chromium GIF, isolated generated-media profile.
const {app,BrowserWindow,Menu,dialog,ipcMain}=require('electron');
const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict');
const root=p.resolve(__dirname,'../../.tmp/file-media-smoke'),media=p.resolve(__dirname,'../../.tmp/media-core'),profile=p.join(root,'profile-'+Date.now());
app.setPath('userData',profile);app.setLoginItemSettings=()=>{};app.commandLine.appendSwitch('mute-audio');
process.env.BRIDGE_TOKEN='isolated-file-media';process.env.INTEGRATION_PORT='24980';process.env.TONFELD_STUDIO_ROOT=media;
const report={schema:'tonfeld-file-media-smoke/1',result:'pending',checks:{},profile},delay=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn,label)=>{const end=Date.now()+20000;while(Date.now()<end){if(await fn())return;await delay(60)}throw Error('Timeout: '+label)};
const entry=require('../src/main/main');let player,gifReport;
ipcMain.on('local-audio-report',(_e,r)=>{gifReport=r});
// AppleEvents can arrive before ready. This is the same entry point as Finder.
app.emit('open-file',{preventDefault(){}},p.join(media,'h264.mp4'));
const timer=setTimeout(()=>app.exit(1),120000);
app.whenReady().then(async()=>{
 await fs.mkdir(root,{recursive:true});
 await wait(()=>{player=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/renderer/index.html'));return player&&entry.getFileMedia()?.player.state.positionSec>.12},'early Finder video');
 const js=code=>player.webContents.executeJavaScript(code,true),files=entry.getFileMedia();
 const command=async(cmd,extra={})=>{await js(`sendCommand('cmd',${JSON.stringify(cmd)},${JSON.stringify(extra)})`);};
 assert.equal(BrowserWindow.getAllWindows().length,1);assert.ok(entry.getNativeMedia().frames>0);
 const prefs=player.webContents.getLastWebPreferences();assert.ok(prefs.sandbox&&prefs.contextIsolation&&!prefs.nodeIntegration);
 assert.equal(await js('document.getElementById("file-video-panel").hidden'),false);
 assert.equal(await js('!!window.require'),false);
 await command('pause');await wait(()=>!files.player.state.playing,'video pause');const time=files.player.state.positionSec;await delay(200);assert.ok(Math.abs(files.player.state.positionSec-time)<.08);
 await command('seek',{valueSec:1});await wait(()=>Math.abs(files.player.state.positionSec-1)<.15,'video seek');
 await fs.writeFile(p.join(root,'video.png'),(await player.capturePage()).toPNG());
 report.checks.earlyFinderOneWindow=true;report.checks.nativeVideoPauseSeekPixels=true;report.checks.rendererIsolation=true;
 // Warm Finder AppleEvent switches to audio, retaining native window identity.
 const windowId=player.id;app.emit('open-file',{preventDefault(){}},p.join(media,'audio.aiff'));
 await wait(()=>files.player.current?.title==='audio.aiff'&&files.player.state.positionSec>.12,'warm Finder AIFF');
 assert.equal(player.id,windowId);await wait(()=>player.getContentBounds().height<200,'audio compact');
 report.checks.warmFinderAiffCompact=true;
 // Native picker is also the visible File > Open File / Cmd+O route; never a directory picker.
 let pickerOptions;dialog.showOpenDialog=async(_w,options)=>{pickerOptions=options;return {canceled:false,filePaths:[p.join(media,'animation.gif')]}};
 const menu=Menu.getApplicationMenu();const open=menu.items.find(x=>x.label==='File').submenu.items.find(x=>x.accelerator==='CommandOrControl+O');assert.ok(open);await open.click();
 await wait(()=>files.player.current?.title==='animation.gif'&&gifReport?.playing&&gifReport.positionSec>.2,'GIF animation');
 assert.ok(pickerOptions.properties.includes('openFile')&&!pickerOptions.properties.includes('openDirectory'));
 await command('pause');await wait(()=>!files.player.state.playing,'GIF pause');await delay(70);
 const pixel=()=>js('Array.from(document.getElementById("gif-media").getContext("2d").getImageData(0,0,160,90).data)');
 const first=await pixel();await delay(200);assert.deepEqual(await pixel(),first);
 await command('seek',{valueSec:1.5});await wait(()=>Math.abs(files.player.state.positionSec-1.5)<.05,'GIF seek');assert.notDeepEqual(await pixel(),first);
 await fs.writeFile(p.join(root,'gif.png'),(await player.capturePage()).toPNG());
 await command('playPause');await delay(2500);assert.ok(files.player.state.playing,'GIF repeats source loop');
 report.checks.nativeFilePicker=true;report.checks.gifAnimationPauseSeekLoop=true;
 assert.deepEqual(files.player.library.roots,[]);
 const settings=JSON.parse(await fs.readFile(p.join(profile,'settings.json')));assert.ok(!JSON.stringify(settings).includes(media),'No file path persists as library root');
 const dataFiles=await fs.readdir(profile);for(const name of dataFiles.filter(n=>/collection|library/.test(n)&&n.endsWith('.json'))){assert.ok(!(await fs.readFile(p.join(profile,name),'utf8')).includes(media));}
 report.checks.noFolderRegistration=true;
 app.emit('second-instance',{},['electron',p.join(media,'mpeg4.avi')]);
 await wait(()=>files.player.current?.title==='mpeg4.avi'&&files.player.state.positionSec>.1,'second-instance AVI');assert.equal(BrowserWindow.getAllWindows().length,1);
 report.checks.secondInstanceAvi=true;
 // Invalid file batch does not replace active file or grant an adjacent path.
 const id=files.player.current.id;app.emit('open-file',{preventDefault(){}},p.join(media,'not-found.mp4'));await delay(200);assert.equal(files.player.current.id,id);
 const bad=await js(`fetch('ytmamp-media://file/${'f'.repeat(64)}').then(r=>r.status)`);assert.equal(bad,404);
 report.checks.missingFileAndUnknownGrantRefused=true;
 report.result='pass';
}).catch(e=>{report.result='fail';report.error=e.stack;console.error(e)}).finally(async()=>{clearTimeout(timer);await fs.mkdir(root,{recursive:true});await fs.writeFile(p.join(root,'qualification.json'),JSON.stringify(report,null,2));console.log('FILE_MEDIA '+report.result.toUpperCase());app.quit()});
