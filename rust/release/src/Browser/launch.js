'use strict';
const path=require('node:path'),fs=require('node:fs');
const run=require('node:util').promisify(require('node:child_process').execFile);
const browser=require('./package.json').pairRole==='Browser';
const target=path.resolve(__dirname,'..','TONFELD PLAYER R6-D.app');
async function activatePeer(){
    if(!browser){
        const {spawn}=require('node:child_process');
        const p=spawn(process.execPath,[path.join(__dirname,'../Browser'),'--preview-test'],{detached:true,stdio:'ignore'});
        p.unref();return;
    }
    if(fs.realpathSync(target)!==target)throw Error('Invalid PLAYER path');
    const {stdout}=await run('/usr/bin/plutil',['-extract','CFBundleIdentifier','raw',target+'/Contents/Info.plist']);
    if(!stdout.trim().endsWith('.r6d.player'))throw Error('Unexpected PLAYER identifier');
    await run('/usr/bin/open',[target],{timeout:3000});
}
module.exports={target,activatePeer};
