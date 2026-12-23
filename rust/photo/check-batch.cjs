const fs=require('node:fs/promises'),assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync,execFileSync}=require('node:child_process');
const kit=process.env.kit;
const {createPhoto}=require(path.join(kit,'Sources/src/studio-prototype/photo_session.cjs'));
async function main(){
    const crash=process.argv[2]==='--crash';
    const tmp=crash?process.argv[3]:await fs.mkdtemp(path.join(kit,'recover.'));
    const root=path.join(tmp,'profile'),folder=path.join(tmp,'out');
    const files=['one.png','two.png','three.png'].map(n=>path.join(tmp,n));
    const host=()=>createPhoto({root,shell:{},dialog:{showOpenDialog:async opts=>({filePaths:opts.properties.includes('openDirectory')?[folder]:files})}});
    if(crash){
        const link=fs.link;
        fs.link=async(...args)=>{await link(...args);process.exit(77);};
        await host().command({op:'batch-step'});throw Error('Missing publication');
    }
    await fs.mkdir(folder);
    for(const f of files)await fs.copyFile(path.join(kit,'sample.png'),f);
    const a=host();
    await a.command({op:'batch-new',ext:'jpg',filter:'Mono',limit:1280,cutout:false});
    await a.command({op:'batch-step'});await a.close();
    const before=await fs.stat(path.join(folder,'one-TF-001.jpg'));
    const child=spawnSync(process.execPath,[__filename,'--crash',tmp],{timeout:8000});
    assert.equal(child.status,77,String(child.stderr));
    const second=path.join(folder,'two-TF-002.jpg'),published=await fs.stat(second);
    const b=host();
    const step=()=>b.command({op:'batch-step'});
    assert.deepEqual((await b.command({op:'batch-status'})).files.map(x=>x.state),['done','pending','pending']);
    assert.equal((await step()).files[1].state,'done');
    assert.equal((await fs.stat(second)).ino,published.ino);
    assert.equal((await fs.stat(path.join(folder,'one-TF-001.jpg'))).mtimeMs,before.mtimeMs);
    const collision=path.join(folder,'three-TF-003.jpg');
    await fs.writeFile(collision,'existing',{flag:'wx'});
    assert.equal((await step()).files[2].state,'failed');
    assert.equal(await fs.readFile(collision,'utf8'),'existing');
    await fs.rename(collision,path.join(tmp,'preserved'));
    await b.command({op:'batch-retry'});
    assert((await step()).files.every(x=>x.state==='done'));
    assert.equal((await fs.readdir(folder)).length,3);
    for(const name of await fs.readdir(folder))assert.equal(execFileSync('magick',['identify','-format','%m %wx%h',path.join(folder,name)]).toString(),'JPEG 320x240');
    await b.close();console.log('PASS crash after link, resume, collision, retry, 3 JPEGs',tmp);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
