'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const src=path.resolve(__dirname,'../app/src/studio-prototype');
const sha=b=>createHash('sha256').update(b).digest('hex');
function check(ok,code='INVALID_PHOTO'){if(!ok)throw Object.assign(Error(code),{code});}
module.exports=function register(tool,z,agent){
    const file=z.string().min(1).max(200).regex(/^[^.][^/\\\x00-\x1f]*\.(jpg|jpeg|png|heic|heif|webp|tiff?|tfphoto)$/i).refine(s=>!/[\/\\\x00-\x1f]/.test(s));
    const filter=z.enum(['Original','Mono','Noir','Chrome','Fade','Instant','Sepia']);
    const n=z.number().finite(),dim=n.int().min(1).max(8192),index=n.int().min(0).max(23);
    const props=z.object({keyColor:z.string().regex(/^#[0-9a-f]{6}$/i),tolerance:n.min(0).max(180),edge:n.min(-100).max(100),feather:n.min(0).max(12),text:z.string().max(1000),font:z.string().max(64),size:n.min(8).max(600),bold:z.boolean(),
        color:z.string().regex(/^#[0-9a-f]{6}$/i),opacity:n.min(0).max(100),visible:z.boolean(),panel:z.boolean(),
        x:n,y:n,w:dim,h:dim,enabled:z.boolean()}).partial().strict();
    let busy=false;
    tool('studio_photo','Photo Preview E. Files in Input only. Create from image or .tfphoto, edit forks a SHA version, open returns layers (bottom index 0), export to Output/Photo. Mask xy pairs normalized by layer width, r is diameter / width. Batch starts paused, step once per file, status or retry after restart.',{
        action:z.enum(['list','create','edit','open','export','batch','step','status','retry']),
        file:file.optional(),version:z.string().regex(/^[a-f0-9]{64}$/).optional(),format:z.enum(['png','jpg']).default('png'),
        files:z.array(file).min(1).max(100).optional(),limit:z.union([z.literal(0),z.literal(1280),z.literal(1920),z.literal(3840)]).default(0),
        cutout:z.boolean().default(false),filter:filter.default('Original'),
        steps:z.array(z.object({op:z.enum(['photo','text','set','delete','move','mask','clear','grid','cover','cutout']),
            file:file.optional(),index:index.optional(),to:index.optional(),props:props.optional(),
            layout:z.enum(['left','right','bottom']).optional(),r:n.optional(),xy:z.array(n).min(2).max(2000).optional(),restore:z.boolean().optional()
        }).strict()).max(32).default([]),
        crop:z.object({x:n.int().nonnegative(),y:n.int().nonnegative(),w:dim,h:dim}).strict().optional(),
        turns:n.int().min(0).max(3).default(0),exposure:n.min(-5).max(5).default(0)
    },async a=>{
        check(!busy,'PHOTO_BUSY');busy=true;
        try{return await run(a,agent);}finally{busy=false;}
    });
};
async function run(a,{input,output}){
    const root=path.join(output,'Photo'),queue=path.join(root,'queue');
    for(const dir of [input,output,root,queue]){
        if(dir===root||dir===queue)await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
        check(await fs.realpath(dir)===dir&&(await fs.lstat(dir)).isDirectory(),'UNSAFE_FOLDER');
    }
    const source=async name=>{
        check(name&&path.basename(name)===name);
        const f=path.join(input,name),stat=await fs.lstat(f);
        check(stat.isFile()&&stat.size<=134217728&&await fs.realpath(f)===f,'UNSAFE_SOURCE');
        return f;
    };
    if(a.action==='list')return {files:(await fs.readdir(input,{withFileTypes:true})).filter(f=>f.isFile()&&!f.name.startsWith('.')&&/\.(jpe?g|png|heic|heif|webp|tiff?|tfphoto)$/i.test(f.name)).slice(0,200).map(f=>f.name)};
    let chosen=[];
    const host=require(path.join(src,'photo_session.cjs')).createPhoto({root:queue,dialog:{
        showOpenDialog:async opts=>({filePaths:opts.properties.includes('openDirectory')?[root]:chosen})
    },shell:{},scope:{input,output:root}});
    const call=(op,data={})=>host.command({op,...data});
    try{
        if(['batch','step','retry','status'].includes(a.action)){
            if(a.action==='batch'){
                check(a.files?.length);chosen=await Promise.all(a.files.map(source));
                return await call('batch-new',{ext:a.format,filter:a.filter,limit:a.limit,cutout:a.cutout});
            }
            return await call('batch-'+a.action);
        }
        const {layer,validate,fit,cover,grid,imageIds}=await import(require('node:url').pathToFileURL(path.join(src,'composition.mjs')));
        let doc={project:{version:1,w:1920,h:1080,layers:[]},assets:{}};
        if(a.action!=='create'){
            check(a.version,'VERSION_REQUIRED');
            const file=path.join(root,a.version+'.tfphoto');
            check((await fs.lstat(file)).isFile(),'UNSAFE_PROJECT');
            const raw=await fs.readFile(file);check(sha(raw)===a.version,'PROJECT_CHANGED');
            doc=JSON.parse(raw);
        }else if(a.file?.toLowerCase().endsWith('.tfphoto')){
            chosen=[await source(a.file)];doc=JSON.parse(await call('project-open'));
            check(doc.assets&&typeof doc.assets==='object');validate(doc.project);
        }
        const p=doc.project,L=p.layers;
        async function add(name,first){
            chosen=[await source(name)];
            const info=await call('open');
            const crop=first&&a.crop||{x:0,y:0,w:info.w,h:info.h},turns=first?a.turns:0;
            const edit=require(path.join(src,'photo_batch.cjs')).settings(turns%2?crop.h:crop.w,turns%2?crop.w:crop.h,first?a.limit:0,false,first?a.filter:'Original');
            Object.assign(edit,crop,{turns,exposure:first?a.exposure:0});
            const {png}=await call('base',{id:info.id,edit});
            const id=randomUUID(),l=layer(name,id);
            doc.assets[id]=png;l.w=edit.width;l.h=edit.height;if(first&&a.cutout){
                p.version=2;l.matte=randomUUID();l.subject=true;
                doc.assets[l.matte]=await call('cutout',{png});
            }
            if(first){p.w=l.w;p.h=l.h;}else fit(l,0,0,p.w,p.h);
            L.push(l);
        }
        if(a.action==='create'&&!a.file?.toLowerCase().endsWith('.tfphoto'))await add(a.file,true);
        if(['create','edit'].includes(a.action))for(const s of a.steps){
            const l=L[s.index];
            if(s.op==='photo')await add(s.file,false);
            else if(s.op==='text')L.push({...layer('Text'),...s.props});
            else if(s.op==='cover')cover(p,['left','right','bottom'].indexOf(s.layout||'left'),v=>L.push(v));
            else if(s.op==='grid')grid(p);
            else{
                check(l,'LAYER_REQUIRED');
                if(s.op==='set')Object.assign(l,s.props);
                if(s.op==='delete')L.splice(s.index,1);
                if(s.op==='move'){check(s.to<L.length);L.splice(s.to,0,...L.splice(s.index,1));}
                if(s.op==='mask')l.mask.push({r:s.r,xy:s.xy,restore:!!s.restore});
                if(s.op==='clear')l.mask=[];
                if(s.op==='cutout'){
                    check(l.id);const png=await call('cutout',{png:doc.assets[l.id]});
                    p.version=2;l.matte=randomUUID();l.subject=true;l.enabled=true;doc.assets[l.matte]=png;
                }
            }
            validate(p);
        }
        validate(p);
        doc.assets=Object.fromEntries(imageIds(L).map(id=>[id,doc.assets[id]]));
        const raw=Buffer.from(JSON.stringify(doc));check(raw.length<=67108864,'PROJECT_LIMIT');
        const version=sha(raw),file=path.join(root,version+'.tfphoto');
        const receipt={version,project:'Photo/'+path.basename(file),width:p.w,height:p.h,layers:L.map(({mask,...l})=>({...l,strokes:mask.length}))};
        if(a.action==='open')return receipt;
        const tmp=await fs.mkdtemp(path.join(root,'.render-'));
        try{
            const out=path.join(tmp,'output');
            if(a.action==='export'){
                const electron=await fs.realpath(path.resolve(__dirname,process.env.TF_PHOTO_PREVIEW==='1'?'../../../preview-electron':'../../../electron'));
                // Keep Chromium sockets local. The output stays on the project volume for atomic linking.
                const scratch=await fs.mkdtemp('/private/tmp/tf-photo-');
                try {
                await exec(electron,[await fs.realpath(path.join(src,'photo_render.cjs')),'--user-data-dir='+scratch,file,out,a.format],
                    {timeout:15000,killSignal:'SIGKILL',env:{HOME:scratch,PATH:'/usr/bin:/bin',TMPDIR:scratch}});
                } catch(error) {
                    throw Object.assign(new Error('Photo render failed'),{code:error.killed?'PHOTO_RENDER_TIMEOUT':'PHOTO_RENDER_FAILED'});
                } finally {await fs.rm(scratch,{recursive:true,force:true});}
                const bytes=await fs.readFile(out),hash=sha(bytes),name=version+'-'+randomUUID()+'.'+a.format;
                await fs.link(out,path.join(root,name));
                return {...receipt,output:'Photo/'+name,sha256:hash,bytes:bytes.length};
            }
            await fs.writeFile(out,raw,{flag:'wx',flush:true,mode:0o600});
            try{await fs.link(out,file);}catch(e){
                if(e.code!=='EEXIST')throw e;
                check((await fs.lstat(file)).isFile()&&sha(await fs.readFile(file))===version,'PROJECT_CHANGED');
            }
            return receipt;
        }finally{await fs.rm(tmp,{recursive:true,force:true});}
    }finally{await host.close();}
}
