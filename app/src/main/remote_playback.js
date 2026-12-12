// Claim system commands only after playback starts. Reject callbacks from an old owner.
class RemotePlayback {
    constructor(bindings, context) {
        this.bindings=bindings;
        this.context=context;
        this.release();
    }
    release() {
        if (this.owner) this.bindings.bindRemote(null);
        this.owner=null;
        this.last=null;
        this.ready=false;
    }
    update() {
        const {player,source,speed=1}=this.context();
        if (!player?.current || player.current.available===false || player.state.error) return this.release();
        const {playing,durationSec=0,positionSec=0}=player.state;
        if (this.owner && this.owner.player!==player) this.release();
        if (!this.owner) {
            if (!playing) return;
            const owner={player};
            if (!this.bindings.bindRemote(action=>{
                if (owner!==this.owner || player!==this.context().player || !player.current) return;
                const running=source==='radio'?player.wanted:player.state.playing;
                if (action==='play' && running || action==='pause' && !running) return;
                if (['play','pause','playPause','next','prev'].includes(action))
                    player.command({cmd:action==='play'?'playPause':action});
            })) return;
            this.owner=owner;
        }
        const now=Date.now();
        const previous=this.last;
        if (previous && previous.revision===player.revision && previous.playing===playing &&
            previous.durationSec===durationSec && previous.speed===speed &&
            Math.abs(previous.positionSec+(playing?(now-previous.now)*speed/1000:0)-positionSec)<.5) return;
        const track=player.track();
        if (!track) return this.release();
        this.ready=this.bindings.publishRemote(String(track.title||'TONFELD').slice(0,300),
            String(track.artist||'').slice(0,300),!!playing,durationSec,positionSec,speed);
        this.last={now,playing,durationSec,positionSec,speed,revision:player.revision};
    }
}
module.exports={RemotePlayback};

