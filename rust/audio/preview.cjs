// Isolated preview. The host supplies a private directory of numbered PCM WAVs.
const {createRequire}=require('node:module');
const deps=createRequire(require.resolve('../../agent/package.json'));
const {McpServer}=deps('@modelcontextprotocol/sdk/server/mcp.js');
const {StdioServerTransport}=deps('@modelcontextprotocol/sdk/server/stdio.js');
const {z}=deps('zod');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const [root,core,ffmpeg]=process.argv.slice(2);
const index=z.number().int().min(0).max(15);
const frame=z.number().int().min(0).max(48000*60);
function run(bin,args,input){
    const r=spawnSync(bin,args,{input,timeout:5000,maxBuffer:16000000});
    if(r.status!==0) throw Error('Audio processing failed');
    return r.stdout;
}
const sources=new Map();
function source(id){
    if(sources.has(id))return sources.get(id);
    const fd=fs.openSync(path.join(root,id+'.wav'),fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    try {
        const stat=fs.fstatSync(fd);
        if(!stat.isFile()||stat.size>12000000)throw Error('Invalid source');
        const wav=fs.readFileSync(fd);
        if(wav.length<48 || wav.toString('ascii',0,4)!=='RIFF'||wav.toString('ascii',8,16)!=='WAVEfmt '||
           wav.readUInt32LE(16)!==16||wav.readUInt16LE(20)!==1||wav.readUInt16LE(22)!==2||
           wav.readUInt32LE(24)!==48000||wav.readUInt16LE(34)!==16||wav.toString('ascii',36,40)!=='data'||
           wav.readUInt32LE(40)!==wav.length-44)throw Error('Expected canonical stereo PCM16 WAV');
        const pcm=wav.subarray(44);
        const info=JSON.parse(run(core,[],pcm));
        sources.set(id,{pcm,info});
        return {pcm,info};
    } finally {fs.closeSync(fd);}
}
function render(project){
    const plan=JSON.parse(run(core,['plan'],JSON.stringify(project)));
    const dir=fs.mkdtempSync(path.join(root,'mix-'));
    const args=['-nostdin','-v','error'];
    try {
        for(const [i,c] of project.clips.entries()){
            const {info,pcm}=source(c.id);
            if(c.end>info.frames) throw Error('Clip exceeds source');
            const file=path.join(dir,i+'.raw');
            fs.writeFileSync(file,pcm,{flag:'wx'});
            args.push('-f','s16le','-ar','48000','-ac','2','-i',file);
        }
        const raw=run(ffmpeg,[...args,'-filter_complex',plan.graph,'-map','[out]','-f','s16le','pipe:1']);
        if(raw.length!==plan.frames*4)throw Error('Duration mismatch');
        const output=path.join(dir,'mix.wav');
        run(ffmpeg,['-v','error','-f','s16le','-ar','48000','-ac','2','-i','pipe:0','-n',output],raw);
        fs.writeFileSync(path.join(dir,'edit.json'),JSON.stringify(project));
        return {output,frames:plan.frames,markers:plan.markers};
    } catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
    finally {project.clips.forEach((_,i)=>fs.rmSync(path.join(dir,i+'.raw'),{force:true}));}
}
process.umask(0o077);
const server=new McpServer({name:'tonfeld-audio-preview',version:'0.43.0-alpha.1'});
function tool(name,description,inputSchema,fn){
    server.registerTool(name,{description,inputSchema},async args=>({
        content:[{type:'text',text:JSON.stringify(fn(args))}]
    }));
}
tool('studio_audio_peaks','Read cached stereo extrema in blocks of 1024 frames',{id:index},({id})=>source(id).info);
tool('studio_audio_mix','Render a new WAV from 48 kHz sample ranges',{
    clips:z.array(z.object({id:index,start:frame,end:frame,at:frame,gain:z.number().min(0).max(2)})).min(1).max(16),
    markers:z.array(frame).max(256)
},render);
server.connect(new StdioServerTransport());
