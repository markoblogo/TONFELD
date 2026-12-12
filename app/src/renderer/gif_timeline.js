// GIF container timing only; pixels are decoded by Chromium ImageDecoder.
(function(root){
 function parseGifTimeline(data){
  const b=data instanceof Uint8Array?data:new Uint8Array(data);let at=0;
  const need=n=>{if(at+n>b.length)throw Error('Incomplete GIF');};
  const byte=()=>{need(1);return b[at++];};const word=()=>byte()|(byte()<<8);
  need(13);const signature=String.fromCharCode(...b.slice(0,6));if(!['GIF87a','GIF89a'].includes(signature))throw Error('Unsupported GIF header');at=6;
  const width=word(),height=word(),packed=byte();byte();byte();
  if(!width||!height||width>4096||height>4096)throw Error('GIF dimensions exceed this preview limit');
  if(packed&128)at+=3*(1<<((packed&7)+1));
  let delay=100,loopCount=1,frames=[],time=0,ended=false;
  function blocks(){const parts=[];for(;;){const size=byte();if(!size)return parts;need(size);parts.push(b.slice(at,at+size));at+=size;}}
  while(at<b.length){
   const type=byte();if(type===0x3b){ended=true;break;}
   if(type===0x21){const label=byte();if(label===0xf9){if(byte()!==4)throw Error('Invalid GIF timing');byte();const raw=word()*10;delay=raw<=10?100:raw;byte();if(byte()!==0)throw Error('Invalid GIF control');}
    else{const parts=blocks();if(label===0xff&&parts[0]){const app=String.fromCharCode(...parts[0]);if(['NETSCAPE2.0','ANIMEXTS1.0'].includes(app)&&parts[1]?.[0]===1){const loops=parts[1][1]|(parts[1][2]<<8);loopCount=loops===0?0:loops+1;}}}continue;}
   if(type!==0x2c)throw Error('Invalid GIF block');need(9);at+=8;const flags=byte();if(flags&128)at+=3*(1<<((flags&7)+1));byte();blocks();
   frames.push({index:frames.length,time:time/1000,duration:delay/1000});time+=delay;delay=100;if(frames.length>2000||time>86400000)throw Error('GIF timeline exceeds this preview limit');
  }
  if(!ended||!frames.length)throw Error('Incomplete GIF');return {width,height,frames,duration:time/1000,loopCount};
 }
 root.TonfeldGifTimeline=parseGifTimeline;if(typeof module!=='undefined')module.exports={parseGifTimeline};
})(globalThis);
