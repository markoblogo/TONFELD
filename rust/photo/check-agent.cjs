const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const root=path.resolve(process.argv[2]),connect=require(path.join(root,'client.cjs'));
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
async function run(){
 const dir=await fs.mkdtemp(root+'/regression.'),input=dir+'/Input/',output=dir+'/Output/';
 await fs.mkdir(input);
 const file='sample.png';
 await fs.copyFile(root+'/QA/Input/'+file,input+file);
 await fs.symlink(root+'/QA/Input/'+file,input+'link.png');
 const before=hash(await fs.readFile(input+file));
 const start=()=>connect(path.basename(dir));
 let c=await start();
 try{
  assert.equal(c.tools.length,20);
  await assert.rejects(c.call({action:'create',file:'../sample.png'}));
  await assert.rejects(c.call({action:'create',file:'link.png'}),/UNSAFE_SOURCE/);
  const a=await c.call({action:'create',file,crop:{x:0,y:0,w:320,h:240},turns:1,filter:'Mono'});
  assert.deepEqual([a.width,a.height],[240,320]);
  const b=await c.call({action:'edit',version:a.version,steps:[{op:'mask',index:0,r:.15,xy:[.5,.5]},{op:'text',props:{text:'QA',size:24,w:130,h:60}}]});
  assert.notEqual(a.version,b.version);
  await c.call({action:'batch',files:[file],format:'jpg'});
  await c.close();c=await start();
  assert.equal((await c.call({action:'status'})).files[0].state,'pending');
  assert.equal((await c.call({action:'step'})).files[0].state,'done');
  assert.equal((await c.call({action:'open',version:a.version})).layers.length,1);
  assert.deepEqual((await c.call({action:'open',version:b.version})).layers,b.layers);
  await fs.copyFile(output+b.project,input+'copy.tfphoto');
  assert.equal((await c.call({action:'create',file:'copy.tfphoto'})).version,b.version);
  await fs.appendFile(output+b.project,' ');
  await assert.rejects(c.call({action:'open',version:b.version}),/PROJECT_CHANGED/);
  assert.equal(hash(await fs.readFile(input+file)),before);
  console.log('PASS 20 tools, scope, crop, rotate, fork, mask, text, reconnect, batch JPEG, import, tamper, original',dir);
 }finally{await c.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
