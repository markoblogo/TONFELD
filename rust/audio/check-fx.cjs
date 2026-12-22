'use strict';
const {processMix,validate}=require('../../app/src/studio-prototype/audio_fx.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const bin=process.argv[2],tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tf-fx-'));
const db=x=>20*Math.log10(x);
async function run(fx,signal,length=48000){
    const data=new Float32Array(2*length);
    for(let i=0;i<length;i++)data[2*i]=data[2*i+1]=signal(i);
    async function* input(){yield Buffer.from(data.buffer);}
    const file=path.join(tmp,'out.pcm');
    const meter=await processMix(bin,new AbortController().signal,input,fx,file);
    const out=fs.readFileSync(file);fs.unlinkSync(file);
    assert.equal(out.length,length*4);
    const sample=i=>out.readInt16LE(i*4)/32768;
    const rms=(a,b)=>{
        let sum=0;
        for(let i=a;i<b;i++)sum+=sample(i)**2;
        return Math.sqrt(sum/(b-a));
    };
    return {sample,rms,...meter};
}
(async()=>{
    assert.throws(()=>validate({noise:'10,anull'}));
    assert.throws(()=>validate({eq:[0,0]}));
    const sine=i=>.1*Math.sin(2*Math.PI*i/48);
    const eq=await run({eq:[0,0,6,0,0]},sine);
    const gain=db(eq.rms(24000,48000)*Math.SQRT2/.1);
    assert.ok(Math.abs(gain-6)<.1);console.log('1 kHz EQ dB',gain);
    const compressor=await run({threshold:-24,ratio:4},i=>7*sine(i));
    assert.ok(compressor.rms(24000,48000)<.25);
    console.log('Compressor dB',db(compressor.rms(24000,48000)*Math.SQRT2/.7));
    const limited=await run({ceiling:-3},i=>20*sine(i));
    console.log('Limiter peak',db(limited.peak));
    assert.ok(db(limited.peak)<=-2.99&&db(limited.peak)>-3.1&&!limited.clipped);
    const pulse=await run({noise:6,ceiling:-1},i=>i===12000||i===47998?.5:0);
    for(const i of [12000,47998])assert.ok(pulse.sample(i)>.35);
    let seed=5;
    const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296-.5)*.004;
    const clean=await run({noise:12,floor:-48},noise);
    const reduction=db(clean.rms(24000,48000)*Math.sqrt(12)/.004);
    console.log('Noise dB',reduction);assert.ok(reduction< -3);
    const quiet=await run({target:-16},()=>0);
    assert.equal(quiet.inputLUFS,null);assert.equal(quiet.peak,0);
    const {execFileSync}=require('node:child_process');
    const {store}=require('../../app/src/studio-prototype/audio_store.cjs');
    const file=path.join(tmp,'dry.wav');
    execFileSync(bin,['-v','error','-f','lavfi','-i','sine=frequency=1000:duration=1:sample_rate=48000',file]);
    const audio=store(tmp,bin);
    const src=await audio.exclusive(()=>audio.add(file));
    const project={schema:'tonfeld-audio/1',name:'test',sources:[src],clips:[
        {id:0,lane:0,start:0,end:src.frames,at:0,gain:1}],fx:{enabled:true,target:-16,ceiling:-1}};
    let started;
    const ready=new Promise(resolve=>{started=resolve;});
    const pending=audio.exclusive(()=>{
        const work=audio.preview(project);
        started();
        return work;
    });
    const cancelled=assert.rejects(pending,{name:'AbortError'});
    await ready;
    audio.cancelPreview();
    const preview=await audio.exclusive(()=>audio.preview(project));
    await cancelled;
    const raw=await audio.read(preview.key,0,preview.frames*4);
    const wav=await audio.exclusive(()=>audio.render(project,'wav',tmp));
    assert.deepEqual(raw,execFileSync(bin,['-v','error','-i',wav.output,'-f','s16le','pipe:1']));
    const stacked={...project,fx:{enabled:false},tracks:[{lane:1,fx:{enabled:true,eq:[0,0,6,0,0]}}],
        clips:[project.clips[0],{...project.clips[0],lane:1}]};
    const together=await audio.exclusive(()=>audio.preview(stacked));
    const sum=await audio.read(together.key,0,together.frames*4);
    const dry=execFileSync(bin,['-v','error','-i',file,'-ac','2','-f','s16le','pipe:1']);
    const ratio=sum.readInt16LE(24012*4)/dry.readInt16LE(24012*4);
    assert.ok(Math.abs(ratio-(1+10**.3))<.003);
    const mono=new Int16Array([120,120,-32,-32]);
    await audio.exclusive(()=>audio.capture('mic-start'));
    await audio.exclusive(()=>audio.capture('mic-data',mono));
    const take=await audio.exclusive(()=>audio.capture('mic-stop'));
    assert.equal(take.frames,2);
    assert.deepEqual(await audio.read(take.key,0,8),Buffer.from(mono.buffer));
    await audio.close();
    assert.ok(!fs.readdirSync(tmp).some(f=>f.endsWith('.pcm')));
    console.log('PASS cancellation, retry, preview/export and cleanup');
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
