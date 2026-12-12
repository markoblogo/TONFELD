// Real libmpv raster dimensions, not a mock of the size calculation.
const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict');
const {NativeMedia}=require('../src/main/native_media'),{signature}=require('../src/main/file_media'),{run}=require('../src/studio-prototype/media');
const root=p.resolve(__dirname,'../../.tmp/media-hd'),report={schema:'tonfeld-native-hd/1',result:'pending',checks:{}};
const wait=async(fn,label)=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error('Timeout: '+label);await new Promise(r=>setTimeout(r,30))}};
let native,state={},frame;
(async()=>{
 await fs.mkdir(root,{recursive:true});const file=p.join(root,'uhd.mp4');
 try{await fs.access(file)}catch{await run('ffmpeg',['-v','error','-nostdin','-y','-f','lavfi','-i','testsrc2=size=3840x2160:rate=8:duration=3','-c:v','libx264','-preset','ultrafast','-threads','2','-pix_fmt','yuv420p',file])}
 native=new NativeMedia({send:f=>{frame=f;setImmediate(()=>native.acknowledge(f))},report:s=>{state=s},view(){},visible:()=>true});
 native.setViewport({width:1920,height:1080});
 native.load({filePath:file,signature:signature(await fs.stat(file))},{id:'uhd',revision:1,volume:0});
 await wait(()=>state.durationSec>0&&frame?.width===1920,'1080p surface');assert.equal(frame.height,1080);assert.equal(frame.rgba.length,1920*1080*4);report.checks.fullHD=true;
 native.setViewport({width:3840,height:2160});native.command({action:'seek',positionSec:1});
 await wait(()=>frame?.width===3840&&frame.height===2160&&frame.rgba.some((v,i)=>i%4!==3&&v>50),'4K decoded surface');assert.equal(frame.rgba.length,3840*2160*4);report.checks.uhd=true;
 native.setViewport({width:1280,height:720});await wait(()=>frame.width===1280,'resize down');report.checks.resize=true;
 assert.equal(native.setViewport({width:0,height:0}),false);report.checks.invalidViewportRefused=true;report.result='pass';
})().catch(e=>{report.result='fail';report.error=e.stack;console.error(e.message)}).finally(async()=>{native?.close();await fs.mkdir(root,{recursive:true});await fs.writeFile(p.join(root,'qualification.json'),JSON.stringify(report,null,2));console.log('NATIVE_HD '+report.result.toUpperCase());process.exitCode=report.result==='pass'?0:1});
