const deps=require('module').createRequire(require.resolve('../../agent/package.json'));
const {Client}=deps('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=deps('@modelcontextprotocol/sdk/client/stdio.js');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync:exec}=require('node:child_process');
const root=fs.realpathSync(process.argv[2]),dir=fs.realpathSync(process.argv[3]);
let client;
async function call(args,bad=false,name='studio_video'){
    const r=await client.callTool({name,arguments:args});
    assert.equal(Boolean(r.isError),bad,JSON.stringify(r.content).slice(0,200));
    return bad?null:JSON.parse(r.content[0].text);
}
async function connect(){
    client=new Client({name:'video-qa',version:'1'});
    await client.connect(new StdioClientTransport({command:root+'/MCP/studio-mcp',args:[],
        env:{TF_R6B_DATA:dir,HOME:dir}}));
    assert.equal((await client.listTools()).tools.length,19);
    assert.ok((await call({app:'R4-D.1',bridge:'0.2.0-r4d1',schema:'studio-r4d1/1'},false,'studio_diagnostics')).connected);
}
(async()=>{
    await connect();
    const base=await call({action:'create',steps:[{op:'append',file:'flower.mp4'}]});
    const edit=(preset,strength=80,bad=false)=>call({action:'edit',version:base.version,
        steps:[{op:'compose',details:{action:'fx',preset,strength,text:false}}]},bad);
    await edit('bad',100,true);
    await edit('film8',101,true);
    let version;
    for(const preset of ['vhs','crt','both','mono','rgb','tracking','film8']){
        const result=await edit(preset);
        assert.deepEqual(result.scene.fx,{preset,strength:80,text:false});
        version=result.version;
    }
    await client.close();await connect();
    assert.equal((await call({action:'open',version})).scene.fx.preset,'film8');
    assert.equal((await call({action:'open',version:base.version})).scene.fx,undefined);
    const out=await call({action:'export',version});
    assert.equal(out.frames,30);
    assert.equal(require('crypto').createHash('sha256').update(fs.readFileSync(dir+'/Output/'+out.output)).digest('hex'),out.sha256);
    console.log('PASS 7 modes, invalid arguments, reconnect, original, export',out);
})().finally(()=>client?.close());
