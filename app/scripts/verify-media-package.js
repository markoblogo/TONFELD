// Inspect actual delivered load commands and signatures, not build-time source paths.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const bundle=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'../studio-preview-dist/mac-arm64/TONFELD STUDIO Preview.app'),resources=path.join(bundle,'Contents/Resources'),runtime=path.join(resources,'media');
const {dependencies}=require('./bundle-media-runtime'),manifest=JSON.parse(fs.readFileSync(path.join(runtime,'manifest.json')));
const addon=path.join(resources,'app.asar.unpacked/src/main/native/mpv_addon.node');
for(const file of [...manifest.files.map(f=>path.join(runtime,f.path)),addon]){
 assert.ok(fs.existsSync(file),file);
 for(const ref of dependencies(file)){
  assert.ok(!ref.startsWith('/opt/')&&!ref.startsWith('/usr/local/'),ref);
  if(ref.startsWith('@loader_path/'))assert.ok(fs.existsSync(path.resolve(path.dirname(file),ref.slice(13))),file+': '+ref);
  else if(ref.startsWith('@rpath/'))assert.ok(fs.existsSync(path.join(runtime,'lib',path.basename(ref))),ref);
  else assert.ok(ref.startsWith('/System/')||ref.startsWith('/usr/lib/'),ref);
 }
 const commands=execFileSync('/usr/bin/otool',['-l',file],{encoding:'utf8'});
 assert.ok(![...commands.matchAll(/cmd LC_RPATH\s+cmdsize \d+\s+path (.+) \(offset/g)].some(m=>m[1].startsWith('/opt/')||m[1].startsWith('/usr/local/')));
}
execFileSync(path.join(resources,'native/tonfeld-contact-sheets'),['--check'],{stdio:'inherit'});
execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',bundle],{stdio:'inherit'});
// A valid signature and rpaths alone cannot detect an unresolved addon symbol.
execFileSync(process.execPath,['-e',`
 const assert=require('node:assert/strict');
 const api=require(process.argv[1]);
 assert.equal(typeof api.bindRemote,'function');
 assert.equal(typeof api.publishRemote,'function');
 const player=new api.MpvPlayer({mode:'software'});
 try { assert.ok(Array.isArray(player.tracks().rows)); }
 finally { player.destroy(); }
`,addon],{stdio:'inherit'});
console.log('MEDIA_PACKAGE PASS '+manifest.files.length+' runtime files, '+manifest.formulae.length+' formulae, signature valid');
