const test=require('node:test');
const assert=require('node:assert/strict');
const {validate,identity,schema}=require('../sequence');
const {z}=require('zod');
const {randomUUID}=require('node:crypto');
const plan=z.object(schema(z)).strict();
const keys=[{action:'keyHold',key:'D',atMs:600,ms:420},{action:'keyHold',key:'A',atMs:1900,ms:420}];
const args={tab:randomUUID(),space:randomUUID(),target:randomUUID(),seconds:4,steps:keys};
test('timed canvas inputs only, no ambient access',()=>{
 assert(plan.safeParse(args).success);
 for(const extra of [{steps:[]},{audio:true},{microphone:true},{seconds:21},{steps:[{...keys[0],key:'Cmd'}]},{steps:[{action:'pointerHold',atMs:500,ms:2700,x:1.1,y:.3}]},{steps:[{action:'pointerDown',atMs:400,x:.1,y:.1}]}])assert(!plan.safeParse({...args,...extra}).success);
});
test('durations, order, reaction time and end margin',()=>{
 validate(4,keys);
 validate(4,[{atMs:500,ms:2700}]);
 assert.throws(()=>validate(4,[keys[1],keys[0]]),/OVERLAPPING/);
 assert.throws(()=>validate(4,[keys[0],{atMs:1050,ms:300}]),/OVERLAPPING/);
 assert.throws(()=>validate(4,[{atMs:1300,ms:2700}]),/OUTSIDE/);
});
test('allow reflow only for the same document, frame and canvas',()=>{
 const id=(frame,doc,el,width)=>identity({signature:JSON.stringify([[frame,doc,{width},el,{width}]])});
 const before=id('main','doc',1,620);
 assert.equal(before,id('main','doc',1,960));
 for(const after of [id('other','doc',1,620),id('main','changed',1,620),id('main','doc',2,620)])assert.notEqual(before,after);
});
test('sequence allows only exact recording qualities',()=>{
 for(const quality of ['720p30','1080p30-fixed'])assert(plan.safeParse({...args,quality}).success);
 assert(!plan.safeParse({...args,quality:'1080p60'}).success);
});
test('hold drift includes late release confirmation and late dispatch',()=>{
 const {holdWarning}=require('../sequence');
 const event={action:'keyHold',startMs:1726,endMs:2088,ms:250,dispatchMs:250,pageHoldMs:250};
 assert.equal(holdWarning(event),'KEY_HOLD_DRIFT');
 assert.equal(holdWarning({...event,endMs:2026}),undefined);
 assert.equal(holdWarning({...event,endMs:1976,dispatchMs:199}),'KEY_HOLD_DRIFT');
 assert.equal(holdWarning({...event,action:'pointerHold'}),undefined);
 assert.equal(holdWarning({...event,endMs:1976,pageHoldMs:null}),'KEY_HOLD_UNVERIFIED');
 assert.equal(holdWarning({...event,endMs:1976,pageHoldMs:301}),'KEY_HOLD_DRIFT');
 assert.equal(holdWarning({...event,endMs:1976,pageHoldMs:200}),undefined);
});
