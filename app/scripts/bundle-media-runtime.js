// Build-time only. Copy the complete Mach-O closure; never modify installed Homebrew files.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),runtime=path.join(root,'native/runtime/darwin-arm64');
const command=(tool,args)=>execFileSync(tool,args,{encoding:'utf8'}).trim();
function dependencies(file){return command('/usr/bin/otool',['-L',file]).split('\n').slice(1).map(s=>s.trim().split(' (compatibility')[0]).filter(Boolean);}
function rpaths(file){return [...command('/usr/bin/otool',['-l',file]).matchAll(/cmd LC_RPATH\s+cmdsize \d+\s+path (.+) \(offset/g)].map(m=>m[1]);}
function resolve(file,ref){
 if(ref.startsWith('/System/')||ref.startsWith('/usr/lib/'))return null;
 const base=path.dirname(file);let candidates;
 if(ref.startsWith('@loader_path/'))candidates=[path.join(base,ref.slice(13))];
 else if(ref.startsWith('@rpath/'))candidates=[path.join(base,path.basename(ref)),...rpaths(file).map(r=>path.join(r.replace('@loader_path',base),ref.slice(7)))];
 else if(path.isAbsolute(ref))candidates=[ref];else throw Error('Unsupported Mach-O reference '+ref);
 const found=candidates.find(p=>fs.existsSync(p));if(!found)throw Error('Missing native dependency '+ref+' from '+file);
 return fs.realpathSync(found);
}
const digest=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function bundle(addon){
 if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('Mac arm64 media runtime build required');
 const inputs=['/opt/homebrew/opt/mpv/lib/libmpv.2.dylib','/opt/homebrew/bin/ffmpeg','/opt/homebrew/bin/ffprobe'];
 const graph=new Map(),todo=inputs.map(p=>fs.realpathSync(p));
 while(todo.length){const file=todo.pop();if(graph.has(file))continue;const refs=dependencies(file).map(ref=>({ref,file:resolve(file,ref)}));graph.set(file,refs);todo.push(...refs.map(r=>r.file).filter(Boolean));}
 // Only the generated staging tree is replaced. No source, profiles or installed kegs.
 const stage=runtime+'.staging';fs.rmSync(stage,{recursive:true,force:true});for(const d of ['lib','bin','licenses','recipes'])fs.mkdirSync(path.join(stage,d),{recursive:true});
 const targets=new Map(),names=new Map(),formulae=new Map();
 for(const source of graph.keys()){
  const name=path.basename(source);if(names.has(name)&&names.get(name)!==source)throw Error('Native basename collision '+name);names.set(name,source);
  const target=path.join(stage,source.endsWith('.dylib')?'lib':'bin',name);fs.copyFileSync(source,target);fs.chmodSync(target,0o755);targets.set(source,target);
  const match=source.match(/^\/opt\/homebrew\/Cellar\/([^/]+)\/([^/]+)/);if(!match)throw Error('Unattributed runtime '+source);
  const [,formula,version]=match,keg='/opt/homebrew/Cellar/'+formula+'/'+version;
  if(formulae.has(formula)&&formulae.get(formula).version!==version)throw Error('Multiple installed versions of '+formula);
  formulae.set(formula,{name:formula,version,keg});
 }
 for(const [source,refs]of graph){
  const target=targets.get(source),dir=path.dirname(target);
  if(source.endsWith('.dylib'))command('/usr/bin/install_name_tool',['-id','@rpath/'+path.basename(target),target]);
  for(const ref of refs){if(!ref.file||ref.file===source)continue;const relative=path.relative(dir,targets.get(ref.file));command('/usr/bin/install_name_tool',['-change',ref.ref,'@loader_path/'+relative,target]);}
  for(const rp of rpaths(target))if(!rp.startsWith('/usr/lib/')&&!rp.startsWith('/System/'))command('/usr/bin/install_name_tool',['-delete_rpath',rp,target]);
  command('/usr/bin/codesign',['--force','--sign','-',target]);
 }
 for(const f of formulae.values()){
  const recipe=path.join(f.keg,'.brew',f.name+'.rb');if(!fs.existsSync(recipe))throw Error('Missing matching formula '+recipe);
  fs.copyFileSync(recipe,path.join(stage,'recipes',f.name+'.rb'));
  const receipt=JSON.parse(fs.readFileSync(path.join(f.keg,'INSTALL_RECEIPT.json'),'utf8'));
  if(receipt.source) delete receipt.source.path;
  fs.writeFileSync(path.join(stage,'recipes',f.name+'-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
  const destination=path.join(stage,'licenses',f.name);fs.mkdirSync(destination,{recursive:true});
  const collect=(dir,depth=0)=>{if(depth>6||!fs.existsSync(dir))return;for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,entry.name);if(entry.isDirectory()&&!entry.isSymbolicLink())collect(p,depth+1);else if(entry.isFile()&&/^(COPYING|LICENSE|LICENCE|COPYRIGHT|Copyright|NOTICE|AUTHORS)([.\-_]|$)/i.test(entry.name))fs.copyFileSync(p,path.join(destination,path.relative(f.keg,p).replaceAll('/','__')));}};
  for(const entry of fs.readdirSync(f.keg,{withFileTypes:true}))if(entry.isFile()&&/^(COPYING|LICENSE|LICENCE|COPYRIGHT|NOTICE|AUTHORS)/i.test(entry.name))fs.copyFileSync(path.join(f.keg,entry.name),path.join(destination,entry.name));
  collect(path.join(f.keg,'share/doc'));collect(path.join(f.keg,'share/licenses'));
 }
 const files=[...targets].map(([source,target])=>({path:path.relative(stage,target),source,sourceSha256:digest(source),stagedSha256:digest(target),bytes:fs.statSync(target).size,dependencies:dependencies(target)}));
 for(const file of files)if(file.dependencies.some(d=>d.startsWith('/opt/')||d.startsWith('/usr/local/')))throw Error('Nonportable load command '+file.path);
 const manifest={schema:'tonfeld-media-runtime/1',arch:'arm64',minimumMacOS:'27.2',entry:path.basename(fs.realpathSync(inputs[0])),files,formulae:[...formulae.values()]};
 fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 fs.writeFileSync(path.join(stage,'NOTICE.md'),'# TONFELD bundled media runtime\n\nlibmpv, FFmpeg and their linked libraries are redistributed with their original licenses.\nMatching recipes/receipts and license texts are included here. Corresponding sources and\nTONFELD build scripts are delivered in the companion media-sources archive.\nThe application source remains available under its MIT license; third-party license terms\napply to the bundled components. Public release approval remains separate.\n');
 if(addon){
  const original=dependencies(addon).find(d=>d.includes('libmpv'));if(!original)throw Error('Addon has no libmpv dependency');
  command('/usr/bin/install_name_tool',['-change',original,'@rpath/'+manifest.entry,addon]);
  const paths=['@loader_path/../../../../media/lib','@loader_path/../../../native/runtime/darwin-arm64/lib'];
  for(const rp of rpaths(addon))if(!paths.includes(rp))command('/usr/bin/install_name_tool',['-delete_rpath',rp,addon]);
  for(const rp of paths)if(!rpaths(addon).includes(rp))command('/usr/bin/install_name_tool',['-add_rpath',rp,addon]);
 }
 fs.rmSync(runtime,{recursive:true,force:true});fs.renameSync(stage,runtime);
 console.log('MEDIA_RUNTIME '+files.length+' files, '+Math.round(files.reduce((n,f)=>n+f.bytes,0)/1024/1024)+' MiB');return manifest;
}
if(require.main===module)bundle(process.argv[2]);
module.exports={bundle,dependencies,resolve,runtime};
