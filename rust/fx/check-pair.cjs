const fs=require('fs'),assert=require('node:assert/strict');
const home=process.argv[2],kit=home+'/kit',root=home+'/compat/projects';
const {store}=require(kit+'/Sources/src/studio-prototype/video_projects.cjs');
const create=()=>store({root,tool:name=>kit+'/Sources/native/runtime/darwin-arm64/bin/'+name,output:home+'/compat'});
(async()=>{
 const versions=fs.readdirSync(root).filter(x=>x.startsWith('save-')).sort();
 assert.equal(versions.length,2);
 let hash;
 for(const f of [versions[0],versions[1],versions[1]]){
    const editor=create();
    try{
       const state=await editor({op:'open',version:f.slice(0,-5)});
       if(f===versions[0]){assert.equal(state.scene.fx,undefined);continue}
       assert.equal(state.scene.fx.preset,'both');
       const r=await editor({op:'export'});
       assert.equal(r.frames,30);
       console.log(r.output,r.sha256);
       if(hash)assert.equal(hash,r.sha256);
       hash=r.sha256;
    }finally{await editor.close()}
 }
 console.log('PASS reopen original, FX and identical exports');
})().catch(e=>{console.error(e);process.exitCode=1});
