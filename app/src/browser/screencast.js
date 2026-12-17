'use strict';

function summary(data){
    const r=data.recording||data, c=r.config||{};
    const tracks=Array.isArray(data.tracks)?data.tracks:[];
    const v=tracks.find(t=>t.type==='video'),count=tracks.filter(t=>t.type==='audio').length;
    const source=['screen','window','tab'].includes(r.source)?r.source:'';
    const names=[c.audio?(source==='tab'?'Tab':source?'System':'Source'):null,c.mic?'Mic':null];
    const enabled=names.filter(Boolean);
    const quiet=names.filter((name,i)=>name&&r.peaks?.[i]===0);
    const markers=r.markers||data.markers;
    return {source,markers:Array.isArray(markers)?markers.length:0,recovered:data.recovered===true,
        size:v?.width&&v.height?[v.width,v.height]:null,
        audio:enabled.join(' + ')||(count?'Audio':'Silent'),
        warning:enabled.length>count?'Missing audio track':quiet.length?'No '+quiet.join(' or ').toLowerCase()+' level detected':''};
}
function live(j){
    const meter=i=>j.phase==='paused'?0:j.levels?.[i]||0;
    return {source:j.config?.audio?(j.surface?'System':'Tab'):null,mic:j.config?.mic?meter(1):null};
}
function progress(duration,report){
    let rest='',last=-1;
    return chunk=>{
        const lines=(rest+chunk).split('\n');rest=lines.pop();
        for(const line of lines){
            if(!line.startsWith('out_time_us=')||!(duration>0))continue;
            const n=Math.min(99,Math.floor(Number(line.slice(12))/10000/duration));
            if(n>last){last=n;report(n)}
        }
    };
}
module.exports={summary,live,progress};
