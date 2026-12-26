'use strict';
const $=id=>document.getElementById(id), v=$('v'), audio=$('audio'), sub=$('subs'), quality=$('quality');
let player,serial=0,probe=false;
const report=s=>{if(probe)window.webkit.messageHandlers.probe.postMessage(s)};
function status(t){$('status').textContent=t;$('status').title=t}
function parse(raw){
 const u=new URL(raw.trim());
 if(u.username||u.password||!(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))throw Error('URL');
 return u.href
}
function menu(el,items){
 el.replaceChildren(...items.map(([id,label,active])=>new Option(label,id,false,active)));
 el.disabled=items.length<2;
}
function tracks(){
 const p=player;if(!p)return;
 const list=p.getVariantTracks(),current=list.find(x=>x.active);
 const labels=new Map();
 for(const x of list)if(x.audioId!=null)labels.set(x.audioId,[x.audioId,'♫ '+(x.label||x.language||'Track '+x.audioId),current?.audioId===x.audioId]);
 menu(audio,labels.size?[...labels.values()]:[['','♫ —',true]]);
 const heights=[...new Set(list.filter(x=>x.audioId===current?.audioId).map(x=>x.height).filter(Boolean))].sort((a,b)=>a-b);
 const auto=p.getConfiguration().abr.enabled;
 menu(quality,[['auto','Auto',auto],...heights.map(h=>[h,h+'p',!auto&&current?.height===h])]);
 menu(sub,[['off','CC Off',!p.isTextTrackVisible()],...p.getTextTracks().map(t=>[t.id,'CC '+(t.label||t.language),t.active&&p.isTextTrackVisible()])]);
}
function select(el){
 const p=player;if(!p)return;
 if(el===sub){
  const t=p.getTextTracks().find(x=>String(x.id)===sub.value);
  if(t)p.selectTextTrack(t);
  p.setTextTrackVisibility(!!t)
 }else{
  const auto=quality.value==='auto';
  const list=p.getVariantTracks().filter(x=>!audio.value||String(x.audioId)===audio.value);
  const height=auto?v.videoHeight:Number(quality.value);
  const best=list.sort((a,b)=>Math.abs(a.height-height)-Math.abs(b.height-height))[0];
  p.configure('abr.enabled',auto);
  if(best&&(!auto||el===audio))p.selectVariantTrack(best,true);
 }
 tracks()
}
const preferences=new Map();
function identity(t){
 return [t.language||'und',t.label||'',(t.audioRoles||t.roles||[]).slice().sort().join(','),t.kind||'',t.channelsCount||0,!!t.forced]
}
function matchTrack(list,want){
 if(!Array.isArray(want))return;
 return list.filter(t=>identity(t)[0]===want[0]&&identity(t)[5]===want[5])
  .sort((a,b)=>score(b)-score(a))[0];
 function score(t){return identity(t).reduce((n,x,i)=>n+(want[i]===x?[0,4,8,2,1,0][i]:0),0)}
}
function persist(){
 if(active&&saved.includes(active)&&preferences.has(active)){
  window.webkit?.messageHandlers?.streams?.postMessage({url:active,value:JSON.stringify(preferences.get(active))})
 }
}
function remember(el){
 if(!player||!active)return;
 const pref={...preferences.get(active)};
 if(el===audio){
  const t=player.getVariantTracks().find(x=>String(x.audioId)===audio.value);
  if(t)pref.audio=identity(t)
 }
 if(el===sub){
  const t=player.getTextTracks().find(x=>String(x.id)===sub.value);
  pref.text=t?identity(t):null;
  delete pref.vtt
 }
 if(el===quality)pref.height=quality.value;
 preferences.set(active,pref);persist()
}
async function restoreTracks(p,uri){
 const pref=preferences.get(uri);if(!pref)return;
 const a=matchTrack(p.getVariantTracks(),pref.audio);
 if(a)audio.value=String(a.audioId);
 if(pref.height&&Array.from(quality.options).some(o=>o.value===pref.height))quality.value=pref.height;
 if(a||pref.height)select(audio);
 if(pref.text===null)p.setTextTrackVisibility(false);
 else if(pref.text){
  let t=matchTrack(p.getTextTracks(),pref.text);
  if(pref.vtt&&!p.isLive()){
   try{
    const u=new URL(parse(pref.vtt));
    if(u.origin===new URL(uri).origin&&!u.search&&!u.hash)
     t=await p.addTextTrackAsync(u.href,'und','subtitle','text/vtt','','External')
   }catch{if(p===player)status('VTT UNAVAILABLE')}
  }
  if(t&&p===player){p.selectTextTrack(t);p.setTextTrackVisibility(true)}
 }
 if(p===player)tracks()
}
for(const el of [audio,quality,sub])el.onchange=()=>{remember(el);select(el)};
let pending, saved=[], active='', bookmark=0;
function mark(){
 $('save').textContent=saved.includes($('url').value.trim())?'★':'☆'
}
window.listStreams=items=>{
 saved=items;persist();
 $('saved').replaceChildren(new Option('★ '+items.length,''),
 ...items.map(url=>new Option(url.replace(/^https?:\/\//,''),url)));
 mark()
};
function restoreUI(items){
 const bridge=window.webkit?.messageHandlers?.streams;if(!bridge)return;
 for(const id of ['brand','back','saved','save'])$(id).hidden=false;
 window.listStreams(items);
 $('url').oninput=mark;
 $('saved').onchange=()=>{
  const url=$('saved').value;if(!url)return;
  $('url').value=url;$('saved').selectedIndex=0;mark();load(url)
 };
 $('save').onclick=()=>{
  try{
   const url=parse($('url').value);
   if(/[?#]/.test(url)||url.length>2048)return status('USE A STABLE URL');
   $('url').value=url;bridge.postMessage(url)
  }catch{status('INVALID URL')}
 };
 $('back').onclick=()=>{closeMedia();bridge.postMessage('back')}
}
let cleanup=Promise.resolve();
async function closeMedia(){
 clearTimeout(pending);pending=null;active=""; ++serial;const old=player;player=null;v.pause();
 if(old)cleanup=old.destroy().catch(()=>{});
 for(const el of [audio,sub,quality])menu(el,[['','—',true]]);
 $('add').disabled=true;$('caption').hidden=true;status('READY');
 await cleanup;
}
async function load(raw,attempt=0,resume=null){
 let uri;
 try{uri=parse(raw)}catch{status('Use HTTPS or localhost');return}
 const ready=closeMedia(),id=serial;await ready;if(id!==serial)return;
 active=uri;bookmark=resume||0;
 status(attempt?'RECONNECT '+attempt+'/3':'CONNECTING');
 const failure=(e,terminal=false)=>{
  if(id!==serial||pending!==null)return;
  const code=e?.code;
  if(!terminal&&e?.severity===1)return;
  const http=code===1001?Number(e.data?.[1]):0;
  if(attempt>=3||[400,401,403,404,410].includes(http)||!(e?.category===1||code===3016||e?.category===4&&e?.data?.some(x=>x?.category===1))){
   status('STREAM ERROR '+(code||''));report('FAIL stream '+code);return
  }
  const pos=player?.isLive()?null:(bookmark||resume);
  status('RETRY '+(attempt+1)+'/3');report('RETRY '+(attempt+1));
  pending=setTimeout(()=>{if(id===serial)load(uri,attempt+1,pos)},500*2**attempt)
 };
 try{
  const p=player=new shaka.Player();
  await p.attach(v,false);if(id!==serial)return;
  p.configure({mediaSource:{useSourceElements:false},streaming:{failureCallback:e=>failure(e,true),bufferingGoal:10,rebufferingGoal:1,retryParameters:{maxAttempts:2,baseDelay:250,timeout:6000}},manifest:{retryParameters:{maxAttempts:2,baseDelay:250,timeout:6000}}});
  p.getNetworkingEngine().registerRequestFilter((_,req)=>{req.allowCrossSiteCredentials=false;for(const url of req.uris)if(!url.startsWith('blob:'))parse(url)});
  for(const name of ['trackschanged','variantchanged','adaptation','textchanged'])p.addEventListener(name,()=>{if(p===player)tracks()});
  p.addEventListener('error',e=>{if(p===player)failure(e.detail)});
  const ext=new URL(uri).pathname.split('.').pop().toLowerCase();
  const mime=({mpd:'application/dash+xml',m3u8:'application/x-mpegurl',mp4:'video/mp4',mp3:'audio/mpeg'})[ext];
  await p.load(uri,resume,mime);if(id!==serial)return;
  tracks();await restoreTracks(p,uri);if(id!==serial)return;$('add').disabled=p.isLive();status(p.isLive()?'LIVE':'READY');
  report('LOADED '+[audio.length,sub.length,quality.length].join('/'));
  try{await v.play()}catch{if(id===serial)status('PRESS PLAY')}
 }catch(e){failure(e,true)}
}
$('source').onsubmit=e=>{e.preventDefault();load($('url').value)};
$('stop').onclick=closeMedia;
$('add').onclick=()=>{$('caption').hidden=!$('caption').hidden};
$('caption').onsubmit=async e=>{
 e.preventDefault();const p=player,field=e.target.querySelector('input');
 try{const t=await p.addTextTrackAsync(parse(field.value),'und','subtitle','text/vtt','','External');
 if(p!==player)return;p.selectTextTrack(t);p.setTextTrackVisibility(true);tracks();
 const pref={...preferences.get(active),text:identity(t)};
 const url=new URL(parse(field.value));delete pref.vtt;
 if(url.origin===new URL(active).origin&&!url.search&&!url.hash)pref.vtt=url.href;
 preferences.set(active,pref);persist();field.value='';e.target.hidden=true}
 catch{if(p===player)status('VTT UNAVAILABLE')}
};
v.onplaying=()=>status((player?.isLive()?'LIVE':'PLAY')+' · '+(v.videoHeight?v.videoHeight+'p':'AUDIO'));
v.addEventListener('timeupdate',()=>{if(active&&v.currentTime>0&&!v.seeking&&!pending)bookmark=v.currentTime});
window.handoff=url=>{
 if(!url){$('url').select();return}
 $('url').value=url;mark();load(url)
};
window.start=(link,qa,items=[],prefs={},relay=false)=>{
 for(const item of items){
  try{const p=JSON.parse(prefs[item]);if(p&&typeof p==='object')preferences.set(item,p)}catch{}
 }
 probe=qa;v.muted=qa;v.disableRemotePlayback=true;v.setAttribute('disableremoteplayback','');
 shaka.polyfill.installAll();
 closeMedia();$('url').value=link;restoreUI(items);
 if(relay){
  let last=-1,seen=-1,first=0;
  v.addEventListener('timeupdate',()=>{
   if(!player||!v.videoHeight||v.paused||v.seeking||last===serial)return;
   if(seen!==serial){seen=serial;first=v.currentTime;return}
   if(v.currentTime-first<.55)return;
   last=serial;
   const a=player.getVariantTracks().find(t=>t.active);
   report('PROGRESS '+[v.videoHeight,(v.currentTime-first).toFixed(3),a?.language,player.isTextTrackVisible()].join(' '));
  })
 }else if(qa&&window.webkit.messageHandlers.streams){
  report('SAVED '+saved.length);
  if(!saved.includes(link))$('save').click();
 }
 if(qa&&!relay){
  let stage=0,start,previous;
  v.addEventListener('timeupdate',()=>{
   if(!player||!v.videoHeight||v.paused)return;
   if(!stage){start=v.currentTime;stage=1;return}
   if(stage===1&&v.currentTime>start+.25){
    stage=2;
    if(audio.length>1){previous=audio.value;audio.selectedIndex=audio.selectedIndex?0:1;audio.onchange()}
    if(link.endsWith('/test.mpd')){
     $('caption').querySelector('input').value=new URL('test.vtt',link).href;
     $('caption').requestSubmit()
    }
    if(sub.length>1){sub.selectedIndex=1;sub.onchange()}
   }
   if(stage===2&&v.currentTime>start+1.1){stage=3;
    if(link.endsWith('/test.mpd')){
     const changed=player.getVariantTracks().find(t=>t.active);
     if(!previous||audio.value===previous||String(changed?.audioId)!==audio.value||sub.value==='off'||!player.isTextTrackVisible())return report('FAIL track switch');
     report('AUDIO '+previous+' -> '+audio.value+' VTT '+sub.value)
    }
    report('PASS '+JSON.stringify([v.videoHeight,audio.length,audio.value,sub.length,sub.value,v.currentTime-start]))}
  })
 }
 if(link)load(link);else $('url').focus()
}
