'use strict';
const net=require('node:net');
const {randomUUID}=require('node:crypto');
const blocked=new Set([18765,18880,Number(process.env.INTEGRATION_PORT)]);
function check(ok,code){if(!ok)throw Object.assign(Error(code),{code});}
function publicIP(ip){
    if(net.isIP(ip)===6)return /^[23][0-9a-f]{3}:/i.test(ip) && !ip.startsWith('2001:db8:');
    if(net.isIP(ip)!==4)return false;
    const [a,b]=ip.split('.').map(Number);
    return a>0 && a<224 && ![10,127].includes(a) && !(a===172 && b>=16 && b<32)
        && !(a===192 && [0,168].includes(b)) && !(a===169 && b===254)
        && !(a===100 && b>=64 && b<=127) && !(a===198 && [18,19].includes(b));
}
function address(raw,origins){
    check(typeof raw==='string' && raw.length<=8192,'INVALID_URL');
    const u=new URL(raw);
    check(!u.username && !u.password && !blocked.has(+u.port),'ADDRESS_DENIED');
    const loop=u.protocol==='http:' && u.hostname==='127.0.0.1' && +u.port>=1024;
    check(loop || u.protocol==='https:' && !u.port && u.hostname.includes('.') &&
        !/(^|\.)(localhost|local|internal|lan)\.?$/i.test(u.hostname) &&
        (!net.isIP(u.hostname) || publicIP(u.hostname)),'ADDRESS_DENIED');
    check(!origins || origins.includes(u.origin),'ORIGIN_NOT_ALLOWED');
    return u;
}
function publicSource(raw){
    try{return new URL(raw).origin;}catch{return '';}
}
function secure(session,origins,agent=false,login=null,accept=null,coverOrigin=null){
    session.setPermissionCheckHandler(()=>false);
    session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    session.setDevicePermissionHandler(()=>false);
    session.setDisplayMediaRequestHandler((_r,cb)=>cb({}));
    session.on('will-download',(event,item,wc)=>{
        if(agent||login||!accept?.(item,wc))event.preventDefault();
    });
    session.webRequest.onBeforeRequest(async(d,done)=>{
        try{
            if(coverOrigin){
                check(d.method==='GET'&&['mainFrame','stylesheet','image','font'].includes(d.resourceType),'PREVIEW_ONLY');
                if(d.resourceType==='mainFrame')check(new URL(d.url).origin===coverOrigin,'PREVIEW_ORIGIN');
            }
            if(/^(blob|data):/.test(d.url) && !['mainFrame','subFrame'].includes(d.resourceType))return done({});
            const u=address(d.url,origins);
            if(login&&d.method==='POST'){
                check(d.resourceType==='mainFrame'&&login.post?.url===u.href&&login.post.expires>Date.now(),'LOGIN_DENIED');
                login.post=null;
            }else if(agent){
                check(!/(^|\.)accounts\.google\./i.test(u.hostname),'LOGIN_IN_BROWSER');
                check(['GET','HEAD','OPTIONS'].includes(d.method)||
                    d.method==='POST'&&u.hostname==='www.youtube.com'&&/^\/youtubei\/v1\/(player|next|search|browse)$/.test(u.pathname),'READ_ONLY');
            }
            if(u.protocol==='http:'){
                check(origins?.includes(u.origin) && ['GET','HEAD'].includes(d.method),'LOCAL_DENIED');
            }else{
                const answer=await session.resolveHost(u.hostname);
                check(answer.endpoints.length && answer.endpoints.every(e=>publicIP(e.address)),'PRIVATE_ADDRESS');
            }
            done({});
        }catch{done({cancel:true});}
    });
}
module.exports={address,check,publicIP,publicSource,secure,randomUUID};

