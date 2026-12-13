// Ordinary file playback. No folder grant, ffprobe frame index or whole-file hashing.
(()=>{
 const api=window.electronAPI,media=document.getElementById('direct-media'),canvas=document.getElementById('gif-media'),panel=document.getElementById('file-video-panel');
 media.preload='metadata';let id='',revision=0,source='local',gifMode=false,nativeMode=false,desiredPlay=false,epoch=0,error='';
 const gif=new window.TonfeldGifPlayer(canvas,extra=>report(extra));
 const current=()=>gifMode?gif:media;
 function report(extra={}){if(!id||source!=='local'||nativeMode)return;const m=current();api.reportLocalAudio({id,revision,positionSec:Number.isFinite(m.currentTime)?m.currentTime:0,durationSec:Number.isFinite(m.duration)?m.duration:0,playing:!m.paused&&!m.ended,...(error?{error}:{}),...(m.ended?{ended:true}:{}),...extra});}
 function view(video){panel.hidden=!video;api.reportMediaView({id,revision,video});}
 function fail(message){error=message;current().pause();document.getElementById('artist').textContent=message;report({playing:false});}
 async function play(){desiredPlay=true;if(gifMode){if(gif.decoder)gif.play();return;}const token=epoch;try{await media.play();}catch(e){if(token===epoch&&e.name!=='AbortError')fail('This codec cannot be played by the selected media backend.');}}
 api.onSourceChange(value=>{source=value;if(value!=='local'){media.pause();gif.pause();panel.hidden=true;}});
 api.onDirectMediaCommand(async command=>{
  if(command.action==='load'){
   const token=++epoch;media.pause();gif.unload();media.removeAttribute('src');media.load();id=command.id;revision=command.revision;error='';gifMode=command.renderType==='gif';nativeMode=command.backend==='mpv';desiredPlay=!!command.autoplay;
   media.hidden=gifMode||nativeMode;canvas.hidden=!(gifMode||nativeMode);document.getElementById('file-video-label').textContent=gifMode?'GIF / SILENT':command.mediaType==='video'?'VIDEO':'AUDIO';view(command.mediaType==='video');
   if(nativeMode){canvas.dataset.mediaFrames='0';requestAnimationFrame(viewport);return;}
   if(gifMode){gif.setSpeed(command.speed||1);try{await gif.load(command.url);if(token!==epoch)return;report();if(desiredPlay)gif.play();}catch(e){if(token===epoch)fail(e.message);}return;}
   media.src=command.url;media.volume=command.volume;media.muted=!!command.muted;media.defaultPlaybackRate=command.speed||1;media.load();media.playbackRate=media.defaultPlaybackRate;if(desiredPlay)play();return;
  }
  if(command.revision!==revision)return;
  if(command.action==='unload'){epoch++;media.pause();media.removeAttribute('src');media.load();gif.unload();panel.hidden=true;id='';return;}
  if(nativeMode)return;
  if(command.action==='range-loop'){if(gifMode)gif.previewRange=command.range;return;}
  if(command.action==='stop'||command.action==='frame'){
   desiredPlay=false;
   const token=epoch;
   if(gifMode){
    try{if(command.action==='stop')await gif.stop();else await gif.step(command.direction);}
    catch(e){if(token===epoch)fail(e.message);}
   }else if(command.action==='stop'){media.pause();media.currentTime=0;}
   return;
  }
  if(command.action==='pause'){desiredPlay=false;current().pause();}
  else if(source==='local'){
   if(command.action==='play')play();
   else if(command.action==='seek'){if(gifMode)gif.seek(command.positionSec).catch(e=>fail(e.message));else if(media.readyState)media.currentTime=command.positionSec;}
   else if(command.action==='volume'){media.muted=!!command.muted;media.volume=command.volume;}
   else if(command.action==='speed'){if(gifMode)gif.setSpeed(command.speed);else media.playbackRate=command.speed;}
  }
 });
 media.addEventListener('loadedmetadata',()=>{if(!gifMode&&id){view(media.videoWidth>0);report();}});
 for(const name of ['durationchange','timeupdate','play','pause','seeked','volumechange','ended'])media.addEventListener(name,()=>{if(!gifMode)report();});
 media.addEventListener('error',()=>{if(id&&!gifMode)fail('File unavailable or codec unsupported by this media backend.');});
 function viewport(){if(!nativeMode||!id||panel.hidden)return;const rect=canvas.parentElement.getBoundingClientRect();api.mediaViewport({id,revision,...window.VideoView.viewport(rect)});}
 canvas.parentElement.addEventListener('picturechange',viewport);
 const resize=new ResizeObserver(()=>requestAnimationFrame(viewport));resize.observe(canvas.parentElement);window.addEventListener('resize',viewport);
 document.getElementById('file-fullscreen').onclick=()=>api.toggleMediaFullscreen();
 panel.querySelector('.file-display').ondblclick=()=>api.toggleMediaFullscreen();
 api.mediaReady();
})();
