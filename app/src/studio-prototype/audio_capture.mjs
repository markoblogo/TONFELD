// The output stays silent. Deliver mono PCM as dual mono to the STUDIO store.
class Capture extends AudioWorkletProcessor {
    constructor(options){
        super();
        this.start=options.processorOptions.startFrame;
        this.block=new Int16Array(16384);
        this.used=0;
        this.port.onmessage=()=>{
            this.done=true;
            this.flush();
            this.port.postMessage(null);
        };
    }
    flush(){
        if(!this.used)return;
        const data=this.block.slice(0,this.used);
        this.port.postMessage(data,[data.buffer]);
        this.used=0;
    }
    process(inputs){
        if(this.done)return false;
        const input=inputs[0][0];
        if(input)for(let i=Math.max(0,this.start-currentFrame);i<input.length;i++){
            const v=input[i];
            const s=Math.max(-32768,Math.min(32767,Math.round(v*32768)));
            this.block[this.used++]=s;
            this.block[this.used++]=s;
            if(this.used===this.block.length)this.flush();
        }
        return true;
    }
}
registerProcessor('tonfeld-capture',Capture);
