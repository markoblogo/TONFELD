// Executed by the packaged Electron Node runtime under an OS deny policy. No renderer.
const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict');
const [source,resources,root,file]=process.argv.slice(2);if(!process.resourcesPath)Object.defineProperty(process,'resourcesPath',{value:resources});
const {NativeMedia}=require(p.join(source,'src/main/native_media')),{signature}=require(p.join(source,'src/main/file_media'));
const {StudioSession}=require(p.join(source,'src/studio-prototype/session')),{run,tools,probe}=require(p.join(source,'src/studio-prototype/media'));
const {selection,exportInspection}=require(p.join(source,'src/studio/inspection'));
const report={schema:'tonfeld-denied-runtime/1',result:'pending',checks:{},tools},wait=async(fn,label)=>{const end=Date.now()+30000;while(!fn()){if(Date.now()>end)throw Error('Timeout '+label);await new Promise(r=>setTimeout(r,40))}};
let native,state={},frame;
(async()=>{
 const rawfs=require('node:fs');report.denials={};for(const path of ['/opt/homebrew/bin/ffmpeg','/usr/bin/python3']){try{rawfs.openSync(path,'r');report.denials[path]='ALLOWED'}catch(error){report.denials[path]=error.code}}
 assert.ok(Object.values(report.denials).every(code=>['EPERM','EACCES'].includes(code)));report.checks.osDeniesExternalTools=true;
 assert.ok(Object.values(tools).every(path=>path.startsWith(resources+'/media/bin/')));
 native=new NativeMedia({send:f=>{frame=f;setImmediate(()=>native?.acknowledge(f))},report:s=>state=s,view(){},visible:()=>true});native.setViewport({width:3840,height:2160});native.load({filePath:await fs.realpath(file),signature:signature(await fs.stat(file))},{id:'4k',revision:1,volume:0});
 await wait(()=>frame?.width===3840&&frame.height===2160&&frame.rgba.some((v,i)=>i%4!==3&&v>50),'4K pixels');report.checks.libmpvUhd=true;native.command({action:'play'});await wait(()=>state.positionSec>.2,'advance');native.command({action:'pause'});native.close();native=null;
 const session=new StudioSession({root:p.dirname(file),output:p.join(root,'exports'),render:async request=>({actualTime:request.frame.time})});await session.open(file);await session.seek({timeSec:1,expectedRevision:session.revision});
 const {jobId}=session.beginExport({startSec:.25,endSec:1.25,expectedRevision:session.revision}),job=await session.waitForJob(jobId);assert.equal(job.phase,'complete',JSON.stringify(job.error));report.checks.ffmpegExport=true;
 const image=await probe(p.join(job.directory,'frame.png'));assert.equal(image.streams[0].width,3840);assert.equal(image.streams[0].height,2160);
 const hashArgs=['-v','error','-i'];const original=await run('ffmpeg',[...hashArgs,file,'-vf','select=eq(n\\,'+job.receipt.frame.index+')','-frames:v','1','-pix_fmt','rgb24','-f','hash','-hash','sha256','-']);const exported=await run('ffmpeg',[...hashArgs,p.join(job.directory,'frame.png'),'-pix_fmt','rgb24','-f','hash','-hash','sha256','-']);assert.equal(original,exported);report.checks.exactUhdPng=true;
 const request=selection(session.material,[0,.25,.25],null),inspection=await exportInspection(session,{controller:new AbortController()},request,null);assert.equal(inspection.receipt.requests.length,3);assert.ok(inspection.receipt.files.some(f=>f.role.startsWith('sheet-')));report.checks.contactSheetWithoutPython=true;
 report.result='pass';
})().catch(error=>{report.result='fail';report.error=error.stack;console.error(error)}).finally(async()=>{native?.close();await fs.writeFile(p.join(root,'qualification.json'),JSON.stringify(report,null,2));console.log('DENIED_RUNTIME '+report.result.toUpperCase());process.exitCode=report.result==='pass'?0:1});
