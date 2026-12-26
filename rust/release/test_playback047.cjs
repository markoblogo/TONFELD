'use strict';
// Exercise the packaged Library and desktop bindings without opening a real profile.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),{EventEmitter}=require('node:events');
const dir=path.resolve(process.argv[2],'src/browser');
const {Library,stored}=require(path.join(dir,'library.js'));
const src=fs.readFileSync(path.join(dir,'desktop.js'),'utf8');
const bind=vm.runInNewContext(src.slice(src.indexOf('function videoCommand'),src.indexOf('class Desktop'))+'\nbindVideo',{require,stored});
const file=path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'tf047-')),'data.json');
const page='https://example.org/test';
const video={currentSrc:page+'/film.mp4',duration:150,currentTime:83,paused:true,
    seekable:{length:1,start:()=>0,end:()=>150},checkVisibility:()=>true,clientWidth:320,clientHeight:180};
const document={visibilityState:'visible',querySelectorAll:()=>[video]};
function tab(partition){
    const library=new Library(file);
    library.visit(page,'Test');
    const wc=new EventEmitter();
    wc.getURL=()=>page;
    wc.isDestroyed=()=>false;
    wc.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
        assert.equal(world,1010);
        return vm.runInNewContext(code,{document,location:{href:page}});
    };
    bind({library,selected:1,persist:()=>library.save({tabs:[]})},{id:1,wc,partition});
    return async code=>{
        if(code)wc.emit('before-input-event',{}, {type:'keyDown',alt:true,code});
        else wc.emit('media-paused');
        await new Promise(resolve=>setImmediate(resolve));
    };
}
(async()=>{
    const personal='persist:tonfeld-browser';
    await tab('local-1')();
    assert(!fs.existsSync(file));
    await tab(personal)();
    assert(!fs.readFileSync(file,'utf8').includes('film.mp4'));
    video.currentTime=12;
    const second=tab(personal);
    assert.equal(video.currentTime,12);
    await second('KeyR');assert.equal(video.currentTime,83);
    video.currentTime=6;video.duration=155;
    await second('KeyR');assert.equal(video.currentTime,6);
    video.duration=150;video.currentTime=149;
    await second();video.currentTime=0;
    await tab(personal)('KeyR');assert.equal(video.currentTime,0);
    console.log('PASS local isolation, history reload, explicit resume, source mismatch, end reset');
})().catch(err=>{console.error(err);process.exitCode=1;});
