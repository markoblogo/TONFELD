// Main-process-only adapter over the attributed MIT N-API donor. No renderer path API.
const fs=require('node:fs'),p=require('node:path');
const {signature}=require('./file_media');
const binding=p.join(__dirname,'native/mpv_addon.node').replace(/([/\\])app\.asar([/\\])/,'$1app.asar.unpacked$2');
class NativeMedia{
 static available(){return process.platform==='darwin'&&process.arch==='arm64'&&fs.existsSync(binding)&&process.env.TONFELD_MEDIA_BACKEND!=='electron';}
 constructor({send,report,view,visible,textures,target,notice,transport,profile}){
  this.profile=profile;
  this.chain=new (require('./gapless').Gapless)(this,transport);
  Object.assign(this,{send,report,view,visible,textures,target,notice});this.player=null;this.serial=0;this.frames=0;}
 applyProfile(profile){
  if(!this.player||!profile){this.profile=profile;return;}
  const output=profile.output||'auto';
  if(output!==this.output){
   this.player.setAudioDevice(output);
   this.output=output;
  }
  const tone=require('./audio_profile').filter(profile);
  const meter='@tf:lavfi=[astats=metadata=1:reset=1:measure_perchannel=Peak_level:measure_overall=none]';
  const filter=tone?tone+','+meter:meter;
  if(filter!==this.filter){
   this.player.audioProfile('no',filter);
   this.filter=filter;
  }
  this.profile=profile;
  this.chain.sync();
 }
 load(item,command,recovery=null){
  this.close();this.id=command.id;this.revision=command.revision;this.width=0;this.height=0;this.frames=0;this.atEnd=false;this.initialPosition=command.initialPosition||0;this.pendingReplay='';this.enginePaused=true;this.inFlight=0;this.renderPending=false;
  this.state={positionSec:0,durationSec:0,playing:false};this.renderTotalMs=0;this.acknowledged=0;const serial=++this.serial;
  if(item.stream){
   this.item=item;
  }else{
   if(fs.realpathSync(item.filePath)!==item.filePath)throw Error('Selected media path changed. Open it again.');
   this.fd=fs.openSync(item.filePath,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
   const stat=fs.fstatSync(this.fd);if(!stat.isFile()||signature(stat)!==item.signature)throw Error('Selected media file changed. Open it again.');
   this.item={filePath:item.filePath,signature:item.signature};
  }
  this.source={...command};this.manual=false;
  this.tracks=recovery?.tracks || new (require('./media_tracks').TrackSession)();
  this.recovery=recovery;
  this.wantPlay=recovery?.playing||false;
  this.lastSurface=null;
  this.fallback=recovery?.reason||null;
  this.gpu=!recovery&&command.mediaType==='video'&&!!this.textures&&!!this.target;
  const {MpvPlayer}=require(binding);
  const hls=!!item.stream && /\.m3u8$/i.test(new URL(item.stream).pathname);
  if(this.gpu){
   try{this.player=new MpvPlayer({hls,mode:'shared-texture'});}
   catch{this.gpu=false;this.fallback='init';}
  }
  if(!this.gpu)this.player=new MpvPlayer({hls,mode:'software'});
  this.player.setEventCallback(()=>{if(serial===this.serial)this.events();});
  this.player.setUpdateCallback(()=>{if(serial===this.serial)this.render();});
  if(this.gpu&&this.visible())this.waitForDraw();
  this.player.setVolume(command.muted?0:command.volume*100);
  this.player.setSpeed(command.speed??1);
  this.output='auto';this.filter='';
  this.applyProfile(this.profile);
  this.player.open(item.stream || 'fd://'+this.fd);
  // Next / Previous and EOF select with autoplay and no separate play command.
  if(!recovery && command.autoplay)this.command({action:'play',revision:this.revision});
  this.loadTimer=setTimeout(()=>{if(serial===this.serial&&!this.loaded)this.error('Media did not become ready in time.');},15000);this.loadTimer.unref();
  // The constructor may have queued events before JS installed its callback.
  this.events();
 }
 events(){
  if(!this.player)return;
  let resumeAtZero=false;
  try{for(const event of this.player.pollEvents()){
   if(event.error){this.error('Cannot decode this media file: '+event.error);return;}
   if(event.type==='start-file'&&this.chain.next){
    const serial=this.serial;
    try{this.chain.advance();}catch(e){this.close();this.error(e.message);return;}
    if(serial!==this.serial)return;
   }
   if(event.type==='file-loaded'){
    this.loaded=true;clearTimeout(this.loadTimer);
    this.chain.sync();
    // With a very short track mpv can reach keep-open pause before
    // the following entry is appended. Respect an intervening user pause.
    if(this.handoff&&this.wantPlay)this.player.play();
    this.handoff=false;
    if(this.initialPosition>0){this.player.seek(this.initialPosition);this.initialPosition=0;}
   }
   if(event.type==='property-change'){
    const value=event.data;
    if(event.name==='time-pos'&&Number.isFinite(value)){this.state.positionSec=Math.max(0,value);if(Math.abs(value-this.seekTarget)<.2)this.seekTarget=null;if(this.pendingReplay==='seek'&&value<.1)resumeAtZero=true;}
    if(event.name==='duration'&&Number.isFinite(value))this.state.durationSec=Math.max(0,value);
    if(event.name==='pause'&&typeof value==='boolean'){this.enginePaused=value;this.state.playing=this.transition||this.drawTimer?this.wantPlay:!value;}
    if(event.name==='width'&&Number.isFinite(value))this.width=value;
    if(event.name==='height'&&Number.isFinite(value))this.height=value;
    if(event.name==='video-codec')this.codec=value;
    if(event.name==='eof-reached'&&value===true&&!this.pendingReplay&&!this.chain.next){this.atEnd=true;this.wantPlay=false;this.state.playing=false;if(!this.manual)this.state.ended=true;}
   }
  }
  if(this.loaded&&this.recovery){
   try{this.tracks.restore(this.player);}catch{this.notice?.('Could not restore all track choices. Check Audio and Subtitles.');}
   const {position}=this.recovery;
   this.recovery=null;
   if(position>0)this.player.seek(position);
   if(this.wantPlay)this.player.play();
  }
  this.rewindForReplay();
  if(resumeAtZero&&this.pendingReplay==='seek'){this.pendingReplay='';this.atEnd=false;this.player.play();}
  if(this.loaded){this.view(this.width>0&&this.height>0);if(this.frames===0)this.render();}
  const report={id:this.id,revision:this.revision,...this.state};delete this.state.ended;this.report(report);
  }catch(e){this.error(e.message);}
 }
 setViewport(size){
  if(!size||!Number.isInteger(size.width)||!Number.isInteger(size.height)||size.width<2||size.height<2||size.width>16384||size.height>16384||size.width*size.height>67108864)return false;
  if(this.viewport?.width===size.width&&this.viewport?.height===size.height)return true;
  this.viewport={width:size.width,height:size.height};this.render();return true;
 }
 render(){
  if(this.transition||this.failing||!this.player||!this.width||!this.height||!this.visible())return;
  // Permit one frame of overlap with the renderer, never an unbounded IPC queue.
  if(this.inFlight>=(this.gpu?1:2)){this.renderPending=true;return;}
  const scale=Math.min(1,(this.viewport?.width||this.width)/this.width,(this.viewport?.height||this.height)/this.height),width=Math.max(2,Math.round(this.width*scale)),height=Math.max(2,Math.round(this.height*scale));
  if(this.gpu){this.present(width,height);return;}
  try{const started=performance.now(),frame=this.player.renderFrame(width,height);this.renderTotalMs+=performance.now()-started;this.lastSurface={width,height};this.inFlight++;this.frames++;this.send({sequence:this.frames,id:this.id,revision:this.revision,...frame});}
  catch(e){this.error(e.message);}
 }
 // macOS can block texture delivery during the native animation. Hold
 // both clocks together, respecting pause/suspend and source changes.
 beginTransition(change=()=>{}){
  if(!this.player||!this.gpu)return;
  // Escape or a second click can arrive after macOS updates isFullScreen
  // but before the renderer finishes resizing. Keep the latest request.
  if(this.transition){this.transition.next=change;return;}
  const token=this.transitionId=(this.transitionId||0)+1;
  this.transition={change,token,timer:setTimeout(()=>this.endTransition(token),5000)};
  this.player.pause();
  this.flushTransition();
 }
 flushTransition(){
  if(!this.transition?.change||this.inFlight)return;
  const {change}=this.transition;
  this.transition.change=null;
  change();
 }
 endTransition(token=this.transition?.token){
  if(!this.transition||this.transition.token!==token)return;
  const {next}=this.transition;
  clearTimeout(this.transition.timer);
  this.transition=null;
  if(next){this.beginTransition(next);return;}
  this.waitForDraw();
  this.render();
 }
 waitForDraw(){
  clearTimeout(this.drawTimer);
  this.drawTimer=setTimeout(()=>this.resumeClock(),2500);
 }
 resumeClock(){
  if(!this.drawTimer)return;
  clearTimeout(this.drawTimer);
  this.drawTimer=null;
  if(this.wantPlay&&!this.transition&&!this.failing)this.player.play();
 }
 async present(width,height){
  const serial=this.serial;
  const tag={id:this.id,revision:this.revision,sequence:++this.frames,generation:serial,width,height};
  this.inFlight=1;
  const lease=this.lease={tag};
  lease.timer=setTimeout(()=>this.timeoutTexture(lease),1800);
  let imported=false;
  const release=()=>{
   if(lease.released)return;
   lease.released=true;
   lease.releaseSurface?.();
   lease.releaseSurface=null;
   this.finishTexture(lease);
  };
  try{
   const started=performance.now();
   const {releaseSurface,...textureInfo}=this.player.renderSharedTexture(width,height);
   lease.releaseSurface=releaseSurface;
   if(textureInfo.codedSize.width!==width||textureInfo.codedSize.height!==height)throw Error('size');
   this.renderTotalMs+=performance.now()-started;
   this.lastSurface={width,height};
   // The native surface address is reused. Give each transfer a distinct ID.
   textureInfo.id=serial+'-'+tag.sequence;
   const texture=this.textures.importSharedTexture({textureInfo,allReferencesReleased:release});
   imported=true;
   try{
    await this.textures.sendSharedTexture({frame:this.target(),importedSharedTexture:texture},tag);
   }finally{texture.release();}
   lease.sent=true;
   this.finishTexture(lease);
  }catch{
   if(!imported)release();
   if(this.serial===serial)this.failGPU('transfer');
  }
 }
 timeoutTexture(lease){
  // Let pending IPC run if the event loop was stalled. A completed
  // frame or new generation must never trigger the old watchdog.
  setImmediate(()=>{if(this.lease===lease)this.failGPU('timeout');});
 }
 finishTexture(lease){
  if(this.lease!==lease||!lease.sent||!lease.released||!lease.drawn)return;
  clearTimeout(lease.timer);
  this.lease=null;
  this.completeFrame();
  if(this.transition)this.flushTransition();
  else if(this.loaded)this.resumeClock();
 }
 failGPU(reason){
  if(!this.gpu||this.failing||!this.player)return;
  this.failing=true;
  const serial=this.serial;
  // Leave native callbacks before teardown. Reopen only the pinned version.
  setImmediate(()=>{
   if(serial!==this.serial)return;
   const position=this.seekTarget??this.state.positionSec;
   const change=this.transition?.next||this.transition?.change;
   try{this.load(this.item,this.source,{reason,position,playing:this.wantPlay,tracks:this.tracks});change?.();}
   catch(e){this.close();this.error(e.message);}
  });
 }
 acknowledge(data){
  if(data?.id!==this.id||data.revision!==this.revision||!this.inFlight||data.sequence!==this.acknowledged+1)return;
  if(this.gpu){
   if(data.generation!==this.serial||!this.lease)return;
   if(data.drawn!==true){this.failGPU('draw');return;}
   this.lease.drawn=true;
   this.finishTexture(this.lease);
  }else if(data.generation===undefined)this.completeFrame();
 }
 completeFrame(){
  this.acknowledged++;
  this.inFlight--;
  if(this.renderPending){this.renderPending=false;this.render();}
 }
 statistics(){return {output:this.gpu?'gpu':'software',fallback:this.fallback,engine:this.player?.statistics?.()||null,rendered:this.frames,acknowledged:this.acknowledged,renderTotalMs:this.renderTotalMs,surface:this.lastSurface||null};}
 rewindForReplay(){if(this.pendingReplay==='pause'&&this.enginePaused){this.pendingReplay='seek';this.player.seek(0);}}
 command(command){
  if(!this.player||(command.action==='unload'?command.revision<this.revision:command.revision!==this.revision))return;
  try{
   if(command.action==='unload'){this.close();return;}
   if(command.action==='volume'){
    this.source.volume=command.volume;
    this.source.muted=!!command.muted;
    this.player.setVolume(command.muted?0:command.volume*100);
    return;
   }
   if(command.action==='speed'){
    this.player.setSpeed(command.speed);
    this.source.speed=command.speed;
    return;
   }
   if(command.action==='stop'||command.action==='frame'){
    this.wantPlay=false;
    this.manual=true;
    this.pendingReplay='';
    delete this.state.ended;
    this.player.pause();
    if(command.action==='stop'){
     this.atEnd=false;
     this.seekTarget=0;
     if(this.recovery)this.recovery.position=0;
     else if(this.loaded)this.player.seek(0);
    }else if(this.loaded&&this.width&&this.height&&!this.recovery){
     if((this.atEnd&&command.direction>0)||(this.state.positionSec<=0&&command.direction<0))return;
     this.atEnd=false;
     this.seekTarget=null;
     this.player.stepFrame(command.direction);
    }
    return;
   }
   if(command.action==='play'||command.action==='pause'){
    this.wantPlay=command.action==='play';
    if(this.wantPlay)this.manual=false;
    else {
     this.pendingReplay='';
     // A paused GPU clock may never emit another pause event. Do not
     // republish the previous playing state on seek or texture release.
     if(this.state)this.state.playing=false;
     if(this.recovery)this.recovery.playing=false;
    }
    if(this.wantPlay && (this.transition||this.drawTimer||this.recovery))return;
   }
   if(command.action==='play'){
    if(this.atEnd){this.pendingReplay='pause';this.rewindForReplay();}
    else this.player.play();
   }else if(command.action==='pause')this.player.pause();
   else if(command.action==='seek'){
    this.pendingReplay='';
    this.atEnd=false;
    delete this.state.ended;
    this.seekTarget=command.positionSec;
    if(this.recovery)this.recovery.position=command.positionSec;
    else this.player.seek(command.positionSec);
   }
  }
  catch(e){this.error(e.message);}
 }
 error(message){this.wantPlay=false;clearTimeout(this.loadTimer);try{this.player?.pause();}catch{}this.state.playing=false;this.report({id:this.id,revision:this.revision,...this.state,error:message});}
 close(){
  this.handoff=false;
  this.tracks=null;
  clearTimeout(this.transition?.timer);
  clearTimeout(this.drawTimer);
  this.drawTimer=null;
  clearTimeout(this.lease?.timer);
  this.lease=this.transition=this.seekTarget=null;
  this.failing=this.gpu=false;
  this.serial++;clearTimeout(this.loadTimer);this.loaded=false;const player=this.player;this.player=null;if(player){player.setUpdateCallback();player.setEventCallback();player.destroy();}this.chain.close();if(this.fd!==undefined){fs.closeSync(this.fd);this.fd=undefined;}this.inFlight=0;this.renderPending=false;}
}
module.exports={NativeMedia,binding};
