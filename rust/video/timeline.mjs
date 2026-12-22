// Isolated 0.44-A reference model. No renderer, file access or production IPC.
import {rate,splitPCM} from '../../app/src/studio-prototype/audio_pcm.mjs';
import audio from '../../app/src/studio-prototype/audio_store.cjs';

const natural=n=>Number.isSafeInteger(n)&&n>=0;
function requireValue(ok,code='INVALID_TIMELINE'){
    if(!ok)throw Error(code);
}
export function sample(frame,{num,den}){
    requireValue(natural(frame)&&natural(num)&&natural(den)&&den>0&&num>=den&&num/den<=240);
    const n=BigInt(num);
    const value=Number((BigInt(frame)*BigInt(rate)*BigInt(den)+n/2n)/n);
    requireValue(natural(value));
    return value;
}

export function validate(p){
    requireValue(p.schema==='tonfeld-video/1'&&Array.isArray(p.video));
    sample(0,p.fps);
    if(p.audio)audio.validate(p.audio);
    const ids=new Set(),links=new Set(),ends=new Map();
    for(const c of [...p.video].sort((a,b)=>a.at-b.at)){
        requireValue(typeof c.id==='string'&&c.id.length>0&&!ids.has(c.id));
        ids.add(c.id);
        const asset=Object.hasOwn(p.assets,c.asset)&&p.assets[c.asset];
        requireValue(asset&&natural(asset.frames)&&[c.at,c.lane,c.start,c.end].every(natural)
            &&c.start<c.end&&c.end<=asset.frames&&natural(c.at+c.end-c.start));
        requireValue(c.at>=(ends.get(c.lane)??0),'OVERLAP');
        const end=c.at+c.end-c.start;
        ends.set(c.lane,end);
        if(c.link!=null){
            const a=p.audio?.clips[c.link];
            requireValue(natural(c.link)&&a&&!links.has(c.link)&&a.at===sample(c.at,p.fps)
                &&a.at+(a.end-a.start)===sample(end,p.fps),'LINK_DRIFT');
            links.add(c.link);
        }
    }
}

export function split(project,id,at,rightId){
    validate(project);
    const p=structuredClone(project);
    const c=p.video.find(v=>v.id===id);
    requireValue(c&&natural(at)&&at>c.at&&at<c.at+(c.end-c.start),'INVALID_CUT');
    const start=c.start+(at-c.at);
    const right={...c,id:rightId,at,start};
    c.end=start;
    if(c.link!=null){
        const clips=p.audio.clips;
        requireValue(clips.length<256,'AUDIO_CLIP_LIMIT');
        const [left,tail]=splitPCM(clips[c.link],sample(at,p.fps));
        clips[c.link]=left;
        right.link=clips.push(tail)-1;
    }
    p.video.push(right);
    validate(p);
    return p;
}
