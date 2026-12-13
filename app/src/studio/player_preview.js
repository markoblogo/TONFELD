const fs=require('node:fs');
const {NativeMedia}=require('../main/native_media');
const {signature}=require('../main/file_media');
const {failure}=require('../studio-prototype/session');

function applyTracks(n,choice,external) {
    for(const [type,key,track] of [['audio','aid',choice.audio],['sub','sid',choice.sub]]) {
        if(track?.digest) {
            if(!external || require('node:crypto').createHash('sha256').update(external.text).digest('hex')!==track.digest)
                throw failure('REATTACH_SUBTITLE_IN_PLAYER');
            n.tracks.add(n.player,external);
        } else {
            const row=track && n.player.tracks().rows.find(t=>t.type===type && t.external!=='yes' && Number(t['ff-index'])===track.index);
            if(track && !row) throw failure('TRACK_UNAVAILABLE');
            n.tracks.change(n.player,key,row?Number(row.id):0);
        }
    }
    n.tracks.change(n.player,'audio-delay',choice.audioDelay);
    n.tracks.change(n.player,'sub-delay',choice.subDelay);
}

class PlayerPreview {
    constructor(w,window) { this.w=w; this.window=window; this.serial=0; }
    stop() {
        const n=this.native;
        this.native=null;
        if(!n) return;
        const timeSec=n.state.positionSec;
        n.close();
        this.w.reportPreview({materialId:n.id,timeSec,playing:false});
        return timeSec;
    }
    async control({action,timeSec}, controls) {
        const w=this.w, m=w.material, choice=w.record.player;
        if(action==='pause') return {playing:false,timeSec:this.stop()??timeSec};
        if(!this.window.active) throw failure('OPEN_STUDIO_FIRST');
        if(this.native) return {playing:true,timeSec:this.native.state.positionSec};
        const runtime={...(w.playerRuntime?.id===w.record.id ? w.playerRuntime : {}),...controls};
        let error;
        const n=this.native=new NativeMedia({
            visible:()=>this.window.active && this.native===n && !!m.video,
            view:()=>{},
            send:frame=>this.window.webContents.send('studio:player-frame',frame),
            report:s=>{
                if(this.native!==n || w.material!==m) return;
                if(s.error) error=failure('PREVIEW_FAILED');
                if(n.loaded) w.reportPreview({materialId:m.id,timeSec:s.positionSec,playing:s.playing});
                if(s.error || s.ended) setImmediate(()=>{if(this.native===n)this.stop();});
            }
        });
        try {
            const version=signature(fs.statSync(m.file));
            await w.engine.validateSource();
            if(this.native!==n) throw failure('CANCELLED');
            n.setViewport({width:960,height:540});
            n.load({filePath:m.file,signature:version},{id:m.id,revision:++this.serial,volume:runtime.volume??0.5,
                muted:runtime.muted,mediaType:m.video?'video':'audio',initialPosition:timeSec});
            const deadline=Date.now()+10000;
            while(!n.loaded && !error && this.native===n && Date.now()<deadline)
                await new Promise(resolve=>setTimeout(resolve,20));
            if(error || !n.loaded || this.native!==n) throw error||failure('PREVIEW_NOT_READY');
            if(runtime.output && runtime.output!=='auto') n.player.setAudioDevice(runtime.output);
            applyTracks(n,choice,runtime.external);
            n.command({action:'play',revision:n.revision});
            return {playing:true,timeSec};
        } catch(e) { if(this.native===n)this.stop(); throw e; }
    }
}
module.exports={PlayerPreview,applyTracks};
