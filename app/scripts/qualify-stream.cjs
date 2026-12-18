// Run with Electron and a test bundle. No internet, user accounts or system input.
const {app}=require('electron');
const http=require('node:http'), fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tonfeld-stream-'));
app.setActivationPolicy('prohibited');
app.setPath('userData',root);
app.commandLine.appendSwitch('mute-audio');
const res=path.resolve(process.argv[2],'Contents/Resources');
const load=name=>require(path.join(process.env.TONFELD_QA_MAIN||path.join(res,'app.asar/src/main'),name));
const {NativeMedia}=load('native_media');
const {streamItem}=load('player_sources');
const server=http.createServer((req,response)=>{
    const file=req.url.slice(1); console.log('request',file);
    if(!['video.mp4','index.m3u8','index0.ts','index1.ts'].includes(file))return response.writeHead(404).end();
    const data=fs.readFileSync(path.join(root,file));
    response.writeHead(200,{'Content-Type':file.endsWith('ts')?'video/mp2t':file.endsWith('mp4')?'video/mp4':'application/vnd.apple.mpegurl','Content-Length':data.length});
    response.end(data);
});
async function check(file){
    const row=streamItem('http://127.0.0.1:'+server.address().port+'/'+file);
    let status={},pixels=false;
    const player=new NativeMedia({visible:()=>true,view:()=>{},report:v=>status=v,send:frame=>{
        pixels ||= frame.rgba.some(v=>v>0);setImmediate(()=>player.acknowledge(frame));
    }});
    try{
        player.load(row,{id:row.id,mediaType:'video',revision:1,muted:true,volume:0,autoplay:true});
        const limit=Date.now()+4500;
        while(!status.error && Date.now()<limit){
            if(pixels && status.positionSec>.12)return console.log(file,'PASS',status.positionSec,load('player_file_menu').mediaInfo(player));
            await new Promise(resolve=>setTimeout(resolve,30));
        }
        throw Error(status.error||'timeout '+JSON.stringify(status)+' pixels='+pixels);
    }finally{player.close();}
}
app.whenReady().then(async()=>{
    const generate=args=>execFileSync(path.join(res,'media/bin/ffmpeg'),['-nostdin','-v','error',...args],{cwd:root,timeout:5000});
    generate(['-f','lavfi','-i','testsrc2=size=160x90:rate=25:duration=2','-c:v','libx264','-g','25','-movflags','+faststart','video.mp4']);
    generate(['-i','video.mp4','-c','copy','-f','hls','-hls_time','1','index.m3u8']);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    let failures=0;
    for(const file of ['video.mp4','index.m3u8']){
        try{await check(file);}catch(e){failures++;console.error(file,e.message);}
    }
    server.close();app.exit(failures?1:0);
}).catch(e=>{console.error(e);app.exit(1);});
