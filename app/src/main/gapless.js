const fs=require('node:fs');
const path=require('node:path');
const {signature}=require('./file_media');
const {AUDIO_TYPES}=require('./local_library');

// Pin at most one neighbour, with no new path authority for the renderer.
function neighbour(player){
    if(!player?.current || player.shuffle || player.current.kind==='video')return;
    const ids=player.queueIds;
    const at=ids.indexOf(player.current.id);
    if(at<0 || at+1>=ids.length)return;
    const row=player.library.tracks.find(t=>t.id===ids[at+1]);
    if(!row||row.available===false||row.kind==='video'||!AUDIO_TYPES[path.extname(row.filePath).toLowerCase()])return;
    return row;
}
function validate(row,stat){
    if(!stat.isFile()||!stat.size||fs.realpathSync(row.filePath)!==row.filePath)return false;
    if(row.signature)return row.signature===signature(stat);
    if(!row.root)return false;
    const rel=path.relative(row.root,row.filePath);
    return !!rel && !path.isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+path.sep) &&
        row.size===stat.size && row.mtimeMs===stat.mtimeMs;
}
class Gapless {
    constructor(engine,player){this.engine=engine;this.player=player;}
    sync(){
        const n=this.engine;
        if(!n.player||!n.loaded||!this.player||this.player.current?.id!==n.id||this.switching)return;
        const row=!n.rangeLoop&&n.profile?.gapless&&n.source.mediaType==='audio'&&neighbour(this.player);
        if(this.next && this.next.row===row)return;
        if(this.next){
            n.player.queueAudio();
            this.close();
        }
        if(!row)return;
        let fd;
        try{
            fd=fs.openSync(row.filePath,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
            const stat=fs.fstatSync(fd);
            if(!validate(row,stat)||this.player.hasResume?.(row.filePath,signature(stat)))return;
            n.player.queueAudio(fd);
            this.next={fd,row,signature:signature(stat)};
            fd=undefined;
        }catch{/* Unavailable tracks follow ordinary queue validation. */}
        finally{if(fd!==undefined)fs.closeSync(fd);}
    }
    close(){
        if(this.next)fs.closeSync(this.next.fd);
        this.next=null;
    }
    advance(){
        const n=this.engine,next=this.next;
        if(!next)return;
        const row=neighbour(this.player);
        if(row!==next.row||!validate(row,fs.statSync(row.filePath))||signature(fs.fstatSync(next.fd))!==next.signature)
            throw Error('Queued audio changed. Refresh the queue.');
        this.switching=true;
        try {
            // Let the normal EOF path clear resume, publish the next selection and
            // update history. The synchronous load event adopts the open decoder.
            this.player.receive({...n.state,id:n.id,revision:n.revision,playing:false,ended:true});
        }finally{this.switching=false;}
        if(this.next)throw Error('Queue changed during audio transition.');
    }
    adopt(command){
        if(!this.switching||this.next?.row.id!==command.id)return false;
        const n=this.engine;
        fs.closeSync(n.fd);
        n.fd=this.next.fd;
        n.item={filePath:this.next.row.filePath,signature:this.next.signature};
        this.next=null;
        n.source={...command};n.id=command.id;n.revision=command.revision;
        n.loaded=n.atEnd=n.manual=false;
        n.handoff=true;
        n.seekTarget=null;n.pendingReplay='';
        n.state={positionSec:0,durationSec:0,playing:n.wantPlay};
        n.tracks=new (require('./media_tracks').TrackSession)();
        return true;
    }
}
module.exports={Gapless,neighbour};
