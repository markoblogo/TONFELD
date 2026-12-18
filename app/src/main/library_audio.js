const fs = require('node:fs');
const path = require('node:path');
const { signature } = require('./file_media');
const { NativeMedia } = require('./native_media');
const {needsNative}=require('./audio_profile');
const { AUDIO_TYPES } = require('./local_library');

// Keep the library's stable track IDs, queue, bookmarks and revision checks.
// Chromium cannot decode AIFF. The renderer still gets the selection for controls.
class LibraryAudio {
    constructor(player, send, notice, Engine = NativeMedia) {
        this.player = player;
        this.send = send;
        this.notice = notice;
        this.Engine = Engine;
    }
    close() {
        this.engine?.close();
        this.engine = null;
    }
    applyProfile(profile, controls) {
        this.profile=profile;
        if(this.engine)return this.engine.applyProfile(profile);
        const p=this.player;
        if(!needsNative(profile)||!p.current||p.current.available===false)return;
        this.dispatch(controls.apply({action:'load',id:p.current.id,revision:p.revision,
            autoplay:p.state.playing,initialPosition:p.state.positionSec,volume:p.volume}));
    }
    dispatch(command) {
        if(command.action==='load'&&this.engine?.chain?.adopt({...command,mediaType:'audio'})){
            this.send({...command,backend:'mpv'});
            return;
        }
        if (command.action === 'load' || command.action === 'unload') this.close();
        const item = this.player.current;
        if (command.action !== 'load' || (!needsNative(this.profile) && !['audio/aiff','audio/x-ms-wma','audio/x-matroska','audio/ac3'].includes(AUDIO_TYPES[path.extname(item?.filePath || '').toLowerCase()]))) {
            if (this.engine) this.engine.command(command);
            else this.send(command);
            return;
        }
        this.send({ ...command, backend: 'mpv' });
        const report = state => {
            if (this.player.receive(state) && state.error) this.notice(state.error);
        };
        try {
            if (!this.Engine.available()) throw Error('Native audio is unavailable.');
            const relative = path.relative(item.root, item.filePath);
            if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) ||
                item.available === false || item.id !== command.id) throw Error('Unavailable track.');
            const stat = fs.lstatSync(item.filePath);
            if (!stat.isFile() || !stat.size || stat.size !== item.size || stat.mtimeMs !== item.mtimeMs) throw Error('Changed track.');
            this.engine = new this.Engine({ report, profile:this.profile, transport:this.player, view: () => {}, visible: () => false });
            this.engine.load({filePath:item.filePath, signature:signature(stat)}, {...command, mediaType:'audio'});
        } catch {
            this.close();
            report({id:command.id, revision:command.revision, positionSec:0, durationSec:0, playing:false,
                error:'Cannot open audio. Check the file, native player and library, then refresh.'});
        }
    }
}
module.exports = { LibraryAudio };
