// Read-only FW delivery adapter. Never navigate to, or execute, delivery HTML.
const fs = require('node:fs/promises');
const { constants, createWriteStream } = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const path = require('node:path');
const http = require('node:http');
const { pipeline } = require('node:stream/promises');
const { digest, failure, inside } = require('../studio-prototype/session');
const hash = data => createHash('sha256').update(data).digest('hex');
const check = (condition, code='INVALID_DELIVERY') => { if (!condition) throw failure(code); };
const maxText = 4 * 1024 * 1024;
function reviewArgs(args) {
    for (const [i, flag] of args.entries()) {
        // Chromium groups switches ahead of positional values on second-instance.
        for (const [option,key] of [['--fw-review-manifest','manifest'],['--fw-review-url','url']]) {
            if (flag.startsWith(option+'=')) return {[key]:flag.slice(option.length+1)};
            if (flag===option) return {[key]:args.slice(i+1).find(v=>!v.startsWith('--')) || ''};
        }
    }
    return null;
}
async function local(root, name) {
    check(typeof name === 'string' && !path.isAbsolute(name) && !name.includes('\0'));
    const file = path.resolve(root, name);
    check(inside(root,file) && await fs.realpath(file) === file, 'OUTSIDE_DELIVERY');
    const stat = await fs.lstat(file);
    check(stat.isFile() && stat.size > 0);
    return {file, bytes:stat.size};
}
async function read(root, name) {
    const {file,bytes} = await local(root,name);
    check(bytes <= maxText,'DELIVERY_TOO_LARGE');
    return fs.readFile(file);
}
async function fromManifest(manifest) {
    check(typeof manifest==='string' && path.isAbsolute(manifest),'MANIFEST_PATH_REQUIRED');
    const root = await fs.realpath(path.dirname(manifest));
    const contents = await read(root,path.basename(manifest));
    const data = JSON.parse(contents);
    const receipt = JSON.parse(await read(root,'delivery-receipt.json'));
    const id = hash(contents);
    check(data.schema_version === 1 && receipt.schema_version === 1 && data.state === receipt.state);
    check(['pilot','review','final'].includes(data.state),'DELIVERY_REJECTED');
    const page=await read(root,'review.html');
    check(id === receipt.manifest_sha256 && hash(page) === receipt.page_sha256,'DELIVERY_CHANGED');
    check(typeof data.title==='string' && typeof data.revision==='string' && Array.isArray(data.variants)
        && data.variants.length >= 1 && data.variants.length <= 2 && Array.isArray(receipt.files) && receipt.files.length <= 64);
    const files=[], remaining=receipt.files.slice(), platforms=new Set();
    async function add(platform,role,name) {
        const i = remaining.findIndex(r=>r.platform===platform && r.role===role && r.path===name);
        check(i>=0,'FILE_LIST_MISMATCH');
        const [row]=remaining.splice(i,1);
        const {file,bytes}=await local(root,name);
        check(bytes===row.bytes && await digest(file)===row.sha256,'SOURCE_CHANGED');
        files.push({platform,role,file,bytes,name:path.basename(file),sha:row.sha256});
    }
    const publication=pageCopy(require('parse5').parse(page.toString('utf8')));
    const order=['youtube','course','tiktok'];
    data.variants.sort((a,b)=>order.indexOf(a.platform)-order.indexOf(b.platform));
    for (const v of data.variants) {
        check(['youtube','tiktok','course'].includes(v.platform) && !platforms.has(v.platform) && v.files?.video);
        platforms.add(v.platform);
        if(v.publication) {
            const {titles,title,description,tags,caption,first_comment}=v.publication;
            publication[v.platform]=fields(v.platform==='tiktok' ? {caption,first_comment} :
                {title:v.platform==='youtube' ? (Array.isArray(titles)?titles[0]:undefined) : title,
                    description,tags:Array.isArray(tags)?tags.filter(t=>typeof t==='string').join(', '):tags});
        }
        for (const [role,name] of Object.entries(v.files)) {
            check(['video','cover','subtitles','copy'].includes(role));
            await add(v.platform,role,name);
        }
    }
    for (const extra of data.extras || []) await add('common','extra',extra.path);
    check(!remaining.length,'FILE_LIST_MISMATCH');
    const shorts=data.variants.some(v=>v.platform==='youtube' && v.format==='shorts');
    return {id,publication,shorts,title:data.title.slice(0,200),revision:data.revision.slice(0,100),state:data.state,root,files,
        manifest:path.join(root,path.basename(manifest))};
}
function get(url,signal) {
    return new Promise((resolve,reject)=>{
        const request=http.get(url,{agent:false,signal,timeout:15000},res=>{
            if (res.statusCode!==200) {res.destroy(); reject(failure('REVIEW_HTTP_'+res.statusCode));}
            else resolve(res);
        });
        request.on('timeout',()=>request.destroy(failure('REVIEW_TIMEOUT')));
        request.on('error',reject);
    });
}
function fields(values) {
    return Object.fromEntries(Object.entries(values).filter(([,v])=>typeof v==='string' && v.trim())
        .map(([k,v])=>[k,v.replace(/\r\n?/g,'\n').trim()]));
}
function pageCopy(doc) {
    const publication={}, stack=[doc];
    const labels={'Primary title':'title',Description:'description',Tags:'tags','Lesson title':'title',
        'Lesson description':'description',Caption:'caption','First comment':'first_comment'};
    while(stack.length){
        const node=stack.pop();
        if(node.tagName==='pre'){
            const id=node.attrs.find(a=>a.name==='id')?.value;
            const platform=/^copy-(youtube|course|tiktok)-\d+$/.exec(id)?.[1];
            const label=node.parentNode.attrs?.find(a=>a.name==='data-field')?.value;
            if(platform && Object.hasOwn(labels,label)){
                const value=node.childNodes.map(n=>n.value||'').join('');
                Object.assign(publication[platform]??={},fields({[labels[label]]:value}));
            }
        }
        for(const child of node.childNodes||[])stack.push(child);
    }
    return publication;
}
function mediaLinks(doc,base,info={}) {
    if(typeof doc==='string')doc=require('parse5').parse(doc);
    const links=new Map(), videos=[];
    const pending=[doc];
    while (pending.length) {
        const node=pending.pop();
        if (node.childNodes) for(let i=node.childNodes.length-1;i>=0;i--)pending.push(node.childNodes[i]);
        const tag=node.tagName;
        if(tag==='h1' && !info.title)info.title=node.childNodes.map(n=>n.value||'').join('').trim().slice(0,200);
        if(!['video','source','a','track'].includes(tag)) continue;
        const attrs=Object.fromEntries(node.attrs.map(a=>[a.name,a.value]));
        const raw=tag==='a'?attrs.href:attrs.src;
        if(!raw || (tag==='a' && !Object.hasOwn(attrs,'download'))) continue;
        check(!/[\\?#]/.test(raw) && !decodeURIComponent(raw).split('/').includes('..'),'OUTSIDE_DELIVERY');
        const u=new URL(raw,base);
        check(u.origin===base.origin && !u.username && !u.password && !/%2f|%5c/i.test(u.pathname),'OUTSIDE_DELIVERY');
        const filename=decodeURIComponent(u.pathname);
        check(!/[\x00-\x1f\\]/.test(filename) && !filename.split('/').some(s=>s.startsWith('.')));
        const ext=path.extname(filename).toLowerCase();
        if (!['.mp4','.mov','.m4v','.srt','.vtt','.jpg','.jpeg','.png','.webp','.txt','.wav','.mp3'].includes(ext)) continue;
        let section=node.parentNode;
        while(section && section.tagName!=='section') section=section.parentNode;
        const platform=section?.attrs?.find(a=>a.name==='id')?.value;
        // FW may reuse the same master or cover in two separate platform cards.
        let key=u.href;
        let item=links.get(key)||{url:u.href,name:path.basename(filename),role:/^\.(srt|vtt)$/.test(ext)?'subtitles':'extra'};
        if(tag==='video'||tag==='source' && node.parentNode?.tagName==='video') {
            if(platform==='youtube' && section.attrs.some(a=>a.name==='class' && a.value.split(/\s+/).includes('shorts-preview')))info.shorts=true;
            if(item.platform && item.platform!==platform && ['youtube','tiktok','course'].includes(platform)){
                key=platform+'|'+u.href;
                item=links.get(key)||{...item};
            }
            if(!videos.includes(item))videos.push(item);
            item.role='video'; item.platform=['youtube','tiktok','course'].includes(platform)?platform:'Video '+videos.length;
        }
        if(tag==='a' && /^\.(png|jpe?g|webp)$/.test(ext)){
            const label=node.childNodes.map(n=>n.value||'').join('').trim();
            const brand=/^Download (YouTube|TikTok|Lesson) cover\b/.exec(label)?.[1];
            if(brand){
                const owner=brand==='Lesson'?'course':brand.toLowerCase();
                if(item.platform && item.platform!==owner)key=owner+'|'+u.href;
                item={...item,role:'cover',platform:owner};
            }
        }
        links.set(key,item);
        check(links.size<=32,'DELIVERY_TOO_LARGE');
    }
    check(videos.length>0 && videos.length<=4,'NO_REVIEW_VIDEO');
    for(const item of links.values()) if(!item.platform) {
        const match=videos.find(v=>path.parse(v.name).name===path.parse(item.name).name);
        const candidates=videos.filter(v=>v.platform!=='tiktok');
        item.platform=match?.platform || (videos.length===1?videos[0].platform:
            item.role==='subtitles' && candidates.length===1?candidates[0].platform:'common');
    }
    return [...links.values()].sort((a,b)=>Number(b.platform==='youtube')-Number(a.platform==='youtube'));
}
async function fromURL(url,dir) {
    check(typeof url==='string' && /^http:\/\/127\.0\.0\.1:\d{4,5}\/review\.html$/.test(url),'LOCAL_REVIEW_URL_REQUIRED');
    const base=new URL(url);
    check(+base.port>=1024 && ![18765,18880,Number(process.env.INTEGRATION_PORT)].includes(+base.port),'RESERVED_PORT');
    const signal=AbortSignal.timeout(180000);
    const page=await get(base,signal);
    let html='';
    page.setEncoding('utf8');
    for await(const part of page){html+=part;check(html.length<=maxText,'DELIVERY_TOO_LARGE');}
    const doc=require('parse5').parse(html);
    const info={};
    const items=mediaLinks(doc,base,info);
    const cache=path.join(dir,'deliveries');
    await fs.mkdir(cache,{recursive:true,mode:0o700});
    const tmp=await fs.mkdtemp(path.join(cache,'incoming-'));
    const files=[];
    try {
        const disk=await fs.statfs(cache);
        let budget=Math.min(8*1024**3,disk.bavail*disk.bsize-512*1024**2);
        for(const [index,item] of items.entries()) {
            const response=await get(item.url,signal);
            const name=index+'-'+item.name;
            const target=path.join(tmp,name);
            const sha=createHash('sha256');
            let size=0;
            await pipeline(response,async function*(source){
                for await(const chunk of source) {
                    budget-=chunk.length;size+=chunk.length;
                    check(budget>=0,'DELIVERY_TOO_LARGE');
                    sha.update(chunk);yield chunk;
                }
            },createWriteStream(target,{flags:'wx',mode:0o600}));
            check(size>0);
            files.push({bytes:size,name:item.name,role:item.role,platform:item.platform,sha:sha.digest('hex'),file:name});
        }
        const id=hash(JSON.stringify([hash(html),files]));
        const root=path.join(cache,id);
        try {await fs.rename(tmp,root);}catch(e){if(!['ENOTEMPTY','EEXIST'].includes(e.code))throw e;}
        for(const item of files) item.file=(await local(root,item.file)).file;
        return {id,publication:pageCopy(doc),root,shorts:!!info.shorts,title:info.title || 'FW · '+files.find(f=>f.role==='video').name,state:'unverified',revision:'',files};
    } finally {await fs.rm(tmp,{recursive:true,force:true});}
}
async function verifyFile(delivery,index) {
    const item=delivery?.files[index];
    check(item && Number.isInteger(index),'UNKNOWN_ATTACHMENT');
    const {file}=await local(delivery.root,path.relative(delivery.root,item.file));
    check(await digest(file)===item.sha,'SOURCE_CHANGED');
    return file;
}
async function saveCopy(delivery,index,dest) {
    const file=await verifyFile(delivery,index);
    const temp=path.join(path.dirname(dest),'.tonfeld-'+randomUUID());
    try {
        await fs.copyFile(file,temp,constants.COPYFILE_EXCL);
        check(await digest(temp)===delivery.files[index].sha,'SOURCE_CHANGED');
        await fs.link(temp,dest);
    } finally {await fs.rm(temp,{force:true});}
}
module.exports={reviewArgs,fromManifest,fromURL,verifyFile,saveCopy,mediaLinks};

