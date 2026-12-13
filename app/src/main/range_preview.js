const {spawn}=require('node:child_process');
const {tools}=require('../studio-prototype/media');

// Keep a single decoder. Only the trusted main process supplies the filename.
class Thumbnails {
    constructor() {this.cache=new Map();}
    cancel() {
        this.child?.kill('SIGKILL');
        this.child=null;
    }
    reset() {this.cancel();this.cache.clear();}
    async get(link,time) {
        this.cancel();
        link.guard();
        const key=link.key+'@'+time.toFixed(3);
        if(this.cache.has(key)) return this.cache.get(key);
        const child=this.child=spawn(tools.ffmpeg,['-v','error','-nostdin','-threads','1',
            '-protocol_whitelist','file,pipe,fd','-ss',time.toFixed(3),'-i',link.file,
            '-map','0:V:0','-an','-sn','-frames:v','1','-filter_threads','1',
            '-vf','scale=160:90:force_original_aspect_ratio=decrease,pad=160:90:(ow-iw)/2:(oh-ih)/2',
            '-threads','1','-pix_fmt','rgba','-f','rawvideo','pipe:1'],{stdio:['ignore','pipe','ignore']});
        const data=await new Promise(resolve=>{
            const chunks=[];
            const timer=setTimeout(()=>child.kill('SIGKILL'),4000);
            child.stdout.on('data',chunk=>chunks.push(chunk));
            child.once('error',()=>{clearTimeout(timer);resolve(null);});
            child.once('close',code=>{clearTimeout(timer);resolve(code===0?Buffer.concat(chunks):null);});
        });
        if(this.child!==child)return null;
        this.child=null;
        if(data?.length!==160*90*4)return null;
        link.guard();
        if(this.cache.size>=24)this.cache.delete(this.cache.keys().next().value);
        this.cache.set(key,data);
        return data;
    }
}

class RangeLoop {
    stop() {
        const {native,player,backend}=this;
        this.key=null;this.native=this.player=this.backend=null;
        if(player) {
            if(!backend && player.previewRange?.revision===player.revision)
                player.emit('audio',{action:'range-loop',revision:player.revision,range:null});
            player.previewRange=null;
        }
        if(native) {
            native.rangeLoop=false;
            if(backend && native.player===backend) {
                try {backend.setRangeLoop();} catch {native.wantPlay=false;native.player.pause();}
                native.chain.sync();
            }
        }
    }
    play(link,range,native) {
        this.stop();
        link.guard();
        const {startSec,endSec}=range;
        const player=link.transport;
        this.player=player;
        this.key=link.key;
        try {
            if(native?.loaded && native.player) {
                this.native=native;
                this.backend=native.player;
                native.rangeLoop=true;
                native.chain.sync();
                native.player.setRangeLoop(startSec,endSec);
            }
            player.previewRange={...range,id:player.current.id,revision:player.revision,native:!!this.backend};
            if(!this.backend)player.emit('audio',{action:'range-loop',revision:player.revision,range});
            player.command({cmd:'seek',valueSec:startSec});
            if(!player.state.playing)player.command({cmd:'playPause'});
        } catch(e) {this.stop();throw e;}
    }
}
module.exports={Thumbnails,RangeLoop};
