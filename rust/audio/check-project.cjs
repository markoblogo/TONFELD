const deps=require('module').createRequire(require.resolve('../../agent/package.json'));
const {Client}=deps('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=deps('@modelcontextprotocol/sdk/client/stdio.js');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync:exec}=require('node:child_process');
const root=fs.realpathSync(process.argv[2]),dir=fs.realpathSync(process.argv[3]);
const ff=root+'/bin/ffmpeg';
const input=dir+'/Input/';
const formats=['wav','flac','mp3','m4a','aac','ogg','opus','aiff'];
for(const ext of formats)exec(ff,['-nostdin','-v','error','-n','-f','lavfi','-i','sine=frequency=440:sample_rate=44100:duration=1',input+'tone.'+ext]);
let client;
async function call(args,bad=false,name='studio_audio'){
    const r=await client.callTool({name,arguments:args});
    assert.equal(Boolean(r.isError),bad,JSON.stringify(r.content).slice(0,200));
    return bad?null:JSON.parse(r.content[0].text);
}
async function connect(){
    client=new Client({name:'audio-qa',version:'1'});
    await client.connect(new StdioClientTransport({command:root+'/MCP/studio-mcp',args:[],
        env:{TF_R6B_DATA:dir,HOME:dir}}));
    assert.equal((await client.listTools()).tools.length,19);
    assert.ok((await call({app:'R4-D.1',bridge:'0.2.0-r4d1',schema:'studio-r4d1/1'},false,'studio_diagnostics')).connected);
}
(async()=>{
    await connect();
    await call({action:'import',file:'../tone.wav'},true);
    fs.symlinkSync('tone.wav',input+'link.wav');
    await call({action:'import',file:'link.wav'},true);
    let source;
    for(const ext of formats){
        const s=await call({action:'import',file:'tone.'+ext});
        assert.ok(Math.abs(s.frames-48000)<4000);
        console.log(ext,s.frames);
        if(ext==='wav')source=s;
    }
    const project={markers:[{at:2400,label:'Verse'}],bpm:120,cursor:2400,name:'Tone',schema:'tonfeld-audio/1',sources:[source],
        clips:[{id:0,lane:0,start:0,end:source.frames,at:0,gain:1,fadeIn:4800,fadeOut:9600}]};
    const {version}=await call({action:'save',project});
    await call({action:'save',project:{...project,clips:[{...project.clips[0],end:99999}]}},true);
    await client.close();await connect();
    assert.deepEqual(await call({action:'open',version}),project);
    assert.equal((await call({action:'list'})).length,1);
    for(const format of formats.slice(0,4)){
        const result=await call({action:'export',version,format});
        const data=exec(ff,['-v','error','-i',result.output,'-f','s16le','pipe:1']);
        assert.ok(Math.abs(data.length/4-48000)<2048);
        if(format==='wav'){
            assert.equal(data.readInt16LE(0),0);
            assert.equal(data.readInt16LE(data.length-2),0);
            assert.ok(data.readInt16LE(24012*4)>500);
        }
        console.log('export',format,data.length/4);
    }
    const c=project.clips[0],cut=3000;
    const split={...project,clips:[{...c,end:cut,right:c.end-cut},{...c,start:cut,left:cut,at:cut}]};
    const updated=await call({action:'save',project:split});
    assert.notEqual(updated.version,version);
    const render=id=>call({action:'export',version:id,format:'wav'});
    const original=await render(version),edited=await render(updated.version);
    assert.deepEqual(fs.readFileSync(original.output),fs.readFileSync(edited.output));
    assert.deepEqual(await call({action:'open',version}),project);
    const pcm=dir+'/Output/Audio/'+source.key+'.pcm';
    const copy=fs.readFileSync(pcm);
    try{
        const changed=Buffer.from(copy);changed[0]^=1;fs.writeFileSync(pcm,changed);
        await call({action:'open',version},true);
    }finally{fs.writeFileSync(pcm,copy);}
    const fx={enabled:true,cut:80,noise:8,floor:-50,deEss:.25,eq:[0,-2,0,2,1],threshold:-18,ratio:3,target:-16,ceiling:-1};
    const saveFX=fx=>call({action:'save',project:{...project,fx}});
    const voiced=await saveFX(fx);
    assert.deepEqual((await call({action:'open',version:voiced.version})).fx,fx);
    const processed=await render(voiced.version);
    assert.ok(processed.peak<.9&&!processed.clipped&&processed.inputLUFS<0);
    const bypass=await render((await saveFX({...fx,enabled:false})).version);
    assert.deepEqual(fs.readFileSync(bypass.output),fs.readFileSync(original.output));
    assert.notDeepEqual(fs.readFileSync(processed.output),fs.readFileSync(original.output));
    if(process.argv[4])assert.deepEqual(fs.readFileSync(processed.output),fs.readFileSync(process.argv[4]));
    const laneProject={...project,clips:[c,{...c,lane:1,at:c.end}],tracks:[{lane:1,fx}]};
    const laneVersion=await call({action:'save',project:laneProject});
    assert.deepEqual((await call({action:'open',version:laneVersion.version})).tracks,laneProject.tracks);
    const trackMix=await render(laneVersion.version);
    const pcmOf=r=>exec(ff,['-v','error','-i',r.output,'-f','s16le','pipe:1']);
    const both=pcmOf(trackMix),first=pcmOf(original),second=pcmOf(processed);
    assert.deepEqual(both.subarray(0,first.length),first);
    assert.deepEqual(both.subarray(first.length),second);
    await call({action:'save',project:{...laneProject,tracks:[...laneProject.tracks,...laneProject.tracks]}},true);
    await call({action:'import',file:'../mic.wav'},true);
    assert.ok(!fs.readdirSync(dir+'/Output/Audio').some(f=>f.endsWith('.stem')));
    const segments=Array.from({length:256},(_,i)=>{
        const start=Math.floor(i*c.end/256),end=Math.floor((i+1)*c.end/256);
        return {...c,start,end,at:start,left:start,right:c.end-end};
    });
    const dense=await call({action:'save',project:{...project,clips:segments}});
    assert.deepEqual(pcmOf(await render(dense.version)),first);
    await call({action:'save',project:{...project,clips:[...segments,segments[0]]}},true);
    console.log('PASS 256 splits, exact PCM');
    console.log('PASS MCP isolated lane, version and cleanup',trackMix.frames);
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>client?.close());
