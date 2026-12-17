'use strict';
const {app}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {pairRole,version}=require('./package.json');
const qa=process.argv.includes('--preview-test');
if(qa||pairRole==='Browser'){
    const dir=qa?path.join(app.getPath('appData'),'TONFELD Pair QA '+version,pairRole)
        :path.join(app.getPath('appData'),'TONFELD Browser');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    for(const key of ['userData','sessionData'])app.setPath(key,dir);
}
if(pairRole==='PLAYER')require('./src/main/main');
else if(pairRole==='Browser')require('./browser-host');
else throw Error('Missing application role');
