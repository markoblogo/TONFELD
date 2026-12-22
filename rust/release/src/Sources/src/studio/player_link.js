const rustReview = require('./review.cjs');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {signature} = require('../main/file_media');
const {StudioSession, failure} = require('../studio-prototype/session');

function snapshot(transport, native, current, allowGif=false) {
    const item = transport?.current;
    const gif=allowGif && item?.ext==='gif' && !!item.signature;
    const html = gif || (!native && item?.root && !item.signature);
    if (!item?.filePath || (!html && (!native?.loaded || native.id !== item.id || native.revision !== transport.revision)))
        throw failure('PLAYER_NOT_READY', 'Open a local file and wait for playback to load.');
    const {filePath:file} = item;
    if(html && !gif) {
        const rel=path.relative(item.root,file);
        if(!rel || rel==='..' || rel.startsWith('..'+path.sep) || path.isAbsolute(rel)) throw failure('OUTSIDE_ROOT');
    }
    const version = html ? signature(fs.statSync(file)) : native.item.signature, revision = transport.revision;
    function guard() {
        if (!current() || transport.current !== item || transport.revision !== revision || item.available === false)
            throw failure('PLAYER_CHANGED');
        const stat = fs.statSync(file);
        if (fs.realpathSync(file)!==file || signature(stat)!==version ||
            (item.signature ? item.signature!==version : stat.size!==item.size || stat.mtimeMs!==item.mtimeMs))
            throw failure('SOURCE_CHANGED');
    }
    guard();
    const tracks = html ? {rows:[]} : native.player.tracks();
    let external;
    function selected(type) {
        const row = tracks.rows.find(t=>t.type===type && t.selected==='yes');
        if (!row) return null;
        const id = Number(row.id);
        if (row.external==='yes') {
            external = native.tracks.external.get(id);
            if (type!=='sub' || !external) throw failure('EXTERNAL_TRACK_UNAVAILABLE');
            return {id, digest:createHash('sha256').update(external.text).digest('hex')};
        }
        const index = Number(row['ff-index']);
        if (!Number.isSafeInteger(index) || index<0) throw failure('TRACK_UNAVAILABLE');
        return {id,index};
    }
    const choice = {sourceId:item.id,defaultAudio:!!html && !gif,audio:selected('audio'), sub:selected('sub'), audioDelay:tracks['audio-delay']||0,
        subDelay:tracks['sub-delay']||0, cursor:transport.state.positionSec};
    if (!Number.isFinite(choice.cursor)) throw failure('PLAYER_NOT_READY');
    return {file, guard, choice, external, transport, volume:transport.volume, muted:native?.source.muted};
}

function inspector(inspect, choice) {
    const probe = inspect || require('../studio-prototype/media').inspectMedia;
    return (file,options={})=>probe(file, {...options,audioIndex:choice.defaultAudio ? undefined : choice.audio?.index ?? null, allowAudio:true});
}
async function fromPlayer(w, link) {
    w.check(w.revision);
    await w.exclusive(async()=>{
        link.guard();
        w.flushPreview();
        const {file,choice} = link;
        const root = path.dirname(file);
        const engine = new StudioSession({root,output:require('./jobs.cjs').location(w.directory),
            inspectMedia:inspector(w.options.inspectMedia,choice), render:w.options.render});
        engine.allowedFile=file;
        const resolve=engine.resolve.bind(engine);
        engine.resolve=async input=>{
            const real=await resolve(input);
            if(engine.allowedFile && real!==file) throw failure('OUTSIDE_ROOT');
            return real;
        };
        w.pendingMediaEngine=engine;
        try {
            await engine.open(file);
            const m=engine.material;
            if(choice.defaultAudio && m.audio) choice.audio={id:1,index:m.audio.index};
            const timeSec=Math.max(m.frames[0]?.time||0,Math.min(choice.cursor,m.duration-1e-7));
            await engine.seek({timeSec,expectedRevision:engine.revision});
            link.guard();
            const data=structuredClone(w.store.data);
            let record=data.sessions.find(s=>s.player && !s.comparison && s.source?.file===file &&
                s.source.revision===m.revision && s.player.audio?.index===choice.audio?.index);
            if (!record) {
                if(data.sessions.length>=50) throw failure('SESSION_LIMIT');
                record=w.store.newSession(path.basename(file).slice(0,120),root);
                record.scope='file';
                record.source={file,revision:m.revision,summary:engine.state().material};
                rustReview.versions(record,[{...record.source,recordedAt:new Date().toISOString()}]);
                data.sessions.push(record);
            }
            engine.id=record.id;
            record.position=engine.position;
            record.player=choice;
            record.revision++;
            record.updatedAt=new Date().toISOString();
            data.activeId=record.id;
            data.generation++;
            w.store.save(data);
            w.saveError=null;
            w.engine=engine;
            w.collectionImage=null;
            w.playerRuntime={id:record.id,external:link.external,volume:link.volume,muted:link.muted};
            link.engine=engine;
            link.initial=engine.position;
        } catch(error) {
            w.pendingMediaEngine=null;
            if(w.material?.video) await w.engine.present(w.position?.frameIndex||0,{load:true}).catch(()=>{});
            else await w.options.clear?.();
            throw error;
        } finally { w.pendingMediaEngine=null; }
    });
}
function returnPosition(w,link) {
    if(w.engine!==link.engine || !w.position || w.engine.sourceError || w.position===link.initial) return;
    link.guard();
    const valueSec=w.position.requestedTime ?? w.position.actualTime ?? w.position.timeSec;
    if(Number.isFinite(valueSec)) {
        link.transport.pause();
        link.transport.command({cmd:'seek',valueSec});
    }
}
module.exports={snapshot,inspector,fromPlayer,returnPosition};
