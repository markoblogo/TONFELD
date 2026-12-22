'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
async function deliver(material,target,run=exec){
 const {file,bytes,sha256}=material;
 const {extensions}=require('./src/main/file_media');
 if(!path.isAbsolute(file)||!extensions.includes(path.extname(file).slice(1).toLowerCase()))throw Error('INVALID_MEDIA');
 if(await fs.realpath(target)!==target)throw Error('INVALID_PLAYER');
 const {stdout}=await run('/usr/bin/plutil',['-extract','CFBundleIdentifier','raw',path.join(target,'Contents/Info.plist')],{timeout:3000});
 if(stdout.trim()!=='local.tonfeld.r6d.player')throw Error('INVALID_PLAYER');
 const stat=await fs.lstat(file);
 if(!stat.isFile()||stat.size!==bytes||await fs.realpath(file)!==file||
    await require('./src/studio-prototype/session').digest(file)!==sha256)throw Error('SOURCE_CHANGED');
 const end=await fs.lstat(file);
 if(!end.isFile()||stat.ino!==end.ino||stat.dev!==end.dev||stat.ctimeMs!==end.ctimeMs)throw Error('SOURCE_CHANGED');
 await run('/usr/bin/open',['-a',target,file],{timeout:5000});
 return {requested:true};
}
module.exports={deliver};
