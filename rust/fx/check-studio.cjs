const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const kit=process.argv[2],folder=fs.mkdtempSync(path.join(kit,'qa-'));
const {store}=require(kit+'/Sources/src/studio-prototype/video_projects.cjs');
const tool=name=>kit+'/Sources/native/runtime/darwin-arm64/bin/'+name;
const create=()=>store({root:path.join(folder,'projects'),pick:()=>kit+'/flower.mp4',tool,output:folder});
const run=async()=>{
    let editor=create();
    const compose=(action,options)=>editor({op:'compose',details:{action,...options}});
    await editor({op:'append'});
    const original=await editor({op:'save',name:'Original'});
    await compose('text',{index:-1,kind:'title',start:0,end:6,text:'TONFELD'});
    const fx={preset:'both',strength:80,text:false};
    await compose('fx',fx);
    assert.equal((await editor({op:'undo'})).scene.fx,undefined);
    assert.deepEqual((await editor({op:'redo'})).scene.fx,fx);
    const save=await editor({op:'save',name:'TV FX'});
    editor=create();
    assert.equal((await editor({op:'open',version:original.revision})).scene.fx,undefined);
    assert.deepEqual((await editor({op:'open',version:save.revision})).scene.fx,fx);
    console.log('PASS reopen undo redo original');
    for(const ratio of ['16:9','9:16']){
        if(ratio==='9:16'){
            await compose('format',{ratio});
            await compose('fx',{...fx,text:true});
        }
        const result=await editor({op:'export'});
        assert.deepEqual([result.width,result.height],ratio==='16:9'?[1920,1080]:[1080,1920]);
        console.log('PASS',result.output,result.frames);
    }
};
run().catch(e=>{console.error(e);process.exitCode=1});
