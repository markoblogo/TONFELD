// Private PLAYER commands. Keep session choices out of saved volume and public APIs.
class LocalControls {
    constructor() {
        this.speed = 1;
        this.muted = false;
    }
    apply(command) {
        if (command.action === 'load' || command.action === 'volume') {
            return { ...command, speed: this.speed, muted: this.muted };
        }
        return command;
    }
    dispatch(player, data, nativeVideo) {
        const item = player.current;
        if (!item || item.available === false || data?.id !== item.id || data.revision !== player.revision) return null;
        const emit = (action, extra = {}) => player.emit('audio', { action, revision: player.revision, ...extra });
        if (data.action !== 'jump') this.jump = null;
        switch (data.action) {
        case 'toggle':
            player.command({cmd:'playPause'});
            break;
        case 'jump': {
            const duration = player.state.durationSec;
            if (![-30,-5,5,30].includes(data.seconds) || !Number.isFinite(duration) || duration <= 0) return null;
            // A second key press can arrive before mpv acknowledges the first seek.
            const now = performance.now(), last = this.jump;
            const pending = last && last.player === player && last.revision === player.revision &&
                now - last.time < 300 && Math.abs(last.target - player.state.positionSec) > 0.5;
            const base = pending ? last.target : player.state.positionSec;
            const target = Math.max(0, Math.min(duration, base + data.seconds));
            this.jump = {player,revision:player.revision,time:now,target};
            player.command({cmd:'seek',valueSec:target});
            break;
        }
        case 'gain': {
            if (item.ext === 'gif' || ![-1,1].includes(data.direction)) return null;
            const volume = Math.max(0, Math.min(1, Math.round(player.volume * 100 + data.direction * 5) / 100));
            player.command({cmd:'setVolume',value:volume});
            return {speed:this.speed, muted:this.muted, volume};
        }
        case 'rateStep': {
            if (![-1,1].includes(data.direction)) return null;
            const {rates} = require('../renderer/player_input');
            const rate = data.direction > 0 ? rates.find(n => n > this.speed) : rates.findLast(n => n < this.speed);
            if (rate) { this.speed = rate; emit('speed', {speed:rate}); }
            break;
        }
        case 'stop':
            emit('stop');
            break;
        case 'mute':
            if (item.ext === 'gif') return null;
            this.muted = !this.muted;
            emit('volume', {volume: player.volume, muted: this.muted});
            break;
        case 'speed':
            if (!Number.isFinite(data.speed) || data.speed < 0.25 || data.speed > 4) return null;
            this.speed = data.speed;
            emit('speed', {speed: this.speed});
            break;
        case 'frame':
            if (item.kind !== 'video' || (!nativeVideo && item.ext !== 'gif') ||
                ![-1, 1].includes(data.direction) || !player.state.durationSec) return null;
            emit('frame', {direction: data.direction});
            break;
        default: return null;
        }
        return {speed:this.speed, muted:this.muted};
    }
}
module.exports = {LocalControls};

