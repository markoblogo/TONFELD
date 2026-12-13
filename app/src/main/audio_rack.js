const {createHash}=require('node:crypto');
const {normalize,bands,curve,presets}=require('./audio_profile');
const deviceKey=name=>name==='auto'?'auto':createHash('sha256').update(name).digest('hex');
function outputs(rows){
    const choices=new Map([['auto',{name:'auto',label:'System default'}]]);
    for(const device of rows||[]){
        const name=device?.name;
        if(typeof name!=='string'||!/^coreaudio\/[^\x00-\x1f]{1,512}$/.test(name))continue;
        const label=String(device.description||'Audio output').replace(/[\x00-\x1f]/g,' ').slice(0,100);
        choices.set(deviceKey(name),{name,label});
    }
    return choices;
}
function patchFor(request,choices){
    const value=request?.value;
    switch(request?.action){
    case 'eq':case 'gapless':
        if(typeof value==='boolean')return {[request.action]:value};
        break;
    case 'preset':
        if(typeof value==='string'&&(value==='Custom'||Object.hasOwn(presets,value)))return {preset:value,eq:true};
        break;
    case 'curve':
        if(Array.isArray(value)&&value.length===bands.length&&bands.every((_,i)=>Number.isInteger(value[i])&&Math.abs(value[i])<=6))
            return {preset:'Custom',custom:value.slice(),eq:true};
        break;
    case 'gain':
        if(['no','track','album'].includes(value))return {gain:value};
        break;
    case 'output':
        if(choices.has(value))return {output:choices.get(value).name};
    }
    throw Error('Invalid audio control');
}
function snapshot(raw,choices,visible,message=''){
    const s=normalize(raw);
    return {visible,message,eq:s.eq,gapless:s.gapless,gain:s.gain,preset:s.preset,curve:curve(s),bands,
        presets:[...Object.keys(presets),'Custom'],output:deviceKey(s.output),
        devices:Array.from(choices,([id,d])=>({id,label:d.label}))};
}
function scan(engine){
    if(engine?.player)return engine.player.audioDevices();
    const {NativeMedia,binding}=require('./native_media');
    if(!NativeMedia.available())return null;
    const probe=new (require(binding).MpvPlayer)({mode:'software'});
    try{return probe.audioDevices();}finally{probe.destroy();}
}
module.exports={outputs,patchFor,snapshot,scan};
