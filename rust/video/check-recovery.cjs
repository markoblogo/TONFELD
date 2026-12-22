const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const store=require(path.resolve('Sources/src/studio-prototype/video_projects.cjs')).store;
(async()=>{
    const tmp=await fs.mkdtemp(path.resolve('qa','recovery-'));
    const config={root:path.join(tmp,'versions'),input:tmp,output:tmp,tool:n=>path.resolve('bin',n)};
    const file=path.join(tmp,'source.mov');
    await fs.copyFile('qa/Input/pattern.mov',file);
    let edit=store(config);
    try{
        await fs.symlink(file,path.join(tmp,'alias.mov'));
        await assert.rejects(edit({op:'append',file:'alias.mov'}),/INVALID_FILE/);
        await edit({op:'append',file:'source.mov'});
        const manual=await edit({op:'save',name:'First'});
        const cut=await edit({op:'split',id:1,at:15});
        const move=await edit({op:'move',id:2,at:18});
        assert.equal((await edit({op:'list'})).length,3);
        await edit.close();edit=store(config);
        await fs.writeFile(path.join(config.root,move.revision+'.json'),'{');
        const rows=await edit({op:'list'});
        assert.equal(rows.length,2);
        assert.equal(rows[0].id,cut.revision);
        const recovered=await edit({op:'open',version:cut.revision});
        assert.equal(recovered.plan.clips[1].at,15);
        assert.equal(recovered.audio[1].at,24024);
        await fs.appendFile(file,'modified');
        await assert.rejects(edit({op:'open',version:manual.revision}),/SOURCE_CHANGED/);
        assert.deepEqual((await edit({op:'state'})).plan,recovered.plan);
        await assert.rejects(edit({op:'export'}),/Source changed/);
        console.log('PASS recovery, immutable save, changed input and symlink rejection');
    }finally{await edit.close();await fs.rm(tmp,{recursive:true,force:true});}
})();
