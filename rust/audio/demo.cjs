// Bundle the same isolated STUDIO controls into a local file for owner review.
const fs=require('node:fs');
const read=name=>fs.readFileSync(__dirname+'/../../app/src/studio-prototype/'+name,'utf8');
const desk=read('index.html').match(/<dialog id="audio-desk"[\s\S]*?<\/dialog>/)[0];
const css=read('style.css').split('\n#audio-desk{')[1];
const pcm=read('audio_pcm.mjs').replace(/^export /gm,'');
const editor=read('audio_editor.mjs').replace(/^import .*$/m,'');
function demo(){
    const tracks=['Pulse','Chords'].map((name,id)=>{
        const wav=new Uint8Array(44+48000*12*2);
        const v=new DataView(wav.buffer);
        const text=(p,str)=>wav.set(new TextEncoder().encode(str),p);
        text(0,'RIFF');v.setUint32(4,wav.length-8,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);
        for(const [p,n] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(p,n,true);
        v.setUint32(24,48000,true);v.setUint32(28,96000,true);text(36,'data');v.setUint32(40,wav.length-44,true);
        for(let i=0;i<48000*12;i++){
            const t=i/48000,beat=t%(id?1.5:.375);
            const freq=[220,261.63,329.63,246.94][Math.floor(t/1.5)%4];
            const sine=f=>Math.sin(2*Math.PI*f*beat);
            const env=Math.min(1,beat*200)*Math.exp(-beat*(id?3:20));
            const signal=id?(sine(freq)+sine(freq*1.5))*.5:sine(72+30*Math.exp(-beat*30));
            v.setInt16(44+i*2,8000*env*signal,true);
        }
        return new File([wav],name+'.wav');
    });
    document.getElementById('audio-edit').click();
    document.getElementById('au-files').onchange({target:{files:tracks}});
}
const script=pcm+'\n'+editor+'\n('+demo.toString()+')();';
new Function(script);
fs.writeFileSync(process.argv[2],`<!doctype html><meta charset="utf-8"><title>TONFELD STUDIO · 0.43-B</title>
<style>*{box-sizing:border-box}body,button{background:#242725;color:#eef6ee;font:13px monospace}
button{border:1px solid #676e6a;border-radius:3px;padding:8px;cursor:pointer}button:disabled{opacity:.5}
body{margin:0;padding:24px}#audio-desk{${css}</style>
<button id="audio-edit">Return to audio</button><video id="preview" hidden></video>
${desk.replace('Back to review','Close preview')}<script type="module">${script}</script>`,{flag:'wx'});
