'use strict';
const {check}=require('./policy');
const {post}=require('./posts');
function assetPage(raw){
    const target=post(raw);
    if(target&&['Instagram','X'].includes(target.site)){
        const url=new URL(raw);
        if(target.site==='Instagram')target.url='https://www.instagram.com/p/'+target.id+'/';
        const index=url.pathname.match(/\/photo\/(\d+)\/?$/)?.[1]||url.searchParams.get('img_index');
        if(index!==undefined&&index!==null&&index!=='1'||/\/video\/\d+\/?$/.test(url.pathname))return null;
        return target;
    }
    let u;try{u=new URL(raw);}catch{return null;}
    if(u.protocol!=='https:'||u.port||u.username||u.password)return null;
    const art=u.pathname.match(/^\/[\w-]+\/art\/[\w.-]+-(\d{4,20})\/?$/);
    if(art&&['www.deviantart.com','deviantart.com'].includes(u.hostname))
        return {site:'DeviantArt',id:art[1],url:'https://www.deviantart.com'+u.pathname};
    const song=u.pathname.match(/^\/song\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i);
    if(song&&['www.suno.com','suno.com'].includes(u.hostname))
        return {site:'Suno',id:song[1],url:'https://suno.com/song/'+song[1]};
    return null;
}
function resolveAsset(target,html){
    const root=require('parse5').parse(html);
    const head=root.childNodes.find(x=>x.tagName==='html')?.childNodes.find(x=>x.tagName==='head');
    const tags=new Map();
    for(const node of head?.childNodes||[]){
        const a=Object.fromEntries((node.attrs||[]).map(x=>[x.name,x.value]));
        if(node.tagName==='link'&&a.rel==='canonical')tags.set('canonical',a.href);
        if(node.tagName==='meta'&&a.property&&!tags.has(a.property))tags.set(a.property,a.content);
    }
    const ids=['canonical','og:url'].filter(k=>tags.has(k)).map(k=>assetPage(tags.get(k)));
    check(ids.length&&ids.every(t=>t?.site===target.site&&t.id===target.id),'POST_UNVERIFIED');
    const audio=target.site==='Suno';
    const src=audio?tags.get('og:audio:secure_url')||tags.get('og:audio')||tags.get('og:audio:url'):tags.get('og:image');
    check(src,audio?'USE_SUNO_LIBRARY':'NO_PUBLIC_PREVIEW');
    const u=new URL(src);
    const domains={Instagram:['cdninstagram.com','fbcdn.net'],X:['pbs.twimg.com'],DeviantArt:['wixmp.com','deviantart.net'],Suno:['suno.ai','suno.com']};
    check(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&domains[target.site].some(d=>u.hostname===d||u.hostname.endsWith('.'+d)),'UNVERIFIED_CDN');
    if(audio)check(u.pathname.split('/').pop().split('.')[0]===target.id,'USE_SUNO_LIBRARY');
    if(target.site==='X')check(u.pathname.startsWith('/media/'),'NO_PUBLIC_PREVIEW');
    return u.href;
}
async function publicAsset(tab,target,job){
    const signal=AbortSignal.any([job.abort.signal,AbortSignal.timeout(20000)]);
    const response=await require('./streams').request(tab,target.url,signal);
    check(response.headers.get('content-type')?.startsWith('text/html'),'POST_UNVERIFIED');
    const chunks=[];let size=0;
    for await(const part of response.body){
        size+=part.length;check(size<=6*1024**2,'PAGE_LIMIT');chunks.push(part);
    }
    const media=new URL(resolveAsset(target,Buffer.concat(chunks).toString('utf8')));
    if(job.kind==='image'&&target.site==='X')media.searchParams.set('name','orig');
    return media.href;
}
module.exports={assetPage,resolveAsset,publicAsset};
