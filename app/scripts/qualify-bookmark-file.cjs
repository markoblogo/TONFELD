'use strict';
// Explicit single source. The temporary library is private and discarded.
const {tools}=require('../src/browser/daily-menu');
const {readFile,bookmarks}=require('../src/browser/daily');
const {Library}=require('../src/browser/library');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
async function run(source){
 const before=await readFile(source);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tf-bookmark-test-'));
 const file=path.join(dir,'library.json');
 try{
  const library=new Library(file);
  library.star('https://example.org/keep','Existing');
  const expected=bookmarks(before,library.favorites);
  assert.ok(expected.add.length);
  const d={library,status:()=>({tabs:[]}),shortcut:()=>{}};
  const dialog={showOpenDialog:async()=>({filePaths:[source]}),showMessageBox:async()=>({response:1})};
  const imported=await tools(d,null,{dialog}).importFile();
  assert.equal(imported,expected.add.length);
  d.library=new Library(file);
  assert.ok(d.library.favorites.length===imported+1&&d.library.favorites[0].title==='Existing');
  assert.ok(expected.add.every((e,i)=>e.url===d.library.favorites[i+1].url&&e.title===d.library.favorites[i+1].title));
  await tools(d,null,{dialog}).importFile();
  assert.equal(new Library(file).favorites.length,imported+1);
  assert.ok(before===await readFile(source));
  console.log({imported,skipped:expected.skipped,duplicates:expected.duplicates,reimported:0,sourceUnchanged:true});
 }finally{await fs.rm(file,{force:true});await fs.rmdir(dir);}
}
run(process.argv[2]).catch(e=>{console.error(e.code||'Failed',e.stack.split('\n').filter(l=>l.includes('at run(')||l.includes('at run (')));process.exitCode=1;});
