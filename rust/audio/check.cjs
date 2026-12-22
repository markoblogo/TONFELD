const deps=require('module').createRequire(require.resolve('../../agent/package.json'));
const {Client}=deps('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=deps('@modelcontextprotocol/sdk/client/stdio.js');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const [root,core,ffmpeg]=process.argv.slice(2);
const client=new Client({name:'audio-qa',version:'1'});
async function call(name,args){
    const r=await client.callTool({name,arguments:args});
    assert.ok(!r.isError,r.content[0].text.slice(0,100));
    return JSON.parse(r.content[0].text);
}
async function check(){
    const clips=[],waves=[];
    await client.connect(new StdioClientTransport({command:process.execPath,args:[require.resolve('./preview.cjs'),root,core,ffmpeg]}));
    for(let id=0;id<2;id++){
        const wav=Buffer.alloc(44+48000*4);
        wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
        wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);
        wav.writeUInt32LE(48000,24);wav.writeUInt32LE(192000,28);wav.writeUInt16LE(4,32);
        wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
        for(let i=100;i<48000;i++){
            const x=Math.round(8000*Math.cos(i*0.05)*Math.exp(-(i%12000)/6000));
            wav.writeInt16LE(i===100?10000:x,44+i*4+id*2);
        }
        fs.writeFileSync(root+'/'+id+'.wav',wav,{flag:'wx'});
        clips.push({id,start:100,end:48000,at:id*12001,gain:0.5});
        const data=await call('studio_audio_peaks',{id});
        assert.equal(data.peaks.length,47);
        assert.deepEqual(await call('studio_audio_peaks',{id}),data);
        waves.push(data);
    }
    const project={clips,markers:[12001]};
    const mix=await call('studio_audio_mix',project);
    const bytes=fs.readFileSync(mix.output);
    const raw=bytes.subarray(bytes.indexOf('data')+8);
    assert.equal(raw.length,59901*4);
    for(let i=0;i<2;i++){
        const src=fs.readFileSync(root+'/'+i+'.wav');
        for(let f=0;f<59901;f++){
            const k=f-clips[i].at;
            const expected=k<0||k>=47900?0:src.readInt16LE(44+4*(k+100)+2*i)/2;
            assert.ok(Math.abs(raw.readInt16LE(4*f+2*i)-expected)<=0.5);
        }
    }
    const invalid=await client.callTool({name:'studio_audio_mix',arguments:{clips,markers:[59901]}});
    assert.ok(invalid.isError);
    assert.equal(fs.readdirSync(root).length,3);
    console.log('PASS',mix.output,raw.length/4);
    fs.writeFileSync(root+'/waves.json',JSON.stringify({waves,project}));
    const html=fs.readFileSync(__dirname+"/monitor.html","utf8").replace("__WAV__",bytes.toString("base64")).replace("__DATA__",JSON.stringify({waves,project}));
    new Function(html.split("<script>")[1].split("</script>")[0]);
    fs.writeFileSync(root+"/review.html",html);
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>client.close());
