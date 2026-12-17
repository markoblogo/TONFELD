'use strict';
const {dialog}=require('electron');
const {execFile}=require('node:child_process');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pairRole,version,pair}=require('./package.json');
const peer=pair[pairRole==='PLAYER'?'Browser':'PLAYER'];
const target=path.resolve(path.dirname(process.execPath),'../../..',peer.name+'.app');
const run=require('node:util').promisify(execFile);
async function launch(){
    if(await fs.realpath(target)!==target)throw Error('Invalid peer path');
    const read=async field=>(await run('/usr/bin/plutil',['-extract',field,'raw',target+'/Contents/Info.plist'],{timeout:5000})).stdout.trim();
    if(await read('CFBundleIdentifier')!==peer.id||await read('CFBundleShortVersionString')!==version)
        throw Error('Mismatched applications');
    const args=[target];
    if(process.argv.includes('--preview-test'))args.push('--args','--preview-test');
    await run('/usr/bin/open',args,{timeout:5000});
}
let opening;
function activatePeer(){
    if(!opening)opening=launch().catch(()=>{
        dialog.showErrorBox('Application unavailable','Keep both TONFELD '+version+' applications in the same folder.');
    }).finally(()=>{opening=null});
    return opening;
}
module.exports={target,activatePeer};
