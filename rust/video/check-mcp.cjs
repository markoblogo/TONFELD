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
    const create=file=>({action:'create',name:'Demo',steps:[{op:'append',file}]});
    await call(create('../pattern.mov'),true);
    const first=await call(create('pattern.mov'));
    const steps=[
        {op:'compose',details:{action:'text',kind:'title',start:0,end:30,index:-1,text:'TONFELD'}},
        {op:'compose',details:{action:'format',ratio:'9:16'}}
    ];
    const saved=await call({action:'edit',version:first.version,steps});
    await client.close();await connect();
    const version=saved.version;
    assert.equal((await call({action:'open',version:first.version})).scene.cues.length,0);
    assert.deepEqual((await call({action:'open',version})).scene,saved.scene);
    const result=await call({action:'export',version});
    const bytes=fs.readFileSync(dir+'/Output/'+result.output);
    assert.equal(result.sha256,require('crypto').createHash('sha256').update(bytes).digest('hex'));
    assert.equal(result.frames,30);
    console.log('PASS',result.output,result.sha256);
    const value={zoom:330,angle:0,left:0,right:0,top:0,bottom:0,x:0,y:0};
    const fx=await call({action:'edit',version,name:'Motion',steps:[
        {op:'split',id:1,at:15},
        {op:'compose',details:{action:'fade',id:2,color:'white',duration:4}},
        {op:'compose',details:{action:'key',id:2,at:15,value}},
        {op:'compose',details:{action:'key',id:2,at:29,value:{...value,angle:10,zoom:380}}},
        {op:'compose',details:{action:'text',kind:'subtitle',index:-1,start:1,end:30,text:'STUDIO · Монтаж'}}
    ]});
    const motion=await call({action:'export',version:fx.version});
    const frames=exec(root+'/bin/ffmpeg',['-v','error','-i',dir+'/Output/'+motion.output,'-vf','scale=1:1','-pix_fmt','gray','-f','rawvideo','pipe:1']);
    assert.equal(frames.length,30);
    assert.ok(frames[15]>210&&frames[15]>frames[25]+40);
    const packed=await call({action:'pack',version:fx.version});
    const transfer=dir+'/Output/'+packed.directory;
    const manifest=fs.readFileSync(transfer+'/project.tfvideo','utf8');
    assert.ok(!manifest.includes(dir)&&!manifest.includes('pattern.mov'));
    for(const f of fs.readdirSync(transfer))fs.copyFileSync(transfer+'/'+f,dir+'/Input/'+f,fs.constants.COPYFILE_EXCL);
    const restored=await call({action:'restore'});
    const restoredMedia=await call({action:'export',version:restored.version});
    assert.equal(restoredMedia.sha256,motion.sha256);
    console.log('PASS portable',motion.sha256);
    const dense=await call({action:'edit',version,steps:Array.from({length:29},(_,i)=>({op:'split',id:1,at:29-i}))});
    assert.equal(dense.plan.clips.length,30);
    assert.equal((await call({action:'export',version:dense.version})).sha256,result.sha256);
    console.log('PASS 30 regions');
    console.log('PASS dip',frames[15],frames[25],motion.output);
})().finally(()=>client?.close());
