'use strict';
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');

// Pipe backpressure stops decoding while the client has enough buffered media.
function stream(bin,args,jobs,key){
    jobs.get(key)?.kill('SIGKILL');
    const child=spawn(bin,args,{stdio:['ignore','pipe','ignore']});
    jobs.set(key,child);
    const exit=new Promise(resolve=>{
        child.once('error',()=>resolve(-1));
        child.once('close',code=>{
            if(jobs.get(key)===child)jobs.delete(key);
            resolve(code);
        });
    });
    const output=child.stdout[Symbol.asyncIterator]();
    const id=randomUUID();
    let pending=false;
    async function read(){
        if(pending)throw Error('Read in progress');
        pending=true;
        try{
            const {done,value}=await output.next();
            if(!done)return value;
            if(await exit!==0)throw Error('Stream interrupted');
            return null;
        }finally{pending=false;}
    }
    return {read,id};
}
async function envelope(reader,samples){
    const size=Math.max(1,Math.ceil(samples/4096));
    let offset=0,carry=null;
    const peaks=[];
    while(true){
        let data=await reader.read();
        if(!data)break;
        if(carry!==null)data=Buffer.concat([Buffer.from([carry]),data]);
        carry=data.length%2?data[data.length-1]:null;
        for(let i=0;i+1<data.length;i+=2){
            const idx=2*Math.min(4095,Math.floor(offset++/size));
            if(idx===peaks.length)peaks.push(0,0);
            const v=data.readInt16LE(i)/32768;
            peaks[idx]=Math.min(peaks[idx],v);
            peaks[idx+1]=Math.max(peaks[idx+1],v);
        }
    }
    if(carry!==null)throw Error('Incomplete waveform');
    return peaks;
}
// Round presentation timestamps up so a future picture never appears early.
function grid(m){
    return m.vfr?'fps='+m.num+'/'+m.den+':start_time=0:round=up,tpad=stop_mode=clone:stop=1,trim=end_frame='+m.frames+',':'';
}
module.exports={stream,envelope,grid};
