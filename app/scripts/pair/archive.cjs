'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync: run} = require('node:child_process');
const {output,base,folder} = require('./layout.cjs');
require('./verify.cjs')(folder);
for (const ext of ['.zip','.dmg']) if (fs.existsSync(base+ext)) throw Error('Already exists '+base+ext);
const tmp = fs.mkdtempSync(path.join(output,'.archive-'));
try {
    const disk = path.join(tmp,'disk');
    const flags = ['--norsrc','--noextattr','--noacl'];
    run('ditto',['-c','-k',...flags,'--zlibCompressionLevel','1',folder,tmp+'/pair.zip']);
    run('ditto',[...flags,folder,disk]);
    fs.symlinkSync('/Applications',disk+'/Applications');
    run('hdiutil',['create','-quiet','-volname','Install TONFELD','-srcfolder',disk,
        '-format','UDZO','-imagekey','zlib-level=1',tmp+'/pair.dmg']);
    for (const ext of ['.zip','.dmg']) fs.renameSync(tmp+'/pair'+ext,base+ext);
} finally {
    fs.rmSync(tmp,{recursive:true,force:true});
}
