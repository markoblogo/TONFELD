// Feed the real DMG through the legacy downloader without publishing or opening it.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { AppUpdates } = require('../../../app/src/main/app_updates.js');
async function verify(dir) {
    const name = 'TONFELD-0.42.0-mac.dmg';
    const base = 'https://github.com/markoblogo/TONFELD/releases/download/v0.42.0/';
    const assets = [name, 'SHA256SUMS'].map(n => ({
        name: n, size: fs.statSync(path.join(dir,n)).size, browser_download_url: base+n
    }));
    const directory = fs.mkdtempSync(path.join(dir,'../tmp/downloader-'));
    const transport = async url => {
        if (url === 'https://api.github.com/repos/markoblogo/TONFELD/releases/latest')
            return Readable.from([Buffer.from(JSON.stringify({tag_name:'v0.42.0',assets}))]);
        const asset = assets.find(a => a.browser_download_url === url);
        assert(asset);
        return fs.createReadStream(path.join(dir,asset.name),{highWaterMark:1024*1024});
    };
    const client = new AppUpdates({current:'0.41.7',directory,transport});
    try {
        assert.equal((await client.check()).phase,'available');
        const result = await client.download();
        assert.equal(result.phase,'ready',result.message);
        const file = await client.verifiedFile();
        assert.equal(file,path.join(directory,name));
        fs.truncateSync(file,0);
        await assert.rejects(client.verifiedFile(),/verification failed/);
        console.log('PASS local DMG stream, checksum, tamper rejection');
    } finally { fs.rmSync(directory,{recursive:true,force:true}); }
}
verify(process.argv[2]).catch(e=>{ console.error(e);process.exitCode=1; });
