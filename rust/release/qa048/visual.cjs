const assert=require('node:assert/strict');
const root=process.cwd()+'/Sources/src/studio-prototype/';
const {select,inspect}=require(root+'video_visual.cjs');
const {createCanvas}=require(root+'render/node_modules/@napi-rs/canvas');
const clip={asset:'a',id:1,start:10,end:15,at:0,video:true};
const state={plan:{clips:[clip],num:30,den:1},assets:{a:{width:320,height:180}},
 scene:{ratio:'16:9',looks:{},cues:[]}};
const report=()=>({count:0,counts:{},findings:[],verdict:'PASS'});
async function run(){
 const c=createCanvas(320,180),ctx=c.getContext('2d');
 function read(color){
    ctx.fillStyle=color;ctx.fillRect(0,0,320,180);
    return c.toBuffer('image/png');
 }
 state.plan.clips.push({...clip,id:2,at:5});
 state.scene.looks[1]={keys:[{frame:11}]};
 assert.deepEqual(select(state).frames.map(f=>f.at),[0,1,2,4,5,7,9]);
 state.scene.looks={};
 const r=await inspect(state,report(),(_,i)=>read(i===4?'black':i===5?'white':'gray'));
 assert.deepEqual(r.findings.map(f=>[f.start,f.code]),[[4,'BLACK_FRAME'],[5,'WHITE_FRAME']]);
 assert.equal(r.verdict,'REVIEW');
 state.scene.looks[2]={fade:{color:'black',duration:2}};
 const fade=await inspect(state,report(),()=>read('gray'));
 assert.equal(fade.verdict,'PASS');
 assert.equal(fade.visual.samples.filter(f=>f.fade).length,2);
 const bad=await inspect(state,report(),()=>Buffer.alloc(0));
 assert.equal(bad.verdict,'BLOCKED');
 assert.equal(bad.counts.VISUAL_DECODE,1);
 state.scene.cues=Array.from({length:2000},(_,i)=>({kind:'subtitle',start:i,end:i+1}));
 state.plan.clips=[{...clip,end:2010}];
 const frames=select(state).frames;
 assert.equal(frames.length,12);
 assert.equal(frames.at(-1).at,1999);
 console.log('PASS cut, motion, dark, white, intentional fades, decode failure, budget');
}
run().catch(e=>{console.error(e);process.exitCode=1});
