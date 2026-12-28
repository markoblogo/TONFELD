const assert=require('node:assert/strict');
const root=process.cwd()+'/Sources/src/studio-prototype/';
const ctx=require(root+'render/node_modules/@napi-rs/canvas').createCanvas(1,1).getContext('2d');
(async()=>{
 const {preflight}=await import(root+'video_composition.mjs');
 const clip={at:0,start:0,end:120000,video:true,audio:true};
 const state={plan:{clips:[clip]},scene:{cues:[]}};
 const check=()=>preflight(ctx,state,2);
 const cue={kind:'title',start:0,end:1};
 for(const ratio of ['16:9','9:16','1:1']){
    state.scene.ratio=ratio;
    for(const [text,code] of [['TONFELD STUDIO',null],['W'.repeat(32),'TEXT_SQUEEZE'],[Array(25).fill('Test').join('\n'),'SMALL_TEXT']]){
        state.scene.cues=[{...cue,text}];
        const before=JSON.stringify(state),r=check();
        if(code)assert.equal(r.counts[code],1);else assert.equal(r.verdict,'PASS');
        assert.equal(JSON.stringify(state),before);
    }
 }
 state.scene.cues=Array.from({length:2000},(_,i)=>({...cue,text:'W'.repeat(32),start:i,end:i+1}));
 const r=check();assert.equal(r.layouts,1);assert.equal(r.count,2000);assert.equal(r.findings.length,100);
 state.scene.cues=[];
 state.plan.clips=[{...clip,end:4},{...clip,at:6,end:12}];
 assert.deepEqual(check().counts,{VIDEO_GAP:1,AUDIO_GAP:1});
 assert.equal(preflight(ctx,state,49).verdict,'BLOCKED');
 console.log('PASS 9 layouts, immutability, 2000 cues, video/audio gaps, render limit');
})();
