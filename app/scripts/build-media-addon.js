// Build the attributed N-API donor against the installed libmpv. Bundle a relocatable runtime for development and packaging.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('This qualification build is Mac arm64 only.');
const root=path.resolve(__dirname,'..');
execFileSync(process.execPath,[require.resolve('node-gyp/bin/node-gyp.js'),'rebuild','--directory',path.join(root,'native/mpv-addon')],{cwd:root,stdio:'inherit'});
const target=path.join(root,'src/main/native/mpv_addon.node');fs.mkdirSync(path.dirname(target),{recursive:true});const staging=target+'.staging';fs.copyFileSync(path.join(root,'native/mpv-addon/build/Release/mpv_addon.node'),staging);
require('./bundle-media-runtime').bundle(staging);
execFileSync('/usr/bin/codesign',['--force','--sign','-',staging],{stdio:'inherit'});
fs.renameSync(staging,target);
const sheets=path.join(root,'native/bin/tonfeld-contact-sheets');
execFileSync('xcrun',['swiftc',path.join(root,'native/macos/ContactSheets.swift'),'-O','-module-cache-path',path.join(root,'native/bin/SheetModuleCache'),'-target','arm64-apple-macosx12.0','-o',sheets],{stdio:'inherit'});
execFileSync('/usr/bin/codesign',['--force','--sign','-',sheets],{stdio:'inherit'});
execFileSync(sheets,['--check'],{stdio:'inherit'});
console.log('TONFELD_NATIVE_MEDIA_READY');
const pointer=path.join(root,'native/bin/tonfeld-pointer');
execFileSync('xcrun',['swiftc',path.join(root,'native/macos/CapturePointer.swift'),'-O','-module-cache-path',path.join(root,'native/bin/SheetModuleCache'),'-target','arm64-apple-macosx12.0','-o',pointer],{stdio:'inherit'});
execFileSync('/usr/bin/codesign',['--force','--sign','-',pointer],{stdio:'inherit'});
