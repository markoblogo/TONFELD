const test=require('node:test'),assert=require('node:assert/strict');const{NativeMedia}=require('../src/main/native_media');
test('native transport ignores stale controls but a newer empty selection unloads old media',()=>{
 let paused=0,destroyed=0;const m=new NativeMedia({});m.revision=2;m.player={pause(){paused++},setUpdateCallback(){},setEventCallback(){},destroy(){destroyed++}};m.command({action:'pause',revision:1});assert.equal(paused,0);m.command({action:'pause',revision:2});assert.equal(paused,1);m.command({action:'unload',revision:3});assert.equal(destroyed,1);assert.equal(m.player,null);
});
