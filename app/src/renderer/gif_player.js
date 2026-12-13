// Bounded GIF playback with an explicit one-cycle timeline, pause/seek and source loops.
(function(){
 class GifPlayer{
  constructor(canvas,report){this.canvas=canvas;this.report=report;this.paused=true;this.currentTime=0;this.duration=0;this.epoch=0;this.ended=false;this.frameIndex=-1;this.volume=0.5;this.speed=1;}
  async load(url){
   this.unload();const epoch=this.epoch;this.abort=new AbortController();
   const response=await fetch(url,{signal:this.abort.signal});if(!response.ok)throw Error('GIF file is unavailable');
   const length=Number(response.headers.get('content-length'));if(length>32*1024*1024){await response.body.cancel();throw Error('GIF exceeds the 32 MiB preview limit');}
   const reader=response.body.getReader(),chunks=[];let size=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>32*1024*1024)throw Error('GIF exceeds the 32 MiB preview limit');chunks.push(value);}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(epoch!==this.epoch)return;
   const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length;}
   this.timeline=window.TonfeldGifTimeline(data);this.duration=this.timeline.duration;this.cycles=0;
   this.decoder=new ImageDecoder({data,type:'image/gif',preferAnimation:true});await this.decoder.tracks.ready;
   if(epoch!==this.epoch)return;
   this.canvas.width=this.timeline.width;this.canvas.height=this.timeline.height;await this.draw(0,epoch);this.report();
  }
  async draw(time,epoch=this.epoch){
   if(!this.decoder||epoch!==this.epoch)return;
   const index=this.timeline.frames.findLastIndex(f=>f.time<=time+1e-9);if(index===this.frameIndex){this.drawTicket++;this.drawing=false;return;}
   const decoder=this.decoder,ticket=++this.drawTicket;this.drawing=true;
   try{const result=await decoder.decode({frameIndex:Math.max(0,index)});try{if(epoch===this.epoch&&decoder===this.decoder&&ticket===this.drawTicket){this.canvas.getContext('2d').drawImage(result.image,0,0);this.frameIndex=index;}}finally{result.image.close();}}
   catch(error){if(epoch===this.epoch)throw error;}
   finally{if(epoch===this.epoch&&ticket===this.drawTicket)this.drawing=false;}
  }
  play(){if(!this.decoder)return;cancelAnimationFrame(this.raf);if(this.ended){this.currentTime=0;this.cycles=0;}this.paused=false;this.ended=false;this.anchor=performance.now()/1000-this.currentTime/this.speed;this.report();this.tick();}
  pause(){this.paused=true;cancelAnimationFrame(this.raf);this.report();}
  async seek(time){if(!this.decoder)return;this.currentTime=Math.max(0,Math.min(time,this.duration-0.000001));this.anchor=performance.now()/1000-this.currentTime/this.speed;this.ended=false;await this.draw(this.currentTime);this.report();}
  setSpeed(speed){
   this.speed=speed;
   this.anchor=performance.now()/1000-this.currentTime/speed;
  }
  async step(direction){
   if(!this.decoder)return;
   this.paused=true;cancelAnimationFrame(this.raf);
   const frames=this.timeline.frames;
   const i=frames.findLastIndex(f=>f.time<=this.currentTime+1e-9);
   await this.seek(frames[Math.max(0,Math.min(frames.length-1,i+direction))].time);
  }
  async stop(){
   this.paused=true;cancelAnimationFrame(this.raf);this.cycles=0;
   await this.seek(0);
  }
  tick(){
   if(this.paused||!this.decoder)return;let time=(performance.now()/1000-this.anchor)*this.speed;
   if(this.previewRange && time>=this.previewRange.endSec){
    const {startSec,endSec}=this.previewRange;
    time=startSec+(time-endSec)%(endSec-startSec);
    this.anchor=performance.now()/1000-time/this.speed;
   }
   if(time>=this.duration){const cycles=Math.floor(time/this.duration);this.cycles+=cycles;
    if(this.timeline.loopCount&&this.cycles>=this.timeline.loopCount){this.currentTime=this.duration;this.paused=true;this.ended=true;this.draw(this.duration-0.000001).then(()=>this.report());return;}
    time%=this.duration;this.anchor=performance.now()/1000-time/this.speed;
   }
   this.currentTime=time;if(!this.drawing)this.draw(time).catch(e=>{this.pause();this.report({error:e.message});});
   if(!this.lastReport||performance.now()-this.lastReport>150){this.lastReport=performance.now();this.report();}
   this.raf=requestAnimationFrame(()=>this.tick());
  }
  unload(){this.previewRange=null;this.epoch++;cancelAnimationFrame(this.raf);this.abort?.abort();this.decoder?.close();this.decoder=null;this.timeline=null;this.paused=true;this.duration=0;this.currentTime=0;this.frameIndex=-1;this.ended=false;this.drawing=false;this.drawTicket=0;}
 }
 window.TonfeldGifPlayer=GifPlayer;
})();
