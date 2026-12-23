// Run against a staging directory with synthetic fixtures only.
const {execFileSync:exec}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createPhoto}=require(path.resolve(process.argv[2],'photo_session.cjs'));
const dir=path.resolve(process.argv[3]);
let src,dst;
const magick=(...args)=>exec('magick',args,{maxBuffer:20000000});
const pixels=file=>magick(file,'-depth','8','rgba:-');
const session=createPhoto({dialog:{
    showOpenDialog:async()=>({filePaths:[src]}),
    showSaveDialog:async()=>({filePath:dst})
},shell:{showItemInFolder:f=>assert.equal(f,dst)}});
async function open(name){
    src=path.join(dir,name);
    const {id,w,h}=await session.command({op:'open'});
    return {id,edit:{x:0,y:0,w,h,width:w,height:h,turns:0,exposure:0,contrast:1,brightness:0,saturation:1,warmth:0,filter:'Original'}};
}
const preview=p=>session.command({op:'preview',...p});
async function save(p,name,format='png'){
    dst=path.join(dir,name);
    await session.command({op:'export',format,...p});
    return dst;
}
async function run(){
    magick(path.join(dir,'alpha.png'),path.join(dir,'test.webp'));
    for(const name of ['turned.jpg','wide.heic','test.tiff','alpha.png','test.webp']){
        const p=await open(name),rot=name==='turned.jpg';
        assert.deepEqual([p.edit.w,p.edit.h],rot?[240,320]:[320,240]);
        const original=fs.readFileSync(src);
        const file=await save(p,name+'.png');
        const raw=pixels(file);
        fs.writeFileSync(path.join(dir,'preview.png'),await preview(p));
        assert(raw.equals(pixels(path.join(dir,'preview.png'))));
        assert(raw[0]>220&&raw[2]<30);
        if(rot)assert(raw.at(-2)>220);
        if(name==='alpha.png'){
            assert.equal(raw.at(-1),0);
            const jpg=pixels(await save(p,'flat.jpg','jpeg'));
            assert(jpg.subarray(-4).every(v=>v>240));
        }
        await assert.rejects(save(p,name+'.png'),/exists/);
        assert(original.equals(fs.readFileSync(src)));
        console.log('PASS',name,'preview pixels, no overwrite');
    }
    const p=await open('test.tiff');
    Object.assign(p.edit,{x:160,w:160,width:60,height:40,turns:1});
    const cropped=pixels(await save(p,'crop.png'));
    assert.equal(cropped.length,60*40*4);
    assert(cropped[2]>230&&cropped[0]<10);
    await assert.rejects(preview({...p,edit:{...p.edit,x:320}}),/Invalid crop/);
    const variants=new Set();
    for(const filter of ['Original','Mono','Noir','Fade','Sepia','Instant','Chrome']){
        const edit={...p.edit,filter,brightness:.05,exposure:-.25,warmth:.4,contrast:1.1,saturation:.9};
        variants.add((await preview({...p,edit})).toString('base64'));
    }
    assert(variants.size>=5);
    console.log('PASS adjustments, filters, crop, rotate, resize');
    const copy='copy-'+require('node:crypto').randomUUID()+'.jpg';
    fs.copyFileSync(path.join(dir,'large.jpg'),path.join(dir,copy),fs.constants.COPYFILE_EXCL);
    const large=await open(copy);
    const first=preview(large),next=preview(large);
    assert.equal(await first,null);
    const bytes=await next;
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1600,1200]);
    fs.appendFileSync(src,'changed');
    await assert.rejects(save(large,'changed.png'),/Original changed/);
    assert(!fs.existsSync(dst));
    assert(!fs.readdirSync(dir).some(f=>f.startsWith('.tf-photo-')));
    console.log('PASS 12MP preview cap, cancellation, stale input, cleanup');
}
run().finally(()=>session.close()).catch(e=>{console.error(e);process.exitCode=1;});
