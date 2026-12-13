const bands = [31,63,125,250,500,1000,2000,4000,8000,16000];
const presets = {
    Flat: bands.map(()=>0),
    Bass: [4,4,3,1,0,0,0,0,0,0],
    Voice: [-4,-3,-2,0,1,2,3,2,0,-1],
    Warm: [1,2,2,1,0,0,-1,-1,-2,-2],
    Clarity: [-2,-1,0,0,0,1,2,2,1,0]
};
const modes = ['no','track','album'];
const minutes = [15,30,45,60,90,120];
function normalize(raw) {
    const s=raw || {};
    return {
        gain:modes.includes(s.gain)?s.gain:'no',
        eq:s.eq===true,
        preset:typeof s.preset==='string'&&(Object.hasOwn(presets,s.preset)||s.preset==='Custom')?s.preset:'Flat',
        custom:bands.map((_,i)=>{
            const x=s.custom?.[i];
            return Number.isInteger(x)&&Math.abs(x)<=6?x:0;
        }),
        output:typeof s.output==='string'&&/^coreaudio\/[^\x00-\x1f]{1,512}$/.test(s.output)?s.output:'auto',
        gapless:s.gapless===true,
        minutes:minutes.includes(s.minutes)?s.minutes:30
    };
}
function curve(s){return s.preset==='Custom'?s.custom:presets[s.preset];}
function filter(raw){
    const s=normalize(raw);
    const gains=curve(s);
    const stages=[];
    // mpv's volume stage follows af. Apply FFmpeg ReplayGain before
    // equalization so the limiter sees the complete processed signal.
    if(s.gain!=='no')stages.push('volume=replaygain='+s.gain+':replaygain_noclip=1');
    if(s.eq&&gains.some(Boolean)){
        stages.push('volume=-'+Math.max(0,...gains)+'dB');
        gains.forEach((g,i)=>{
            if(g)stages.push('equalizer=f='+bands[i]+':t=o:w=1:g='+g);
        });
    }
    if(!stages.length)return '';
    stages.push('alimiter=limit=0.95:attack=5:release=50:level=0:latency=1');
    return 'lavfi=['+stages.join(',')+']';
}
function needsNative(s){return s && (s.gain!=='no'||s.eq||s.gapless||!!(s.output&&s.output!=='auto'));}
class SleepTimer {
    constructor(pause,changed){this.pause=pause;this.changed=changed;}
    cancel(){clearTimeout(this.timer);this.deadline=0;}
    start(value){
        if(!minutes.includes(value))return;
        this.cancel();
        this.deadline=Date.now()+value*60000;
        this.timer=setTimeout(()=>this.check(),value*60000);
        this.timer.unref();
    }
    check(){
        if(!this.deadline||Date.now()<this.deadline)return;
        this.cancel();this.pause();this.changed();
    }
}
const db=x=>(x>0?'+':'')+x+' dB';
function audioMenu(raw,change,timer,refresh){
    const s=normalize(raw), gains=curve(s);
    const radio=(label,checked,click)=>({label,checked,type:'radio',click});
    const select=(label,checked,click)=>({label,checked,type:'checkbox',click});
    const until=timer.deadline?new Date(timer.deadline).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):'';
    return {label:'Audio',submenu:[
        {label:'Local playback',enabled:false},
        {label:'ReplayGain',submenu:modes.map((gain,i)=>radio(['Off','Track','Album'][i],s.gain===gain,()=>change({gain})))},
        select('Equalizer',s.eq,()=>change({eq:!s.eq})),
        {label:'Preset · '+s.preset,submenu:[...Object.keys(presets),'Custom'].map(preset=>radio(preset,preset===s.preset,()=>change({preset,eq:true})))},
        {label:'Adjust bands',submenu:bands.map((hz,i)=>({
            label:(hz>=1000?hz/1000+' kHz':hz+' Hz')+'   '+db(gains[i]),
            submenu:Array.from({length:13},(_,j)=>radio(db(6-j),gains[i]===6-j,()=>{
                const custom=gains.slice();custom[i]=6-j;change({preset:'Custom',custom,eq:true});
            }))
        }))},
        select('Gapless playback',s.gapless,()=>change({gapless:!s.gapless})),
        {type:'separator'},
        {label:'Sleep timer'+(until?' · '+until:''),submenu:[
            {label:'Start · '+s.minutes+' min',click:()=>{timer.start(s.minutes);refresh();}},
            {label:'Cancel timer',enabled:!!until,click:()=>{timer.cancel();refresh();}},
            {type:'separator'},
            ...minutes.map(m=>radio(m+' min',s.minutes===m,()=>{timer.start(m);change({minutes:m});}))
        ]}
    ]};
}
module.exports={bands,presets,curve,audioMenu,normalize,filter,needsNative,SleepTimer};
