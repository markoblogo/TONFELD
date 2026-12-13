const path=require('node:path');
const {snapshot}=require('../studio/player_link');
const {prepare,interval,saveReview,exportFile,readRange}=require('../studio/player_tools');

const time=t=>t.toFixed(3)+' s';
const formats={png:'Save Frame',wav:'Export Audio',mp4:'Export Clip',gif:'Export GIF'};
class QuickTools {
    constructor(host) {
        this.host=host;
        const {Thumbnails,RangeLoop}=require('./range_preview');
        this.thumbs=new Thumbnails();
        this.loop=new RangeLoop();
    }
    selection() {
        const {player,native}=this.host.source();
        if(!player?.current || player.current.available===false || !player.state.durationSec) {
            if(this.loop.key)this.resetPreview();
            return null;
        }
        const ref=player.current.id+':'+player.revision;
        if(this.ref!==ref) {
            this.ref=ref;
            this.resetPreview();
            this.mark=null;
        }
        if(this.loop.key && (this.loop.player!==player || this.loop.backend && this.loop.backend!==native?.player)) this.loop.stop();
        return {ref,duration:player.state.durationSec,video:player.current.kind==='video',
            start:this.mark?.start??null,end:this.mark?.range?.endSec??null,loop:!!this.loop.key,busy:!!this.job};
    }
    resetPreview() {
        this.loop.stop();
        this.thumbs.reset();
        this.cached=null;
    }
    async timeline(data) {
        const state=this.selection();
        if(data?.action==='state')return state;
        if(!state || data?.ref!==state.ref)return null;
        if(data.action==='leave'){this.thumbs.cancel();return null;}
        if(data.action==='thumbnail'){
            if(!state.video || !Number.isFinite(data.time) || data.time<0 || data.time>state.duration)return null;
            return this.thumbs.get(this.current(),Math.min(data.time,Math.max(0,state.duration-.05)));
        }
        if(this.job || this.draft)return state;
        if(['in','out','loop','clear','restore'].includes(data.action))await this.start(data.action);
        if(data.action==='drag' && Number.isFinite(data.start) && data.start>=0 && data.start<state.duration &&
            (data.end===null || Number.isFinite(data.end) && data.end>data.start && data.end<=state.duration+1e-6) &&
            state.start!==null && (state.end===null)===(data.end===null)) await this.start('drag',data);
        return this.selection();
    }

    current() {
        const {player,native}=this.host.source();
        const gif=player?.current?.ext==='gif';
        const link=snapshot(player,native,()=>{
            const now=this.host.source();
            return !!player && player===now.player && native===now.native;
        },gif);
        link.key=JSON.stringify([player.current.id,player.revision,link.file,link.choice.defaultAudio?'default':link.choice.audio?.index]);
        if(this.ref!==player.current.id+':'+player.revision) this.selection();
        if(this.mark && this.mark.key!==link.key) {
            this.mark=null;
            this.loop.stop();
            this.host.changed?.();
        }
        return link;
    }
    menu() {
        const item=(label,name,enabled=true)=>({label,enabled,click:()=>this.start(name)});
        if(this.job) return [item('Cancel Current Task','cancel')];
        if(this.draft) return [{label:'Finish the current note first',enabled:false}];
        let link;
        try {link=this.current();} catch(e) {return [{label:'Open a local file first',enabled:false}];}
        const video=link.transport.current.kind==='video';
        const audio=link.choice.defaultAudio || !!link.choice.audio;
        const range=this.mark?.range;
        return [item('Save Frame as PNG…','png',video),item('Add Note at Cursor…','note'),
            {type:'separator'},item('Set In'+(this.mark?'  ·  '+time(this.mark.start):''),'in'),
            item('Set Out'+(range?'  ·  '+time(range.endSec):''),'out',!!this.mark),
            item(this.loop.key?'Stop Range Loop':'Loop Selection','loop',!!range),
            item('Restore Saved Range','restore',!this.mark),item('Clear Selection','clear',!!this.mark),{type:'separator'},
            ...(range?[{label:'Selection  ·  '+time(range.endSec-range.startSec),enabled:false}]:[]),
            item('Export Audio · WAV…','wav',!!range&&audio),
            item('Export Clip · MP4…','mp4',!!range&&video),
            item('Export GIF…','gif',!!range&&video)];
    }
    start(action,text) {
        if(action==='cancel') {this.job?.abort();return this.pending;}
        if(this.job) return this.pending;
        const controller=this.job=new AbortController();
        this.pending=this.execute(action,text,controller.signal).catch(e=>{
            if(action==='save-note') this.draft=null;
            this.host.notice(controller.signal.aborted?'Cancelled':e.code==='EEXIST'?'File exists. Choose a new name.':e.message);
        }).finally(()=>{this.job=null;this.pending=null;this.host.changed?.();});
        this.host.changed?.();
        return this.pending;
    }
    async execute(action,text,signal) {
        const link=action==='save-note'?this.draft:this.current();
        if(!link) throw Error('Open a new note first.');
        link.guard();
        const t=link.choice.cursor;
        if(action==='note') {
            this.draft=link;
            this.host.prompt(time(t));
            return;
        }
        if(action==='loop') {
            if(this.loop.key)this.loop.stop();
            else if(this.mark?.range)this.loop.play(link,this.mark.range,this.host.source().native);
            return;
        }
        if(action==='drag' && this.mark?.key!==link.key) throw Error('Selection changed.');
        if(action==='in' || action==='drag' && text.end===null) {
            this.loop.stop();
            if(action==='drag'){this.mark.start=text.start;return;}
            this.mark={key:link.key,start:t};
            this.host.notice('In · '+time(t));
            return;
        }
        if(action==='out' && (!this.mark || t<=this.mark.start)) throw Error('Move past In before setting Out.');
        if(action==='clear' && !this.mark?.range) {this.mark=null;this.host.notice('Selection cleared');return;}
        const range=this.mark?.range;
        let destination;
        if(Object.hasOwn(formats,action)) {
            if(action!=='png' && !range) throw Error('Set In and Out first.');
            destination=await this.host.choose(formats[action],path.parse(link.file).name+'-'+(action==='png'?t:range.startSec).toFixed(3)+'.'+action,action);
            if(!destination) return;
        }
        signal.throwIfAborted();
        this.host.notice('Checking source…');
        let engine;
        if(action==='drag' && this.cached?.key===link.key) {
            engine=this.cached.engine;
            await engine.validateSource();
            link.guard();
        } else {
            engine=await prepare(link,signal);
            if(['out','drag','restore'].includes(action))this.cached={key:link.key,engine};
        }
        signal.throwIfAborted();
        if(destination) {
            this.host.notice('Saving '+action.toUpperCase()+'…');
            await exportFile(engine,link,action,range,destination,signal);
            this.host.notice('Saved · '+path.basename(destination));
            return;
        }
        const target=this.host.store();
        if(action==='restore') {
            const saved=readRange(target,engine);
            if(!saved) throw Error('No saved range for this file and audio track.');
            const next=interval(engine.material,saved.startSec,saved.endSec);
            this.mark={key:link.key,start:next.startSec,range:next};
            this.host.notice('In '+time(next.startSec)+' · Out '+time(next.endSec));
        } else if(action==='save-note') {
            if(typeof text!=='string') throw Error('Invalid note.');
            saveReview(target,engine,link,{text});
            this.draft=null;
            this.host.notice('Note saved · '+time(t));
        } else if(action==='out'||action==='clear'||action==='drag') {
            const next=action==='drag'?interval(engine.material,text.start,text.end):
                action==='out'?interval(engine.material,this.mark.start,t):null;
            const repeat=!!this.loop.key;
            saveReview(target,engine,link,{range:next});
            this.mark=next?{key:link.key,start:next.startSec,range:next}:null;
            if(repeat) {
                if(next && link.transport.state.playing)this.loop.play(link,next,this.host.source().native);
                else this.loop.stop();
            }
            this.host.notice(next?'In '+time(next.startSec)+' · Out '+time(next.endSec):'Selection cleared');
        }
    }
}
module.exports={QuickTools};
