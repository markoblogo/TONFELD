import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,change,pose,afterCut,parseSRT,opacity,neutral,paint,formats} from '../../app/src/studio-prototype/video_composition.mjs';

const clip={id:1,video:true,at:0,start:10,end:70,asset:'a'};
const plan={num:30,den:1,clips:[clip]};
const looks=[0,40].reduce((s,at)=>change(s,plan,{action:'key',id:1,at,value:{...neutral,zoom:100+at,angle:at,left:at}}),blank());
test('split and moving a region preserve source-time interpolation',()=>{
    const split={next:2,clips:[{...clip,end:30},{...clip,id:2,start:30,at:50}]};
    const s=afterCut(looks,split,{op:'split',id:1});
    assert.deepEqual(pose(s.looks[2],30),{...neutral,zoom:120,angle:20,left:20});
    const updated=change(s,split,{action:'drop',id:2,at:70});
    assert.equal(updated.looks[2].keys.length,1);
    assert.equal(updated.looks[1].keys.length,2);
});
test('SRT Unicode multiline, frame bounds, atomic overlap rejection',()=>{
    const cues=parseSRT('1\r\n00:00:00,000 --> 00:00:01,000\r\nПривіт\r\nParis\r\n\r\n2\r\n00:00:01,000 --> 00:00:02,000\r\nКиїв',plan);
    assert.equal(cues[0].text,'Привіт\nParis');
    const s=change(blank(),plan,{action:'srt',cues});
    assert.equal(s.cues[1].start,30);
    assert.throws(()=>change(s,plan,{action:'srt',cues}),/Overlapping/);
    assert.throws(()=>change(s,plan,{action:'srt',cues:[{...cues[0],end:61}]}));
    assert.equal(s.cues.length,2);
});
test('a dip covers both sides of the edit, not the next split',()=>{
    const clips=[{...clip,end:40},{...clip,id:2,at:30,start:40}];
    const s=change(blank(),{clips},{action:'fade',id:2,color:'white',duration:6});
    assert.equal(opacity(s,clips,clips[0],26).alpha,.5);
    assert.equal(opacity(s,clips,clips[1],30).alpha,1);
    assert.equal(opacity(s,clips,clips[1],36),undefined);
});
test('composition geometry, text interval and crop limits',()=>{
    assert.throws(()=>change(blank(),plan,{action:'base',id:1,at:0,value:{...neutral,left:60,right:40}}));
    for(const ratio of Object.keys(formats)){
        const labels=[],ops=[];
        const ctx={canvas:{},save(){},restore(){},translate(){},rotate:a=>ops.push(a),drawImage:(...a)=>ops.push(a),
            fillRect(){},measureText:()=>({width:10}),fillText:t=>labels.push(t)};
        const scene=change({...looks,ratio},plan,{action:'text',kind:'title',start:20,end:21,index:-1,text:'TF'});
        for(const t of [20,21])paint(ctx,{scene,plan,assets:{a:{aspect:16/9}}},t,{});
        assert.deepEqual(labels,['TF']);
        assert.deepEqual([ctx.canvas.width,ctx.canvas.height],formats[ratio]);
        assert.equal(ops[0],20*Math.PI/180);
        assert.equal(ops[1][3],512);
    }
});

test('FX is global, survives a split, and off restores the original scene',()=>{
    for(const preset of ['vhs','crt','both','film8','mono','rgb','tracking']){
        const fx={preset,strength:84,text:true};
        const scene=change(blank(),plan,{action:'fx',...fx});
        assert.deepEqual(scene.fx,fx);
        assert.deepEqual(afterCut(scene,plan,{op:'split',id:1}).fx,fx);
        assert.deepEqual(change(scene,plan,{action:'fx',...fx,preset:'off'}),blank());
    }
});
test('Reject unsafe or malformed FX parameters before rendering',()=>{
    const cmd={action:'fx',preset:'film8',text:false,strength:80};
    for(const patch of [{preset:'unknown'},{strength:101},{strength:-1},{strength:1.5},{text:'no'}]){
        assert.throws(()=>change(blank(),plan,{...cmd,...patch}),/Invalid FX/);
    }
});
