const test=require('node:test');
const assert=require('node:assert/strict');
const {settings}=require('../src/browser/take');
const {encodeArgs}=require('../src/browser/mp4');
const {follow}=require('../src/browser/pointer');
const {EventEmitter}=require('node:events');

test('only desktop recordings can request pointer and microphone together',()=>{
    assert.throws(()=>settings({pointer:true},false),/TAB_ONLY/);
    const cfg=settings({sourceId:'screen',microphone:true,systemAudio:true,pointer:true},true);
    assert.ok(cfg.pointer&&cfg.audio&&cfg.mic);
    assert.equal(settings({},true).pointer,false);
    assert.equal(settings({sourceId:'window'},true).audio,false);
});
test('MP4 mix plays by default, both originals follow it',()=>{
    const a=encodeArgs(2);
    assert.deepEqual(a.flatMap((v,i)=>v==='-map'?[a[i+1]]:[]),['0:v:0','[mix]','0:a:0','0:a:1']);
    assert.equal(a[a.indexOf('-disposition:a:0')+1],'default');
    assert.ok(!encodeArgs(0).includes('-c:a'));
    assert.ok(encodeArgs(1).includes('0:a:0'));
    assert.throws(()=>encodeArgs(3));
});
test('pointer stays scoped to the tab, pauses, and detaches',()=>{
    const calls=[],source=new EventEmitter();
    const job={view:{getBounds:()=>({width:200,height:100})},phase:'recording'};
    const listener=follow(source,job,{isDestroyed:()=>false,executeJavaScript:async s=>calls.push(s)});
    const send=()=>source.emit('before-mouse-event',{}, {x:100,y:25,type:'mouseDown'});
    send();job.phase='paused';send();listener.stop();job.phase='recording';send();
    assert.deepEqual(calls,['window.pointer([0.5,0.25,1])']);
    assert.equal(source.listenerCount('before-mouse-event'),0);
});
