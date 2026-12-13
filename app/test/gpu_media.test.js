const test=require('node:test');
const assert=require('node:assert/strict');
const {NativeMedia}=require('../src/main/native_media');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const state={renders:0,plays:0,releases:0};
 const player={
  renderSharedTexture(width,height){state.renders++;return {codedSize:{width,height}}},
  pause(){},play(){state.plays++},setEventCallback(){},setUpdateCallback(){},destroy(){}
 };
 const textures={
  importSharedTexture({allReferencesReleased}){state.release=allReferencesReleased;return {release(){state.releases++}}},
  async sendSharedTexture(_,tag){state.tag=tag}
 };
 const n=new NativeMedia({textures,target:()=>({}),visible:()=>true});
 Object.assign(n,{id:'clip',revision:2,state:{positionSec:3},player,gpu:true,width:20,height:20,inFlight:0,acknowledged:0,renderTotalMs:0});
 return {state,n};
}
test('surface waits for delivery, reference release and matching draw',async()=>{
 const {n,state}=fixture();
 n.render();n.render();
 await tick();
 assert.equal(state.releases,1);
 state.release();
 n.acknowledge({...state.tag,generation:-1,drawn:true});
 assert.equal(state.renders,1);
 n.acknowledge({...state.tag,drawn:true});
 assert.equal(state.renders,2);
 const tag=state.tag;
 n.close();state.release();n.acknowledge({...tag,drawn:true});
 assert.equal(state.renders,2);
});
test('failed transfer releases import once and schedules one recovery',async()=>{
 const {n,state}=fixture();
 const tracks=n.tracks=new (require('../src/main/media_tracks').TrackSession)();
 tracks.choices.set('sid',2);
 let count=0;
 n.textures.sendSharedTexture=async()=>{throw Error('transfer')};
 n.load=(_,cmd,recovery)=>{count++;state.recovery=recovery;n.close()};
 n.wantPlay=true;n.render();await tick();n.failGPU('draw');await tick();
 assert.equal(count,1);assert.equal(state.releases,1);
 assert.deepEqual(state.recovery,{reason:'transfer',position:3,playing:true,tracks});
});
test('unload cancels pending recovery and fullscreen respects user pause',async()=>{
 const {n,state}=fixture();
 n.wantPlay=true;n.beginTransition();n.command({revision:2,action:'pause'});n.endTransition();
 assert.equal(state.plays,0);
 n.load=()=>assert.fail('stale recovery');
 n.acknowledge({...state.tag,drawn:false});n.close();await tick();
});
test('fullscreen drains the old texture and resumes only after a fresh draw',async()=>{
 const {n,state}=fixture();
 n.wantPlay=n.loaded=true;
 let changed=0;
 n.render();n.beginTransition(()=>changed++);
 assert.equal(changed,0);
 const {token}=n.transition;
 await tick();state.release();n.acknowledge({...state.tag,drawn:true});
 assert.equal(changed,1);
 n.endTransition(token-1);assert.equal(state.renders,1);
 n.endTransition(token);assert.equal(state.renders,2);assert.equal(state.plays,0);
 await tick();state.release();n.acknowledge({...state.tag,drawn:true});
 assert.equal(state.plays,1);
 n.close();
});
test('refuse a changed source during software recovery',async()=>{
 const {n,state}=fixture();
 n.item={filePath:__filename,signature:'different-version'};
 n.source={id:n.id,revision:n.revision};
 n.report=r=>state.error=r.error;
 n.failGPU('draw');await tick();
 assert.match(state.error,/changed/);assert.equal(n.player,null);assert.equal(n.fd,undefined);
});
test('rapid exit during a native fullscreen resize is applied once',()=>{
 const {n,state}=fixture();
 const changes=[];
 n.beginTransition(()=>changes.push(true));
 const first=n.transition.token;
 n.beginTransition(()=>changes.push(false));
 n.beginTransition(()=>changes.push(false));
 n.endTransition(first);n.endTransition(first);
 assert.deepEqual(changes,[true,false]);assert.equal(state.plays,0);
 n.close();
});
test('a late Electron release keeps the retired surface alive without touching the new clip',async()=>{
 const {n,state}=fixture();
 let freed=0;
 n.player.renderSharedTexture=(width,height)=>({codedSize:{width,height},releaseSurface(){freed++}});
 n.render();
 const release=state.release;
 n.close();await tick();
 assert.equal(freed,0);
 release();release();
 assert.equal(freed,1);
 assert.equal(n.acknowledged,0);
});
test('failed import returns the native surface even without an Electron callback',()=>{
 const {n}=fixture();
 let freed=0;
 n.player.renderSharedTexture=(width,height)=>({codedSize:{width,height},releaseSurface(){freed++}});
 n.textures.importSharedTexture=()=>{throw Error('import')};
 n.render();n.close();
 assert.equal(freed,1);
});
test('delayed timer cannot reset a healthy stream after the texture completes',async()=>{
 const {n,state}=fixture();
 n.render();await tick();
 const lease=n.lease;
 n.timeoutTexture(lease);
 state.release();n.acknowledge({...state.tag,drawn:true});
 await tick();
 assert.ok(!n.failing);
 assert.equal(n.gpu,true);
 assert.equal(n.acknowledged,1);
 n.close();
});
