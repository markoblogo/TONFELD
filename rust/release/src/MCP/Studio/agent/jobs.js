'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {randomUUID, createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
const {StudioSession, failure} = require('../app/src/studio-prototype/session');
const {inspectMedia} = require('../app/src/studio-prototype/media');
const {selection, exportInspection} = require('../app/src/studio/inspection');

const inputArgs = ['-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi'];
const supported = name => typeof name === 'string' && !name.startsWith('.') &&
    !/[\\/\x00-\x1f]/.test(name) && /\.(mp4|mov|m4v|mkv|webm|avi)$/i.test(name);
const busy = () => os.cpus().reduce((a,c)=>{
    a.idle+=c.times.idle;
    a.total+=Object.values(c.times).reduce((x,y)=>x+y,0);
    return a;
}, {idle:0,total:0});

async function directory(dir) {
    if (!path.isAbsolute(dir) || await fs.realpath(dir)!==dir || !(await fs.lstat(dir)).isDirectory())
        throw failure('INVALID_DIRECTORY');
    return dir;
}

class Agent {
    constructor(home) {
        this.input=path.join(home,'Input');
        this.output=path.join(home,'Output');
        this.jobs=new Map();
    }
    async source(name) {
        if (!supported(name)) throw failure('INVALID_FILE');
        const file=path.join(this.input,name);
        const stat=await fs.lstat(file);
        if (!stat.isFile() || stat.nlink!==1 || await fs.realpath(file)!==file) throw failure('INVALID_FILE');
        return file;
    }
    async list() {
        const entries=await fs.readdir(await directory(this.input),{withFileTypes:true});
        const files=[];
        for (const entry of entries) {
            if (!entry.isFile() || !supported(entry.name)) continue;
            try { await this.source(entry.name); files.push(entry.name); } catch { continue; }
            if (files.length===200) break;
        }
        return {files,limit:200};
    }
    status(id) {
        const job=this.jobs.get(id);
        if (!job) throw failure('UNKNOWN_JOB');
        const {phase,progress,result,error}=job;
        return {jobId:id,phase,progress,result,error};
    }
    cancel(id) {
        const job=this.jobs.get(id);
        if (!job) throw failure('UNKNOWN_JOB');
        if (this.active!==job || job.phase==='committing') throw failure('NOT_CANCELLABLE');
        job.controller.abort();
        return {jobId:id,phase:'cancelling'};
    }
    async close() {
        this.closed=true;
        const job=this.active;
        if (job && job.phase!=='committing') job.controller.abort();
        await job?.done;
    }
    start(request) {
        const {file,sha256,timesSec}=request;
        if (this.closed) throw failure('CLOSED');
        if (!request.group && !supported(file)) throw failure('INVALID_FILE');
        if (!request.group && timesSec!==undefined && (!/^[a-f0-9]{64}$/.test(sha256) || !Array.isArray(timesSec) ||
            !timesSec.length || timesSec.length>48 || timesSec.some(t=>!Number.isFinite(t)||t<0)))
            throw failure('INVALID_REQUEST');
        const key=JSON.stringify(request);
        if (this.active) {
            if (key===this.active.key) return this.status(this.active.id);
            throw failure('BUSY');
        }
        if (this.jobs.size>=64) this.jobs.delete(this.jobs.keys().next().value);
        const job={key,id:randomUUID(),phase:'accepted',progress:0,controller:new AbortController()};
        this.jobs.set(job.id,job);
        this.active=job;
        job.done=this.execute(job,request).then(result=>{
            Object.assign(job,{result,phase:'complete',progress:1});
        }).catch(e=>{
            job.phase=job.controller.signal.aborted?'cancelled':'failed';
            job.error=job.phase==='cancelled'?'CANCELLED':({ENOENT:'SOURCE_UNAVAILABLE',EACCES:'ACCESS_DENIED',EPERM:'ACCESS_DENIED'})[e.code] || e.code || 'FAILED';
        }).finally(()=>{this.active=null;});
        return this.status(job.id);
    }
    async execute(job,params) {
        const {file:name,sha256:sha,timesSec:times}=params;
        const {signal}=job.controller;
        const file=params.group?null:await this.source(name);
        const output=await directory(this.output);
        const lock=path.join(output,'.agent.lock');
        // macOS shlock atomically claims the output and recovers dead owners.
        try { execFileSync('/usr/bin/shlock',['-p',String(process.pid),'-f',lock],{stdio:'ignore'}); }
        catch { throw failure('OUTPUT_BUSY_OR_UNWRITABLE'); }
        try {
            if(params.group) return await require('./workspace').dispatch(this,job,params);
            let previous=busy(), sampled=Date.now();
            const checkpoint=async()=>{
                signal.throwIfAborted();
                while (Date.now()-sampled>=300) {
                    const now=busy(), total=now.total-previous.total;
                    const saturated=total>0 && (now.idle-previous.idle)/total<0.08;
                    previous=now; sampled=Date.now();
                    if (!saturated) break;
                    const phase=job.phase;
                    job.phase='yielding';
                    await delay(800,undefined,{signal});
                    job.phase=phase;
                }
                await directory(output);
                await this.source(name);
            };
            job.phase='indexing';
            const session=new StudioSession({root:this.input,output,inspectMedia:async real=>{
                await checkpoint();
                return inspectMedia(real,{signal,inputArgs});
            }});
            await session.open(file,{signal});
            await checkpoint();
            const m=session.material;
            if (sha && sha!==m.revision) throw failure('SOURCE_CHANGED');
            const source={file:name,sha256:m.revision,durationSec:m.duration,frames:m.frames.length,
                width:m.video.width,height:m.video.height,codec:m.video.codec,audio:m.audio?.codec || null};
            const ops=require('./operations');
            if (params.ranges) return ops.selectRanges(session,job,params,inputArgs);
            if (params.startSec!==undefined) return ops.range(session,job,params,inputArgs);
            if (params.other) return ops.compare(session,job,params,await this.source(params.other.file));
            if (!times) return source;
            const request=selection(m,times,null);
            const result=await exportInspection(session,job,request,null,{
                inputArgs:[...inputArgs,'-threads','2','-filter_threads','1'],checkpoint
            });
            job.images=new Map(result.receipt.files.map(f=>[f.path,f]));
            return {source,manifest:path.join(result.directory,'manifest.json'),sha256:result.manifestSha256,
                reused:result.metrics.reused,images:[...job.images.keys()]};
        } finally { await fs.unlink(lock); }
    }
    async image(id,name) {
        const job=this.jobs.get(id);
        const artifact=job?.artifacts?.get(name);
        const row=artifact || job?.images?.get(name);
        if (job?.phase!=='complete' || !row || !artifact && !/^(sheet-0[1-3]|frame-\d{6})\.png$/.test(name))
            throw failure('UNKNOWN_IMAGE');
        const file=artifact?.file || path.join(path.dirname(job.result.manifest),name);
        const stat=await fs.lstat(file);
        if (!stat.isFile() || stat.nlink!==1 || stat.size>6*1024*1024 || await fs.realpath(file)!==file)
            throw failure('IMAGE_UNAVAILABLE');
        const data=await fs.readFile(file);
        if (createHash('sha256').update(data).digest('hex')!==row.sha256) throw failure('OUTPUT_CHANGED');
        return data.toString('base64');
    }
}
module.exports={Agent};
