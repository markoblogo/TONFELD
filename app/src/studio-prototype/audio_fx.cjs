'use strict';
const {spawn}=require('node:child_process');
const {pipeline}=require('node:stream/promises');
const {createWriteStream}=require('node:fs');
const bands=[100,300,1000,3000,10000];
const bounds={noise:[0,24],floor:[-75,-25],cut:[0,180],deEss:[0,1],
    threshold:[-48,0],ratio:[1,12],target:[-30,-10],ceiling:[-12,0]};
const within=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
function validate(fx){
    if(fx===undefined)return;
    const valid=fx&&typeof fx==='object'&&!Array.isArray(fx)&&Object.entries(fx).every(([k,v])=>{
        if(k==='eq')return Array.isArray(v)&&v.length===5&&v.every(n=>within(n,-12,12));
        if(k==='enabled')return typeof v==='boolean';
        if(k==='cut'&&v!==0&&v<20)return false;
        return Object.hasOwn(bounds,k)&&within(v,...bounds[k]);
    });
    if(!valid)throw Object.assign(Error('INVALID_AUDIO_FX'),{code:'INVALID_AUDIO_FX'});
}
const linear=db=>10**(db/20);
function filters(f){
    validate(f);
    const chain=[];
    if(f.cut)chain.push('highpass=f='+f.cut);
    // afftdn has 25 ms latency at 48 kHz. Flush the tail before trimming.
    if(f.noise)chain.push('apad=pad_len=1200','afftdn=nr='+Math.max(.01,f.noise)+':nf='+(f.floor??-50),
        'atrim=start_sample=1200','asetpts=N/SR/TB');
    f.eq?.forEach((gain,i)=>{
        if(gain)chain.push('equalizer=f='+bands[i]+':t=q:w=1:g='+gain);
    });
    if(f.deEss)chain.push('deesser=i='+f.deEss+':m=0.5:f=0.5');
    if(f.ratio>1)chain.push('acompressor=threshold='+linear(f.threshold??-18)+':ratio='+f.ratio+':attack=10:release=150:makeup=1');
    return chain;
}
async function pass(bin,signal,input,chain,output,meter,float=false){
    const measuring=!output;
    const args=['-nostdin','-v',measuring?'info':'error','-xerror','-f','f32le','-ar','48000','-ac','2','-i','pipe:0'];
    if(measuring)chain.push('loudnorm=print_format=json');
    if(chain.length)args.push('-af',chain.join(','));
    args.push('-f',measuring?'null':'f32le','pipe:1');
    const child=spawn(bin,args,{signal});
    let log='';
    child.stderr.on('data',chunk=>{log=(log+chunk).slice(-4096);});
    const done=new Promise((resolve,reject)=>{
        child.once('error',reject);
        child.once('close',code=>code===0?resolve():reject(Error('FX_PROCESSING_FAILED')));
    });
    async function* quantize(stream){
        let carry=Buffer.alloc(0);
        for await(const part of stream){
            const data=carry.length?Buffer.concat([carry,part]):part;
            const size=data.length-data.length%4;
            carry=data.subarray(size);
            const block=Buffer.alloc(size/2);
            for(let i=0;i<size;i+=4){
                const v=data.readFloatLE(i);
                if(!Number.isFinite(v))throw Error('INVALID_FX_SAMPLE');
                const n=Math.round(v*32768);
                if(n>32767||n< -32768)meter.clipped++;
                meter.peak=Math.max(meter.peak,Math.abs(v));
                block.writeInt16LE(Math.max(-32768,Math.min(32767,n)),i/2);
            }
            yield block;
        }
        if(carry.length)throw Error('INCOMPLETE_AUDIO');
    }
    const jobs=[done,pipeline(input,child.stdin,{signal})];
    if(measuring)child.stdout.resume();
    else if(float)jobs.push(pipeline(child.stdout,createWriteStream(output,{flags:"wx",mode:0o600}),{signal}));
    else jobs.push(pipeline(child.stdout,quantize,createWriteStream(output,{flags:'wx',mode:0o600}),{signal}));
    try{await Promise.all(jobs);}
    catch(e){child.kill();await Promise.allSettled(jobs);throw e;}
    if(measuring){
        const result=JSON.parse(log.slice(log.lastIndexOf('{'),log.lastIndexOf('}')+1));
        const value=Number(result.input_i);
        return Number.isFinite(value)?value:null;
    }
}
async function processMix(bin,signal,input,fx,output,float=false){
    const chain=filters(fx);
    const meter={peak:0,clipped:0,gainDb:0};
    if(fx.target!==undefined){
        meter.inputLUFS=await pass(bin,signal,input(),[...chain]);
        if(meter.inputLUFS!==null){
            meter.gainDb=Math.min(24,fx.target-meter.inputLUFS);
            chain.push('volume='+meter.gainDb+'dB');
        }
    }
    if(fx.ceiling!==undefined)chain.push('alimiter=limit='+linear(fx.ceiling)+':attack=5:release=60:level=0:latency=1');
    await pass(bin,signal,input(),chain,output,meter,float);
    return meter;
}
module.exports={validate,processMix};
