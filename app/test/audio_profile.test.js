const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {normalize,filter,needsNative,audioMenu,SleepTimer}=require('../src/main/audio_profile');
const {Gapless,neighbour}=require('../src/main/gapless');
const {signature}=require('../src/main/file_media');

test('old settings bypass processing and invalid settings cannot inject native filters',()=>{
 const s=normalize({gain:'track,evil',custom:[7,Infinity,'1',-6],eq:true,preset:'__proto__',gapless:1,minutes:0});
 assert.deepEqual(s.custom.slice(0,4),[0,0,0,-6]);
 assert.equal(s.minutes,30);assert.equal(s.gapless,false);
 assert.equal(filter(s),'');assert.equal(needsNative(normalize()),false);
 assert.equal(filter({preset:'Bass',eq:false,gain:'no'}),'');
});
test('both ReplayGain choices precede EQ and the last stage limits without makeup gain',()=>{
 for(const gain of ['track','album']){
  const graph=filter({gain,preset:'Bass',eq:true});
  assert.ok(graph.includes('replaygain='+gain+':replaygain_noclip=1'));
  assert.ok(graph.indexOf('volume=-4dB')<graph.indexOf('equalizer'));
  assert.ok(graph.lastIndexOf('equalizer')<graph.indexOf('alimiter'));
  assert.ok(graph.endsWith('level=0:latency=1]'));
 }
});
test('switching presets and bypass preserves the custom curve across serialization',()=>{
 let s=normalize({eq:true,preset:'Voice'});
 const timer=new SleepTimer(()=>{},()=>{});
 const menu=()=>audioMenu(s,patch=>{s=normalize({...s,...patch});},timer,()=>{}).submenu;
 menu().find(m=>m.label==='Adjust bands').submenu[1].submenu[1].click();
 const saved=[...s.custom];assert.equal(saved[1],5);
 menu().find(m=>m.label.startsWith('Preset')).submenu[0].click();
 menu().find(m=>m.label.startsWith('Preset')).submenu.at(-1).click();
 menu().find(m=>m.label==='Equalizer').click();
 assert.equal(filter(s),'');
 assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))).custom,saved);
});
test('sleep timer cancels, replaces and expires only once after wake',()=>{
 let paused=0;
 const t=new SleepTimer(()=>paused++,()=>{});
 t.start(15);const first=t.deadline;t.start(60);assert.ok(t.deadline>first);
 t.cancel();t.check();assert.equal(paused,0);
 t.start(30);t.check();assert.equal(paused,0);
 t.deadline=Date.now()-1;t.check();t.check();assert.equal(paused,1);
});
test('gapless excludes shuffle, video, offline, absent and last tracks',()=>{
 const row={id:'b',filePath:'/tmp/next.wav'},player={current:{id:'a'},queueIds:['a','b'],library:{tracks:[row]}};
 assert.equal(neighbour(player),row);
 assert.ok(!neighbour({...player,shuffle:true}));
 assert.ok(!neighbour({...player,current:row}));
 for(const patch of [{kind:'video'},{available:false},{id:'missing'}]){
  assert.ok(!neighbour({...player,library:{tracks:[{...row,...patch}]}}));
 }
});
test('changing queue invalidates the pinned neighbour and resume takes precedence',t=>{
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'gapless-')));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const filePath=path.join(dir,'next.wav');fs.writeFileSync(filePath,'one');
 const row={id:'b',filePath,signature:signature(fs.statSync(filePath))};
 const player={current:{id:'a'},queueIds:['a','b'],library:{tracks:[row]}};
 const calls=[],engine={player:{queueAudio:fd=>calls.push(fd)},id:'a',loaded:true,profile:{gapless:true},source:{mediaType:'audio'}};
 const chain=new Gapless(engine,player);
 player.hasResume=()=>true;chain.sync();assert.equal(calls.length,0);
 player.hasResume=()=>false;chain.sync();chain.sync();assert.equal(calls.length,1);
 player.queueIds=['a'];chain.sync();assert.equal(calls[1],undefined);
 assert.throws(()=>fs.fstatSync(calls[0]));
 player.queueIds.push('b');chain.sync();
 fs.appendFileSync(filePath,'changed');assert.throws(()=>chain.advance(),/changed/);
 chain.close();chain.sync();assert.ok(!chain.next);
});
