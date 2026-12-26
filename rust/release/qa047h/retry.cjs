const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const nodes={},pending=new Map(),loads=[],events={}
const ui={pause(){},replaceChildren(){},play(){},addEventListener(k,f){events[k]=f}}
let fail
class Player{
 async attach(){}
 configure(opts){fail=opts.streaming.failureCallback}
 getNetworkingEngine(){return {registerRequestFilter(){}}}
 addEventListener(){}
 async load(url,pos){loads.push([url,pos])}
 destroy(){return Promise.resolve()}
 isLive(){return false}
 getVariantTracks(){return []}
 getTextTracks(){return []}
 getConfiguration(){return {abr:{enabled:true}}}
 isTextTrackVisible(){return false}
}
const ctx=vm.createContext({document:{getElementById:id=>nodes[id]??={...ui}},window:{},Option:class{},URL,shaka:{Player},
 setTimeout(fn,ms){pending.set(fn,ms);return fn},clearTimeout(fn){pending.delete(fn)}})
vm.runInContext(fs.readFileSync(__dirname+'/../../network/player.js','utf8'),ctx)
const err={category:1,code:1001,data:['',503]}
;(async()=>{
 const url='https://example.org/demo.mpd'
 await ctx.load(url)
 nodes.v.currentTime=12.25;events.timeupdate()
 for(const ms of [500,1000,2000]){
  fail(err);fail(err);assert.equal(pending.size,1)
  const [[fn,delay]]=pending;assert.equal(delay,ms)
  fn();await new Promise(setImmediate);assert.deepEqual(loads.at(-1),[url,12.25])
 }
 fail(err);assert.equal(pending.size,0)
 await ctx.load(url);fail({...err,data:['',403]});assert.equal(pending.size,0)
 fail(err);const [stale]=pending.keys();await nodes.stop.onclick()
 assert.equal(pending.size,0);await stale();assert.equal(loads.length,5)
 console.log('PASS retry cap, VOD position, 403, Stop and stale callback')
})().catch(e=>{console.error(e);process.exitCode=1})
